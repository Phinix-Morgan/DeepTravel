const rateLimit = require("express-rate-limit");

const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,

  limit: 20,

  standardHeaders: "draft-8",
  legacyHeaders: false,

  message: {
    message:
      "Too many authentication requests. Please try again later.",
  },
});

// --------------------------------------------------
// Refresh limiter
// --------------------------------------------------
// Token refresh happens a few times per user per
// window, but many users behind one office NAT
// share a single IP, so the stricter public cap
// would lock out legitimate offices. A higher cap
// still throttles abuse of this DB-write endpoint.
// --------------------------------------------------

const refreshRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,

  limit: 100,

  standardHeaders: "draft-8",
  legacyHeaders: false,

  message: {
    message:
      "Too many session refresh attempts. Please try again later.",
  },
});

module.exports = {
  authRateLimiter,
  refreshRateLimiter,
};