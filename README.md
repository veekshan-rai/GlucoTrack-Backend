# GlucoTrack Backend

RESTful backend API for **GlucoTrack**, a Blood Glucose Tracking Application built with **Node.js**, **Express.js**, and **PostgreSQL** (Neon).

- **GitHub Repository:** https://github.com/veekshan-rai/GlucoTrack-Backend
- **Runtime:** Node.js (CommonJS, ES6+)
- **Architecture:** Clean layered MVC-style architecture (Routes → Validators → Controllers → Services → PostgreSQL)

---

## Project Overview

GlucoTrack helps registered users log up to **four blood glucose readings per day** across four standard meal-time slots and generate **daily**, **month-to-date**, and **previous calendar month** reports.

This repository contains the **backend API only** (`backend/`) and project documentation (`docs/`). Every reading and report endpoint is protected with **JWT authentication** and scoped strictly to the authenticated user's ID from the verified token.

---

## Backend Responsibilities

- **Account & Security Management:** Register users, hash passwords with `bcrypt`, authenticate credentials, and issue/verify signed JSON Web Tokens (JWT).
- **Access Control & Data Isolation:** Protect private APIs via middleware and ensure users can only read, update, or delete their own glucose readings.
- **Data Integrity & Concurrency Control:** Validate inputs on the backend (`express-validator`), enforce PostgreSQL constraints (`UNIQUE`, `CHECK`, `FOREIGN KEY`), and guard the 4-readings-per-day limit with database transactions and `SELECT ... FOR UPDATE` row locking.
- **Reporting & Aggregation:** Compute highest, lowest, average (rounded to 1 decimal place), and total readings using PostgreSQL aggregate functions (`MAX`, `MIN`, `AVG`, `COUNT`, `ROUND`).
- **Centralized Error Handling:** Map validation errors, JWT errors, malformed JSON, oversized payloads, and PostgreSQL error codes (`23505`, `23503`, `23514`, `22P02`) to clean JSON responses without leaking internal details.

---

## Features

- **User Registration** (`POST /api/auth/register`) — Validates fields, checks duplicate emails, hashes passwords with `bcrypt`, and returns safe user details (never the password hash).
- **User Login** (`POST /api/auth/login`) — Verifies credentials using `bcrypt.compare()`, returns generic `401` errors to prevent email enumeration, and issues a signed JWT.
- **JWT Authentication** (`authMiddleware.js`) — Extracts and verifies `Authorization: Bearer <token>` headers, rejects missing/invalid/expired tokens with `401`, and attaches `req.user = { id }`.
- **Protected API Endpoints** — All `/api/readings`, `/api/reports`, and `/api/auth/me` routes require a valid JWT.
- **Glucose Reading Management (CRUD):**
  - Add a reading (`POST /api/readings`)
  - View all readings (`GET /api/readings`)
  - View a single reading by ID (`GET /api/readings/:id`)
  - Edit an existing reading (`PUT /api/readings/:id`)
  - Delete a reading (`DELETE /api/readings/:id`)
  - Enforces allowed slots (`Morning (fasting)`, `After breakfast`, `After lunch`, `After dinner`), whole-number range `40–600 mg/dL`, no future dates, one reading per slot per day, and max 4 readings per day.
- **Daily Glucose Reports** (`GET /api/reports/daily?date=YYYY-MM-DD`) — Returns highest, lowest, average (1 decimal), total count, and individual readings ordered by meal slot.
- **Month-to-Date Reports** (`GET /api/reports/month-to-date?date=YYYY-MM-DD`) — Aggregates readings from day 1 of the selected month through the selected date (inclusive).
- **Previous Calendar Month Reports** (`GET /api/reports/previous-month`) — Automatically calculates the complete previous calendar month (handling year rollovers and leap years) and returns summary stats.

---

## Technologies Used

Exact package versions from [`backend/package.json`](backend/package.json):

### Runtime Dependencies
| Package | Version | Purpose |
|---|---|---|
| `express` | `^5.3.0` | Web framework for REST API routing and middleware |
| `pg` | `^8.23.1` | PostgreSQL driver with connection pooling (`pg.Pool`) |
| `bcrypt` | `^6.0.0` | Password hashing and verification |
| `jsonwebtoken` | `^9.0.3` | JWT signing and verification |
| `express-validator` | `^7.3.2` | Request body, param, and query validation |
| `cors` | `^2.8.6` | Cross-Origin Resource Sharing configuration |
| `dotenv` | `^18.0.10` | Loads environment variables from `.env` |

### Development & Testing Dependencies
| Package | Version | Purpose |
|---|---|---|
| `jest` | `^30.5.2` | Automated testing framework |
| `supertest` | `^7.3.2` | HTTP endpoint assertions in tests |
| `nodemon` | `^3.1.14` | Auto-restarts the server during local development |

### Database
- **PostgreSQL** (configured for **Neon** cloud PostgreSQL via `DATABASE_URL` with SSL, with local `DB_*` fallback)

---

## Project Folder Structure

```text
GlucoTrack-Backend/
├── .gitignore
├── README.md
├── backend/
│   ├── .env.example
│   ├── package.json
│   ├── package-lock.json
│   ├── README.md
│   ├── scripts/
│   │   ├── initDb.js
│   │   ├── schema.sql
│   │   ├── seed.js
│   │   └── migrations/
│   │       └── 001_update_time_slot_constraint.sql
│   ├── src/
│   │   ├── app.js
│   │   ├── server.js
│   │   ├── config/
│   │   │   └── db.js
│   │   ├── controllers/
│   │   │   ├── authController.js
│   │   │   ├── readingController.js
│   │   │   └── reportController.js
│   │   ├── middleware/
│   │   │   ├── authMiddleware.js
│   │   │   └── errorMiddleware.js
│   │   ├── routes/
│   │   │   ├── authRoutes.js
│   │   │   ├── readingRoutes.js
│   │   │   └── reportRoutes.js
│   │   ├── services/
│   │   │   ├── authService.js
│   │   │   ├── readingService.js
│   │   │   └── reportService.js
│   │   ├── utils/
│   │   │   └── AppError.js
│   │   └── validators/
│   │       ├── authValidator.js
│   │       ├── readingValidator.js
│   │       └── reportValidator.js
│   └── tests/
│       ├── auth.test.js
│       ├── error.test.js
│       ├── reading.test.js
│       └── report.test.js
└── docs/
    ├── API_DOCUMENTATION.md
    ├── IMPLEMENTATION_NOTES.md
    └── INTERVIEW_PREPARATION.md
```

---

## Architecture & Request Flow

```text
Client Request
  → cors(corsOptions)
  → express.json({ limit: '10kb' })
  → Route (authRoutes / readingRoutes / reportRoutes)
  → authMiddleware (JWT verification on protected routes → req.user.id)
  → Validator (express-validator rules)
  → Controller (reads req, sends res)
  → Service (business logic, transactions, parameterized SQL)
  → PostgreSQL (pg.Pool)
  → notFoundHandler (404) / errorHandler (centralized JSON errors)
```

- **Controllers:** [`authController.js`](backend/src/controllers/authController.js), [`readingController.js`](backend/src/controllers/readingController.js), [`reportController.js`](backend/src/controllers/reportController.js)
- **Services:** [`authService.js`](backend/src/services/authService.js), [`readingService.js`](backend/src/services/readingService.js), [`reportService.js`](backend/src/services/reportService.js)
- **Middleware:** [`authMiddleware.js`](backend/src/middleware/authMiddleware.js), [`errorMiddleware.js`](backend/src/middleware/errorMiddleware.js)
- **Validators:** [`authValidator.js`](backend/src/validators/authValidator.js), [`readingValidator.js`](backend/src/validators/readingValidator.js), [`reportValidator.js`](backend/src/validators/reportValidator.js)
- **Utilities & Config:** [`AppError.js`](backend/src/utils/AppError.js), [`db.js`](backend/src/config/db.js)

### JWT Authentication Flow
1. User registers via `POST /api/auth/register` (password hashed with `bcrypt`).
2. User logs in via `POST /api/auth/login` (`bcrypt.compare()` verifies password).
3. Server signs a JWT payload `{ userId: user.id }` using `process.env.JWT_SECRET` and `process.env.JWT_EXPIRES_IN`.
4. Client sends `Authorization: Bearer <token>` on subsequent requests.
5. `authMiddleware` runs `jwt.verify()`, rejects missing/invalid/expired tokens with `401`, and sets `req.user = { id: decoded.userId }`.
6. All reading and report queries scope data using `req.user.id` only — any `user_id` sent in request body or query params is ignored.

---

## Database Schema (PostgreSQL)

Defined in [`backend/scripts/schema.sql`](backend/scripts/schema.sql) and standardized by [`001_update_time_slot_constraint.sql`](backend/scripts/migrations/001_update_time_slot_constraint.sql).

### Relationship
`users (1) ────────< (N) readings` (`readings.user_id → users.id`, `ON DELETE CASCADE`)

### Tables
- **`users`**: `id` (`SERIAL PK`), `name` (`VARCHAR(100) NOT NULL`), `email` (`VARCHAR(255) NOT NULL UNIQUE`), `password` (`VARCHAR(255) NOT NULL`), `created_at` (`TIMESTAMPTZ`). Includes non-blank `CHECK` constraints on `name`, `email`, and `password`.
- **`readings`**: `id` (`SERIAL PK`), `user_id` (`INTEGER NOT NULL FK`), `reading_date` (`DATE NOT NULL`), `time_slot` (`VARCHAR(30) NOT NULL`), `glucose_value` (`INTEGER NOT NULL`), `created_at` (`TIMESTAMPTZ`), `updated_at` (`TIMESTAMPTZ`).

### Key Constraints & Indexes
- `uq_users_email`: Unique email addresses.
- `fk_readings_user`: Foreign key to `users(id)` with `ON DELETE CASCADE`.
- `uq_readings_user_date_slot`: Unique `(user_id, reading_date, time_slot)`.
- `chk_readings_glucose_range`: `glucose_value BETWEEN 40 AND 600`.
- `chk_readings_time_slot`: Restricts slots to `'Morning (fasting)'`, `'After breakfast'`, `'After lunch'`, `'After dinner'`.
- **Indexes on `readings`:** `idx_readings_user_id`, `idx_readings_reading_date`, and composite index `idx_readings_user_date (user_id, reading_date DESC)`.

---

## API Endpoints Overview

Full request/response examples and status codes are documented in [`docs/API_DOCUMENTATION.md`](docs/API_DOCUMENTATION.md).

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/health` | Public | Server & database connectivity check |
| `POST` | `/api/auth/register` | Public | Register a new user account |
| `POST` | `/api/auth/login` | Public | Log in and receive a JWT |
| `GET` | `/api/auth/me` | JWT | Verify token and return authenticated user ID |
| `POST` | `/api/readings` | JWT | Add a new blood glucose reading |
| `GET` | `/api/readings` | JWT | List all readings for the authenticated user |
| `GET` | `/api/readings/:id` | JWT | Get a single owned reading by ID |
| `PUT` | `/api/readings/:id` | JWT | Update an owned reading |
| `DELETE` | `/api/readings/:id` | JWT | Delete an owned reading |
| `GET` | `/api/reports/daily?date=YYYY-MM-DD` | JWT | Daily summary + readings ordered by slot |
| `GET` | `/api/reports/month-to-date?date=YYYY-MM-DD` | JWT | Month-to-date summary (day 1 through `date`) |
| `GET` | `/api/reports/previous-month` | JWT | Previous complete calendar month summary (optional `?date=`) |

---

## Environment Variables

Copy `backend/.env.example` to `backend/.env` and configure your own local values (never commit `.env`):

| Variable | Purpose | Example Placeholder |
|---|---|---|
| `PORT` | HTTP server port | `5000` |
| `NODE_ENV` | Runtime environment | `development` |
| `DATABASE_URL` | Cloud/Neon PostgreSQL URL (enables SSL) | `postgresql://username:password@host/database?sslmode=require` |
| `DB_HOST` | Local PostgreSQL host (fallback) | `localhost` |
| `DB_PORT` | Local PostgreSQL port (fallback) | `5432` |
| `DB_NAME` | Local database name (fallback) | `glucotrack_db` |
| `DB_USER` | Local database user (fallback) | `postgres` |
| `DB_PASSWORD` | Local database password (fallback) | `your_postgres_password` |
| `JWT_SECRET` | Secret key used to sign/verify JWTs | `replace_with_a_long_random_secret` |
| `JWT_EXPIRES_IN` | Token lifetime | `1d` |
| `BCRYPT_SALT_ROUNDS` | Cost factor for bcrypt hashing | `10` |
| `CORS_ORIGIN` | Optional comma-separated allowed origins | `http://localhost:5173` |
| `SEED_DEMO_EMAIL` | Optional seed script demo email override | `demo@example.com` |
| `SEED_DEMO_PASSWORD` | Optional seed script demo password override | `replace_with_demo_password` |

---

## Database Setup & Getting Started

All commands below run from the `backend/` directory:

```powershell
cd backend
npm install
```

### 1. Create your local `.env` file

Copy `backend/.env.example` to `backend/.env` (never commit `.env`):

```powershell
Copy-Item .env.example .env
```

Set a strong, random value for `JWT_SECRET`, and choose **one** PostgreSQL option:

- **Option A — Hosted Neon PostgreSQL (Recommended):**
  Create a project at [Neon](https://neon.tech), copy the pooled connection string, and set `DATABASE_URL` in `backend/.env`. SSL (`rejectUnauthorized: true`) is enabled automatically when `DATABASE_URL` is provided.
- **Option B — Local PostgreSQL:**
  Leave `DATABASE_URL` unset (or commented out), create a local database (e.g., `CREATE DATABASE glucotrack_db;`), and configure `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, and `DB_PASSWORD` in `backend/.env`.

### 2. Initialize the database schema

```powershell
npm run init-db
```

This runs `scripts/schema.sql` inside a PostgreSQL transaction to create the `users` and `readings` tables, constraints, and indexes.

### 3. Apply the mandatory time-slot migration

> **Required after `npm run init-db`:** `scripts/schema.sql` uses `'Morning fasting'`, whereas the API validator and seed script require `'Morning (fasting)'`. Run `scripts/migrations/001_update_time_slot_constraint.sql` so the PostgreSQL `CHECK` constraint matches the API:

```powershell
node -e "const fs=require('fs'); const {pool}=require('./src/config/db'); pool.query(fs.readFileSync('scripts/migrations/001_update_time_slot_constraint.sql','utf8')).then(()=>{console.log('Migration complete'); return pool.end();});"
```

### 4. Seed sample data (optional, idempotent)

```powershell
npm run seed
```

Safe to run multiple times without creating duplicates. It creates one demo user and 20 sample readings across all four time slots (3 recent days + 2 days in the previous calendar month).

> **Development-only demo login credentials** *(defined as defaults in `backend/scripts/seed.js`; override via `SEED_DEMO_EMAIL` and `SEED_DEMO_PASSWORD` in `.env`)*:
> - **Email:** `demo@glucotrack.local`
> - **Password:** `DemoPass123`
>
> Do not use default demo credentials in production.

### 5. Start the backend server

```powershell
# Development (with nodemon auto-restart)
npm run dev

# Production
npm start
```

### 6. Verify the health endpoint

Open or send a request to:

```text
GET http://localhost:5000/api/health
```

A healthy connection returns HTTP `200` with `"success": true` and `"database": { "connected": true, ... }`.

### 7. Starting the frontend (separate project)

This repository contains the **backend API only**. To run the frontend alongside it:
1. Open the GlucoTrack frontend repository in a separate terminal.
2. Install dependencies (`npm install`) and configure its API base URL to `http://localhost:5000`.
3. Start the frontend dev server (for example, `npm run dev` on `http://localhost:5173`).
4. Ensure `CORS_ORIGIN` in `backend/.env` matches the frontend origin.

---

## Available Scripts

| Script | Command | Description |
|---|---|---|
| `start` | `npm start` | Starts the Express server (`node src/server.js`) |
| `dev` | `npm run dev` | Starts the server with `nodemon` auto-restart |
| `test` | `npm test` | Runs Jest + Supertest suites (`jest --runInBand`) |
| `init-db` | `npm run init-db` | Executes `scripts/schema.sql` inside a transaction |
| `seed` | `npm run seed` | Idempotently inserts a demo user and sample readings |

---

## Security Practices

- `.env` files are excluded from Git via `.gitignore` (only `.env.example` with placeholders is tracked).
- Passwords hashed with `bcrypt`; plaintext passwords and hashes are never returned in responses.
- Parameterized SQL queries (`$1`, `$2`, ...) across all services prevent SQL injection.
- Generic `401` login errors prevent email enumeration.
- All private queries filter by `req.user.id` from the verified JWT; non-owned reading lookups return `404`.
- `X-Powered-By` header disabled; JSON request body capped at `10kb`; stack traces and SQL errors masked in `500` responses.
- Database SSL enabled (`rejectUnauthorized: true`) when connecting via `DATABASE_URL`.

---

## Documentation

- [`docs/API_DOCUMENTATION.md`](docs/API_DOCUMENTATION.md) — Full endpoint specs, request/response examples, and status codes
- [`docs/IMPLEMENTATION_NOTES.md`](docs/IMPLEMENTATION_NOTES.md) — Phase-by-phase technical implementation notes
- [`docs/INTERVIEW_PREPARATION.md`](docs/INTERVIEW_PREPARATION.md) — Architecture explanations, Spring Boot comparisons, and interview Q&A
- [`backend/README.md`](backend/README.md) — Quick backend-specific setup reference
