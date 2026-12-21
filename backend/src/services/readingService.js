const db = require('../config/db');

const MAX_READINGS_PER_DAY = 4;

/**
 * Helper to create an Error with an HTTP statusCode.
 */
const createHttpError = (statusCode, message) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

/**
 * Creates a new blood glucose reading for the authenticated user.
 *
 * Uses a PostgreSQL transaction with row-level locking on the parent user row:
 *   SELECT id FROM users WHERE id = $1 FOR UPDATE
 *
 * Why lock the user row?
 * If the same user fires two concurrent POST requests (e.g., double-clicking Save),
 * the second transaction waits until the first commits or rolls back.
 * That prevents both requests from seeing COUNT(*) = 3 and inserting a 5th reading.
 */
const createReading = async (userId, { reading_date, time_slot, glucose_value }) => {
  const client = await db.pool.connect();

  try {
    await client.query('BEGIN');

    // Lock the parent user row to serialize concurrent reading writes for this user
    const userCheck = await client.query(
      'SELECT id FROM users WHERE id = $1 FOR UPDATE',
      [userId]
    );

    if (userCheck.rows.length === 0) {
      throw createHttpError(404, 'User not found.');
    }

    // Rule 3: Check if this slot already exists for the user on this date
    const slotCheck = await client.query(
      `SELECT id
       FROM readings
       WHERE user_id = $1 AND reading_date = $2 AND time_slot = $3`,
      [userId, reading_date, time_slot]
    );

    if (slotCheck.rows.length > 0) {
      throw createHttpError(
        409,
        `You already have a ${time_slot} reading for this date.`
      );
    }

    // Rule 4: Enforce maximum 4 readings per user per day
    const countResult = await client.query(
      `SELECT COUNT(*)::int AS count
       FROM readings
       WHERE user_id = $1 AND reading_date = $2`,
      [userId, reading_date]
    );

    if (countResult.rows[0].count >= MAX_READINGS_PER_DAY) {
      throw createHttpError(400, 'You can add only 4 readings per day.');
    }

    // Insert the new reading using parameterized SQL
    const insertResult = await client.query(
      `INSERT INTO readings (user_id, reading_date, time_slot, glucose_value)
       VALUES ($1, $2, $3, $4)
       RETURNING id, user_id, TO_CHAR(reading_date, 'YYYY-MM-DD') AS reading_date,
                 time_slot, glucose_value, created_at, updated_at`,
      [userId, reading_date, time_slot, Number(glucose_value)]
    );

    await client.query('COMMIT');
    return insertResult.rows[0];
  } catch (error) {
    await client.query('ROLLBACK');

    // Handle PostgreSQL unique-constraint violation (e.g., concurrent duplicate slot)
    if (error.code === '23505') {
      throw createHttpError(
        409,
        `You already have a ${time_slot} reading for this date.`
      );
    }

    throw error;
  } finally {
    client.release();
  }
};

/**
 * Returns all readings belonging to the authenticated user,
 * ordered by most recent date first.
 */
const getAllReadings = async (userId) => {
  const result = await db.query(
    `SELECT id, user_id, TO_CHAR(reading_date, 'YYYY-MM-DD') AS reading_date,
            time_slot, glucose_value, created_at, updated_at
     FROM readings
     WHERE user_id = $1
     ORDER BY reading_date DESC, created_at DESC`,
    [userId]
  );

  return result.rows;
};

/**
 * Returns a single reading belonging to the authenticated user.
 * Returns 404 both when the reading does not exist and when it belongs to another user.
 */
const getReadingById = async (userId, readingId) => {
  const result = await db.query(
    `SELECT id, user_id, TO_CHAR(reading_date, 'YYYY-MM-DD') AS reading_date,
            time_slot, glucose_value, created_at, updated_at
     FROM readings
     WHERE id = $1 AND user_id = $2`,
    [readingId, userId]
  );

  if (result.rows.length === 0) {
    throw createHttpError(404, 'Reading not found.');
  }

  return result.rows[0];
};

/**
 * Updates an existing reading belonging to the authenticated user.
 * Runs inside a transaction with user row locking so moving a reading
 * to another date or slot cannot violate the daily limit or duplicate-slot rule.
 */
const updateReading = async (userId, readingId, updates) => {
  const client = await db.pool.connect();

  try {
    await client.query('BEGIN');

    // Lock parent user row to prevent concurrent daily-limit race conditions
    await client.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [userId]);

    // Fetch existing reading scoped strictly to the authenticated user
    const existingResult = await client.query(
      `SELECT id, user_id, TO_CHAR(reading_date, 'YYYY-MM-DD') AS reading_date,
              time_slot, glucose_value
       FROM readings
       WHERE id = $1 AND user_id = $2`,
      [readingId, userId]
    );

    if (existingResult.rows.length === 0) {
      throw createHttpError(404, 'Reading not found.');
    }

    const existing = existingResult.rows[0];
    const nextDate = updates.reading_date !== undefined ? updates.reading_date : existing.reading_date;
    const nextSlot = updates.time_slot !== undefined ? updates.time_slot : existing.time_slot;
    const nextValue =
      updates.glucose_value !== undefined
        ? Number(updates.glucose_value)
        : existing.glucose_value;

    // If date or slot changed, verify the target slot isn't already taken
    if (nextDate !== existing.reading_date || nextSlot !== existing.time_slot) {
      const slotCheck = await client.query(
        `SELECT id
         FROM readings
         WHERE user_id = $1 AND reading_date = $2 AND time_slot = $3 AND id <> $4`,
        [userId, nextDate, nextSlot, readingId]
      );

      if (slotCheck.rows.length > 0) {
        throw createHttpError(
          409,
          `You already have a ${nextSlot} reading for this date.`
        );
      }
    }

    // If moving to a different date, verify the target date won't exceed 4 readings
    if (nextDate !== existing.reading_date) {
      const countResult = await client.query(
        `SELECT COUNT(*)::int AS count
         FROM readings
         WHERE user_id = $1 AND reading_date = $2`,
        [userId, nextDate]
      );

      if (countResult.rows[0].count >= MAX_READINGS_PER_DAY) {
        throw createHttpError(400, 'You can add only 4 readings per day.');
      }
    }

    const updateResult = await client.query(
      `UPDATE readings
       SET reading_date = $1,
           time_slot = $2,
           glucose_value = $3,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $4 AND user_id = $5
       RETURNING id, user_id, TO_CHAR(reading_date, 'YYYY-MM-DD') AS reading_date,
                 time_slot, glucose_value, created_at, updated_at`,
      [nextDate, nextSlot, nextValue, readingId, userId]
    );

    await client.query('COMMIT');
    return updateResult.rows[0];
  } catch (error) {
    await client.query('ROLLBACK');

    if (error.code === '23505') {
      const slotLabel = updates.time_slot || 'selected slot';
      throw createHttpError(
        409,
        `You already have a ${slotLabel} reading for this date.`
      );
    }

    throw error;
  } finally {
    client.release();
  }
};

/**
 * Deletes a reading belonging to the authenticated user.
 * Returns 404 when the reading does not exist or belongs to another user.
 */
const deleteReading = async (userId, readingId) => {
  const result = await db.query(
    `DELETE FROM readings
     WHERE id = $1 AND user_id = $2
     RETURNING id`,
    [readingId, userId]
  );

  if (result.rows.length === 0) {
    throw createHttpError(404, 'Reading not found.');
  }

  return result.rows[0];
};

module.exports = {
  createReading,
  getAllReadings,
  getReadingById,
  updateReading,
  deleteReading,
};
