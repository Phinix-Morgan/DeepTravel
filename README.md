# DeepTravel

**A full-stack travel booking and operations platform for customers and tour operators.**

DeepTravel powers the Hubsafari-branded travel experience: discover destinations and packages, reserve seats on scheduled departures, complete checkout, request custom itineraries, and manage trips. A dedicated operator dashboard controls catalog content, departures, quotes, bookings, payments, and users.

[Quick start](#quick-start) · [Configuration](#configuration) · [Architecture](#architecture) · [API reference](#api-reference) · [Deployment](#deployment)

## Product capabilities

| Customer experience | Operator experience |
| --- | --- |
| Browse destinations, packages, and departures. | Create, update, and remove destinations, packages, and departures. |
| Register, verify email, sign in with email or Google, and recover passwords. | Manage users and roles, booking records, and payment records. |
| Reserve available seats and complete Razorpay Checkout. | Review custom-trip requests, issue quotes, and update request status. |
| View trip status, cancel bookings, and track refund outcomes. | Review operational totals and manage homepage/site settings. |
| Request a custom trip and accept an eligible quote into a pending booking. | Review expired bookings and refund reconciliation results. |

## Quick start

### Prerequisites

- Git and npm.
- **Node.js 22.12+ recommended** (the committed frontend lockfile supports Node 20.19+ on the 20.x line, or 22.12+; Mongoose requires 20.19+). Do not use Node 18.
- A MongoDB database supporting multi-document transactions: MongoDB Atlas or a self-managed replica set/sharded cluster. A standalone MongoDB server is insufficient for the transactional booking/payment paths.
- A browser and internet access for integrated services.
- SMTP credentials for email verification and password reset.
- Razorpay test credentials to exercise checkout and refunds safely; Google OAuth credentials only for Google sign-in.

### 1. Clone and install

```bash
git clone https://github.com/Phinix-Morgan/DeepTravel.git
cd DeepTravel
cd api-backend
npm ci
cd ../frontend
npm ci
```

Both directories have their own package and lockfile. There is no root workspace install. Use `npm ci` for reproducible dependency installation.

### 2. Configure both applications

Create `api-backend/.env` and `frontend/.env` using the configuration section below. Point the backend to an isolated development database and use payment test keys.

### 3. Start the backend

From `api-backend/` in one terminal:

```bash
npm run dev
```

The API defaults to [http://localhost:5000](http://localhost:5000). Wait for the **MongoDB Connected** log before testing database-dependent requests. The process also starts booking-expiry and, when configured, refund-reconciliation monitors.

### 4. Start the frontend

From `frontend/` in a second terminal:

```bash
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). Keep both processes running. Stop either with `Ctrl+C`.

### 5. Populate the development catalog (optional)

An empty database has no destinations, tour packages or departures to display. Use the operator interface to create them, or run the included seed scripts in this order from `api-backend/`:

```bash
node scripts/seedDestinations.js
node scripts/seedTourPackages.js
node scripts/seedDepartures.js
```

> [!WARNING]
> These seeds delete existing records in their target collections. Use an isolated, disposable development database only. Review scripts and backups before any existing-data operation. Do not enable destructive production seeds.

Registration creates ordinary users by default. There is no dedicated first-admin bootstrap tool in the repository. For an authorized development deployment, create and verify your own account, then provision the first administrator by updating that exact account's `role` to `admin` through your MongoDB administration interface. Subsequent role changes can be made via the authenticated admin panel. Never expose administrative database access to end users.

## Configuration

### Backend — `api-backend/.env`

```dotenv
NODE_ENV=development
PORT=5000
FRONTEND_URL=http://localhost:5173
TRUST_PROXY=0
MONGO_URI=mongodb+srv://<user>:<password>@<cluster>/deeptravel_dev
JWT_SECRET=replace-with-a-long-random-secret
BOOKING_PAYMENT_TIMEOUT_MINUTES=15

EMAIL_HOST=
EMAIL_PORT=587
EMAIL_SECURE=false
EMAIL_USER=
EMAIL_PASSWORD=
EMAIL_FROM=

RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=

GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_CALLBACK_URL=http://localhost:5000/api/auth/google/callback
```

Replace the MongoDB example and credentials with your actual development settings. Generate a random JWT signing secret with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`.

| Variable | Purpose |
| --- | --- |
| `MONGO_URI` | Required database connection string. |
| `JWT_SECRET` | Required access-token signing/verification secret. |
| `PORT` | API port (default 5000). |
| `FRONTEND_URL` | Exact allowed frontend origin for credentialed CORS and required transactional-email link base. |
| `TRUST_PROXY` | Number of trusted reverse-proxy hops; explicitly set 0 for direct local exposure and match actual proxy topology when deployed. |
| `NODE_ENV` | Set to `production` for deployment; enables secure refresh cookies and disables mock payment success. |
| `BOOKING_PAYMENT_TIMEOUT_MINUTES` | Pending booking payment window (default 15 minutes). |
| `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USER`, `EMAIL_PASSWORD`, `EMAIL_FROM` | Required for SMTP email workflows, along with `FRONTEND_URL`. |
| `EMAIL_SECURE` | Enable implicit TLS; port 465 also enables it automatically. Configure per SMTP provider. |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Required for real/test provider checkout and refund operations; not required to browse the catalog. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL` | Required only for Google OAuth. Register the exact callback URL in your provider configuration. |

### Frontend — `frontend/.env`

```dotenv
VITE_API_BASE_URL=http://localhost:5000
VITE_RAZORPAY_KEY_ID=
```

The frontend appends `/api` to the base URL and uses the public Razorpay key ID for Checkout. Use the matching key ID from the same test/live environment as the API.

Vite variables are embedded in the frontend bundle. **Never put database credentials, JWT secrets, SMTP passwords, Google client secrets, or Razorpay secret keys into frontend variables.** Backend and frontend environment files are ignored by Git.

## Using DeepTravel

1. Explore destinations and available tour packages.
2. Register and verify your email or sign in through configured Google OAuth.
3. Select a package, an open departure, and traveler count.
4. Review the pending booking and complete Razorpay Checkout before its expiry.
5. Use **Trips** to inspect booking details, payment status, cancellation and refunds.
6. For a custom itinerary, submit a request, wait for an operator quote, choose an eligible departure, and accept the quote to create a pending booking. Complete payment from the linked trip.
7. Authorized administrators use `/admin` to manage catalog, quotes, bookings, users, payments and site settings.

Use Razorpay **test mode** for development checks. Authorizing real payments/refunds is not required for local testing.

## Architecture

```mermaid
flowchart TD
    C[Customer SPA] --> API[Express API]
    O[Operator SPA] --> API
    API --> A[Authentication and authorization]
    API --> B[Catalog, departures and custom quotes]
    API --> P[Booking and payment services]
    A --> DB[(MongoDB)]
    B --> DB
    P --> DB
    A --> SMTP[SMTP / Google OAuth]
    P --> R[Razorpay orders, verification and refunds]
    M[Expiry and reconciliation monitors] --> P
    M --> DB
```

| Layer | Implementation |
| --- | --- |
| Frontend | React 19, React Router 7, Vite 8, CSS, Fetch API client, oxlint |
| Backend | Node.js/CommonJS, Express 5, Mongoose 9 |
| Persistence | MongoDB schemas, indexes and transactions |
| Identity | bcrypt, JWT access tokens, rotating hashed refresh sessions, Google OAuth |
| Integrations | Razorpay, Nodemailer/SMTP |
| Security middleware | Helmet, credentialed origin-specific CORS, authentication rate limiting |

## Booking, payment and refund lifecycle

```mermaid
flowchart LR
    A[Open departure] --> B[Pending booking / hold seats]
    Q[Accepted custom quote] --> B
    B --> C[Create checkout order]
    C --> D[Verify captured payment]
    D --> E[Confirmed booking]
    B -->|Expires or cancelled| F[Cancelled / release seats]
    E -->|Cancel paid booking| F
    F -->|Captured funds| G[Durable refund intent]
    G --> H[Provider refund and reconciliation]
    E --> I[Completed]
```

- Bookings store a price snapshot and expiry date. Creation and seat updates use MongoDB transactions; normal bookings and accepted custom quotes reserve departure capacity.
- Payment creation checks booking status/amount and reuses an eligible existing pending payment. The payment schema tracks unique pending payments.
- Verification checks the provider signature, order/payment amount, currency and captured status before confirming a booking. Captured payments that cannot confirm an expired or cancelled booking enter the compensating refund flow.
- Refund intents are claimed durably as part of cancellation, and provider results are validated before updating refund state. Refund status is distinct from booking status: `not_requested`, `requested`, `processing`, `succeeded`, `failed`. Uncertain outcomes require reconciliation rather than an assumed success.
- Booking expiry checks run every 60 seconds after database connection. With Razorpay credentials, refund reconciliation starts after 30 seconds and repeats every five minutes. Failed refunds require operator review; check the provider before any retry.

These mechanisms are designed to reduce overselling, duplicate payment/refund actions, and stranded reservations. They are not a guarantee of financial correctness without integration, concurrency and failure-mode testing.

## API reference

Local base URL: `http://localhost:5000`. Protected routes use `Authorization: Bearer <access_token>`; refresh/logout use the HttpOnly refresh cookie. Admin routes require the server-verified admin role.

### Public, authentication and catalog

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/`, `/api/test` | Liveness messages (not database readiness). |
| POST | `/api/auth/register`, `/api/auth/login` | Registration and sign-in. |
| GET | `/api/auth/verify-email/:token` | Verify email. |
| POST | `/api/auth/resend-verification`, `/api/auth/forgot-password`, `/api/auth/reset-password/:token` | Verification resend and password recovery. |
| POST | `/api/auth/refresh`, `/api/auth/logout` | Refresh or terminate session cookie. |
| GET | `/api/auth/me` | Authenticated user profile. |
| POST | `/api/auth/logout-all`, `/api/auth/change-password` | Authenticated session/password management. |
| GET | `/api/auth/google`, `/api/auth/google/callback` | Google OAuth initiation and callback. |
| GET | `/api/destinations`, `/api/destinations/:id` | Destination catalog. |
| GET | `/api/packages`, `/api/packages/:id`, `/api/packages/destination/:destinationId` | Active packages; list supports `destination` and `featured` filters. |
| GET | `/api/departures/package/:packageId`, `/api/departures/:id` | Scheduled departures. |
| GET | `/api/settings` | Public site settings. |

### Authenticated customer workflows

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/api/bookings` | Create pending booking with `tourPackage`, `departure`, `travelers`. |
| GET | `/api/bookings/my`, `/api/bookings/:id` | Own bookings and detail. |
| PATCH | `/api/bookings/:id/cancel` | Cancel booking; initiate refund when relevant. |
| POST | `/api/payments/:bookingId` | Create/reuse Razorpay order. |
| POST | `/api/payments/verify` | Verify checkout with payment ID and provider order/payment/signature fields. |
| GET | `/api/payments/:paymentId` | Own payment detail. |
| POST | `/api/custom-trips` | Submit custom trip request. |
| GET | `/api/custom-trips/my`, `/api/custom-trips/:id` | Own custom requests and detail. |
| PATCH | `/api/custom-trips/:id/accept` | Accept a quoted request with a `departure` ID; creates a pending booking. |

A development-only simulated-payment route exists in the code but is not registered when `NODE_ENV=production`. Use provider test credentials for end-to-end payment verification.

### Operator API

All routes below are under `/api/admin` and require authentication and the admin role.

| Resource | Endpoints |
| --- | --- |
| Dashboard | GET `/dashboard` |
| Settings | GET/PATCH `/settings` |
| Destinations, packages, departures | GET/POST collection; GET/PATCH/DELETE `/:id` |
| Bookings | GET `/bookings`, `/bookings/:id`; PATCH `/bookings/:id/status` |
| Payments | GET `/payments`, `/payments/:id` |
| Users | GET `/users`, `/users/:id`; PATCH `/users/:id/role` |
| Custom trips | GET `/custom-trips`, `/custom-trips/:id`; PATCH `/custom-trips/:id/status`, `/custom-trips/:id/quote` |

Example smoke check:

```bash
curl http://localhost:5000/
curl http://localhost:5000/api/destinations
```

## Deployment

The frontend and API are deployed independently; no Dockerfile or infrastructure provisioning manifest is included.

### Frontend (static hosting, including Apache/Hostinger)

1. Set `VITE_API_BASE_URL` to the HTTPS API origin and `VITE_RAZORPAY_KEY_ID` to the matching public key.
2. From `frontend/`, run:

```bash
npm ci
npm run build
```

3. Publish the contents of `dist/` (including the bundled `.htaccess` on Apache). Configure a history fallback to `index.html` on other hosts to support React Router deep links.
4. For a local production-build preview, run `npm run preview`.

### Backend (Node.js process)

From `api-backend/`:

```bash
npm ci --omit=dev
npm start
```

Set production environment variables in the host's secret/config manager before starting. Configure HTTPS, a persistent MongoDB deployment supporting transactions, correct frontend origin, OAuth callback, reverse-proxy hop count, and SMTP/payment credentials. Use a process manager or hosting platform that restarts the Node process after failures.

Refresh cookies use `Secure` and `SameSite=None` in production; test cross-origin cookie behavior in the actual browser/hosting topology. Keep the API and frontend releases compatible. Do not run multiple monitor instances without reviewing coordination and database concurrency behavior.

### Operations

- A successful root liveness response does not prove MongoDB connected; monitor connection logs and catalog queries.
- Maintain database backups; inspect existing duplicate pending payments before index/schema changes. The maintenance script `scripts/enforceSinglePendingPayment.js` defaults to dry-run; inspect its behavior and back up data before any apply operation.
- Review `requested`/`processing` refunds and failed records against provider data rather than manually marking payments successful.
- Keep `NODE_ENV=production`, secrets, CORS and trusted proxies correctly configured. Rate limiting and token rotation are implemented; independent security and payment review remains necessary.
- No formal migration framework or automated deployment pipeline is included.

## Repository structure

```text
DeepTravel/
├── frontend/
│   ├── public/.htaccess
│   ├── src/
│   │   ├── pages/          # Customer, auth and operator screens
│   │   ├── components/     # Shared UI and route guards
│   │   ├── context/        # Session state and refresh coordination
│   │   ├── services/       # Fetch-based API clients
│   │   └── styles/
│   ├── package.json
│   └── package-lock.json
└── api-backend/
    ├── server.js           # API, middleware, database and monitors
    ├── routes/
    ├── controllers/
    ├── models/
    ├── services/           # Payment, cancellation, refunds and email
    ├── middleware/
    ├── utils/
    ├── scripts/            # Seeds and maintenance
    ├── package.json
    └── package-lock.json
```

## Verification checklist

From the frontend directory run `npm run lint` and `npm run build`. The backend `npm test` is a placeholder that exits with an error; no automated backend suite is present in this revision.

In a disposable development database with Razorpay test keys, verify:

- Catalog and deep-link navigation; email login, refresh/logout, password reset and optional Google sign-in.
- Ordinary user access denied to operator routes; admin role can manage catalog.
- Booking creation and departure capacity, expiration and cancellation, including concurrent requests.
- Quote acceptance creates a pending booking and navigates to checkout.
- Provider checkout verification, duplicate requests, cancellation/refund outcomes and reconciliation after restart.

## License and contributions

Previous documentation declared MIT; no standalone license file is included. See [repository contributors](https://github.com/Phinix-Morgan/DeepTravel/graphs/contributors) for contribution history.
