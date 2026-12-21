-- ============================================================================
-- GlucoTrack PostgreSQL Database Schema
-- Phase 2: Users and Readings tables, constraints, and indexes
--
-- Safe to run multiple times (idempotent) using IF NOT EXISTS.
-- Compatible with local PostgreSQL and Neon PostgreSQL.
-- ============================================================================

-- 1. USERS TABLE
-- Stores registered user accounts.
CREATE TABLE IF NOT EXISTS users (
    id          SERIAL PRIMARY KEY,
    name        VARCHAR(100) NOT NULL,
    email       VARCHAR(255) NOT NULL,
    password    VARCHAR(255) NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    -- Ensures no two accounts can register with the same email address
    CONSTRAINT uq_users_email UNIQUE (email),

    -- Prevents blank/whitespace-only names, emails, or passwords
    CONSTRAINT chk_users_name_not_blank CHECK (LENGTH(TRIM(name)) > 0),
    CONSTRAINT chk_users_email_not_blank CHECK (LENGTH(TRIM(email)) > 0),
    CONSTRAINT chk_users_password_not_blank CHECK (LENGTH(TRIM(password)) > 0)
);

-- 2. READINGS TABLE
-- Stores blood glucose readings belonging to a user.
CREATE TABLE IF NOT EXISTS readings (
    id             SERIAL PRIMARY KEY,
    user_id        INTEGER NOT NULL,
    reading_date   DATE NOT NULL,
    time_slot      VARCHAR(30) NOT NULL,
    glucose_value  INTEGER NOT NULL,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    -- Foreign key linking each reading to its owner in users.
    -- ON DELETE CASCADE automatically removes a user's readings if the user is deleted.
    CONSTRAINT fk_readings_user
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE,

    -- Business Rule 3: Only one reading per time slot per day for each user.
    -- Enforced at the database level to stay safe even under concurrent requests.
    CONSTRAINT uq_readings_user_date_slot
        UNIQUE (user_id, reading_date, time_slot),

    -- Business Rule 2: Glucose value must be a whole number between 40 and 600 mg/dl.
    CONSTRAINT chk_readings_glucose_range
        CHECK (glucose_value BETWEEN 40 AND 600),

    -- Only allow the four approved time slots.
    CONSTRAINT chk_readings_time_slot
        CHECK (time_slot IN (
            'Morning fasting',
            'After breakfast',
            'After lunch',
            'After dinner'
        ))
);

-- 3. INDEXES
-- Speeds up queries that filter readings by user_id (e.g., GET /api/readings).
CREATE INDEX IF NOT EXISTS idx_readings_user_id
    ON readings (user_id);

-- Speeds up queries that filter readings by reading_date (e.g., date lookups).
CREATE INDEX IF NOT EXISTS idx_readings_reading_date
    ON readings (reading_date);

-- Composite index for the most common query pattern:
-- fetching one user's readings for a specific day or date range (daily/monthly reports).
CREATE INDEX IF NOT EXISTS idx_readings_user_date
    ON readings (user_id, reading_date DESC);
