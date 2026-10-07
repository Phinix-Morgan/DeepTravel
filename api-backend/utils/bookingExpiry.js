const DEFAULT_BOOKING_PAYMENT_TIMEOUT_MINUTES = 15;

const getBookingPaymentTimeoutMinutes = () => {
  const rawValue = Number.parseInt(
    process.env.BOOKING_PAYMENT_TIMEOUT_MINUTES,
    10
  );

  if (
    !Number.isFinite(rawValue) ||
    rawValue <= 0
  ) {
    return DEFAULT_BOOKING_PAYMENT_TIMEOUT_MINUTES;
  }

  return rawValue;
};

const getBookingExpiryDate = () => {
  const timeoutMs =
    getBookingPaymentTimeoutMinutes() * 60 * 1000;

  return new Date(Date.now() + timeoutMs);
};

module.exports = {
  getBookingPaymentTimeoutMinutes,
  getBookingExpiryDate,
};
