const request = require('supertest');
const jwt = require('jsonwebtoken');

// Mock the database layer so these tests run without a live Neon connection.
// NOTE: Live PostgreSQL aggregate/date-range integration tests will run once Neon is connected.
jest.mock('../src/config/db', () => ({
  query: jest.fn(),
  testConnection: jest.fn(),
  pool: { query: jest.fn(), connect: jest.fn(), end: jest.fn() },
}));

const db = require('../src/config/db');
const app = require('../src/app');
const {
  getMonthStartDate,
  getPreviousMonthDateRange,
} = require('../src/services/reportService');

const TEST_JWT_SECRET = 'test_secret_key_for_jest_only_not_for_production';

const TOMORROW = (() => {
  const t = new Date();
  t.setDate(t.getDate() + 1);
  const y = t.getFullYear();
  const m = String(t.getMonth() + 1).padStart(2, '0');
  const d = String(t.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
})();

let tokenUser1;

beforeAll(() => {
  process.env.JWT_SECRET = TEST_JWT_SECRET;
  tokenUser1 = jwt.sign({ userId: 1 }, TEST_JWT_SECRET, { expiresIn: '1h' });
});

beforeEach(() => {
  jest.clearAllMocks();
});

describe('Date boundary helpers (no DB needed)', () => {
  test('calculates month start date accurately', () => {
    expect(getMonthStartDate('2026-12-21')).toBe('2026-12-01');
    expect(getMonthStartDate('2026-01-05')).toBe('2026-01-01');
  });

  test('calculates previous complete month including year rollover and leap years', () => {
    expect(getPreviousMonthDateRange('2026-12-21')).toEqual({
      startDate: '2026-11-01',
      endDate: '2026-11-30',
    });
    expect(getPreviousMonthDateRange('2026-01-15')).toEqual({
      startDate: '2025-12-01',
      endDate: '2025-12-31',
    });
    expect(getPreviousMonthDateRange('2024-03-10')).toEqual({
      startDate: '2024-02-01',
      endDate: '2024-02-29',
    });
    expect(getPreviousMonthDateRange('2026-03-10')).toEqual({
      startDate: '2026-02-01',
      endDate: '2026-02-28',
    });
  });
});

describe('Authentication protection on /api/reports', () => {
  test('rejects missing JWT with 401 (no DB needed)', async () => {
    const res = await request(app).get('/api/reports/daily?date=2026-12-21');
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  test('rejects invalid JWT with 401 (no DB needed)', async () => {
    const res = await request(app)
      .get('/api/reports/previous-month')
      .set('Authorization', 'Bearer invalid.jwt.token');
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });
});

describe('GET /api/reports/daily', () => {
  test('returns daily report statistics and readings for authenticated user (mocked DB)', async () => {
    const mockReadings = [
      { id: 1, reading_date: '2026-12-21', time_slot: 'Morning (fasting)', glucose_value: 92 },
      { id: 2, reading_date: '2026-12-21', time_slot: 'After breakfast', glucose_value: 140 },
      { id: 3, reading_date: '2026-12-21', time_slot: 'After lunch', glucose_value: 125 },
    ];

    db.query
      .mockResolvedValueOnce({
        rows: [{ highest: 140, lowest: 92, average: 119.0, total_readings: 3 }],
      })
      .mockResolvedValueOnce({ rows: mockReadings });

    const res = await request(app)
      .get('/api/reports/daily?date=2026-12-21&user_id=999') // spoofed user_id ignored
      .set('Authorization', `Bearer ${tokenUser1}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.date).toBe('2026-12-21');
    expect(res.body.data.summary).toEqual({
      highest: 140,
      lowest: 92,
      average: 119,
      total_readings: 3,
    });
    expect(res.body.data.readings).toEqual(mockReadings);

    // Confirm both SQL queries used JWT userId (1), not spoofed 999
    expect(db.query.mock.calls[0][1]).toEqual([1, '2026-12-21']);
    expect(db.query.mock.calls[1][1]).toEqual([1, '2026-12-21']);
  });

  test('returns friendly empty state when no readings exist (mocked DB)', async () => {
    db.query
      .mockResolvedValueOnce({
        rows: [{ highest: null, lowest: null, average: null, total_readings: 0 }],
      })
      .mockResolvedValueOnce({ rows: [] });

    const res = await request(app)
      .get('/api/reports/daily?date=2026-12-20')
      .set('Authorization', `Bearer ${tokenUser1}`);

    expect(res.status).toBe(200);
    expect(res.body.data.summary).toEqual({
      highest: null,
      lowest: null,
      average: null,
      total_readings: 0,
    });
    expect(res.body.data.readings).toEqual([]);
    expect(res.body.data.message).toMatch(/No readings found/i);
  });

  test('rejects invalid date format with 400 (no DB needed)', async () => {
    const res = await request(app)
      .get('/api/reports/daily?date=2026-02-31')
      .set('Authorization', `Bearer ${tokenUser1}`);

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(db.query).not.toHaveBeenCalled();
  });

  test('rejects future date with 400 (no DB needed)', async () => {
    const res = await request(app)
      .get(`/api/reports/daily?date=${TOMORROW}`)
      .set('Authorization', `Bearer ${tokenUser1}`);

    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Date cannot be in the future.');
    expect(db.query).not.toHaveBeenCalled();
  });
});

describe('GET /api/reports/month-to-date', () => {
  test('queries from first day of month through selected date inclusive (mocked DB)', async () => {
    db.query.mockResolvedValueOnce({
      rows: [{ highest: 185, lowest: 88, average: 126.44, total_readings: 24 }],
    });

    const res = await request(app)
      .get('/api/reports/month-to-date?date=2026-12-21&user_id=999')
      .set('Authorization', `Bearer ${tokenUser1}`);

    expect(res.status).toBe(200);
    expect(res.body.data.start_date).toBe('2026-12-01');
    expect(res.body.data.end_date).toBe('2026-12-21');
    expect(res.body.data.summary).toEqual({
      highest: 185,
      lowest: 88,
      average: 126.4,
      total_readings: 24,
    });
    expect(db.query.mock.calls[0][1]).toEqual([1, '2026-12-01', '2026-12-21']);
  });
});

describe('GET /api/reports/previous-month', () => {
  test('returns summary for previous complete calendar month (mocked DB)', async () => {
    db.query.mockResolvedValueOnce({
      rows: [{ highest: 192, lowest: 82, average: 121.3, total_readings: 60 }],
    });

    const res = await request(app)
      .get('/api/reports/previous-month?date=2026-12-21')
      .set('Authorization', `Bearer ${tokenUser1}`);

    expect(res.status).toBe(200);
    expect(res.body.data.start_date).toBe('2026-11-01');
    expect(res.body.data.end_date).toBe('2026-11-30');
    expect(res.body.data.summary).toEqual({
      highest: 192,
      lowest: 82,
      average: 121.3,
      total_readings: 60,
    });
    expect(db.query.mock.calls[0][1]).toEqual([1, '2026-11-01', '2026-11-30']);
  });

  test('returns friendly empty state when previous month has no readings (mocked DB)', async () => {
    db.query.mockResolvedValueOnce({
      rows: [{ highest: null, lowest: null, average: null, total_readings: 0 }],
    });

    const res = await request(app)
      .get('/api/reports/previous-month?date=2026-12-21')
      .set('Authorization', `Bearer ${tokenUser1}`);

    expect(res.status).toBe(200);
    expect(res.body.data.summary.total_readings).toBe(0);
    expect(res.body.data.summary.highest).toBeNull();
    expect(res.body.data.message).toMatch(/No readings found/i);
  });
});
