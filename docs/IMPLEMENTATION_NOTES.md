# GlucoTrack – Implementation Notes

This document records the **actual implementation details** of the GlucoTrack backend as each phase is completed and tested.

---

## Phase 1: Project Initialization, Dependencies, Folder Structure & PostgreSQL Connection

**Status:** Completed (Server tested; PostgreSQL not yet installed locally on this machine)

### 1. What was implemented?
- Initialized the `backend/` Node.js project with `package.json` and scripts (`start`, `dev`, `test`, `seed`).
- Created the layered folder structure: `src/config`, `src/controllers`, `src/services`, `src/middleware`, `src/routes`, `src/validators`, `scripts`, and `tests`.
- Created `.gitignore` to prevent committing `node_modules/` and `.env` secrets.
- Created `.env.example` (template) and local `.env` with server, PostgreSQL, JWT, and bcrypt configuration keys.
- Implemented PostgreSQL connection pooling in `backend/src/config/db.js` using `pg.Pool`.
- Configured the Express application in `backend/src/app.js` with `cors()`, `express.json()`, a `GET /api/health` endpoint, and a 404 fallback handler.
- Created the server entry point in `backend/src/server.js`.

### 2. Why was this technology or approach selected?
- **Express.js:** Lightweight, minimal web framework ideal for REST APIs with explicit middleware and routing.
- **`pg` (node-postgres):** Official low-level PostgreSQL driver. Using `Pool` avoids creating a new TCP/DB connection per request and supports raw parameterized SQL queries without ORM overhead.
- **`dotenv`:** Loads environment variables from `.env` into `process.env`, keeping secrets out of source code.
- **Separated `app.js` and `server.js`:** Allows Supertest/Jest in Phase 8 to import `app` directly without binding a TCP port.

### 3. What was the actual business logic?
- `db.js` creates a reusable `Pool` (max 10 connections, 30s idle timeout, 5s connection timeout) and exports `pool`, `query(text, params)`, and `testConnection()`.
- `GET /api/health` executes `SELECT NOW() AS server_time` via `testConnection()`. It returns HTTP `200` if PostgreSQL responds, or HTTP `503` with a safe error code (`error.code || 'CONNECTION_ERROR'`) if PostgreSQL is unreachable.
- `server.js` attempts a startup DB check, logs a warning if PostgreSQL is unreachable (instead of crashing during early setup), and starts listening on `PORT` (default `5000`).

### 4. How does the request flow work?
1. Client sends `GET /api/health`.
2. Express runs `cors()` middleware and `express.json()` middleware.
3. Route handler calls `testConnection()` in `src/config/db.js`.
4. `pool.query('SELECT NOW() AS server_time')` executes against PostgreSQL.
5. Response is returned as structured JSON (`200` on success, `503` on DB failure).
6. Any unmatched route falls through to the 404 JSON middleware.

### 5. Which files were created or modified?
- `.gitignore`
- `backend/package.json`
- `backend/package-lock.json`
- `backend/.env.example`
- `backend/.env` (local only, ignored by Git)
- `backend/src/config/db.js`
- `backend/src/app.js`
- `backend/src/server.js`
- `docs/IMPLEMENTATION_NOTES.md`
- `docs/INTERVIEW_PREPARATION.md`

### 6. Which database queries were used?
```sql
SELECT NOW() AS server_time;
```

### 7. What validations were implemented?
- Environment variable fallbacks in `db.js` (`DB_PORT` coerced with `Number()`, defaults for host/port/db/user) and `server.js` (`PORT` default `5000`).
- Full request input validation with `express-validator` begins in Phase 3 (Auth) and Phase 5 (Readings).

### 8. What errors can occur?
- `ECONNREFUSED` / `CONNECTION_ERROR` if PostgreSQL is not installed, not running, or running on a different port.
- `28P01` (invalid password) if `DB_PASSWORD` in `.env` does not match the PostgreSQL user.
- `3D000` (invalid catalog name) if `DB_NAME` does not exist yet.
- `404` for any undefined API route.

### 9. How was the feature tested?
- Verified the Express app initializes and responds properly to `GET /api/health` and unknown routes (`404`).
- Note: PostgreSQL was not found locally on the machine yet (`psql` not in PATH, no PostgreSQL service running). Once PostgreSQL is installed/started (or a cloud DB URL/credentials are placed in `backend/.env`), `GET /api/health` will return HTTP `200` with `database.connected: true`.

### 10. What security measures were implemented?
- `.env` is excluded from Git via `.gitignore`; only `.env.example` (with placeholders) is meant to be committed.
- Database error responses in `/api/health` never expose credentials, passwords, or stack traces—only `error.code`.
- `db.js` exposes a `query(text, params)` helper designed for parameterized SQL queries to prevent SQL injection in all upcoming phases.

---

## Phase 2: PostgreSQL Database Schema

**Status:** SQL and initialization scripts prepared (Pending execution against Neon PostgreSQL — **not yet executed or live-tested**)

### 1. What was implemented?
- Created `backend/scripts/schema.sql` defining the `users` and `readings` tables, all required primary key, foreign key, unique, and check constraints, and three indexes.
- Created `backend/scripts/initDb.js` to load and execute `schema.sql` inside a single PostgreSQL transaction (`BEGIN` / `COMMIT` / `ROLLBACK`).
- Added the `"init-db": "node scripts/initDb.js"` script to `backend/package.json`.

### 2. Why was this technology or approach selected?
- **Database-level constraints:** Enforcing uniqueness (`UNIQUE`) and value bounds (`CHECK`) directly in PostgreSQL guarantees data integrity even if two concurrent API requests arrive at the same millisecond, or if someone inserts data outside Express.
- **Idempotent DDL (`IF NOT EXISTS`):** Allows `schema.sql` and `initDb.js` to be re-run safely without failing or wiping existing tables.
- **Transactional init script:** Wrapping schema creation in `BEGIN` / `COMMIT` with `ROLLBACK` on error prevents a half-created schema if anything fails mid-script.
- **Named constraints:** Explicit names (`uq_users_email`, `uq_readings_user_date_slot`, `chk_readings_glucose_range`, `chk_readings_time_slot`, `fk_readings_user`) make PostgreSQL error handling in Phase 7 predictable and readable.

### 3. What was the actual business logic?
- **`users` table:** Stores `id` (`SERIAL PRIMARY KEY`), `name` (`VARCHAR(100) NOT NULL`), `email` (`VARCHAR(255) NOT NULL UNIQUE`), `password` (`VARCHAR(255) NOT NULL`), and `created_at` (`TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP`). Blank/whitespace-only checks guard `name`, `email`, and `password`.
- **`readings` table:** Stores `id` (`SERIAL PRIMARY KEY`), `user_id` (`INTEGER NOT NULL`), `reading_date` (`DATE NOT NULL`), `time_slot` (`VARCHAR(30) NOT NULL`), `glucose_value` (`INTEGER NOT NULL`), `created_at`, and `updated_at` (`TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP`).
- **Relationship:** One-to-many (`users.id` → `readings.user_id`) with `ON DELETE CASCADE` so deleting a user cleans up their readings automatically.
- **Rules enforced at DB level:**
  - Unique `(user_id, reading_date, time_slot)` prevents duplicate slots on the same day for the same user.
  - `CHECK (glucose_value BETWEEN 40 AND 600)` enforces whole-number range (with `INTEGER` preventing decimals).
  - `CHECK (time_slot IN ('Morning fasting', 'After breakfast', 'After lunch', 'After dinner'))` restricts allowed slots.
- **Indexes:**
  - `idx_readings_user_id` on `readings (user_id)`
  - `idx_readings_reading_date` on `readings (reading_date)`
  - `idx_readings_user_date` on `readings (user_id, reading_date DESC)` for fast per-user daily/monthly reports.

### 4. How does the request flow work?
- Phase 2 does not add HTTP endpoints yet. Execution flow when running `npm run init-db`:
  1. `initDb.js` loads `backend/.env`.
  2. Reads `backend/scripts/schema.sql`.
  3. Borrows a client from `pg.Pool` (`src/config/db.js`).
  4. Runs `BEGIN`, executes `schema.sql`, then runs `COMMIT` (or `ROLLBACK` on error).
  5. Releases the client and closes the pool cleanly.

### 5. Which files were created or modified?
- Created: `backend/scripts/schema.sql`
- Created: `backend/scripts/initDb.js`
- Modified: `backend/package.json` (added `"init-db"` script)
- Modified: `docs/IMPLEMENTATION_NOTES.md`
- Modified: `docs/INTERVIEW_PREPARATION.md`

### 6. Which database queries were used?
- Full DDL is in `backend/scripts/schema.sql`:
  - `CREATE TABLE IF NOT EXISTS users (...)`
  - `CREATE TABLE IF NOT EXISTS readings (...)`
  - `CREATE INDEX IF NOT EXISTS idx_readings_user_id ON readings (user_id)`
  - `CREATE INDEX IF NOT EXISTS idx_readings_reading_date ON readings (reading_date)`
  - `CREATE INDEX IF NOT EXISTS idx_readings_user_date ON readings (user_id, reading_date DESC)`

### 7. What validations were implemented?
- `NOT NULL` on all required columns.
- `CHECK (LENGTH(TRIM(...)) > 0)` on `users.name`, `users.email`, and `users.password`.
- `UNIQUE (email)` on `users`.
- `UNIQUE (user_id, reading_date, time_slot)` on `readings`.
- `CHECK (glucose_value BETWEEN 40 AND 600)` on `readings`.
- `CHECK (time_slot IN ('Morning fasting', 'After breakfast', 'After lunch', 'After dinner'))` on `readings`.
- `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`.

### 8. What errors can occur?
- `23505` (unique violation) when inserting a duplicate email or duplicate `(user_id, reading_date, time_slot)`.
- `23514` (check violation) when inserting an out-of-range glucose value, invalid time slot, or blank user field.
- `23503` (foreign key violation) when inserting a reading for a non-existent `user_id`.
- `22P02` (invalid text representation) when inserting a decimal or non-integer string into `glucose_value`.
- Connection errors (`ECONNREFUSED`, SSL errors) when Neon is not yet configured in `.env`.

### 9. How was the feature tested?
- Verified JavaScript syntax of `backend/scripts/initDb.js` with `node --check`.
- **Not yet tested against a live database** because Neon PostgreSQL is not connected yet. Once Neon is connected, run `npm run init-db` and verify table creation and constraint violations.

### 10. What security measures were implemented?
- `users.password` is sized `VARCHAR(255)` to safely store bcrypt hashes (never plaintext passwords).
- `ON DELETE CASCADE` prevents orphaned medical readings if a user account is removed.
- Database constraints act as a second line of defense behind application-level validation.
- All schema changes run inside a transaction (`BEGIN` / `COMMIT` / `ROLLBACK`).

---

## Phase 3: User Registration, Login & JWT Authentication

**Status:** Implemented & unit-tested (10/10 Jest + Supertest tests passed using mocked DB; **live Neon PostgreSQL integration tests pending**)

### 1. What was implemented?
- `backend/src/validators/authValidator.js` — `express-validator` rules for registration (`name`, `email`, `password` min 8 chars) and login (`email`, `password`), plus `handleValidationErrors` middleware.
- `backend/src/services/authService.js` — `registerUser`, `loginUser`, and `generateToken` using `bcrypt`, `jsonwebtoken`, and parameterized SQL via `src/config/db.js`.
- `backend/src/controllers/authController.js` — HTTP handlers for `POST /api/auth/register` and `POST /api/auth/login`.
- `backend/src/middleware/authMiddleware.js` — Bearer JWT verification middleware attaching `{ id: decoded.userId }` to `req.user`.
- `backend/src/routes/authRoutes.js` — Public `/register` and `/login` routes, plus protected `GET /api/auth/me` route to verify JWT protection.
- `backend/src/app.js` — Mounted `/api/auth` routes and added a basic safety error handler (to be expanded in Phase 7).
- `backend/.env.example` — Updated `JWT_SECRET=replace_with_a_long_random_secret`.
- `backend/tests/auth.test.js` — 10 Jest + Supertest tests covering validation, registration, duplicate email, login, wrong password, unknown email, and JWT middleware.

### 2. Why was this technology or approach selected?
- **`bcrypt`:** Industry-standard adaptive password hashing algorithm with per-user random salt and configurable cost factor (`BCRYPT_SALT_ROUNDS`).
- **`jsonwebtoken` (JWT):** Stateless authentication tokens—no server-side session table needed. Signed with `JWT_SECRET` and bounded with `JWT_EXPIRES_IN`.
- **`express-validator`:** Declarative request validation kept separate from controllers/services, similar to Bean Validation (`@Valid`) in Spring Boot.

### 3. What was the actual business logic?
- **Registration (`registerUser`):**
  1. Lowercases and trims `email`.
  2. Checks for existing account with `SELECT id FROM users WHERE email = $1`. Throws `409` if found.
  3. Hashes password with `bcrypt.hash(password, saltRounds)`.
  4. Inserts row with `RETURNING id, name, email, created_at` (never returns `password`).
  5. Also catches PostgreSQL error `23505` to safely handle concurrent duplicate registrations.
- **Login (`loginUser`):**
  1. Lowercases and trims `email`.
  2. Fetches `id, name, email, password, created_at` by email.
  3. Compares submitted password with stored hash using `bcrypt.compare()`.
  4. Returns identical `401 Invalid email or password.` for both unknown email and wrong password (prevents email enumeration).
  5. Signs JWT `{ userId: user.id }` with `JWT_SECRET` and `JWT_EXPIRES_IN`, returning `{ token, user }` without `password`.
- **JWT Middleware (`authMiddleware`):**
  1. Checks `Authorization` header starts with `'Bearer '`.
  2. Verifies token with `jwt.verify(token, process.env.JWT_SECRET)`.
  3. Attaches `req.user = { id: decoded.userId }`.
  4. Returns `401` on missing, invalid, malformed, or expired tokens.

### 4. How does the request flow work?
- **Register:** `POST /api/auth/register` → `registerValidation` → `handleValidationErrors` → `authController.register` → `authService.registerUser` → PostgreSQL → `201 Created` JSON.
- **Login:** `POST /api/auth/login` → `loginValidation` → `handleValidationErrors` → `authController.login` → `authService.loginUser` → PostgreSQL + `bcrypt.compare` + `jwt.sign` → `200 OK` JSON.
- **Protected Route:** `GET /api/auth/me` → `authMiddleware` (`jwt.verify` → `req.user`) → route handler → `200 OK` JSON.

### 5. Which files were created or modified?
- Created: `backend/src/validators/authValidator.js`
- Created: `backend/src/services/authService.js`
- Created: `backend/src/controllers/authController.js`
- Created: `backend/src/middleware/authMiddleware.js`
- Created: `backend/src/routes/authRoutes.js`
- Created: `backend/tests/auth.test.js`
- Modified: `backend/src/app.js`
- Modified: `backend/.env.example`
- Modified: `docs/IMPLEMENTATION_NOTES.md`
- Modified: `docs/INTERVIEW_PREPARATION.md`

### 6. Which database queries were used?
```sql
SELECT id FROM users WHERE email = $1;

INSERT INTO users (name, email, password)
VALUES ($1, $2, $3)
RETURNING id, name, email, created_at;

SELECT id, name, email, password, created_at
FROM users
WHERE email = $1;
```

### 7. What validations were implemented?
- Registration: `name` required & max 100 chars; `email` required & valid format (normalized); `password` required & minimum 8 characters.
- Login: `email` required & valid format (normalized); `password` required.
- Middleware: `Authorization: Bearer <token>` required, valid signature, non-expired, contains `userId`.

### 8. What errors can occur?
- `400 Bad Request` — Validation failure (`express-validator`).
- `401 Unauthorized` — Invalid email/password, missing JWT, invalid JWT, or expired JWT.
- `409 Conflict` — Email already registered (both pre-check and DB `23505` race condition).
- `500 Internal Server Error` — Missing `JWT_SECRET` env var or unexpected server error.

### 9. How was the feature tested?
- Executed `npm test` (`jest --runInBand`) against `tests/auth.test.js`.
- **10/10 tests passed**:
  - No-DB tests (5): invalid registration data, missing JWT, invalid JWT, expired JWT, valid JWT on `/api/auth/me`.
  - Mocked-DB tests (5): successful registration (verifying bcrypt hash & no leaked password), duplicate email (`409`), successful login (verifying JWT payload & no leaked password), incorrect password (`401`), unknown email (`401`).
- **Live PostgreSQL tests are still pending** because Neon is not connected yet.

### 10. What security measures were implemented?
- Passwords hashed with `bcrypt`; never stored or logged in plaintext.
- Password hashes never returned in any API response.
- Generic `401` login error prevents account/email enumeration.
- Parameterized SQL queries (`$1`, `$2`, `$3`) prevent SQL injection.
- `JWT_SECRET` loaded exclusively from environment variables (never hardcoded).
- `req.user.id` comes strictly from the verified JWT payload.

---

## Phase 4: Blood Glucose Reading CRUD APIs

**Status:** Implemented & unit-tested (29/29 total Jest + Supertest tests passed using mocked DB; **live Neon PostgreSQL integration tests pending**)

### 1. What was implemented?
- `backend/scripts/migrations/001_update_time_slot_constraint.sql` — Safe migration script standardizing `chk_readings_time_slot` to `'Morning (fasting)'`, `'After breakfast'`, `'After lunch'`, `'After dinner'` without silently altering the Phase 2 `schema.sql`.
- `backend/src/validators/readingValidator.js` — Validation for `reading_date` (real `YYYY-MM-DD`, not in future), `time_slot` (exact 4 allowed labels), `glucose_value` (integer `40–600`, rejects decimals/non-integers), and `:id` param.
- `backend/src/services/readingService.js` — Full CRUD (`createReading`, `getAllReadings`, `getReadingById`, `updateReading`, `deleteReading`) using parameterized SQL, transactions, and parent user row locking (`SELECT id FROM users WHERE id = $1 FOR UPDATE`).
- `backend/src/controllers/readingController.js` — HTTP handlers pulling `userId` strictly from `req.user.id`.
- `backend/src/routes/readingRoutes.js` — All 5 routes protected with `router.use(authMiddleware)`.
- `backend/src/app.js` — Mounted `/api/readings`.
- `backend/tests/reading.test.js` — 19 Jest + Supertest tests (8 no-DB + 11 mocked-DB).

### 2. Why was this technology or approach selected?
- **User row locking (`FOR UPDATE`):** Prevents a subtle race condition where two concurrent `POST /api/readings` requests for the same user both see `COUNT(*) = 3` and insert a 5th reading.
- **Database `UNIQUE` constraint + `23505` handling:** Guarantees one reading per slot per day even under concurrent requests.
- **Migration SQL script:** Preserves Phase 2 `schema.sql` history and documents the slot-label change cleanly.
- **`TO_CHAR(reading_date, 'YYYY-MM-DD')`:** Returns clean date strings without timezone shifts.

### 3. What was the actual business logic?
- **Create (`POST /api/readings`):** `BEGIN` → lock `users` row (`FOR UPDATE`) → check duplicate slot → check daily count `< 4` → `INSERT ... RETURNING` → `COMMIT` (or `ROLLBACK` on any error; `23505` mapped to `409`).
- **List (`GET /api/readings`):** Returns authenticated user's readings ordered by `reading_date DESC, created_at DESC`.
- **Get One (`GET /api/readings/:id`):** Queries `WHERE id = $1 AND user_id = $2`. Returns `404` if missing or owned by another user.
- **Update (`PUT /api/readings/:id`):** `BEGIN` → lock `users` row (`FOR UPDATE`) → fetch owned reading (`404` if not owned) → if date/slot changed, check slot conflict (`409`) → if date changed, check target date count `< 4` (`400`) → `UPDATE ... SET ..., updated_at = CURRENT_TIMESTAMP WHERE id = $4 AND user_id = $5 RETURNING ...` → `COMMIT`.
- **Delete (`DELETE /api/readings/:id`):** `DELETE FROM readings WHERE id = $1 AND user_id = $2 RETURNING id`. Returns `404` if not owned/found.

### 4. How does the request flow work?
1. Client sends request with `Authorization: Bearer <token>`.
2. `authMiddleware` verifies JWT and sets `req.user.id`.
3. `readingValidator` validates body/params (`400` if invalid).
4. `readingController` passes `req.user.id` and input to `readingService`.
5. `readingService` runs parameterized SQL (with transactions for `POST`/`PUT`).
6. Controller returns clean JSON (`201` / `200` / `400` / `404` / `409`).

### 5. Which files were created or modified?
- Created: `backend/scripts/migrations/001_update_time_slot_constraint.sql`
- Created: `backend/src/validators/readingValidator.js`
- Created: `backend/src/services/readingService.js`
- Created: `backend/src/controllers/readingController.js`
- Created: `backend/src/routes/readingRoutes.js`
- Created: `backend/tests/reading.test.js`
- Modified: `backend/src/app.js`
- Modified: `docs/IMPLEMENTATION_NOTES.md`
- Modified: `docs/INTERVIEW_PREPARATION.md`

### 6. Which database queries were used?
- `SELECT id FROM users WHERE id = $1 FOR UPDATE;`
- `SELECT id FROM readings WHERE user_id = $1 AND reading_date = $2 AND time_slot = $3;`
- `SELECT COUNT(*)::int AS count FROM readings WHERE user_id = $1 AND reading_date = $2;`
- `INSERT INTO readings (user_id, reading_date, time_slot, glucose_value) VALUES ($1, $2, $3, $4) RETURNING ...;`
- `SELECT ... FROM readings WHERE user_id = $1 ORDER BY reading_date DESC, created_at DESC;`
- `SELECT ... FROM readings WHERE id = $1 AND user_id = $2;`
- `UPDATE readings SET reading_date = $1, time_slot = $2, glucose_value = $3, updated_at = CURRENT_TIMESTAMP WHERE id = $4 AND user_id = $5 RETURNING ...;`
- `DELETE FROM readings WHERE id = $1 AND user_id = $2 RETURNING id;`

### 7. What validations were implemented?
- Required fields on create (`reading_date`, `time_slot`, `glucose_value`).
- `glucose_value`: required (`"Please enter a glucose value."`), whole number between `40` and `600` (`"Value must be between 40 and 600 mg/dl."`).
- `reading_date`: real calendar date in `YYYY-MM-DD`, not in the future (`"Date cannot be in the future."`).
- `time_slot`: exact match to `'Morning (fasting)'`, `'After breakfast'`, `'After lunch'`, `'After dinner'`.
- `:id`: positive integer.
- One reading per slot per day (`409`).
- Maximum 4 readings per day (`400`).

### 8. What errors can occur?
- `400 Bad Request` — Validation error or daily limit of 4 readings exceeded.
- `401 Unauthorized` — Missing or invalid JWT.
- `404 Not Found` — Reading not found or belongs to another user.
- `409 Conflict` — Duplicate time slot for the same date (pre-check or DB `23505`).

### 9. How was the feature tested?
- Executed `npm test` (`jest --runInBand`) — **29/29 passed** (`tests/auth.test.js`: 10, `tests/reading.test.js`: 19).
- No-DB tests verified JWT protection, missing/below-40/above-600/decimal glucose values, future dates, and invalid time slots.
- Mocked-DB tests verified CRUD operations, `FOR UPDATE` locking, `COMMIT`/`ROLLBACK`/`release()`, `23505` handling, daily 4-reading limit, spoofed `user_id` ignoring, and `404` isolation.
- **Live PostgreSQL integration tests are still pending** until Neon is connected.

### 10. What security measures were implemented?
- `user_id` is read exclusively from `req.user.id` (verified JWT); `req.body.user_id` is ignored.
- Every `SELECT`, `UPDATE`, and `DELETE` is scoped with `AND user_id = $...`.
- Non-owned readings return `404` (never `403`, preventing ID enumeration).
- All queries use parameterized placeholders (`$1`, `$2`, ...).
- Transactions always `ROLLBACK` on failure and `release()` the pool client in `finally`.

---

## Phase 5: Glucose Reports API

**Status:** Implemented & unit-tested (40/40 total Jest + Supertest tests passed using mocked DB; **live Neon PostgreSQL integration tests pending**)

### 1. What was implemented?
- `backend/src/validators/reportValidator.js` — Validates required `?date=YYYY-MM-DD` (real calendar date, not in future) for daily/month-to-date reports, and optional `?date=YYYY-MM-DD` for previous-month report.
- `backend/src/services/reportService.js` — Implements `getDailyReport`, `getMonthToDateReport`, `getPreviousMonthReport`, plus timezone-safe date boundary helpers (`getMonthStartDate`, `getPreviousMonthDateRange`) and `formatSummaryStats`.
- `backend/src/controllers/reportController.js` — HTTP handlers pulling `userId` strictly from `req.user.id`.
- `backend/src/routes/reportRoutes.js` — Mounts `/daily`, `/month-to-date`, and `/previous-month` behind `router.use(authMiddleware)`.
- `backend/src/app.js` — Mounted `/api/reports`.
- `backend/tests/report.test.js` — 11 Jest + Supertest tests (6 no-DB + 5 mocked-DB).

### 2. Why was this technology or approach selected?
- **PostgreSQL aggregate functions (`MAX`, `MIN`, `AVG`, `COUNT`, `ROUND`):** Calculates statistics directly in the database instead of fetching thousands of rows into Node.js memory. Faster, lower bandwidth, and takes advantage of `idx_readings_user_date`.
- **Pure calendar string math for date boundaries:** Avoids JavaScript `Date.toISOString()` timezone-shift bugs across month-ends, year rollovers (Jan → Dec), and leap years (Feb 28/29).
- **Ordered time-slot `CASE` expression:** Ensures daily report readings always appear in logical meal order (`Morning (fasting)` → `After breakfast` → `After lunch` → `After dinner`).

### 3. What was the actual business logic?
- **Daily (`GET /api/reports/daily?date=YYYY-MM-DD`):** Runs aggregate stats query + individual readings query scoped by `user_id` and `reading_date = $2`. Returns `{ date, summary, readings, message }`.
- **Month-to-Date (`GET /api/reports/month-to-date?date=YYYY-MM-DD`):** Computes `startDate = YYYY-MM-01`, queries `reading_date BETWEEN $2 AND $3` inclusive. Returns `{ start_date, end_date, summary, message }`.
- **Previous Month (`GET /api/reports/previous-month`):** Computes previous complete calendar month (defaults reference date to today; optional `?date=` supported for deterministic testing), queries `BETWEEN $2 AND $3`. Returns `{ start_date, end_date, summary, message }`.
- **Empty state:** When `total_readings === 0`, returns `summary: { highest: null, lowest: null, average: null, total_readings: 0 }` with a friendly message (and `readings: []` for daily).

### 4. How does the request flow work?
1. Client sends `GET /api/reports/...` with `Authorization: Bearer <token>`.
2. `authMiddleware` verifies JWT and attaches `req.user.id`.
3. `reportValidator` validates query date (`400` if missing/invalid/future).
4. `reportController` passes `req.user.id` and date to `reportService`.
5. `reportService` computes exact date boundaries and executes parameterized aggregate SQL.
6. Controller returns structured `200 OK` JSON.

### 5. Which files were created or modified?
- Created: `backend/src/validators/reportValidator.js`
- Created: `backend/src/services/reportService.js`
- Created: `backend/src/controllers/reportController.js`
- Created: `backend/src/routes/reportRoutes.js`
- Created: `backend/tests/report.test.js`
- Modified: `backend/src/app.js`
- Modified: `docs/IMPLEMENTATION_NOTES.md`
- Modified: `docs/INTERVIEW_PREPARATION.md`

### 6. Which database queries were used?
```sql
-- Aggregate summary (daily uses reading_date = $2; range reports use BETWEEN $2 AND $3)
SELECT
  MAX(glucose_value)::int AS highest,
  MIN(glucose_value)::int AS lowest,
  ROUND(AVG(glucose_value), 1)::float AS average,
  COUNT(*)::int AS total_readings
FROM readings
WHERE user_id = $1 AND reading_date BETWEEN $2 AND $3;

-- Daily individual readings ordered by time slot
SELECT id, TO_CHAR(reading_date, 'YYYY-MM-DD') AS reading_date,
       time_slot, glucose_value, created_at, updated_at
FROM readings
WHERE user_id = $1 AND reading_date = $2
ORDER BY CASE time_slot
  WHEN 'Morning (fasting)' THEN 1
  WHEN 'After breakfast' THEN 2
  WHEN 'After lunch' THEN 3
  WHEN 'After dinner' THEN 4
  ELSE 5
END;
```

### 7. What validations were implemented?
- Required `date` on `/daily` and `/month-to-date` (must match `YYYY-MM-DD`, be a real calendar date, and not be in the future).
- Optional `date` on `/previous-month` (validated if provided).

### 8. What errors can occur?
- `400 Bad Request` — Missing, malformed, non-existent (e.g., `2026-02-31`), or future date.
- `401 Unauthorized` — Missing or invalid JWT.
- `500 Internal Server Error` — Unexpected DB failure.

### 9. How was the feature tested?
- Executed `npm test` (`jest --runInBand`) — **40/40 passed** (`tests/auth.test.js`: 10, `tests/reading.test.js`: 19, `tests/report.test.js`: 11).
- No-DB tests verified date boundaries (including Jan → Dec rollover and Feb 29 leap year), JWT protection, invalid dates, and future dates.
- Mocked-DB tests verified daily stats, empty state, month-to-date boundaries, previous month boundaries, and spoofed `?user_id=999` isolation.
- **Live PostgreSQL aggregate tests are still pending** until Neon is connected.

### 10. What security measures were implemented?
- Every report route requires valid JWT via `router.use(authMiddleware)`.
- `user_id` comes strictly from `req.user.id`; query/body `user_id` is ignored.
- All queries use parameterized placeholders (`$1`, `$2`, `$3`).

---

## Phase 6: Centralized Error Handling & Security Review

**Status:** Implemented & unit-tested (51/51 total Jest + Supertest tests passed; **Neon SSL/live DB configuration verification pending**)

### 1. What was implemented?
- `backend/src/utils/AppError.js` — Reusable custom error class with `statusCode`, `isOperational`, and clean stack trace capture.
- `backend/src/middleware/errorMiddleware.js` — Centralized `notFoundHandler` and 4-argument `errorHandler` handling malformed JSON, oversized payloads, JWT errors, PostgreSQL codes (`23505`, `23503`, `23514`, `22P02`, `ECONNREFUSED`), `AppError`, and unexpected `500` errors.
- `backend/src/app.js` — Integrated `notFoundHandler` + `errorHandler` at the end of the middleware chain, added `app.disable('x-powered-by')`, `express.json({ limit: '10kb' })`, and configurable `CORS_ORIGIN`.
- `backend/.env.example` — Added `CORS_ORIGIN=http://localhost:5173`.
- `backend/tests/error.test.js` — 11 tests covering 404, hidden `X-Powered-By`, malformed JSON, oversized payload, validation format, `AppError`, PostgreSQL code mapping, and production error masking.

### 2. Security Issues Found & Fixed
- **Open CORS default:** Updated `cors()` to support `CORS_ORIGIN` allowlist from `.env`.
- **Unbounded JSON body size:** Limited `express.json({ limit: '10kb' })` to defend against oversized payload abuse.
- **Framework fingerprinting header:** Disabled `X-Powered-By` via `app.disable('x-powered-by')`.
- **Inline 404/error handlers:** Replaced with centralized `errorMiddleware.js` mapping DB error codes safely and masking all internal details/stack traces on `500`.

### 3. Security Checklist Review (Current Status)
- ✅ Parameterized SQL queries (`$1`, `$2`, ...) across all services.
- ✅ `bcrypt` password hashing with salt rounds from `.env`.
- ✅ `JWT_SECRET` read strictly from `.env` (no hardcoded secret).
- ✅ JWT expiration verified on every protected request.
- ✅ User-level data isolation (`req.user.id` only; `404` for non-owned records).
- ✅ Transaction `BEGIN`/`COMMIT`/`ROLLBACK`, `FOR UPDATE` row lock, and `client.release()` in `finally`.
- ✅ Safe error responses (never return passwords, hashes, SQL queries, or stack traces).
- ⏳ **Pending Neon connection:** TLS/SSL database connection configuration (`ssl: { rejectUnauthorized: true }`) and live verification of Neon credentials/constraints.
- ℹ️ **Optional production hardening (not installed to avoid unnecessary packages):** `helmet` (extra security headers) and `express-rate-limit` (brute-force protection on `/api/auth/login`).

### 4. Tests Executed
- `npm test` (`jest --runInBand`) — **51/51 passed** across 4 suites (`auth.test.js`: 10, `reading.test.js`: 19, `report.test.js`: 11, `error.test.js`: 11).
- Live PostgreSQL error-code tests (`23505`, `23514`, `22P02`) are still **pending** until Neon is connected.

---

## Neon PostgreSQL Connection & Live Schema Verification

**Status:** Connected & live-verified against Neon PostgreSQL

- Updated `backend/src/config/db.js` to support `DATABASE_URL` with SSL (`ssl: { rejectUnauthorized: true }`) while preserving the local `DB_HOST`/`DB_PORT`/`DB_NAME`/`DB_USER`/`DB_PASSWORD` fallback.
- Stored the Neon `DATABASE_URL` strictly in local `backend/.env` (git-ignored) and added a placeholder to `backend/.env.example`. Never commit real credentials.
- Executed `npm run init-db` (`scripts/schema.sql`) against live Neon PostgreSQL — succeeded.
- Executed `scripts/migrations/001_update_time_slot_constraint.sql` — succeeded (`chk_readings_time_slot` now enforces `'Morning (fasting)'`, `'After breakfast'`, `'After lunch'`, `'After dinner'`).
- Verified `GET /api/health` returns HTTP `200` with `database.connected: true`.
- Verified live constraint enforcement inside a rolled-back transaction (zero leftover test rows):
  - Duplicate email → `23505 uq_users_email`
  - Duplicate reading slot → `23505 uq_readings_user_date_slot`
  - Out-of-range glucose (`700`) → `23514 chk_readings_glucose_range`
  - Invalid time slot (`'Midnight'`) → `23514 chk_readings_time_slot`

---

## Phase 7: Seed Script, API Documentation & README

**Status:** Completed & live-verified against Neon PostgreSQL

### 1. What was implemented?
- `backend/scripts/seed.js` — Idempotent seed script inserting one demo user (`demo@glucotrack.local`, bcrypt-hashed password) and 20 sample readings across all four time slots (`Morning (fasting)`, `After breakfast`, `After lunch`, `After dinner`) for 3 recent days and 2 days in the previous calendar month.
- `docs/API_DOCUMENTATION.md` — Complete endpoint reference for health, auth, readings CRUD, and all three reports with request/response examples and status codes.
- `backend/README.md` — Setup guide covering tech stack, installation, `.env` configuration, Neon PostgreSQL init & migration, seeding, server startup, and testing.

### 2. Why is `seed.js` safe to run multiple times?
- Uses `ON CONFLICT (email) DO NOTHING` when inserting the demo user and then queries `SELECT id FROM users WHERE email = $1`.
- Uses `ON CONFLICT (user_id, reading_date, time_slot) DO NOTHING` for every reading insert.
- Runs inside a single `BEGIN` / `COMMIT` / `ROLLBACK` transaction and releases the client in `finally`.

### 3. Live Verification Against Neon
- **Seed run 1:** Inserted demo user (`demo@glucotrack.local`) and `20` new readings (`0` skipped).
- **Seed run 2 (idempotency check):** Inserted `0` new readings (`20` duplicates skipped safely).
