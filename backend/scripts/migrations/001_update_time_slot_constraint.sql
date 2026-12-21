-- ============================================================================
-- Migration 001: Standardize time_slot label to 'Morning (fasting)'
--
-- Aligns the Phase 2 chk_readings_time_slot constraint with the canonical
-- API labels:
--   'Morning (fasting)'
--   'After breakfast'
--   'After lunch'
--   'After dinner'
--
-- Safe to run against Neon PostgreSQL after running scripts/schema.sql.
-- ============================================================================

BEGIN;

-- Update any existing rows that used the earlier label
UPDATE readings
SET time_slot = 'Morning (fasting)'
WHERE time_slot = 'Morning fasting';

-- Replace the CHECK constraint with the standardized slot labels
ALTER TABLE readings
DROP CONSTRAINT IF EXISTS chk_readings_time_slot;

ALTER TABLE readings
ADD CONSTRAINT chk_readings_time_slot
    CHECK (time_slot IN (
        'Morning (fasting)',
        'After breakfast',
        'After lunch',
        'After dinner'
    ));

COMMIT;
