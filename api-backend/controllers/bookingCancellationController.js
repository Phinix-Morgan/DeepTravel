const { cancelBookingById } = require("../services/bookingCancellationService");

// --------------------------------------------------
// Cancel Booking
// --------------------------------------------------

const cancelBooking = async (req, res) => {
  try {
    const userId = req.user.userId;
    const { id } = req.params;
    const updatedBooking = await cancelBookingById(id, userId);
    const refund = updatedBooking.refund || {
      action: "not_required",
      refundStatus: "not_requested",
    };
    const refundStatus = refund.requiresReconciliation
      ? "reconciliation_required"
      : refund.refundStatus === "processing" || refund.refundStatus === "requested"
        ? "processing"
        : refund.refundStatus;
    const message = refundStatus === "succeeded"
      ? "Booking cancelled and refund completed successfully."
      : refundStatus === "processing"
        ? "Booking cancelled successfully; the refund is processing."
        : refundStatus === "reconciliation_required"
          ? "Booking cancelled successfully; the refund requires provider reconciliation."
          : refundStatus === "failed"
            ? "Booking cancelled successfully, but the refund failed."
            : "Booking cancelled successfully. No Razorpay refund was required.";

    return res.status(200).json({
      message,
      cancellation: {
        status: "cancelled",
      },
      booking: updatedBooking,
      refund,
    });
  } catch (error) {

    console.error(
      "Cancel booking error:",
      error
    );

    return res.status(error.statusCode || 500).json({
      message:
        error.statusCode
          ? error.message
          : "Something went wrong while cancelling the booking.",
    });
  }
};

// --------------------------------------------------
// Exports
// --------------------------------------------------

module.exports = {
  cancelBooking,
};
