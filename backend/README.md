# GlucoTrack Backend API

RESTful backend service for **GlucoTrack**, a Blood Glucose Tracking Application built with **Node.js**, **Express.js**, and **PostgreSQL** (Neon).

## Features
- User registration and login with **bcrypt** password hashing and **JWT** authentication.
- Complete CRUD APIs for blood glucose readings across four daily time slots:
  - `Morning (fasting)`
  - `After breakfast`
  - `After lunch`
  - `After dinner`
- Backend validation and database-enforced integrity constraints (whole numbers `40–600 mg/dL`, no future dates, one reading per slot per day, max 4 readings per day via transactions + `FOR UPDATE` row locking).
- SQL-aggregated **Daily**, **Month-to-Date**, and **Previous Month** reports.
- Strict user-level data isolation (`req.user.id` from verified JWT only).
- Centralized error handling (`AppError` + `errorMiddleware.js`).

## Tech Stack
- Node.js & Express.js (JavaScript ES6+)
- PostgreSQL via `pg` (supports Neon PostgreSQL with SSL)
- `bcrypt`, `jsonwebtoken`, `express-validator`, `cors`, `dotenv`
- Jest & Supertest for automated testing

## Project Structure
```text
backend/
  scripts/
    schema.sql
    initDb.js
    seed.js
    migrations/
      001_update_time_slot_constraint.sql
  src/
    config/db.js
    controllers/
    middleware/
    routes/
    services/
    utils/AppError.js
    validators/
    app.js
    server.js
  tests/
  .env.example
  package.json
  README.md
```

## Installation
```powershell
cd backend
npm install
```

## Environment Configuration
Copy `.env.example` to `.env` and fill in your values (never commit `.env`):
```powershell
cp .env.example .env
```

Required variables:
- `PORT` (default `5000`)
- `NODE_ENV` (`development` or `production`)
- `DATABASE_URL` (Neon / cloud PostgreSQL connection string with SSL) — **or** local `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`
- `JWT_SECRET` (use a long random secret)
- `JWT_EXPIRES_IN` (e.g. `1d`)
- `BCRYPT_SALT_ROUNDS` (default `10`)
- `CORS_ORIGIN` (optional comma-separated frontend origins for production)

## Neon PostgreSQL Setup, Init & Migration
1. Create a database project at [Neon](https://neon.tech) and copy its pooled connection string into `backend/.env` as `DATABASE_URL`.
2. Initialize the tables, constraints, and indexes:
   ```powershell
   npm run init-db
   ```
3. Run the time-slot standardization migration (if initializing from `scripts/schema.sql`):
   ```powershell
   node -e "const fs=require('fs'); const {pool}=require('./src/config/db'); pool.query(fs.readFileSync('scripts/migrations/001_update_time_slot_constraint.sql','utf8')).then(()=>{console.log('Migration complete'); return pool.end();});"
   ```

## Seed Demo Data
The seed script is **idempotent** (safe to run multiple times without duplicating rows):
```powershell
npm run seed
```

Default demo account (can be overridden via `SEED_DEMO_EMAIL` and `SEED_DEMO_PASSWORD` in `.env`):
- **Email:** `demo@glucotrack.local`
- **Password:** `DemoPass123`

## Running the Server
```powershell
# Development (with nodemon auto-restart)
npm run dev

# Production
npm start
```

Verify server & database health at: `GET http://localhost:5000/api/health`

## Testing
```powershell
npm test
```

The automated test suite (`jest --runInBand`) covers authentication, JWT middleware, reading CRUD, validation rules, report calculations, date boundaries, centralized error handling, and security headers using mocked DB tests so tests never mutate production data.

## Documentation
- [API Documentation](../docs/API_DOCUMENTATION.md)
- [Implementation Notes](../docs/IMPLEMENTATION_NOTES.md)
- [Interview Preparation Guide](../docs/INTERVIEW_PREPARATION.md)
