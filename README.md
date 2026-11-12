# DeepTravel

DeepTravel (user-facing brand: **Hubsafari**) is a full-stack travel booking platform. Customers browse destinations and tour packages, book seats on scheduled departures, pay through Razorpay, and manage their bookings through a responsive web app. Operators manage the entire catalog, departure schedule, bookings, payments and custom trip requests from an admin panel. The previous version of this project is live in production, so every change to this repository must remain backward compatible and additive.

---

## Table of Contents

1. [Features](#features)
2. [Tech Stack](#tech-stack)
3. [Architecture](#architecture)
4. [Repository Layout](#repository-layout)
5. [Getting Started](#getting-started)
6. [Environment Variables](#environment-variables)
7. [API Reference](#api-reference)
8. [Booking, Payment and Refund Lifecycle](#booking-payment-and-refund-lifecycle)
9. [Background Jobs](#background-jobs)
10. [Security](#security)
11. [Deployment](#deployment)
12. [Operations](#operations)
13. [Development Notes](#development-notes)
14. [License](#license)

---

## Features

### Customer

- Register with email verification, log in with local or Google credentials, and recover forgotten passwords.
- Browse and search destinations, tour packages and their scheduled departures.
- Create pending bookings that hold seats for a limited payment window.
- Pay securely through Razorpay Checkout with server-verified payment signatures.
- Cancel bookings; paid bookings trigger an automatic Razorpay refund.
- Submit custom trip requests, review operator quotes, and accept a quote to proceed.
- Manage a personal trip dashboard (Confirmed, Cancelled, Completed states).

### Operator / Admin

- Full catalog management: tour packages, destinations and departures.
- Booking and payment inspection across all users.
- User management including role updates.
- Custom trip request handling: status transitions and quote creation or updates.
- Metrics dashboard summarizing bookings, payments and users.

### Payments and Refunds

- Razorpay order creation, checkout, HMAC signature verification and reconciliation-safe refund processing.
- Pending bookings expire automatically after the payment window closes and release held seats.
- Refund lifecycle is tracked per payment (`not_requested`, `requested`, `processing`, `succeeded`, `failed`) and reconciled against Razorpay by a scheduled sweep.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, React Router 7, Vite, plain CSS (design tokens in `src/styles/`), oxlint |
| Backend | Node.js (CommonJS), Express 5, Mongoose 9 |
| Database | MongoDB |
| Payments | Razorpay (Live/Test via `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET`) |
| Email | Nodemailer over SMTP |
| Auth | JWT access tokens with refresh sessions, bcrypt, Google OAuth (google-auth-library) |
| Security | helmet, express-rate-limit, strict CORS |
| Hosting | Both apps on Hostinger (frontend as static Apache hosting, backend as a Node.js app) |

---

## Architecture

```
                      React SPA (Hostinger)
                     │  VITE_API_BASE_URL
                     ▼
               Express REST API (Hostinger)
                     │
     ┌───────────────┼─────────────────────┐
     ▼               ▼                     ▼
 Auth & users    Catalog & bookings    Payments flow
 (JWT/refresh,   (packages, departures, (Razorpay orders,
  sessions,       custom trips, admins,  checkout, signature
  emails)         admin API)             verification, refunds)
     │               │                     │
     └───────────────┼─────────────────────┘
                     ▼
              MongoDB (Mongoose)
                     │
             Background monitors
     (booking expiry every 60s, refund
      reconciliation sweep every 5 min)
```

---

## Repository Layout

```
DeepTravel/
├── frontend/
│   ├── index.html
│   ├── vite.config.js
│   └── src/
│       ├── App.jsx                # Route definitions
│       ├── main.jsx
│       ├── components/            # Navbar, Footer, route guards, UI kit
│       ├── context/               # AuthContext (session handling)
│       ├── pages/                 # Home, Explore, auth pages, trips,
│       │   ├── admin/             # admin panel pages
│       │   └── ...
│       ├── services/              # axios API clients
│       ├── styles/                # Page-scoped CSS
│       └── data/, assets/
└── api-backend/
    ├── server.js                  # Express app, monitors, route mounting
    ├── routes/                    # public + protected route definitions
    ├── controllers/               # request handling per domain
    ├── services/                  # payment, refund, cancellation, email logic
    ├── models/                    # Mongoose schemas
    ├── middleware/                # auth, admin, rate limiting
    ├── utils/                     # booking expiry helpers, auth token utils
    └── scripts/                   # database seeding and maintenance scripts
```

---

## Getting Started

### Prerequisites

- Node.js 18+ and npm
- A MongoDB deployment (Atlas or self-hosted)
- Razorpay account (test keys for local development)
- An SMTP account for transactional email (verification and password reset)
- Optional: Google OAuth credentials for Google sign-in

### Backend

```bash
cd api-backend
npm install
create .env with the variables listed below, then run:
npm run dev            # nodemon server, or: npm start
```

### Frontend

```bash
cd frontend
npm install
npm run dev            # vite dev server on http://localhost:5173
npm run build          # production build (outputs to dist/)
npm run lint           # oxlint
```

### Seed data (optional)

Run from `api-backend` with a valid `MONGO_URI`:

```bash
node scripts/seedDestinations.js
node scripts/seedTourPackages.js
node scripts/seedDepartures.js
node scripts/updateDestinationImages.js
```

Always run seeds with backend variables for the environment you intend, and never against production unless the data loss/duplication implications are understood.

---

## Environment Variables

### Backend (`api-backend/.env`)

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `MONGO_URI` | yes | — | MongoDB connection string |
| `JWT_SECRET` | yes | — | Secret used to sign access tokens; rotate periodically and never reuse across environments |
| `PORT` | no | `5000` | HTTP port exposed by the API |
| `FRONTEND_URL` | no | `http://localhost:5173` | CORS allowlist origin for cookies-with-credentials requests; also used to build email links |
| `NODE_ENV` | no | — | Set to `production` in deployments; removes the dev-only mock payment endpoint and blocks destructive seed scripts unless `ALLOW_DESTRUCTIVE_SEEDS=true` |
| `TRUST_PROXY` | no | `1` | Number of reverse-proxy hops in front of the API; rate limiting keys on the real client IP only when this matches the topology |
| `ALLOW_DESTRUCTIVE_SEEDS` | no | — | Set to `true` (only consciously) to let the destructive seed scripts run against a production `NODE_ENV` |
| `RAZORPAY_KEY_ID` | yes | — | Razorpay API key ID |
| `RAZORPAY_KEY_SECRET` | yes | — | Razorpay API secret; used for signing and signature verification |
| `BOOKING_PAYMENT_TIMEOUT_MINUTES` | no | `15` | Payment window for pending bookings before they expire |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` / `GOOGLE_CALLBACK_URL` | no | — | Google OAuth sign-in; omit to disable |
| `EMAIL_HOST` / `EMAIL_PORT` / `EMAIL_USER` / `EMAIL_PASSWORD` / `EMAIL_FROM` | yes* | — | SMTP transport for verification and reset emails (required if registration/password flows are used; misconfiguration returns HTTP 503 for those flows) |

### Frontend (`frontend/.env`)

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `VITE_API_BASE_URL` | yes (prod) | `http://localhost:5000` | Backend API base URL; must point to the deployed API in production builds |
| `VITE_RAZORPAY_KEY_ID` | yes | — | Public Razorpay key ID used to open Razorpay Checkout in the browser |

> `.env` files are git-ignored. Keep real secrets in the hosting provider's environment configuration, never in the repository.

---

## API Reference

Base URL: the deployed API (for local development, `http://localhost:5000`).

### Authentication (`/api/auth`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| POST | `/api/auth/register` | public | Register a user and send a verification email (rate-limited) |
| GET | `/api/auth/verify-email/:token` | public | Verify a registration email token |
| POST | `/api/auth/resend-verification` | public | Resend the verification email (rate-limited) |
| POST | `/api/auth/login` | public | Local login; returns access token and sets a refresh session |
| POST | `/api/auth/refresh` | public (refresh cookie) | Exchange the refresh session for a new access token |
| POST | `/api/auth/logout` | public (refresh cookie) | Terminate the current refresh session |
| POST | `/api/auth/logout-all` | bearer | Terminate all of the user's refresh sessions |
| POST | `/api/auth/forgot-password` | public | Send a password reset link (rate-limited) |
| POST | `/api/auth/reset-password/:token` | public | Reset the password with a valid token |
| POST | `/api/auth/change-password` | bearer | Change the password while authenticated |
| GET | `/api/auth/me` | bearer | Current user profile |
| GET | `/api/auth/google` | public | Initiate Google OAuth sign-in |
| GET | `/api/auth/google/callback` | public | Google OAuth callback |
| GET | `/api/auth/test-admin` | bearer + admin | Admin access smoke-test endpoint |

### Catalog

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/api/destinations` | public | List destinations |
| GET | `/api/destinations/:id` | public | Destination detail |
| GET | `/api/packages` | public | List packages; supports `?destination=<id>` and `?status=active` |
| GET | `/api/packages/destination/:destinationId` | public | Active packages for one destination |
| GET | `/api/packages/:id` | public | Package detail with destination populated |
| GET | `/api/departures/package/:packageId` | public | Departures for a package |
| GET | `/api/departures/:id` | public | Departure detail |

### Bookings (`/api/bookings`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| POST | `/api/bookings` | bearer | Create a pending booking and hold seats for `BOOKING_PAYMENT_TIMEOUT_MINUTES` |
| GET | `/api/bookings/my` | bearer | List the current user's bookings |
| GET | `/api/bookings/:id` | bearer | Booking detail for the owner |
| PATCH | `/api/bookings/:id/cancel` | bearer | Cancel a booking; releases seats and triggers refund processing for paid bookings |

### Payments (`/api/payments`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| POST | `/api/payments/:bookingId` | bearer | Create a Razorpay order for a pending booking |
| POST | `/api/payments/verify` | bearer | Verify Razorpay checkout signature, record the paid payment, confirm the booking |
| POST | `/api/payments/:paymentId/mock-success` | bearer (non-production) | Dev/test-only simulated payment; disabled when `NODE_ENV=production` |
| GET | `/api/payments/:paymentId` | bearer | Payment detail for the owner |

### Custom trips (`/api/custom-trips`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| POST | `/api/custom-trips` | bearer | Submit a custom trip request |
| GET | `/api/custom-trips/my` | bearer | List the current user's custom trip requests |
| GET | `/api/custom-trips/:id` | bearer | Custom trip request detail for the owner |
| PATCH | `/api/custom-trips/:id/accept` | bearer | Accept a quoted custom trip request (quotes only; no payments wired for custom trips yet) |

### Admin

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/api/admin/dashboard` | bearer + admin | Aggregated metrics |
| GET | `/api/admin/bookings` | bearer + admin | All bookings |
| GET | `/api/admin/bookings/:id` | bearer + admin | Booking detail |
| PATCH | `/api/admin/bookings/:id/status` | bearer + admin | Change booking status |
| GET | `/api/admin/payments` | bearer + admin | All payments |
| GET | `/api/admin/payments/:id` | bearer + admin | Payment detail |
| GET | `/api/admin/users` | bearer + admin | All users |
| GET | `/api/admin/users/:id` | bearer + admin | User detail |
| PATCH | `/api/admin/users/:id/role` | bearer + admin | Change a user's role |
| GET | `/api/admin/custom-trips` | bearer + admin | All custom trip requests |
| GET | `/api/admin/custom-trips/:id` | bearer + admin | Custom trip detail |
| PATCH | `/api/admin/custom-trips/:id/status` | bearer + admin | Update request status |
| PATCH | `/api/admin/custom-trips/:id/quote` | bearer + admin | Create or update a trip quote |

All admin routes are mounted under `/api/admin` (custom trip admin routes are under `/api/admin/custom-trips`) and require both authentication and the admin role.

---

## Booking, Payment and Refund Lifecycle

### Booking states

```
pending ──(verify payment)──▶ confirmed ──(departure day transitions)──▶ completed
   │  │
   │  └──(expires before payment)──▶ cancelled   (#1 monitor: seats released)
   └────(customer cancels)──▶ cancelled           (#2 endpoint: seats released)
```

- Bookings are created with a human-readable `DT-XXXXXXXX` reference and an `expiresAt` payment deadline (default 15 minutes).
- While `pending`, seats are held against the departure.
- Expiry or cancellation releases the held seats and, if the departure is not yet full, reopens it.

### Payment states

`pending → paid | failed` on Razorpay checkout completion, with `refunded` entered by the refund flow.

- Order creation stores `amount` in rupees along with the Razorpay `order_id`.
- Checkout verification recomputes the HMAC signature with `RAZORPAY_KEY_SECRET` and compares the Razorpay order amount against the recorded booking total before trusting the payment.
- If verification can no longer confirm the booking (expired payment window, cancelled booking) *after* Razorpay has captured the funds, the captured amount is refunded automatically and the verify response reports the refund outcome; a concurrent duplicate verification instead returns an idempotent 409 without touching money.
- The legacy mock-success route is compiled out in production deployments (`NODE_ENV=production`).

### Refund states (`refundStatus` on Payment)

```
not_requested ──(cancel a paid booking)──▶ requested ──(Razorpay accepted)──▶ processing ──(processed)──▶ succeeded
                                     │                                      │
                                     └──(terminal failure)──▶ failed ───────┴──(failed at provider)──▶ failed
                                            (manual review, no automated retry)
```

- Cancellation of a paid booking atomically *claims* a payment (`refundStatus: requested`) inside the same transaction that cancels the booking, so a crash can never leave a cancelled paid booking without a durable refund intent, and concurrent cancellations cannot double-refund.
- Razorpay's response (amount, currency, payment id, refund id) is validated before recording `succeeded`; anything unverifiable is parked in `processing` for reconciliation rather than guessed.
- Refund failure never blocks cancellation; the booking is already cancelled and the refund outcome is reported separately in the cancel response (`refund` object).

### Reconciliation sweep

The scheduled sweep resolves payments stuck in `requested` or `processing`:

- Only sweeps payments older than a 3-minute grace window, in batches of 50, oldest first.
- Fetches the recorded refund by id, or, when the submission outcome is unknown, lists a payment's provider refunds and matches by stored notes or amount.
- Applies `succeeded` (marks the payment `refunded`), `processing`, or `failed` accordingly; unknown statuses stay in `processing` with a logged warning.
- If Razorpay reports no matching refund after 30 minutes, the payment is marked `failed` for manual review.
- The sweep *submits* refunds that are durably claimed (`refundStatus: requested`) but were never sent to Razorpay (for example, a crash between claim and submission) once no provider refund exists for the payment; in every other case it never creates a refund and never retries a `failed` refund — manual retries remain operator-led to avoid duplicate money movement.

---

## Background Jobs

Started automatically after MongoDB connects (and, for reconciliation, only when Razorpay credentials exist):

| Monitor | Interval | Purpose |
| --- | --- | --- |
| Pending booking expiry | 60 s | Cancels expired pending bookings and releases held seats |
| Refund reconciliation | 5 min (first run +30 s) | Finalizes refunds left in `requested`/`processing` by confirming provider state |

---

## Security

- Passwords hashed with bcrypt (cost 12); password reset and email verification tokens stored hashed and expire in 15 minutes.
- Short-lived JWT access tokens (Bearer) plus server-side refresh sessions with logout and logout-all; refresh-token rotation is backed by reuse detection — replaying a consumed token revokes every session for that user — and the Google OAuth redirect flow carries and validates a single-use signed-off `state` parameter; rate limiting keys on the real client IP (`trust proxy`) and covers all auth-sensitive endpoints including refresh, email verification and the OAuth callback (15-minute windows); login responses are uniform (full-cost password compare against a dummy hash included) so accounts cannot be enumerated or timed, and verification/reset emails honor a 60-second per-account cooldown against mail-bombing.
- helmet, strict CORS tied to `FRONTEND_URL`, and body parsing bounded by Express defaults.
- Razorpay payments verified via HMAC signature and server-side amount checks; refunds verified against provider responses before state changes.
- No long-lived plaintext secrets in code or the repository; `.env` is git-ignored in both apps.

---

## Deployment

- **Frontend (Hostinger, static Apache hosting):** build `frontend/` with `VITE_API_BASE_URL` and `VITE_RAZORPAY_KEY_ID` set to production values, then upload the contents of `dist/` into the domain's `public_html`. The bundled `public/.htaccess` rewrites all non-file requests to `index.html` so React Router deep links keep working; the API must be reachable over HTTPS.
- **Backend (Hostinger, Node.js app or VPS):** set every backend variable from the table above, with `NODE_ENV=production` and `FRONTEND_URL` pointing to the deployed frontend origin. Razorpay keys must be live keys in production. Ensure the Node process is kept alive by the hosting panel's process manager and restart it after each code change.
- Database changes introduced by this codebase are additive (new optional fields with defaults); no migrations are required.
- Deploy order should keep the API and frontend in sync on the shared `VITE_API_BASE_URL` contract — endpoint paths documented above are the stable surface.

---

## Operations

- On first deploy of the refund feature, watch the service logs for the reconciliation sweep messages (`Refund reconciliation ...`).
- Stuck-refund runbook: filter `Payment` documents with `refundStatus: "requested"` or `"processing"`; the sweep resolves them automatically when the provider confirms. `failed` records include a `refundFailureReason` and require manual handling (provider dashboard or deliberate codepath) — no automated retry ever issues a refund twice.
- Booking expiry runs continuously; a large backlog of expired bookings indicates MongoDB or monitor issues that need investigation.
- Rotating `JWT_SECRET` logs out all users on the next access-token refresh cycle. Plan rotations during low-traffic windows.

---

## Development Notes

- Backend scripts: `npm start` (node), `npm run dev` (nodemon). No automated test suite exists yet; changes should at minimum pass `node --check` on touched files and a manual flow test.
- Frontend scripts: `npm run dev`, `npm run build`, `npm run preview`, `npm run lint` (oxlint; currently warning-level only).
- API responses like the booking-cancellation route intentionally return additive fields (`refund`, `cancellation`) so existing UI versions keep working.

---

## License

This project is licensed under the MIT License.
