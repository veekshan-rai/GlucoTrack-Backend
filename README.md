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

## Documentation

- [`docs/API_DOCUMENTATION.md`](docs/API_DOCUMENTATION.md) — Full endpoint specs, request/response examples, and status codes
- [`docs/IMPLEMENTATION_NOTES.md`](docs/IMPLEMENTATION_NOTES.md) — Phase-by-phase technical implementation notes
- [`docs/INTERVIEW_PREPARATION.md`](docs/INTERVIEW_PREPARATION.md) — Architecture explanations, Spring Boot comparisons, and interview Q&A
- [`backend/README.md`](backend/README.md) — Quick backend-specific setup reference
