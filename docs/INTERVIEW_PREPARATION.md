# GlucoTrack – Technical Interview Preparation Guide

This guide explains the GlucoTrack backend in beginner-friendly terms, with direct comparisons to **Java & Spring Boot**.

---

## 1. Overall Project Explanation (Elevator Pitch)
"GlucoTrack is a RESTful backend API built with Node.js, Express.js, and PostgreSQL. It lets registered users log up to four blood glucose readings per day across fixed time slots (Morning fasting, After breakfast, After lunch, After dinner) and generate daily, month-to-date, and previous monthly reports. Security is enforced with bcrypt password hashing, JWT authentication, parameterized SQL queries, and strict user-level data isolation."

---

## 2. Backend Architecture (Spring Boot vs Express.js)

| Concept | Spring Boot (Java) | Express.js (Node.js) | Role in GlucoTrack |
|---|---|---|---|
| Entry point | `@SpringBootApplication main()` | `src/server.js` | Loads env vars, tests DB, starts HTTP server |
| App configuration | Auto-config + `WebMvcConfigurer` | `src/app.js` | Registers middleware, routes, 404/error handlers |
| Routes | `@RequestMapping` / `@GetMapping` | `src/routes/*.js` | Maps HTTP methods & URLs to controllers |
| Controllers | `@RestController` | `src/controllers/*.js` | Reads `req`, calls service, sends `res` JSON |
| Services | `@Service` | `src/services/*.js` | Contains business logic and DB queries |
| Validation | `@Valid` / Bean Validation | `src/validators/*.js` (`express-validator`) | Validates incoming request data |
| Filters / Interceptors | `OncePerRequestFilter` / Spring Security | `src/middleware/*.js` | Auth verification & centralized error handling |
| DB Connection Pool | HikariCP (`DataSource`) | `pg.Pool` (`src/config/db.js`) | Reuses PostgreSQL connections across requests |
| Config file | `application.properties` / `.yml` | `.env` loaded by `dotenv` | Stores ports, DB credentials, JWT secrets |
| Actuator Health | `/actuator/health` | `GET /api/health` | Verifies server and database status |

### Why separate `app.js` and `server.js`?
- **`app.js`** configures Express (middleware + routes) and exports the `app` object.
- **`server.js`** starts listening on a port (`app.listen(PORT)`).
- In automated tests (Jest + Supertest), tests import `app.js` directly. That way, tests don't collide on port `5000` or leave a hanging server process open.

---

## 3. PostgreSQL Connection Pooling (`pg.Pool`)
Opening a new database connection for every HTTP request is slow because it involves a TCP handshake, authentication, and PostgreSQL process setup.
- **`pg.Pool`** keeps up to `max: 10` reusable connections open.
- When `pool.query(...)` runs, it borrows an idle connection, runs the SQL query, and returns it to the pool automatically.
- `idleTimeoutMillis: 30000` closes unused connections after 30 seconds to free resources.
- `connectionTimeoutMillis: 5000` prevents requests from hanging forever if PostgreSQL is down.

---

## 4. Phase 1 Interview Questions & Answers

**Q1: Why did you use raw SQL with `pg` instead of an ORM like Prisma or Sequelize?**
> Using raw SQL with `pg` gives full control over queries, PostgreSQL constraints, indexes, transactions, and aggregate functions (`MAX`, `MIN`, `AVG`, `COUNT`, `ROUND`). It also makes parameterized queries transparent and avoids extra abstraction overhead for a focused two-table schema.

**Q2: What is the difference between `.env` and `.env.example`?**
> `.env` holds real secrets and local credentials and is listed in `.gitignore` so it is never pushed to GitHub. `.env.example` is a safe template committed to the repo showing other developers which environment variables are required.

**Q3: Why does `GET /api/health` return `503` instead of `500` when the database is unreachable?**
> `503 Service Unavailable` accurately tells load balancers, Docker, or monitoring tools that the API server process is alive, but a critical dependency (PostgreSQL) is temporarily unavailable.

**Q4: What is middleware in Express.js?**
> Middleware is a function with the signature `(req, res, next)` that runs between receiving an HTTP request and sending a response. Examples in Phase 1 include `cors()` (adds Cross-Origin Resource Sharing headers) and `express.json()` (parses JSON request bodies into `req.body`, similar to Jackson in Spring Boot).

---

## 5. Phase 2: PostgreSQL Database Design

### Tables & Relationship
GlucoTrack uses two normalized relational tables in a **one-to-many (1:N)** relationship:
- One **user** (`users`) can have zero or many **readings** (`readings`).
- Every reading belongs to exactly one user via `readings.user_id → users.id`.

```
users (1) ────────< (N) readings
  id (PK)             id (PK)
  name                user_id (FK -> users.id)
  email (UNIQUE)      reading_date
  password            time_slot
  created_at          glucose_value
                      created_at
                      updated_at
```

### Spring Boot / JPA vs Raw PostgreSQL DDL
| Concept | Spring Boot / JPA | GlucoTrack (`schema.sql`) |
|---|---|---|
| Table definition | `@Entity` + `@Table` | `CREATE TABLE IF NOT EXISTS` |
| Auto-increment ID | `@GeneratedValue(strategy = IDENTITY)` | `SERIAL PRIMARY KEY` |
| Relationship | `@ManyToOne` + `@JoinColumn(name = "user_id")` | `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE` |
| Unique column/tuple | `@UniqueConstraint` | `CONSTRAINT ... UNIQUE (...)` |
| Value range | `@Min(40) @Max(600)` (app only) | `CHECK (glucose_value BETWEEN 40 AND 600)` (DB enforced) |
| Enum/allowed values | `@Enumerated` | `CHECK (time_slot IN (...))` |
| Schema migration/init | Flyway / Liquibase / `ddl-auto` | `scripts/schema.sql` + `scripts/initDb.js` |

### Why Each Constraint Matters
- **`SERIAL PRIMARY KEY`:** Gives every row a unique, auto-incrementing integer ID.
- **`UNIQUE (email)` (`uq_users_email`):** Prevents duplicate user accounts at the database level.
- **`FOREIGN KEY (user_id) ... ON DELETE CASCADE` (`fk_readings_user`):** Guarantees a reading can never point to a fake user, and automatically cleans up readings if a user is deleted.
- **`UNIQUE (user_id, reading_date, time_slot)` (`uq_readings_user_date_slot`):** Prevents a user from saving two `"After lunch"` readings on the same date—even if two requests hit the server simultaneously (race condition safety).
- **`CHECK (glucose_value BETWEEN 40 AND 600)` (`chk_readings_glucose_range`):** Blocks medically invalid values directly in PostgreSQL, in addition to backend validation.
- **`CHECK (time_slot IN (...))` (`chk_readings_time_slot`):** Guarantees consistent slot names so reports and duplicate checks work reliably.

### Why Indexes Matter
Think of a database index like the index at the back of a textbook:
- Without an index, PostgreSQL performs a **Sequential Scan** (reads every row in `readings`).
- **`idx_readings_user_id`:** Fast lookup of a single user's readings.
- **`idx_readings_reading_date`:** Fast filtering by date.
- **`idx_readings_user_date (user_id, reading_date DESC)`:** A **composite index** tailored for GlucoTrack's most frequent queries—fetching a user's readings in reverse chronological order and computing daily/monthly reports.

### Phase 2 Interview Questions & Answers

**Q5: Why enforce unique time slots with a database `UNIQUE` constraint instead of just doing a `SELECT` check in Node.js?**
> A `SELECT` check alone has a **race condition**: if a user double-clicks Save, two requests can both run `SELECT`, see no row exists, and both try to `INSERT`. A PostgreSQL `UNIQUE` constraint is atomic—the database guarantees only one insert succeeds and returns error code `23505` for the second.

**Q6: What does `ON DELETE CASCADE` do?**
> If a row in `users` is deleted, PostgreSQL automatically deletes all rows in `readings` referencing that `user_id`. This maintains referential integrity and avoids orphaned records.

**Q7: Why use `TIMESTAMPTZ` instead of `TIMESTAMP`?**
> `TIMESTAMPTZ` stores timestamps with timezone awareness (internally in UTC), avoiding bugs when the server, database (e.g., Neon), and users are in different timezones.

**Q8: What is the difference between a single-column index and a composite index?**
> A single-column index speeds up queries filtering by one column (`user_id` or `reading_date`). A composite index on `(user_id, reading_date DESC)` lets PostgreSQL quickly locate one user's rows **and** already have them sorted by date for range scans and reports.

---

## 6. Phase 3: Authentication, bcrypt & JWT

### How Registration Works
1. Client sends `name`, `email`, `password` to `POST /api/auth/register`.
2. `express-validator` checks required fields, email format, and password length (min 8).
3. `authService` checks if the email already exists (`SELECT id FROM users WHERE email = $1`).
4. `bcrypt.hash(password, saltRounds)` generates a random salt and produces a one-way hash.
5. PostgreSQL stores the hash and returns safe columns (`id, name, email, created_at`) — never the password.
6. Client receives `201 Created`.

### How bcrypt Hashing Works
- **One-way hash:** You cannot "decrypt" a bcrypt hash back to the original password.
- **Automatic salt:** Two users with the exact same password get *different* hashes because bcrypt embeds a unique random salt in every hash.
- **Cost factor (`BCRYPT_SALT_ROUNDS=10`):** Controls how slow the hashing is (making brute-force attacks expensive).
- **During login:** `bcrypt.compare(plainPassword, storedHash)` extracts the salt from `storedHash`, hashes `plainPassword` with that same salt, and safely compares the result.

### How JWT Works
A JWT has three Base64URL-encoded parts separated by dots: `Header.Payload.Signature`
- **Header:** Algorithm (`HS256`) and token type (`JWT`).
- **Payload:** Claims — in GlucoTrack, `{ userId: user.id, iat, exp }`. (Note: **Base64-encoded, NOT encrypted**, so never store passwords or secrets in a JWT!)
- **Signature:** Computed using `JWT_SECRET`. If anyone tampers with `userId` in the payload, `jwt.verify()` fails because the signature no longer matches.

### Authentication vs. Authorization
- **Authentication (AuthN):** *"Who are you?"* — Verified by login (`bcrypt.compare`) and `authMiddleware` (`jwt.verify`).
- **Authorization (AuthZ):** *"What are you allowed to access?"* — Enforced in Phase 4/6 by scoping every SQL query with `WHERE user_id = $1` using `req.user.id` from the verified JWT.

### HTTP Status Codes Used in Phase 3
- `200 OK` — Login succeeded / `/api/auth/me` authorized.
- `201 Created` — New user account created.
- `400 Bad Request` — Validation failed (missing fields, invalid email, short password).
- `401 Unauthorized` — Wrong credentials, missing/invalid/expired JWT.
- `409 Conflict` — Email already registered.
- `500 Internal Server Error` — Missing `JWT_SECRET` or unexpected server failure.

### Spring Security (Java) vs. Express.js JWT
| Concept | Spring Boot / Spring Security | GlucoTrack (Express.js) |
|---|---|---|
| Password hashing | `BCryptPasswordEncoder` | `bcrypt.hash()` / `bcrypt.compare()` |
| Token filter | `OncePerRequestFilter` (`JwtAuthenticationFilter`) | `authMiddleware` (`(req, res, next)`) |
| Current user holder | `SecurityContextHolder.getContext().getAuthentication()` | `req.user = { id: decoded.userId }` |
| Validation | `@Valid` + `@Email` / `@Size(min = 8)` | `express-validator` rules |
| JWT library | `jjwt` (`Jwts.builder()` / `Jwts.parser()`) | `jsonwebtoken` (`jwt.sign()` / `jwt.verify()`) |
| Duplicate error handling | `@RestControllerAdvice` | Service `statusCode: 409` / error middleware |

### Phase 3 Interview Questions & Answers

**Q9: Why do you return `"Invalid email or password."` for both a missing email and a wrong password?**
> To prevent **user enumeration attacks**. If an API returned `"Email not found"` vs `"Wrong password"`, an attacker could discover which email addresses are registered in the system.

**Q10: Why shouldn't you put the user's password or sensitive health data inside a JWT payload?**
> A JWT payload is only Base64URL-encoded, not encrypted—anyone who obtains the token can decode and read it. We only put `{ userId }` inside the payload and verify its integrity via the server-side signature.

**Q11: What happens if two users register with the same email at the exact same millisecond?**
> Even if both requests pass the `SELECT` check simultaneously, PostgreSQL's `UNIQUE (email)` constraint (`uq_users_email`) blocks the second `INSERT` with error code `23505`. Our `authService` catches `23505` and cleanly returns HTTP `409 Conflict`.

**Q12: Why do we use `req.user.id` instead of accepting `user_id` from `req.body`?**
> A client can easily tamper with `req.body`. Reading `req.user.id` from a **cryptographically verified JWT** guarantees a user can only ever read, edit, or delete their own data.

---

## 7. Phase 4: Reading CRUD, Transactions & Concurrency Control

### How the 4-Readings-Per-Day Race Condition Is Prevented
A naive `COUNT(*)` followed by `INSERT` is **not** thread/concurrency-safe:
- Request A runs `COUNT(*)` → gets `3`.
- Request B runs `COUNT(*)` at the same time → also gets `3`.
- Both insert → user now has **5 readings**!

**GlucoTrack's solution (`readingService.js`):**
1. Acquire a dedicated client from `pg.Pool` (`const client = await db.pool.connect()`).
2. Start a transaction (`BEGIN`).
3. Lock the parent user row: `SELECT id FROM users WHERE id = $1 FOR UPDATE`.
   - PostgreSQL holds an exclusive row-level lock on that user's row until `COMMIT` or `ROLLBACK`.
   - Request B waits cleanly at step 3 until Request A finishes.
4. Check duplicate slot and `COUNT(*) < 4`.
5. Run `INSERT` or `UPDATE`.
6. Call `COMMIT` (or `ROLLBACK` in `catch`), and **always** call `client.release()` in `finally` to avoid leaking pool connections.

### Spring Boot vs Express.js Transaction Comparison
| Concept | Spring Boot / JPA | GlucoTrack (`pg`) |
|---|---|---|
| Transaction boundary | `@Transactional` | Manual `BEGIN` / `COMMIT` / `ROLLBACK` |
| Pessimistic row lock | `@Lock(LockModeType.PESSIMISTIC_WRITE)` | `SELECT ... FOR UPDATE` |
| Connection cleanup | Managed by Spring | `finally { client.release(); }` |
| Current user scoping | `@AuthenticationPrincipal` | `req.user.id` in every `WHERE user_id = $...` |

### Why Return `404` Instead of `403` for Another User's Reading?
Returning `403 Forbidden` confirms that reading ID `99` *exists* in the database (it just belongs to someone else). Returning `404 Not Found` from `WHERE id = $1 AND user_id = $2` hides whether the ID belongs to another user or doesn't exist at all.

### Phase 4 Interview Questions & Answers

**Q13: Why do you use `client = await pool.connect()` instead of `pool.query()` for transactions?**
> `pool.query()` may run each SQL statement on a *different* connection from the pool. A transaction (`BEGIN`, queries, `COMMIT`/`ROLLBACK`) must run on the **same single database connection**, so we borrow one with `pool.connect()` and return it in `finally { client.release(); }`.

**Q14: What happens if you forget `client.release()` in a `finally` block?**
> The connection stays permanently checked out. After 10 requests (`max: 10` in `db.js`), the entire pool becomes exhausted and every future API request hangs and times out.

**Q15: Why keep both a pre-check for duplicate time slots AND a PostgreSQL `UNIQUE` constraint (`23505`)?**
> The pre-check gives a clean, readable error path during normal requests, while the `UNIQUE` constraint guarantees atomic protection at the database level if two requests collide simultaneously. Catching `23505` converts the DB error into a friendly `409 Conflict`.

**Q16: Why use `TO_CHAR(reading_date, 'YYYY-MM-DD')` in SQL?**
> By default, `node-postgres` converts PostgreSQL `DATE` values into JavaScript `Date` objects using the server's local timezone, which can shift a date by one day when serialized to JSON (`toISOString()`). `TO_CHAR` returns the exact `'YYYY-MM-DD'` string safely.

---

## 8. Phase 5: Glucose Reports, SQL Aggregates & Date Boundaries

### How Each Report Works
1. **Daily Report (`GET /api/reports/daily?date=YYYY-MM-DD`):** Returns summary stats (`highest`, `lowest`, `average`, `total_readings`) plus the list of individual readings for that date ordered by meal slot.
2. **Month-to-Date Report (`GET /api/reports/month-to-date?date=YYYY-MM-DD`):** Automatically derives `startDate = YYYY-MM-01` and aggregates all readings from day 1 through the selected date (`BETWEEN startDate AND endDate`, inclusive).
3. **Previous Month Report (`GET /api/reports/previous-month`):** Calculates the first and last day of the previous complete calendar month (handling year rollovers and leap years automatically) and aggregates readings within that range.

### Why Use PostgreSQL Aggregate Functions?
Instead of running `SELECT * FROM readings` and calculating `max`, `min`, `avg` in JavaScript:
- `MAX(glucose_value)` finds the peak reading inside PostgreSQL.
- `MIN(glucose_value)` finds the lowest reading.
- `ROUND(AVG(glucose_value), 1)` computes the exact mean rounded to 1 decimal place.
- `COUNT(*)` counts matching rows.
- Doing this in SQL reduces network payload size to a single row and lets PostgreSQL use our composite index `idx_readings_user_date (user_id, reading_date DESC)`.

### Phase 5 Interview Questions & Answers

**Q17: Why did you calculate `prevMonth` and `lastDay` with pure calendar math instead of `date.setMonth(date.getMonth() - 1)`?**
> `date.setMonth(m - 1)` has a famous JavaScript bug: subtracting 1 month from March 31 produces March 2/3 because February doesn't have 31 days. Using `new Date(prevYear, prevMonth, 0).getDate()` reliably returns the exact last day of any month (`28`, `29`, `30`, or `31`), including leap years and January-to-December rollovers.

**Q18: What does PostgreSQL return for `MAX()`, `MIN()`, `AVG()`, and `COUNT()` when zero rows match?**
> `COUNT(*)` returns `0`, while `MAX()`, `MIN()`, and `AVG()` return `NULL`. Our `formatSummaryStats()` helper preserves this cleanly so the frontend receives `{ highest: null, lowest: null, average: null, total_readings: 0 }` instead of crashing or showing `NaN`.

**Q19: How does `BETWEEN $2 AND $3` work with `DATE` columns in PostgreSQL?**
> `BETWEEN` in SQL is **inclusive on both ends** (`reading_date >= $2 AND reading_date <= $3`). Because `reading_date` has type `DATE` (no time-of-day component), there is no risk of missing readings taken at `23:59:59` on the last day of the month.

---

## 9. Phase 6: Centralized Error Handling & Middleware Order

### Express Middleware Execution Order (Why Order Matters!)
1. `cors(corsOptions)` — Checks allowed origins.
2. `express.json({ limit: '10kb' })` — Parses JSON body (forwards `SyntaxError` / `entity.too.large` straight to error middleware).
3. Routes (`/api/health`, `/api/auth`, `/api/readings`, `/api/reports`).
4. `notFoundHandler` — Runs **only** if no route matched; calls `next(new AppError(..., 404))`.
5. `errorHandler(err, req, res, next)` — Must be **last** and must accept **all 4 parameters** so Express recognizes it as error middleware.

### Spring Boot vs Express.js Error Handling
| Concept | Spring Boot | GlucoTrack (Express.js) |
|---|---|---|
| Custom exception | `class ResourceNotFoundException extends RuntimeException` | `class AppError extends Error` |
| Global handler | `@RestControllerAdvice` + `@ExceptionHandler` | `errorHandler(err, req, res, next)` |
| 404 fallback | `NoHandlerFoundException` | `notFoundHandler` |

### Phase 6 Interview Questions & Answers

**Q20: Why must `errorHandler` have exactly 4 parameters `(err, req, res, next)` even if `next` is unused?**
> Express inspects `fn.length` (the number of declared parameters). A 3-parameter function is treated as regular middleware; only a **4-parameter** function is invoked when `next(err)` is called or an error is thrown.

**Q21: Why should production APIs never return `err.stack` or raw PostgreSQL error messages?**
> Stack traces and DB error messages reveal internal file paths, table names, constraint names, SQL queries, and library versions—information attackers use to craft targeted exploits. Clients should receive only a clean, generic message and HTTP status code, while details stay in server logs.

**Q22: What is the difference between operational errors and programmer errors?**
> **Operational errors** are expected runtime situations (invalid input, wrong password, duplicate email, reading not found). We mark them with `AppError` (`isOperational: true`) and return their exact safe message. **Programmer errors** (bugs, undefined variables) are unexpected—we log them on the server and return a generic `500 Internal server error.`.

---

## 10. Phase 7: Idempotent Database Seeding

**What does "idempotent" mean in backend engineering?**
An operation is **idempotent** if running it once or running it 10 times produces the exact same database state without errors or duplicate data.

In `backend/scripts/seed.js`:
- `INSERT INTO users ... ON CONFLICT (email) DO NOTHING` ensures the demo user is created only once.
- `INSERT INTO readings ... ON CONFLICT (user_id, reading_date, time_slot) DO NOTHING` ensures sample readings are never duplicated.
- The password is hashed with `bcrypt` before inserting, matching production auth logic.
- Both `SEED_DEMO_EMAIL` and `SEED_DEMO_PASSWORD` can be overridden via environment variables.

### Quick Interview Q&A

**Q23: How did you make your seed script safe to re-run?**
> I used PostgreSQL's `ON CONFLICT (...) DO NOTHING` clause against our unique constraints (`uq_users_email` and `uq_readings_user_date_slot`) inside a transaction (`BEGIN` / `COMMIT` / `ROLLBACK`). Running `npm run seed` a second time inserted `0` new rows and skipped all `20` existing readings cleanly.
