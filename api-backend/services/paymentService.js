const crypto = require("crypto");
const mongoose = require("mongoose");

const Payment = require("../models/Payment");
const Booking = require("../models/Booking");

const {
  createRazorpayOrder,
  fetchRazorpayOrder,
  fetchRazorpayPayment,
} = require("./razorpayService");

const {
  refundCapturedPaymentAfterRejectedVerify,
} = require("./bookingCancellationService");

// --------------------------------------------------
// Create Razorpay Payment Order
// --------------------------------------------------

const createPaymentOrder = async ({
  bookingId,
  userId,
}) => {
  // --------------------------------------------------
  // Find Booking
  // --------------------------------------------------

  const booking =
    await Booking.findOne({
      _id: bookingId,
      user: userId,
    });

  if (!booking) {
    const error = new Error(
      "Booking not found."
    );

    error.statusCode = 404;

    throw error;
  }

  // --------------------------------------------------
  // Validate Booking Status
  // --------------------------------------------------

  if (
    booking.status ===
    "cancelled"
  ) {
    const error = new Error(
      "A cancelled booking cannot be paid for."
    );

    error.statusCode = 400;

    throw error;
  }

  if (
    booking.status ===
    "completed"
  ) {
    const error = new Error(
      "A completed booking does not require payment."
    );

    error.statusCode = 400;

    throw error;
  }

  if (
    booking.status ===
    "confirmed"
  ) {
    const error = new Error(
      "This booking has already been confirmed."
    );

    error.statusCode = 400;

    throw error;
  }

  if (
    booking.status !==
    "pending"
  ) {
    const error = new Error(
      "This booking is not currently pending payment."
    );

    error.statusCode = 400;

    throw error;
  }

  if (
    booking.expiresAt !== null &&
    booking.expiresAt <= new Date()
  ) {
    const error = new Error(
      "This booking payment window has expired."
    );

    error.statusCode = 400;

    throw error;
  }

  // --------------------------------------------------
  // Validate Booking Amount
  // --------------------------------------------------

  const amount =
    booking.totalPrice;

  if (
    typeof amount !== "number" ||
    !Number.isFinite(amount) ||
    amount <= 0
  ) {
    const error = new Error(
      "Booking does not contain a valid payment amount."
    );

    error.statusCode = 400;

    throw error;
  }

  // --------------------------------------------------
  // Prevent Duplicate Paid Payment
  // --------------------------------------------------

  const existingPaidPayment =
    await Payment.findOne({
      booking: booking._id,
      status: "paid",
    });

  if (existingPaidPayment) {
    const error = new Error(
      "This booking has already been paid for."
    );

    error.statusCode = 409;

    throw error;
  }

  // --------------------------------------------------
  // Reuse Existing Pending Razorpay Payment
  // --------------------------------------------------

  const existingPendingPayment =
    await Payment.findOne({
      booking: booking._id,
      status: "pending",
      provider: "razorpay",
    });

  if (
    existingPendingPayment
  ) {
    let razorpayOrder =
      null;

    if (
      existingPendingPayment.providerOrderId
    ) {
      try {
        razorpayOrder =
          await fetchRazorpayOrder(
            existingPendingPayment.providerOrderId
          );
      } catch (error) {
        console.error(
          "Unable to fetch existing Razorpay order:",
          error.message
        );
      }
    }

    return {
      booking,
      payment:
        existingPendingPayment,
      razorpayOrder,
      reused: true,
    };
  }

  // --------------------------------------------------
  // Create Razorpay Order
  // --------------------------------------------------

  const receipt =
    booking.bookingReference
      ? `booking_${booking.bookingReference}`
      : `booking_${booking._id.toString()}`;

  const razorpayOrder =
    await createRazorpayOrder({
      amount,
      currency: "INR",
      receipt,

      notes: {
        bookingId:
          booking._id.toString(),

        bookingReference:
          booking.bookingReference ||
          "",

        userId:
          userId.toString(),
      },
    });

  // --------------------------------------------------
  // Create Internal Payment Record
  // --------------------------------------------------
  //
  // The partial unique index on Payment (one pending
  // payment per booking) makes the database the final
  // arbiter of this race. If a concurrent request
  // inserted the pending payment between the reuse
  // check above and this insert, this write fails
  // with E11000 and this request converges on
  // reusing the surviving payment instead of minting
  // a second payable Razorpay order.
  // --------------------------------------------------

  let payment;

  try {
    payment =
      await Payment.create({
        booking:
          booking._id,

        user: userId,

        amount,

        currency: "INR",

        status: "pending",

        provider:
          "razorpay",

        providerOrderId:
          razorpayOrder.id,
      });
  } catch (error) {
    if (
      error?.code === 11000 &&
      error?.keyPattern?.booking
    ) {
      const survivingPayment =
        await Payment.findOne({
          booking: booking._id,

          status: "pending",

          provider: "razorpay",
        });

      if (survivingPayment) {
        let survivingOrder =
          null;

        if (
          survivingPayment.providerOrderId
        ) {
          try {
            survivingOrder =
              await fetchRazorpayOrder(
                survivingPayment.providerOrderId
              );
          } catch (fetchError) {
            console.error(
              "Unable to fetch surviving Razorpay order:",
              fetchError.message
            );
          }
        }

        return {
          booking,
          payment:
            survivingPayment,
          razorpayOrder:
            survivingOrder,
          reused: true,
        };
      }
    }

    throw error;
  }

  // --------------------------------------------------
  // Return Payment Information
  // --------------------------------------------------

  return {
    booking,
    payment,
    razorpayOrder,
    reused: false,
  };
};

// --------------------------------------------------
// Verify Razorpay Payment Signature
// --------------------------------------------------

const verifyRazorpayPayment = ({
  orderId,
  paymentId,
  signature,
}) => {
  // --------------------------------------------------
  // Validate Input
  // --------------------------------------------------

  if (
    !orderId ||
    !paymentId ||
    !signature
  ) {
    const error = new Error(
      "Razorpay payment verification data is incomplete."
    );

    error.statusCode = 400;

    throw error;
  }

  // --------------------------------------------------
  // Razorpay Secret
  // --------------------------------------------------

  const secret =
    process.env.RAZORPAY_KEY_SECRET;

  if (!secret) {
    const error = new Error(
      "Razorpay secret is missing from environment variables."
    );

    error.statusCode = 500;

    throw error;
  }

  // --------------------------------------------------
  // Generate Expected Signature
  // --------------------------------------------------

  const generatedSignature =
    crypto
      .createHmac(
        "sha256",
        secret
      )
      .update(
        `${orderId}|${paymentId}`
      )
      .digest("hex");

  // --------------------------------------------------
  // Compare Signatures Safely
  // --------------------------------------------------

  const signaturesMatch =
    generatedSignature.length ===
      signature.length &&
    crypto.timingSafeEqual(
      Buffer.from(
        generatedSignature,
        "utf8"
      ),
      Buffer.from(
        signature,
        "utf8"
      )
    );

  if (!signaturesMatch) {
    const error = new Error(
      "Invalid Razorpay payment signature."
    );

    error.statusCode = 400;

    throw error;
  }

  return true;
};

// --------------------------------------------------
// Rejected-After-Capture Resolution
// --------------------------------------------------
//
// Every marked rejection inside the confirmation
// transaction happens after provider-verified proof
// of capture (valid signature plus an order and
// payment fetched from Razorpay with matching
// amount, currency and captured status), so the
// money must end up either attached to a live
// booking or refunded — never stranded. Resolves
// the fresh post-abort state:
//
// - payment already paid: a concurrent verification
//   won; respond idempotently without refunding.
// - booking confirmed (e.g. operator override):
//   atomically attach the captured payment to it.
// - anything else (expired window, cancelled or
//   missing booking): automatically refund the
//   captured amount.
// --------------------------------------------------

function captureRejectedError(
  message,
  statusCode
) {
  const error =
    new Error(message);

  error.statusCode = statusCode;
  error.rejectedAfterCapture = true;

  return error;
}

async function resolveRejectedCapturedPayment({
  paymentId,
  userId,
  razorpayPaymentId,
  razorpaySignature,
}) {
  const payment =
    await Payment.findOne({
      _id: paymentId,
      user: userId,
      provider: "razorpay",
    });

  if (!payment) {
    return captureRejectedError(
      "Payment not found.",
      404
    );
  }

  if (
    payment.status ===
    "paid"
  ) {
    return captureRejectedError(
      "This payment has already been completed.",
      409
    );
  }

  const booking =
    await Booking.findOne({
      _id: payment.booking,
      user: userId,
    });

  if (
    booking &&
    booking.status ===
      "confirmed"
  ) {
    const attachedPayment =
      await Payment.findOneAndUpdate(
        {
          _id: payment._id,
          user: userId,
          provider: "razorpay",
          status: "pending",
          $or: [
            { refundStatus: "not_requested" },
            { refundStatus: { $exists: false } },
          ],
        },
        {
          $set: {
            status: "paid",
            providerPaymentId:
              razorpayPaymentId,
            providerSignature:
              razorpaySignature,
            paidAt: new Date(),
          },
        },
        { new: true }
      );

    return captureRejectedError(
      attachedPayment
        ? "The booking was already confirmed; the captured payment has been recorded against it."
        : "The booking was already confirmed; the captured payment is being handled by an existing refund process.",
      409
    );
  }

  let refund = null;

  try {
    refund =
      await refundCapturedPaymentAfterRejectedVerify(
        {
          paymentId: payment._id,
          razorpayPaymentId,
          amount: payment.amount,
          booking,
        }
      );
  } catch (error) {
    console.error(
      "Automatic refund of a rejected captured payment failed:",
      error
    );
  }

  const rejection =
    captureRejectedError(
      refund
        ? "This booking could no longer be confirmed when the payment was verified; the captured amount is being refunded automatically."
        : "This booking could no longer be confirmed when the payment was verified; the captured payment requires a refund review.",
      409
    );

  if (refund) {
    rejection.refund = refund;
  }

  return rejection;
}

// --------------------------------------------------
// Confirm Razorpay Payment
// --------------------------------------------------

const confirmRazorpayPayment =
  async ({
    userId,
    paymentId,
    razorpayOrderId,
    razorpayPaymentId,
    razorpaySignature,
  }) => {
    // --------------------------------------------------
    // Validate Required Input
    // --------------------------------------------------

    if (!paymentId) {
      const error = new Error(
        "Payment ID is required."
      );

      error.statusCode = 400;

      throw error;
    }

    if (!razorpayOrderId) {
      const error = new Error(
        "Razorpay order ID is required."
      );

      error.statusCode = 400;

      throw error;
    }

    if (!razorpayPaymentId) {
      const error = new Error(
        "Razorpay payment ID is required."
      );

      error.statusCode = 400;

      throw error;
    }

    if (!razorpaySignature) {
      const error = new Error(
        "Razorpay payment signature is required."
      );

      error.statusCode = 400;

      throw error;
    }

    // --------------------------------------------------
    // Find Internal Payment
    // --------------------------------------------------

    const payment =
      await Payment.findOne({
        _id: paymentId,

        user: userId,

        provider:
          "razorpay",
      });

    if (!payment) {
      const error = new Error(
        "Payment not found."
      );

      error.statusCode = 404;

      throw error;
    }

    // --------------------------------------------------
    // Verify Internal Payment Status
    // --------------------------------------------------

    if (
      payment.status ===
      "paid"
    ) {
      const error = new Error(
        "This payment has already been completed."
      );

      error.statusCode = 409;

      throw error;
    }

    if (
      payment.status ===
      "refunded"
    ) {
      const error = new Error(
        "A refunded payment cannot be completed again."
      );

      error.statusCode = 400;

      throw error;
    }

    // --------------------------------------------------
    // Verify Razorpay Order ID
    // --------------------------------------------------

    if (
      payment.providerOrderId !==
      razorpayOrderId
    ) {
      const error = new Error(
        "Razorpay order does not match the payment."
      );

      error.statusCode = 400;

      throw error;
    }

    // --------------------------------------------------
    // Verify Razorpay Signature
    // --------------------------------------------------

    verifyRazorpayPayment({
      orderId:
        razorpayOrderId,

      paymentId:
        razorpayPaymentId,

      signature:
        razorpaySignature,
    });

    // --------------------------------------------------
    // Fetch Razorpay Order
    // --------------------------------------------------

    const razorpayOrder =
      await fetchRazorpayOrder(
        razorpayOrderId
      );

    // --------------------------------------------------
    // Verify Order Amount
    // --------------------------------------------------

    const expectedAmount =
      Math.round(
        payment.amount * 100
      );

    if (
      razorpayOrder.amount !==
      expectedAmount
    ) {
      const error = new Error(
        "Razorpay order amount does not match the payment amount."
      );

      error.statusCode = 400;

      throw error;
    }

    // --------------------------------------------------
    // Verify Order Currency
    // --------------------------------------------------

    if (
      razorpayOrder.currency !==
      payment.currency
    ) {
      const error = new Error(
        "Razorpay order currency does not match the payment currency."
      );

      error.statusCode = 400;

      throw error;
    }

    // --------------------------------------------------
    // Verify Razorpay Order Status
    // --------------------------------------------------

    if (
      razorpayOrder.status !==
        "created" &&
      razorpayOrder.status !==
        "attempted" &&
      razorpayOrder.status !==
        "paid"
    ) {
      const error = new Error(
        "Razorpay order is not in a valid payment state."
      );

      error.statusCode = 400;

      throw error;
    }

    // --------------------------------------------------
    // Fetch Actual Razorpay Payment
    // --------------------------------------------------

    const razorpayPayment =
      await fetchRazorpayPayment(
        razorpayPaymentId
      );

    // --------------------------------------------------
    // Verify Payment Belongs To Order
    // --------------------------------------------------

    if (
      razorpayPayment.order_id !==
      razorpayOrderId
    ) {
      const error = new Error(
        "Razorpay payment does not belong to the specified order."
      );

      error.statusCode = 400;

      throw error;
    }

    // --------------------------------------------------
    // Verify Payment Amount
    // --------------------------------------------------

    if (
      razorpayPayment.amount !==
      expectedAmount
    ) {
      const error = new Error(
        "Razorpay payment amount does not match the payment amount."
      );

      error.statusCode = 400;

      throw error;
    }

    // --------------------------------------------------
    // Verify Payment Currency
    // --------------------------------------------------

    if (
      razorpayPayment.currency !==
      payment.currency
    ) {
      const error = new Error(
        "Razorpay payment currency does not match the payment currency."
      );

      error.statusCode = 400;

      throw error;
    }

    // --------------------------------------------------
    // Require Captured Payment
    // --------------------------------------------------

    if (
      razorpayPayment.status !==
      "captured"
    ) {
      const error = new Error(
        `Razorpay payment is not captured. Current status: ${razorpayPayment.status}.`
      );

      error.statusCode = 400;

      throw error;
    }

    // --------------------------------------------------
    // Final database-state validation and booking confirmation
    // must happen inside a short transaction to guard against
    // concurrent expiration cleanup.
    // --------------------------------------------------

    const session =
      await mongoose.startSession();

    try {
      session.startTransaction();

      const latestPayment =
        await Payment.findOne({
          _id: paymentId,
          user: userId,
          provider: "razorpay",
        }).session(session);

      if (!latestPayment) {
        const error = new Error(
          "Payment not found."
        );

        error.statusCode = 404;

        throw error;
      }

      if (
        latestPayment.status !==
        "pending"
      ) {
        throw captureRejectedError(
          "This payment is no longer pending.",
          409
        );
      }

      const latestBooking =
        await Booking.findOne({
          _id: latestPayment.booking,
          user: userId,
        }).session(session);

      if (!latestBooking) {
        throw captureRejectedError(
          "Booking associated with this payment was not found.",
          404
        );
      }

      if (
        latestBooking.status !==
        "pending"
      ) {
        throw captureRejectedError(
          "Payment cannot be completed for a booking that is no longer pending.",
          400
        );
      }

      if (
        latestBooking.expiresAt !==
          null &&
        latestBooking.expiresAt <=
          new Date()
      ) {
        throw captureRejectedError(
          "This booking payment window has expired.",
          400
        );
      }

      if (
        latestPayment.amount !==
        latestBooking.totalPrice
      ) {
        throw captureRejectedError(
          "Payment amount does not match the booking total.",
          409
        );
      }

      latestPayment.status =
        "paid";

      latestPayment.providerPaymentId =
        razorpayPaymentId;

      latestPayment.providerSignature =
        razorpaySignature;

      latestPayment.paidAt =
        new Date();

      await latestPayment.save({
        session,
      });

      latestBooking.status =
        "confirmed";

      await latestBooking.save({
        session,
      });

      await session.commitTransaction();

      const updatedPayment =
        await Payment.findById(
          latestPayment._id
        )
          .populate(
            "booking",
            "bookingReference tourPackage departure travelers pricePerPersonAtBooking totalPrice status createdAt"
          )
          .populate(
            "user",
            "name email"
          );

      const updatedBooking =
        await Booking.findById(
          latestBooking._id
        )
          .populate(
            "tourPackage",
            "title description imageUrl duration pricePerPerson"
          )
          .populate(
            "departure",
            "departureDate capacity bookedSeats status"
          );

      return {
        payment:
          updatedPayment,

        booking:
          updatedBooking,
      };
    } catch (error) {
      if (session.inTransaction()) {
        await session.abortTransaction();
      }

      // ------------------------------------------------
      // Razorpay had already captured this payment by
      // the time the transaction rejected it. Route
      // the captured money to its booking or back to
      // the customer instead of stranding it.
      // ------------------------------------------------

      if (
        error &&
        error.rejectedAfterCapture
      ) {
        throw await resolveRejectedCapturedPayment(
          {
            paymentId,
            userId,
            razorpayPaymentId,
            razorpaySignature,
          }
        );
      }

      throw error;
    } finally {
      await session.endSession();
    }
  };

// --------------------------------------------------
// Exports
// --------------------------------------------------

module.exports = {
  createPaymentOrder,
  verifyRazorpayPayment,
  confirmRazorpayPayment,
};