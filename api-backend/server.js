require("dotenv").config();

const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const helmet = require("helmet");
const cookieParser = require("cookie-parser");

const destinationRoutes = require("./routes/destinations");
const settingsRoutes = require("./routes/settings");
const packageRoutes = require("./routes/packages");
const authRoutes = require("./routes/auth");
const customTripRoutes = require("./routes/customTrips");
const customTripBookingRoutes = require("./routes/customTripBooking");
const adminRoutes = require("./routes/admin");
const bookingRoutes = require("./routes/bookings");
const paymentRoutes = require("./routes/payments");

const departureRoutes =
  require("./routes/departures");
const {
  expirePendingBookings,
  reconcilePendingRefunds,
} = require("./services/bookingCancellationService");

const app = express();

// --------------------------------------------------
// Trust Proxy
// --------------------------------------------------
// Behind the hosting reverse proxy the socket
// address is the proxy itself, so express-rate-limit
// would key every client into a single bucket and
// lock out all auth endpoints globally. Trusting
// exactly one hop makes req.ip the real client IP.
// Set TRUST_PROXY to the number of proxy hops if
// the topology differs.
// --------------------------------------------------

const trustProxyHops =
  Number(process.env.TRUST_PROXY);

// 0 is a deliberate setting (direct exposure, no
// proxy: never trust X-Forwarded-For), so only an
// unset or invalid value falls back to 1.

app.set(
  "trust proxy",
  Number.isInteger(trustProxyHops) &&
    trustProxyHops >= 0
    ? trustProxyHops
    : 1
);

// --------------------------------------------------
// Security Middleware
// --------------------------------------------------

app.use(helmet());

// --------------------------------------------------
// CORS
// --------------------------------------------------

app.use(
  cors({
    origin:
      process.env.FRONTEND_URL ||
      "http://localhost:5173",

    credentials: true,
  })
);



// --------------------------------------------------
// General Middleware
// --------------------------------------------------

app.use(express.json());

// Parse HTTP cookies
app.use(cookieParser());

// --------------------------------------------------
// Database
// --------------------------------------------------

const startPendingBookingExpirationMonitor = () => {
  const checkIntervalMs = 60 * 1000;

  const runCleanup = async () => {
    try {
      await expirePendingBookings();
    } catch (error) {
      console.error(
        "Pending booking expiration cleanup failed:",
        error
      );
    }
  };

  runCleanup();
  setInterval(runCleanup, checkIntervalMs);
};

// Only runs when Razorpay credentials are
// configured so local development without
// Razorpay stays quiet.

const startRefundReconciliationMonitor = () => {
  if (
    !process.env.RAZORPAY_KEY_ID ||
    !process.env.RAZORPAY_KEY_SECRET
  ) {
    return;
  }

  const firstRunDelayMs = 30 * 1000;
  const checkIntervalMs = 5 * 60 * 1000;

  const runReconciliation = async () => {
    try {
      await reconcilePendingRefunds();
    } catch (error) {
      console.error(
        "Refund reconciliation sweep failed:",
        error
      );
    }
  };

  setTimeout(runReconciliation, firstRunDelayMs);
  setInterval(
    runReconciliation,
    checkIntervalMs
  );
};

mongoose
  .connect(process.env.MONGO_URI)
  .then(() => {
    console.log("MongoDB Connected");
    startPendingBookingExpirationMonitor();
    startRefundReconciliationMonitor();
  })
  .catch((error) => {
    console.error(
      "MongoDB connection failed:",
      error
    );
  });

// --------------------------------------------------
// Health Check
// --------------------------------------------------

app.get("/", (req, res) => {
  res.json({
    message: "DeepTravel API is running",
  });
});

app.get("/api/test", (req, res) => {
  res.json({
    message:
      "Hello from DeepTravel API! 🚀",
  });
});

// --------------------------------------------------
// Authentication Routes
// --------------------------------------------------

app.use(
  "/api/auth",
  authRoutes
);

// --------------------------------------------------
// Destination Routes
// --------------------------------------------------

app.use(
  "/api/destinations",
  destinationRoutes
);

// --------------------------------------------------
// Site Settings Routes
// --------------------------------------------------

app.use(
  "/api/settings",
  settingsRoutes
);

// --------------------------------------------------
// Tour Package Routes
// --------------------------------------------------

app.use(
  "/api/packages",
  packageRoutes
);

// --------------------------------------------------
// Departure Routes
// --------------------------------------------------

app.use(
  "/api/departures",
  departureRoutes
);

// --------------------------------------------------
// Custom Trip Routes
// --------------------------------------------------

app.use(
  "/api/custom-trips",
  customTripRoutes
);

// --------------------------------------------------
// Custom Trip Booking Routes
// --------------------------------------------------

app.use(
  "/api/custom-trips",
  customTripBookingRoutes
);

// --------------------------------------------------
// Admin Routes
// --------------------------------------------------

app.use(
  "/api/admin",
  adminRoutes
);

// --------------------------------------------------
// Booking Routes
// --------------------------------------------------

app.use(
  "/api/bookings",
  bookingRoutes
);

// --------------------------------------------------
// Payment Routes
// --------------------------------------------------

app.use(
  "/api/payments",
  paymentRoutes
);

// --------------------------------------------------
// 404 Handler
// --------------------------------------------------

app.use((req, res) => {
  res.status(404).json({
    message:
      "API endpoint not found.",
  });
});

// --------------------------------------------------
// Global Error Handler
// --------------------------------------------------

app.use(
  (error, req, res, next) => {
    console.error(
      "Unhandled server error:",
      error
    );

    res.status(500).json({
      message:
        "Something went wrong on the server.",
    });
  }
);

// --------------------------------------------------
// Start Server
// --------------------------------------------------

const PORT =
  process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(
    `DeepTravel API running on port ${PORT}`
  );

  console.log(
    `Frontend origin: ${
      process.env.FRONTEND_URL ||
      "http://localhost:5173"
    }`
  );
});
