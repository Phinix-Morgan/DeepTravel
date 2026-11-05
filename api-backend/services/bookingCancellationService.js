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

  const claimedPayment = await Payment.findOneAndUpdate(
    {
      _id: payment._id,
      status: "paid",
      provider: "razorpay",
      $or: [
        { refundStatus: "not_requested" },
        { refundStatus: { $exists: false } },
      ],
    },
    {
      $set: {
        refundStatus: "requested",
        refundRequestedAt: new Date(),
        refundAmount,
        refundCompletedAt: null,
        refundFailedAt: null,
        refundFailureReason:
          "Refund submission status is unknown until Razorpay responds; reconcile before retrying if this state remains.",
        providerRefundId: null,
      },
    },
    { new: true }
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

  try {
    const refund = await createRazorpayRefund({
      paymentId: claimedPayment.providerPaymentId,
      amount: Math.round(refundAmount * 100),
      notes: {
        bookingId: booking._id.toString(),
        bookingReference: booking.bookingReference || "",
        paymentId: claimedPayment._id.toString(),
        cancellation: "booking_cancellation",
      },
      receipt: booking.bookingReference
        ? `refund_${booking.bookingReference}`
        : `refund_${claimedPayment._id.toString()}`,
    });

    const finalPayment = await Payment.findById(claimedPayment._id);

    if (!finalPayment) {
      return {
        action: "reconciliation_required",
        refundStatus: "requested",
        providerRefundId: refund && refund.id ? refund.id : null,
        paymentId: claimedPayment._id,
        requiresReconciliation: true,
      };
    }

    const responseMatchesRequest =
      refund &&
      typeof refund.id === "string" &&
      refund.id.length > 0 &&
      refund.payment_id === claimedPayment.providerPaymentId &&
      refund.amount === Math.round(refundAmount * 100) &&
      refund.currency === (claimedPayment.currency || "INR");

    if (!responseMatchesRequest) {
      finalPayment.refundStatus = "processing";
      finalPayment.providerRefundId = refund && refund.id ? refund.id : null;
      finalPayment.refundFailureReason =
        "Razorpay response could not be verified; provider reconciliation is required before any retry.";
      await finalPayment.save();

      return {
        action: "reconciliation_required",
        refundStatus: "processing",
        providerRefundId: finalPayment.providerRefundId,
        paymentId: finalPayment._id,
        requiresReconciliation: true,
      };
    }

    if (refund && refund.status === "pending") {
      finalPayment.refundStatus = "processing";
      finalPayment.providerRefundId = refund.id;
      finalPayment.refundRequestedAt = finalPayment.refundRequestedAt || new Date();
      finalPayment.refundFailureReason = null;
      await finalPayment.save();

      return {
        action: "pending_refund",
        refundStatus: "processing",
        providerRefundId: refund.id || null,
        paymentId: finalPayment._id,
      };
    }

    if (refund && refund.status === "processed") {
      finalPayment.status = "refunded";
      finalPayment.refundStatus = "succeeded";
      finalPayment.providerRefundId = refund.id;
      finalPayment.refundCompletedAt = new Date();
      finalPayment.refundedAt = finalPayment.refundedAt || new Date();
      finalPayment.refundFailureReason = null;
      await finalPayment.save();

      return {
        action: "refund_succeeded",
        refundStatus: "succeeded",
        providerRefundId: refund.id || null,
        paymentId: finalPayment._id,
      };
    }

    if (refund && refund.status === "failed") {
      finalPayment.refundStatus = "failed";
      finalPayment.refundFailedAt = new Date();
      finalPayment.refundFailureReason = "Razorpay reported a terminal refund failure.";
      finalPayment.providerRefundId = refund.id;
      await finalPayment.save();

      return {
        action: "refund_failed",
        refundStatus: "failed",
        providerRefundId: finalPayment.providerRefundId,
        paymentId: finalPayment._id,
      };
    }

    finalPayment.refundStatus = "processing";
    finalPayment.refundFailureReason =
      "Razorpay returned an unrecognized refund status; provider reconciliation is required before any retry.";
    await finalPayment.save();

    return {
      action: "reconciliation_required",
      refundStatus: "processing",
      providerRefundId: finalPayment.providerRefundId || null,
      paymentId: finalPayment._id,
      requiresReconciliation: true,
    };
  } catch {
    console.error(
      "Razorpay refund outcome requires reconciliation.",
      { paymentId: claimedPayment._id.toString() }
    );

    return {
      action: "reconciliation_required",
      refundStatus: "requested",
      providerRefundId: null,
      paymentId: claimedPayment._id,
      requiresReconciliation: true,
    };
  }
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
// The sweep never creates refunds and never
// retries from a terminal "failed" state; it only
// confirms and finalizes refunds that already
// exist on the provider.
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

    const refundResult = await triggerRefundForPaidBooking(updatedBooking);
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
};
