const path = require('path');
const bcrypt = require('bcrypt');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const { pool } = require('../src/config/db');

const DEMO_USER = {
  name: 'Demo User',
  email: (process.env.SEED_DEMO_EMAIL || 'demo@glucotrack.local').trim().toLowerCase(),
  password: process.env.SEED_DEMO_PASSWORD || 'DemoPass123',
};

const pad2 = (n) => String(n).padStart(2, '0');

const formatLocalDate = (date) =>
  `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;

/**
 * Generates sample readings across all four time slots for:
 * - Several days in the current month (up to today, never in the future)
 * - Several days in the previous calendar month (for previous-month report)
 */
const buildSampleReadings = () => {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  const prevMonthDate = (day) => {
    const prevYear = now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
    const prevMonth = now.getMonth() === 0 ? 11 : now.getMonth() - 1;
    return formatLocalDate(new Date(prevYear, prevMonth, day));
  };

  const readingDates = [
    // Current month (always <= today)
    formatLocalDate(today),
  ];

  // Add yesterday and 2 days ago if still within a valid past date
  for (const offset of [1, 2]) {
    const d = new Date(today);
    d.setDate(today.getDate() - offset);
    readingDates.push(formatLocalDate(d));
  }

  // Add two days in the previous calendar month so /api/reports/previous-month has data
  readingDates.push(prevMonthDate(10));
  readingDates.push(prevMonthDate(20));

  const slotTemplates = [
    { time_slot: 'Morning (fasting)', values: [92, 96, 89, 101, 94] },
    { time_slot: 'After breakfast', values: [132, 145, 128, 138, 141] },
    { time_slot: 'After lunch', values: [124, 136, 119, 131, 129] },
    { time_slot: 'After dinner', values: [118, 126, 115, 122, 120] },
  ];

  const rows = [];
  readingDates.forEach((readingDate, idx) => {
    slotTemplates.forEach((template) => {
      rows.push({
        reading_date: readingDate,
        time_slot: template.time_slot,
        glucose_value: template.values[idx % template.values.length],
      });
    });
  });

  return rows;
};

/**
 * Idempotent seed script for GlucoTrack.
 * Safe to run multiple times without creating duplicate users or readings.
 *
 * Usage:
 *   npm run seed
 */
const seedDatabase = async () => {
  const saltRounds = Number(process.env.BCRYPT_SALT_ROUNDS) || 10;
  const hashedPassword = await bcrypt.hash(DEMO_USER.password, saltRounds);
  const sampleReadings = buildSampleReadings();

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // Insert demo user if not already present (idempotent)
    await client.query(
      `INSERT INTO users (name, email, password)
       VALUES ($1, $2, $3)
       ON CONFLICT (email) DO NOTHING`,
      [DEMO_USER.name, DEMO_USER.email, hashedPassword]
    );

    const userResult = await client.query(
      'SELECT id, email FROM users WHERE email = $1',
      [DEMO_USER.email]
    );

    const demoUserId = userResult.rows[0].id;
    let insertedCount = 0;

    // Insert sample readings for all four time slots (skip duplicates safely)
    for (const reading of sampleReadings) {
      const result = await client.query(
        `INSERT INTO readings (user_id, reading_date, time_slot, glucose_value)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (user_id, reading_date, time_slot) DO NOTHING`,
        [demoUserId, reading.reading_date, reading.time_slot, reading.glucose_value]
      );
      insertedCount += result.rowCount;
    }

    await client.query('COMMIT');
    console.log(
      `Seed completed safely. Demo user ID: ${demoUserId} (${DEMO_USER.email}). ` +
        `New readings inserted: ${insertedCount} (skipped duplicates: ${sampleReadings.length - insertedCount}).`
    );
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Seed failed. Transaction rolled back:', error.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
};

seedDatabase();
