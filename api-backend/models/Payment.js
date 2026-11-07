const mongoose = require("mongoose");

const paymentSchema = new mongoose.Schema(
  {
    // --------------------------------------------------
    // Booking
    // --------------------------------------------------

    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Booking",
      required: true,
      index: true,
    },

    // --------------------------------------------------
    // User
    // --------------------------------------------------

    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    // --------------------------------------------------
    // Amount
    // --------------------------------------------------

    amount: {
      type: Number,
      required: true,
      min: 0,
    },

    currency: {
      type: String,
      default: "INR",
      uppercase: true,
      trim: true,
    },

    // --------------------------------------------------
    // Payment Status
    // --------------------------------------------------

    status: {
      type: String,
      enum: [
        "pending",
        "paid",
        "failed",
        "refunded",
      ],
      default: "pending",
      index: true,
    },

    // --------------------------------------------------
    // Refund Status
    // --------------------------------------------------
    // Tracks the lifecycle of a payment refund separately from
    // the captured payment status so that a booking can be
    // cancelled while a refund is still processing.
    // --------------------------------------------------

    refundStatus: {
      type: String,
      enum: [
        "not_requested",
        "requested",
        "processing",
        "succeeded",
        "failed",
      ],
      default: "not_requested",
      index: true,
    },

    // --------------------------------------------------
    // Payment Provider
    // --------------------------------------------------

    provider: {
      type: String,
      enum: [
        "razorpay",
        "stripe",
        "mock",
      ],
      default: "mock",
    },

    // --------------------------------------------------
    // Provider References
    // --------------------------------------------------

    providerOrderId: {
      type: String,
      trim: true,
      default: null,
    },

    providerPaymentId: {
      type: String,
      trim: true,
      default: null,
    },

    providerSignature: {
      type: String,
      trim: true,
      default: null,
    },

    // --------------------------------------------------
    // Failure Information
    // --------------------------------------------------

    failureReason: {
      type: String,
      trim: true,
      default: null,
    },

    // --------------------------------------------------
    // Payment Timestamps
    // --------------------------------------------------

    paidAt: {
      type: Date,
      default: null,
    },

    refundedAt: {
      type: Date,
      default: null,
    },

    refundRequestedAt: {
      type: Date,
      default: null,
    },

    refundCompletedAt: {
      type: Date,
      default: null,
    },

    refundFailedAt: {
      type: Date,
      default: null,
    },

    refundAmount: {
      type: Number,
      min: 0,
      default: null,
    },

    providerRefundId: {
      type: String,
      trim: true,
      default: null,
    },

    refundFailureReason: {
      type: String,
      trim: true,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// --------------------------------------------------
// Prevent Multiple Active Payments for Same Booking
// --------------------------------------------------
//
// At most one "pending" payment may exist per
// booking. The partial filter keeps the uniqueness
// scoped to pending payments, so historical
// paid/failed/refunded records do not conflict and
// a new payment can be created after a previous
// one leaves the pending state.
// --------------------------------------------------

paymentSchema.index(
  {
    booking: 1,
  },
  {
    // Explicit name: without one, Mongoose sees two unnamed
    // indexes on {"booking":1} (this one and the field-level
    // index: true) and warns about a duplicate schema index.
    name: "unique_pending_payment_per_booking",
    unique: true,
    partialFilterExpression: {
      status: "pending",
    },
  }
);

module.exports = mongoose.model(
  "Payment",
  paymentSchema
);