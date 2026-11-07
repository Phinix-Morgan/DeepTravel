const mongoose = require("mongoose");

const Booking = require("../models/Booking");
const Departure = require("../models/Departure");
const Payment = require("../models/Payment");
const { createRazorpayRefund } = require("./razorpayService");

async function expirePendingBookings(now = new Date()) {
  const expiredBookings = await Booking.find({
    status: "pending",
    expiresAt: {
      $ne: null,
      $lte: now,
    },
  });

  for (const booking of expiredBookings) {
    const session = await mongoose.startSession();

    try {
      session.startTransaction();

      const currentBooking = await Booking.findOne({
        _id: booking._id,
        status: "pending",
      }).session(session);

      if (
        !currentBooking ||
        currentBooking.expiresAt === null ||
        currentBooking.expiresAt > now
      ) {
        await session.abortTransaction();
        continue;
      }

      const departure = await Departure.findById(
        currentBooking.departure
      ).session(session);

      if (!departure) {
        currentBooking.status = "cancelled";
        await currentBooking.save({ session });
        await session.commitTransaction();
        continue;
      }

      departure.bookedSeats = Math.max(
        0,
        departure.bookedSeats - currentBooking.travelers
      );

      if (
        departure.status !== "cancelled" &&
        departure.bookedSeats < departure.capacity
      ) {
        departure.status = "open";
      }

      await departure.save({ session });

      currentBooking.status = "cancelled";
      await currentBooking.save({ session });

      await session.commitTransaction();
    } catch (error) {
      if (session.inTransaction()) {
        await session.abortTransaction();
      }
      console.error(
        "Expire pending booking error:",
        error
      );
    } finally {
      await session.endSession();
    }
  }

  return expiredBookings.length;
}

// --------------------------------------------------
// Refund Claim
// --------------------------------------------------
//
// Atomically transitions a payment's refundStatus
// from "not_requested" to "requested" so that only
// one code path can own and submit a refund. Every
// refund initiation must go through this claim;
// submission then happens while holding the claim.
// --------------------------------------------------

async function claimPaymentForRefund(
  paymentId,
  {
    refundAmount = null,
    providerPaymentId = null,
    requirePaidStatus = true,
    session = null,
  } = {}
) {
  const claimQuery = {
    _id: paymentId,

    provider: "razorpay",

    $or: [
      { refundStatus: "not_requested" },
      { refundStatus: { $exists: false } },
    ],
  };

  if (requirePaidStatus) {
    claimQuery.status = "paid";
  }

  const claimUpdate = {
    refundStatus: "requested",

    refundRequestedAt: new Date(),

    refundCompletedAt: null,

    refundFailedAt: null,

    refundFailureReason:
      "Refund submission status is unknown until Razorpay responds; reconcile before retrying if this state remains.",

    providerRefundId: null,
  };

  if (refundAmount !== null) {
    claimUpdate.refundAmount = refundAmount;
  }

  if (providerPaymentId) {
    claimUpdate.providerPaymentId =
      providerPaymentId;
  }

  const claimOptions = { new: true };

  if (session) {
    claimOptions.session = session;
  }

  return Payment.findOneAndUpdate(
    claimQuery,
    { $set: claimUpdate },
    claimOptions
  );
}

// --------------------------------------------------
// Submit Claimed Refund
// --------------------------------------------------
//
// Submits a refund to Razorpay for a payment whose
// refund this process claimed (refundStatus
// "requested") and records the validated outcome.
// Re-reads the payment first and refuses to submit
// when another actor already moved the refund
// forward, so a stale claim can never move money
// twice.
// --------------------------------------------------

async function submitClaimedRefund(
  claimedPayment,
  { extraNotes = {}, receipt = null } = {}
) {
  const payment =
    await Payment.findById(
      claimedPayment._id
    );

  if (!payment) {
    return {
      action: "reconciliation_required",
      refundStatus: "requested",
      providerRefundId: null,
      paymentId: claimedPayment._id,
      requiresReconciliation: true,
    };
  }

  if (
    payment.refundStatus !==
    "requested"
  ) {
    return {
      action:
        payment.refundStatus ===
        "succeeded"
          ? "refund_succeeded"
          : "reconciliation_required",
      refundStatus: payment.refundStatus,
      providerRefundId:
        payment.providerRefundId || null,
      paymentId: payment._id,
      requiresReconciliation:
        payment.refundStatus !==
        "succeeded",
    };
  }

  if (!payment.providerPaymentId) {
    payment.refundStatus = "failed";
    payment.refundFailedAt = new Date();
    payment.refundFailureReason =
      "Missing Razorpay payment ID; refund cannot be initiated safely.";

    await payment.save();

    return {
      action: "missing_provider_payment_id",
      refundStatus: "failed",
      paymentId: payment._id,
    };
  }

  const refundAmount = Number(
    payment.refundAmount != null
      ? payment.refundAmount
      : payment.amount
  );

  if (
    !Number.isFinite(refundAmount) ||
    refundAmount <= 0
  ) {
    payment.refundStatus = "failed";
    payment.refundFailedAt = new Date();
    payment.refundFailureReason =
      "Refund amount is invalid or missing.";

    await payment.save();

    return {
      action: "invalid_amount",
      refundStatus: "failed",
      paymentId: payment._id,
    };
  }

  try {
    const refund =
      await createRazorpayRefund({
        paymentId:
          payment.providerPaymentId,

        amount: Math.round(
          refundAmount * 100
        ),

        notes: {
          paymentId:
            payment._id.toString(),

          ...extraNotes,
        },

        receipt,
      });

    const responseMatchesRequest =
      refund &&
      typeof refund.id === "string" &&
      refund.id.length > 0 &&
      refund.payment_id ===
        payment.providerPaymentId &&
      refund.amount ===
        Math.round(refundAmount * 100) &&
      refund.currency ===
        (payment.currency || "INR");

    if (!responseMatchesRequest) {
      payment.refundStatus =
        "processing";
      payment.providerRefundId =
        refund && refund.id
          ? refund.id
          : null;
      payment.refundFailureReason =
        "Razorpay response could not be verified; provider reconciliation is required before any retry.";

      await payment.save();

      return {
        action: "reconciliation_required",
        refundStatus: "processing",
        providerRefundId:
          payment.providerRefundId,
        paymentId: payment._id,
        requiresReconciliation: true,
      };
    }

    if (
      refund &&
      refund.status === "pending"
    ) {
      payment.refundStatus =
        "processing";
      payment.providerRefundId =
        refund.id;
      payment.refundRequestedAt =
        payment.refundRequestedAt ||
        new Date();
      payment.refundFailureReason = null;

      await payment.save();

      return {
        action: "pending_refund",
        refundStatus: "processing",
        providerRefundId:
          refund.id || null,
        paymentId: payment._id,
      };
    }

    if (
      refund &&
      refund.status === "processed"
    ) {
      payment.status = "refunded";
      payment.refundStatus =
        "succeeded";
      payment.providerRefundId =
        refund.id;
      payment.refundCompletedAt =
        new Date();
      payment.refundedAt =
        payment.refundedAt ||
        new Date();
      payment.refundFailureReason = null;

      await payment.save();

      return {
        action: "refund_succeeded",
        refundStatus: "succeeded",
        providerRefundId:
          refund.id || null,
        paymentId: payment._id,
      };
    }

    if (
      refund &&
      refund.status === "failed"
    ) {
      payment.refundStatus = "failed";
      payment.refundFailedAt =
        new Date();
      payment.refundFailureReason =
        "Razorpay reported a terminal refund failure.";
      payment.providerRefundId =
        refund.id;

      await payment.save();

      return {
        action: "refund_failed",
        refundStatus: "failed",
        providerRefundId:
          payment.providerRefundId,
        paymentId: payment._id,
      };
    }

    payment.refundStatus =
      "processing";
    payment.refundFailureReason =
      "Razorpay returned an unrecognized refund status; provider reconciliation is required before any retry.";

    await payment.save();

    return {
      action: "reconciliation_required",
      refundStatus: "processing",
      providerRefundId:
        payment.providerRefundId || null,
      paymentId: payment._id,
      requiresReconciliation: true,
    };
  } catch {
    console.error(
      "Razorpay refund outcome requires reconciliation.",
      { paymentId: payment._id.toString() }
    );

    return {
      action: "reconciliation_required",
      refundStatus: "requested",
      providerRefundId: null,
      paymentId: payment._id,
      requiresReconciliation: true,
    };
  }
}

async function initiateRefundForPaidBooking(booking) {
  if (!booking || !booking._id) {
    return null;
  }

  const payment = await Payment.findOne({
    booking: booking._id,
    provider: "razorpay",
    status: { $in: ["paid", "refunded"] },
  }).sort({ createdAt: -1 });

  if (!payment) {
    return null;
  }

  if (
    payment.status === "refunded" &&
    payment.refundStatus === "succeeded"
  ) {
    return {
      action: "refund_succeeded",
      refundStatus: "succeeded",
      providerRefundId: payment.providerRefundId || null,
      paymentId: payment._id,
    };
  }

  if (
    payment.status === "refunded" ||
    payment.refundStatus === "succeeded"
  ) {
    return {
      action: "reconciliation_required",
      refundStatus: "processing",
      providerRefundId: payment.providerRefundId || null,
      paymentId: payment._id,
      requiresReconciliation: true,
    };
  }

  if (payment.status !== "paid") {
    return null;
  }

  if (payment.refundStatus === "failed") {
    return {
      action: "refund_failed",
      refundStatus: "failed",
      providerRefundId: payment.providerRefundId || null,
      paymentId: payment._id,
    };
  }

  if (!payment.providerPaymentId) {
    await Payment.findByIdAndUpdate(payment._id, {
      $set: {
        refundStatus: "failed",
        refundFailedAt: new Date(),
        refundFailureReason: "Missing Razorpay payment ID; refund cannot be initiated safely.",
      },
    });

    return {
      action: "missing_provider_payment_id",
      refundStatus: "failed",
      paymentId: payment._id,
    };
  }

  if (["requested", "processing", "succeeded"].includes(payment.refundStatus)) {
    return {
      action: "reconciliation_required",
      refundStatus: payment.refundStatus,
      providerRefundId: payment.providerRefundId || null,
      paymentId: payment._id,
      requiresReconciliation: true,
    };
  }

  const refundAmount = Number(payment.amount);

  if (!Number.isFinite(refundAmount) || refundAmount <= 0) {
    await Payment.findByIdAndUpdate(payment._id, {
      $set: {
        refundStatus: "failed",
        refundFailedAt: new Date(),
        refundFailureReason: "Refund amount is invalid or missing.",
      },
    });

    return {
      action: "invalid_amount",
      refundStatus: "failed",
      paymentId: payment._id,
    };
  }

  const claimedPayment =
    await claimPaymentForRefund(
      payment._id,
      { refundAmount }
    );

  if (!claimedPayment) {
    const latestPayment = await Payment.findById(payment._id);
    return {
      action: latestPayment?.refundStatus === "failed"
        ? "refund_failed"
        : "reconciliation_required",
      refundStatus: latestPayment?.refundStatus || "processing",
      providerRefundId: latestPayment?.providerRefundId || null,
      paymentId: payment._id,
      requiresReconciliation: latestPayment?.refundStatus !== "failed",
    };
  }

  return submitClaimedRefund(
    claimedPayment,
    {
      extraNotes: {
        bookingId:
          booking._id.toString(),
        bookingReference:
          booking.bookingReference || "",
        cancellation:
          "booking_cancellation",
      },
      receipt: booking.bookingReference
        ? `refund_${booking.bookingReference}`
        : `refund_${claimedPayment._id.toString()}`,
    }
  );
}

async function triggerRefundForPaidBooking(booking) {
  try {
    return await initiateRefundForPaidBooking(booking);
  } catch (error) {
    console.error(
      "Refund processing requires reconciliation.",
      {
        bookingId: booking && booking._id
          ? booking._id.toString()
          : null,
      }
    );

    return {
      action: "reconciliation_required",
      refundStatus: "processing",
      requiresReconciliation: true,
    };
  }
}

// --------------------------------------------------
// Refund Captured Payment After Rejected Verify
// --------------------------------------------------
//
// Rescue path for money Razorpay already captured
// when payment verification can no longer confirm
// the booking (expired payment window, cancelled
// booking, or terminal internal payment state).
// The caller must hold provider-verified evidence
// of capture before invoking this. The claim
// precondition on refundStatus guarantees the
// refund is owned by exactly one path, whatever
// else is racing.
// --------------------------------------------------

async function refundCapturedPaymentAfterRejectedVerify({
  paymentId,
  razorpayPaymentId,
  amount,
  booking = null,
}) {
  const refundAmount =
    Number(amount);

  if (
    !Number.isFinite(refundAmount) ||
    refundAmount <= 0
  ) {
    await Payment.findByIdAndUpdate(
      paymentId,
      {
        $set: {
          refundStatus: "failed",
          refundFailedAt: new Date(),
          refundFailureReason:
            "Captured payment could not be refunded automatically: refund amount is invalid or missing.",
        },
      }
    );

    return {
      action: "invalid_amount",
      refundStatus: "failed",
      paymentId,
    };
  }

  const claimedPayment =
    await claimPaymentForRefund(
      paymentId,
      {
        refundAmount,
        providerPaymentId:
          razorpayPaymentId,
        requirePaidStatus: false,
      }
    );

  if (!claimedPayment) {
    const latestPayment =
      await Payment.findById(
        paymentId
      );

    if (
      latestPayment &&
      (latestPayment.refundStatus ===
        "succeeded" ||
        latestPayment.status ===
          "refunded")
    ) {
      return {
        action: "refund_succeeded",
        refundStatus: "succeeded",
        providerRefundId:
          latestPayment.providerRefundId ||
          null,
        paymentId,
      };
    }

    if (
      latestPayment &&
      latestPayment.refundStatus ===
        "failed"
    ) {
      return {
        action: "refund_failed",
        refundStatus: "failed",
        providerRefundId:
          latestPayment.providerRefundId ||
          null,
        paymentId,
      };
    }

    return {
      action: "reconciliation_required",
      refundStatus: latestPayment
        ? latestPayment.refundStatus
        : "processing",
      providerRefundId:
        latestPayment?.providerRefundId ||
        null,
      paymentId,
      requiresReconciliation: true,
    };
  }

  return submitClaimedRefund(
    claimedPayment,
    {
      extraNotes: {
        bookingId:
          booking && booking._id
            ? booking._id.toString()
            : "",
        bookingReference:
          (booking &&
            booking.bookingReference) ||
          "",
        cancellation:
          "post_verification_rejection",
      },
      receipt:
        booking && booking.bookingReference
          ? `refund_${booking.bookingReference}`
          : `refund_${claimedPayment._id.toString()}`,
    }
  );
}

// --------------------------------------------------
// Refund Reconciliation
// --------------------------------------------------
//
// Refunds can be left in "requested" or
// "processing" when a Razorpay response was never
// confirmed (network failure) or the provider
// accepts the refund asynchronously. This sweep
// re-checks such payments against Razorpay and
// resolves their recorded state.
//
// "Requested" payments with no provider refund are
// claimed-but-never-submitted refunds; the sweep
// submits them (see submitUnsubmittedRefund). For
// every other state the sweep never creates a
// refund and never retries from a terminal
// "failed" state; it only confirms and finalizes
// refunds that already exist on the provider.
// --------------------------------------------------

const REFUND_RECONCILIATION_GRACE_MS =
  3 * 60 * 1000;

const REFUND_UNKNOWN_OUTCOME_MAX_AGE_MS =
  30 * 60 * 1000;

const REFUND_RECONCILIATION_BATCH_SIZE = 50;

function extractRefundList(refundsResponse) {
  if (!refundsResponse) {
    return [];
  }

  if (Array.isArray(refundsResponse)) {
    return refundsResponse;
  }

  if (Array.isArray(refundsResponse.items)) {
    return refundsResponse.items;
  }

  return [];
}

function findMatchingRefund(refundItems, payment) {
  const paymentIdNote =
    payment._id.toString();

  const expectedAmount = payment.refundAmount
    ? Math.round(Number(payment.refundAmount) * 100)
    : null;

  return (
    refundItems.find((refund) => {
      if (!refund || typeof refund !== "object") {
        return false;
      }

      const notesMatch =
        refund.notes &&
        String(refund.notes.paymentId || "") ===
          paymentIdNote;

      if (notesMatch) {
        return true;
      }

      return (
        expectedAmount !== null &&
        refund.amount === expectedAmount
      );
    }) || null
  );
}

async function attemptRefundReconciliation(
  payment,
  client,
  now
) {
  if (payment.providerRefundId) {
    try {
      return await client.refunds.fetch(
        payment.providerRefundId
      );
    } catch (error) {
      console.error(
        "Refund reconciliation could not fetch the recorded refund from Razorpay.",
        {
          paymentId: payment._id.toString(),
          providerRefundId: payment.providerRefundId,
          error: error.message,
        }
      );

      return null;
    }
  }

  try {
    const refundsResponse =
      await client.payments.fetchMultipleRefund(
        payment.providerPaymentId
      );

    return findMatchingRefund(
      extractRefundList(refundsResponse),
      payment
    );
  } catch (error) {
    console.error(
      "Refund reconciliation could not list provider refunds for the payment.",
      {
        paymentId: payment._id.toString(),
        providerPaymentId: payment.providerPaymentId,
        error: error.message,
      }
    );

    return null;
  }
}

async function resolveRefundAsSucceeded(
  payment,
  refund,
  now
) {
  const updatedPayment =
    await Payment.findOneAndUpdate(
      {
        _id: payment._id,
        refundStatus: {
          $in: ["requested", "processing"],
        },
      },
      {
        $set: {
          status: "refunded",
          refundStatus: "succeeded",
          providerRefundId: refund.id,
          refundCompletedAt: now,
          refundedAt: payment.refundedAt || now,
          refundFailureReason: null,
        },
      },
      { new: true }
    );

  if (updatedPayment) {
    console.log(
      "Refund reconciliation completed for payment.",
      {
        paymentId: payment._id.toString(),
        providerRefundId: refund.id,
      }
    );

    return "succeeded";
  }

  return "already_resolved";
}

async function resolveRefundAsFailed(
  payment,
  now,
  reason
) {
  const updatedPayment =
    await Payment.findOneAndUpdate(
      {
        _id: payment._id,
        refundStatus: {
          $in: ["requested", "processing"],
        },
      },
      {
        $set: {
          refundStatus: "failed",
          refundFailedAt: now,
          refundFailureReason: reason,
        },
      },
      { new: true }
    );

  if (updatedPayment) {
    console.error(
      "Refund reconciliation recorded a failure for payment.",
      {
        paymentId: payment._id.toString(),
        reason,
      }
    );

    return "failed";
  }

  return "already_resolved";
}

// --------------------------------------------------
// Sweep Submission of Unsubmitted Refunds
// --------------------------------------------------
//
// A payment can sit at refundStatus "requested" with
// no provider refund when a process crashed between
// claiming the refund and calling Razorpay. After
// the grace window the sweep submits such refunds
// itself. Double-submission is structurally
// prevented: submission only happens when no
// provider refund is recorded and none was found by
// listing the provider's refunds for the payment,
// and Razorpay rejects any refund exceeding the
// remaining refundable balance of the payment.
// --------------------------------------------------

async function submitUnsubmittedRefund(
  payment
) {
  const booking =
    await Booking.findById(
      payment.booking
    )
      .select("_id bookingReference")
      .lean();

  const submission =
    await submitClaimedRefund(
      payment,
      {
        extraNotes: {
          bookingId:
            booking && booking._id
              ? booking._id.toString()
              : "",
          bookingReference:
            (booking &&
              booking.bookingReference) ||
            "",
          cancellation:
            "reconciliation_sweep",
        },
        receipt:
          booking &&
          booking.bookingReference
            ? `refund_${booking.bookingReference}`
            : `refund_${payment._id.toString()}`,
      }
    );

  if (
    submission.action ===
    "refund_succeeded"
  ) {
    return "succeeded";
  }

  if (
    submission.action ===
      "refund_failed" ||
    submission.action ===
      "missing_provider_payment_id" ||
    submission.action ===
      "invalid_amount"
  ) {
    return "failed";
  }

  if (
    submission.action ===
      "pending_refund" ||
    submission.refundStatus ===
      "processing"
  ) {
    return "processing";
  }

  return "unresolved";
}

async function reconcileSingleRefund(
  payment,
  client,
  now
) {
  const refund =
    await attemptRefundReconciliation(
      payment,
      client,
      now
    );

  if (!refund) {
    // ------------------------------------------------
    // Claimed but never submitted: the refund was
    // durably marked "requested" yet no provider
    // refund exists. Finish the submission here so a
    // crash between claim and submission cannot delay
    // the customer's money until the failed-review
    // escalation.
    // ------------------------------------------------

    if (
      payment.refundStatus ===
        "requested" &&
      !payment.providerRefundId &&
      payment.providerPaymentId
    ) {
      console.warn(
        "Refund reconciliation is submitting a claimed refund that was never sent to Razorpay.",
        {
          paymentId: payment._id.toString(),
        }
      );

      return submitUnsubmittedRefund(
        payment
      );
    }

    const requestedAt =
      payment.refundRequestedAt || now;

    const pendingAge = now.getTime() - requestedAt.getTime();

    if (pendingAge >= REFUND_UNKNOWN_OUTCOME_MAX_AGE_MS) {
      await resolveRefundAsFailed(
        payment,
        now,
        "Razorpay has no matching refund for this payment after the reconciliation window; the original refund request was never confirmed. Manual review is required before any retry."
      );

      return "failed";
    }

    console.warn(
      "Refund reconciliation could not confirm the refund outcome yet; leaving the payment in its current state.",
      {
        paymentId: payment._id.toString(),
        refundStatus: payment.refundStatus,
      }
    );

    return "unresolved";
  }

  if (refund.status === "processed") {
    return resolveRefundAsSucceeded(
      payment,
      refund,
      now
    );
  }

  if (refund.status === "failed") {
    return resolveRefundAsFailed(
      payment,
      now,
      "Razorpay reported a terminal refund failure during reconciliation."
    );
  }

  if (refund.status === "pending") {
    await Payment.findOneAndUpdate(
      {
        _id: payment._id,
        refundStatus: {
          $in: ["requested", "processing"],
        },
      },
      {
        $set: {
          refundStatus: "processing",
          providerRefundId: refund.id,
          refundFailureReason: null,
        },
      }
    );

    return "processing";
  }

  await Payment.findOneAndUpdate(
    {
      _id: payment._id,
      refundStatus: {
        $in: ["requested", "processing"],
      },
    },
    {
      $set: {
        refundStatus: "processing",
        providerRefundId: refund.id || payment.providerRefundId || null,
        refundFailureReason:
          "Razorpay returned an unrecognized refund status during reconciliation; provider reconciliation is required before any retry.",
      },
    }
  );

  console.warn(
    "Refund reconciliation received an unrecognized Razorpay refund status.",
    {
      paymentId: payment._id.toString(),
      providerRefundId: payment.providerRefundId,
      refundStatus: refund.status,
    }
  );

  return "unresolved";
}

async function reconcilePendingRefunds(now = new Date()) {
  const cutoff = new Date(
    now.getTime() - REFUND_RECONCILIATION_GRACE_MS
  );

  const pendingPayments = await Payment.find({
    provider: "razorpay",
    refundStatus: { $in: ["requested", "processing"] },
    refundRequestedAt: {
      $ne: null,
      $lte: cutoff,
    },
  })
    .sort({ refundRequestedAt: 1 })
    .limit(REFUND_RECONCILIATION_BATCH_SIZE);

  if (pendingPayments.length === 0) {
    return {
      swept: 0,
      succeeded: 0,
      failed: 0,
      processing: 0,
      unresolved: 0,
    };
  }

  const { getRazorpayClient } =
    require("./razorpayService");

  let client;

  try {
    client = getRazorpayClient();
  } catch (error) {
    console.error(
      "Refund reconciliation skipped: Razorpay credentials are not configured.",
      { error: error.message }
    );

    return {
      swept: 0,
      succeeded: 0,
      failed: 0,
      processing: 0,
      unresolved: 0,
    };
  }

  let succeeded = 0;
  let failed = 0;
  let processing = 0;
  let unresolved = 0;

  for (const payment of pendingPayments) {
    try {
      const outcome =
        await reconcileSingleRefund(
          payment,
          client,
          now
        );

      if (outcome === "succeeded") {
        succeeded += 1;
      } else if (outcome === "failed") {
        failed += 1;
      } else if (outcome === "processing") {
        processing += 1;
      } else {
        unresolved += 1;
      }
    } catch (error) {
      unresolved += 1;

      console.error(
        "Refund reconciliation sweep error for a payment.",
        {
          paymentId: payment._id.toString(),
          error: error.message,
        }
      );
    }
  }

  return {
    swept: pendingPayments.length,
    succeeded,
    failed,
    processing,
    unresolved,
  };
}

async function cancelBookingById(bookingId, userId) {
  if (!mongoose.Types.ObjectId.isValid(bookingId)) {
    const error = new Error("Invalid booking ID.");
    error.statusCode = 400;
    throw error;
  }

  const session = await mongoose.startSession();

  try {
    session.startTransaction();

    const booking = await Booking.findOne({
      _id: bookingId,
      ...(userId ? { user: userId } : {}),
    }).session(session);

    if (!booking) {
      const error = new Error("Booking not found.");
      error.statusCode = 404;
      throw error;
    }

    if (booking.status === "cancelled") {
      const error = new Error("This booking has already been cancelled.");
      error.statusCode = 400;
      throw error;
    }

    if (booking.status === "completed") {
      const error = new Error("A completed booking cannot be cancelled.");
      error.statusCode = 400;
      throw error;
    }

    const departure = await Departure.findById(booking.departure).session(session);

    if (!departure) {
      const error = new Error("The departure associated with this booking could not be found.");
      error.statusCode = 404;
      throw error;
    }

    departure.bookedSeats = Math.max(0, departure.bookedSeats - booking.travelers);

    if (departure.status !== "cancelled" && departure.bookedSeats < departure.capacity) {
      departure.status = "open";
    }

    await departure.save({ session });

    booking.status = "cancelled";
    await booking.save({ session });

    // ------------------------------------------------
    // Claim the refund intent for any paid payment
    // inside the same transaction as the cancellation
    // itself. The "requested" marker therefore commits
    // atomically with the cancelled booking: a crash
    // after this point can no longer leave a paid
    // booking cancelled without a durable refund
    // intent, and the reconciliation sweep treats
    // "requested" refunds as work to finish.
    // ------------------------------------------------

    const paidPayment =
      await Payment.findOne({
        booking: booking._id,
        provider: "razorpay",
        status: "paid",
        refundStatus: "not_requested",
      }).session(session);

    let claimedRefundPayment = null;

    if (paidPayment) {
      claimedRefundPayment =
        await claimPaymentForRefund(
          paidPayment._id,
          {
            refundAmount: Number(
              paidPayment.amount
            ),
            session,
          }
        );
    }

    await session.commitTransaction();

    let updatedBooking;
    try {
      updatedBooking = await Booking.findById(booking._id)
        .populate("tourPackage", "title description imageUrl duration pricePerPerson")
        .populate("departure", "departureDate capacity bookedSeats status");
    } catch (error) {
      console.error(
        "Booking was cancelled, but its response could not be populated.",
        { bookingId: booking._id.toString() }
      );
      updatedBooking = booking;
    }
    if (!updatedBooking) {
      updatedBooking = booking;
    }

    // ------------------------------------------------
    // Submit the refund for the payment claimed inside
    // the transaction. Submission happens after the
    // cancellation has committed, so a Razorpay outage
    // can never roll back the cancellation; the claim
    // recorded in the transaction keeps the intent
    // durable for the reconciliation sweep either way.
    // ------------------------------------------------

    let refundResult;

    if (claimedRefundPayment) {
      try {
        refundResult =
          await submitClaimedRefund(
            claimedRefundPayment,
            {
              extraNotes: {
                bookingId:
                  booking._id.toString(),
                bookingReference:
                  booking.bookingReference ||
                  "",
                cancellation:
                  "booking_cancellation",
              },
              receipt:
                booking.bookingReference
                  ? `refund_${booking.bookingReference}`
                  : `refund_${claimedRefundPayment._id.toString()}`,
            }
          );
      } catch (error) {
        console.error(
          "Refund processing requires reconciliation.",
          {
            bookingId:
              booking._id.toString(),
            paymentId:
              claimedRefundPayment._id.toString(),
            error: error.message,
          }
        );

        refundResult = {
          action: "reconciliation_required",
          refundStatus: "requested",
          providerRefundId: null,
          paymentId:
            claimedRefundPayment._id,
          requiresReconciliation: true,
        };
      }
    } else {
      // No payment was claimed in the transaction
      // (mock payment, already refunded, or a refund
      // claimed by an earlier run). Report the
      // provider-side state without claiming anything
      // new.
      refundResult =
        await triggerRefundForPaidBooking(
          updatedBooking
        );
    }

    Object.defineProperty(updatedBooking, "refund", {
      value: refundResult,
      enumerable: false,
    });

    return updatedBooking;
  } catch (error) {
    if (session.inTransaction()) {
      await session.abortTransaction();
    }
    throw error;
  } finally {
    await session.endSession();
  }
}

module.exports = {
  expirePendingBookings,
  cancelBookingById,
  triggerRefundForPaidBooking,
  reconcilePendingRefunds,
  claimPaymentForRefund,
  submitClaimedRefund,
  refundCapturedPaymentAfterRejectedVerify,
};
