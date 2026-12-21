const db = require('../config/db');
const { getTodayDateString } = require('../validators/reportValidator');

const pad2 = (num) => String(num).padStart(2, '0');

/**
 * Calculates the first day of the month for a given YYYY-MM-DD date string.
 * Example: '2026-12-21' -> '2026-12-01'
 */
const getMonthStartDate = (dateStr) => {
  const [year, month] = dateStr.split('-');
  return `${year}-${month}-01`;
};

/**
 * Calculates the start and end dates (YYYY-MM-DD) of the complete previous
 * calendar month relative to referenceDateStr (defaults to today).
 *
 * Uses pure calendar math to avoid timezone-shift bugs:
 * - '2026-12-21' -> { startDate: '2026-11-01', endDate: '2026-11-30' }
 * - '2026-01-15' -> { startDate: '2025-12-01', endDate: '2025-12-31' }
 * - '2024-03-10' -> { startDate: '2024-02-01', endDate: '2024-02-29' } (leap year)
 */
const getPreviousMonthDateRange = (referenceDateStr = getTodayDateString()) => {
  const [year, month] = referenceDateStr.split('-').map(Number);

  const prevYear = month === 1 ? year - 1 : year;
  const prevMonth = month === 1 ? 12 : month - 1;

  // In JS Date, day 0 of month N is the last day of month N-1.
  // Since prevMonth is 1-based (1..12), new Date(prevYear, prevMonth, 0)
  // gives the exact last day of prevMonth (handling 28/29/30/31 automatically).
  const lastDay = new Date(prevYear, prevMonth, 0).getDate();

  return {
    startDate: `${prevYear}-${pad2(prevMonth)}-01`,
    endDate: `${prevYear}-${pad2(prevMonth)}-${pad2(lastDay)}`,
  };
};

/**
 * Normalizes aggregate row statistics so empty results always return a
 * friendly structure with total_readings: 0 and null stats.
 */
const formatSummaryStats = (row) => {
  const totalReadings = Number(row?.total_readings || 0);

  if (totalReadings === 0) {
    return {
      highest: null,
      lowest: null,
      average: null,
      total_readings: 0,
    };
  }

  return {
    highest: row.highest !== null ? Number(row.highest) : null,
    lowest: row.lowest !== null ? Number(row.lowest) : null,
    average: row.average !== null ? Number(Number(row.average).toFixed(1)) : null,
    total_readings: totalReadings,
  };
};

/**
 * Daily report for the authenticated user on a specific date.
 * Returns summary statistics plus individual readings ordered by time slot.
 */
const getDailyReport = async (userId, date) => {
  const statsResult = await db.query(
    `SELECT
       MAX(glucose_value)::int AS highest,
       MIN(glucose_value)::int AS lowest,
       ROUND(AVG(glucose_value), 1)::float AS average,
       COUNT(*)::int AS total_readings
     FROM readings
     WHERE user_id = $1 AND reading_date = $2`,
    [userId, date]
  );

  const readingsResult = await db.query(
    `SELECT id, TO_CHAR(reading_date, 'YYYY-MM-DD') AS reading_date,
            time_slot, glucose_value, created_at, updated_at
     FROM readings
     WHERE user_id = $1 AND reading_date = $2
     ORDER BY CASE time_slot
       WHEN 'Morning (fasting)' THEN 1
       WHEN 'After breakfast' THEN 2
       WHEN 'After lunch' THEN 3
       WHEN 'After dinner' THEN 4
       ELSE 5
     END`,
    [userId, date]
  );

  const summary = formatSummaryStats(statsResult.rows[0]);

  return {
    date,
    summary,
    readings: readingsResult.rows,
    message:
      summary.total_readings === 0
        ? 'No readings found for this date.'
        : 'Daily report generated successfully.',
  };
};

/**
 * Month-to-date report from the first day of the selected month through
 * the selected date (inclusive) for the authenticated user.
 */
const getMonthToDateReport = async (userId, date) => {
  const startDate = getMonthStartDate(date);
  const endDate = date;

  const statsResult = await db.query(
    `SELECT
       MAX(glucose_value)::int AS highest,
       MIN(glucose_value)::int AS lowest,
       ROUND(AVG(glucose_value), 1)::float AS average,
       COUNT(*)::int AS total_readings
     FROM readings
     WHERE user_id = $1 AND reading_date BETWEEN $2 AND $3`,
    [userId, startDate, endDate]
  );

  const summary = formatSummaryStats(statsResult.rows[0]);

  return {
    start_date: startDate,
    end_date: endDate,
    summary,
    message:
      summary.total_readings === 0
        ? 'No readings found for this month-to-date period.'
        : 'Month-to-date report generated successfully.',
  };
};

/**
 * Previous complete calendar month report for the authenticated user.
 */
const getPreviousMonthReport = async (userId, referenceDate) => {
  const { startDate, endDate } = getPreviousMonthDateRange(referenceDate);

  const statsResult = await db.query(
    `SELECT
       MAX(glucose_value)::int AS highest,
       MIN(glucose_value)::int AS lowest,
       ROUND(AVG(glucose_value), 1)::float AS average,
       COUNT(*)::int AS total_readings
     FROM readings
     WHERE user_id = $1 AND reading_date BETWEEN $2 AND $3`,
    [userId, startDate, endDate]
  );

  const summary = formatSummaryStats(statsResult.rows[0]);

  return {
    start_date: startDate,
    end_date: endDate,
    summary,
    message:
      summary.total_readings === 0
        ? 'No readings found for the previous month.'
        : 'Previous month report generated successfully.',
  };
};

module.exports = {
  getMonthStartDate,
  getPreviousMonthDateRange,
  getDailyReport,
  getMonthToDateReport,
  getPreviousMonthReport,
};
