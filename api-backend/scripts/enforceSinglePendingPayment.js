require("dotenv").config();

const mongoose = require("mongoose");

const Payment = require("../models/Payment");

// --------------------------------------------------
// One-Time Migration: Single Pending Payment
// --------------------------------------------------
//
// Prepares an existing Payment collection for the
// partial unique index (one "pending" payment per
// booking) added to models/Payment.js.
//
// For every booking with more than one pending
// payment, the newest pending payment is kept and
// all older ones are marked as "failed" with an
// explanatory failureReason, so the unique index
// can build cleanly.
//
// Dry-run by default: pass --apply to actually
// write. Always run against the environment you
// intend and inspect the dry-run output first.
// --------------------------------------------------

const MONGO_URI = process.env.MONGO_URI;

const shouldApply =
  process.argv.includes("--apply");

const CLEANUP_REASON =
  "Duplicate pending payment cleanup: superseded by a newer pending payment for this booking while enforcing the single-pending-payment rule.";

async function run() {
  if (!MONGO_URI) {
    console.error(
      "MONGO_URI is not set. Aborting."
    );

    process.exitCode = 1;

    return;
  }

  if (shouldApply && process.env.NODE_ENV === "production" && !process.argv.includes("--allow-production")) {
    console.error(
      "Refusing to run --apply against NODE_ENV=production without --allow-production."
    );

    process.exitCode = 1;

    return;
  }

  await mongoose.connect(MONGO_URI);

  console.log("MongoDB Connected");

  // --------------------------------------------------
  // Group pending payments by booking
  // --------------------------------------------------

  const pendingPayments =
    await Payment.find({
      status: "pending",
    })
      .select("_id booking createdAt providerOrderId")
      .sort({ createdAt: 1 })
      .lean();

  const pendingByBooking = new Map();

  for (const payment of pendingPayments) {
    const key = payment.booking.toString();

    if (!pendingByBooking.has(key)) {
      pendingByBooking.set(key, []);
    }

    pendingByBooking.get(key).push(payment);
  }

  // --------------------------------------------------
  // Report and (optionally) fix duplicates
  // --------------------------------------------------

  let duplicateBookings = 0;
  let paymentsMarkedFailed = 0;

  for (const [
    bookingId,
    payments,
  ] of pendingByBooking) {
    if (payments.length <= 1) {
      continue;
    }

    duplicateBookings += 1;

    // Payments were sorted ascending by createdAt,
    // so the last entry is the newest and survives.

    const survivors = payments.slice(0, -1);

    console.log(
      `Booking ${bookingId}: ${payments.length} pending payments; keeping ${payments[survivors.length]._id.toString()} (newest).`
    );

    for (const duplicate of survivors) {
      console.log(
        `  → duplicate ${duplicate._id.toString()} (created ${duplicate.createdAt.toISOString()}) will be marked failed.`
      );
    }

    if (!shouldApply) {
      continue;
    }

    const result = await Payment.updateMany(
      {
        _id: {
          $in: survivors.map(
            (payment) => payment._id
          ),
        },
        status: "pending",
      },
      {
        $set: {
          status: "failed",
          failureReason: CLEANUP_REASON,
        },
      }
    );

    paymentsMarkedFailed +=
      result.modifiedCount || 0;
  }

  console.log(
    `\nPending payment groups: ${pendingByBooking.size}; bookings with duplicates: ${duplicateBookings}.`
  );

  if (shouldApply) {
    console.log(
      `Applied: ${paymentsMarkedFailed} duplicate pending payments marked failed.`
    );
  } else {
    console.log(
      "Dry run: no changes written. Re-run with --apply to fix the duplicates reported above."
    );
  }
}

run()
  .catch((error) => {
    console.error(
      "Migration failed:",
      error
    );

    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();

      console.log(
        "MongoDB Disconnected"
      );
    }
  });
