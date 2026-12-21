const request = require('supertest');
const jwt = require('jsonwebtoken');

// Mock the database layer so these tests run without a live Neon connection.
// NOTE: Live PostgreSQL integration tests (including real concurrent transactions
// and real 23505 constraint checks) will run once Neon is connected.
const mockClient = {
  query: jest.fn(),
  release: jest.fn(),
};

jest.mock('../src/config/db', () => ({
  query: jest.fn(),
  testConnection: jest.fn(),
  pool: {
    query: jest.fn(),
    connect: jest.fn(),
    end: jest.fn(),
  },
}));

const db = require('../src/config/db');
const app = require('../src/app');

const TEST_JWT_SECRET = 'test_secret_key_for_jest_only_not_for_production';
const TODAY = (() => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
})();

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
  db.pool.connect.mockResolvedValue(mockClient);
});

describe('Authentication protection on /api/readings', () => {
  test('rejects missing JWT with 401 (no DB needed)', async () => {
    const res = await request(app).get('/api/readings');
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  test('rejects invalid JWT with 401 (no DB needed)', async () => {
    const res = await request(app)
      .get('/api/readings')
      .set('Authorization', 'Bearer bad.token.value');
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });
});

describe('POST /api/readings', () => {
  test('creates a valid reading inside a transaction using JWT user ID (mocked DB)', async () => {
    const createdRow = {
      id: 10,
      user_id: 1,
      reading_date: TODAY,
      time_slot: 'Morning (fasting)',
      glucose_value: 95,
      created_at: '2026-12-21T07:00:00.000Z',
      updated_at: '2026-12-21T07:00:00.000Z',
    };

    mockClient.query
      .mockResolvedValueOnce({}) // BEGIN
      .mockResolvedValueOnce({ rows: [{ id: 1 }] }) // SELECT id FROM users ... FOR UPDATE
      .mockResolvedValueOnce({ rows: [] }) // duplicate slot check
      .mockResolvedValueOnce({ rows: [{ count: 0 }] }) // daily count check
      .mockResolvedValueOnce({ rows: [createdRow] }) // INSERT ... RETURNING
      .mockResolvedValueOnce({}); // COMMIT

    const res = await request(app)
      .post('/api/readings')
      .set('Authorization', `Bearer ${tokenUser1}`)
      .send({
        user_id: 999, // malicious spoofed user_id must be ignored
        reading_date: TODAY,
        time_slot: 'Morning (fasting)',
        glucose_value: 95,
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.reading).toEqual(createdRow);

    // Ensure user lock used authenticated user ID (1), not spoofed 999
    expect(mockClient.query.mock.calls[1][0]).toMatch(/FOR UPDATE/i);
    expect(mockClient.query.mock.calls[1][1]).toEqual([1]);
    expect(mockClient.query.mock.calls[4][1][0]).toBe(1);
    expect(mockClient.release).toHaveBeenCalledTimes(1);
  });

  test('rejects missing glucose value with 400 (no DB needed)', async () => {
    const res = await request(app)
      .post('/api/readings')
      .set('Authorization', `Bearer ${tokenUser1}`)
      .send({
        reading_date: TODAY,
        time_slot: 'After lunch',
      });

    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Please enter a glucose value.');
    expect(db.pool.connect).not.toHaveBeenCalled();
  });

  test.each([39, 601, 110.5])(
    'rejects invalid glucose value %p with 400 (no DB needed)',
    async (badValue) => {
      const res = await request(app)
        .post('/api/readings')
        .set('Authorization', `Bearer ${tokenUser1}`)
        .send({
          reading_date: TODAY,
          time_slot: 'After lunch',
          glucose_value: badValue,
        });

      expect(res.status).toBe(400);
      expect(res.body.message).toBe('Value must be between 40 and 600 mg/dl.');
      expect(db.pool.connect).not.toHaveBeenCalled();
    }
  );

  test('rejects future reading date with 400 (no DB needed)', async () => {
    const res = await request(app)
      .post('/api/readings')
      .set('Authorization', `Bearer ${tokenUser1}`)
      .send({
        reading_date: TOMORROW,
        time_slot: 'After breakfast',
        glucose_value: 120,
      });

    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Date cannot be in the future.');
    expect(db.pool.connect).not.toHaveBeenCalled();
  });

  test('rejects invalid time slot with 400 (no DB needed)', async () => {
    const res = await request(app)
      .post('/api/readings')
      .set('Authorization', `Bearer ${tokenUser1}`)
      .send({
        reading_date: TODAY,
        time_slot: 'Midnight snack',
        glucose_value: 110,
      });

    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/Time slot must be one of/i);
    expect(db.pool.connect).not.toHaveBeenCalled();
  });

  test('rejects duplicate daily time slot with 409 and rolls back (mocked DB)', async () => {
    mockClient.query
      .mockResolvedValueOnce({}) // BEGIN
      .mockResolvedValueOnce({ rows: [{ id: 1 }] }) // lock user
      .mockResolvedValueOnce({ rows: [{ id: 5 }] }) // existing reading in same slot
      .mockResolvedValueOnce({}); // ROLLBACK

    const res = await request(app)
      .post('/api/readings')
      .set('Authorization', `Bearer ${tokenUser1}`)
      .send({
        reading_date: TODAY,
        time_slot: 'After lunch',
        glucose_value: 140,
      });

    expect(res.status).toBe(409);
    expect(res.body.message).toBe('You already have a After lunch reading for this date.');
    expect(mockClient.query).toHaveBeenCalledWith('ROLLBACK');
    expect(mockClient.release).toHaveBeenCalledTimes(1);
  });

  test('handles PostgreSQL unique violation 23505 gracefully with 409 (mocked DB)', async () => {
    const pgUniqueError = new Error('duplicate key value violates unique constraint');
    pgUniqueError.code = '23505';

    mockClient.query
      .mockResolvedValueOnce({}) // BEGIN
      .mockResolvedValueOnce({ rows: [{ id: 1 }] }) // lock user
      .mockResolvedValueOnce({ rows: [] }) // slot check
      .mockResolvedValueOnce({ rows: [{ count: 1 }] }) // count check
      .mockRejectedValueOnce(pgUniqueError) // INSERT hits 23505
      .mockResolvedValueOnce({}); // ROLLBACK

    const res = await request(app)
      .post('/api/readings')
      .set('Authorization', `Bearer ${tokenUser1}`)
      .send({
        reading_date: TODAY,
        time_slot: 'After lunch',
        glucose_value: 140,
      });

    expect(res.status).toBe(409);
    expect(res.body.message).toBe('You already have a After lunch reading for this date.');
    expect(mockClient.query).toHaveBeenCalledWith('ROLLBACK');
    expect(mockClient.release).toHaveBeenCalledTimes(1);
  });

  test('rejects a 5th reading on the same date with 400 and rolls back (mocked DB)', async () => {
    mockClient.query
      .mockResolvedValueOnce({}) // BEGIN
      .mockResolvedValueOnce({ rows: [{ id: 1 }] }) // lock user
      .mockResolvedValueOnce({ rows: [] }) // slot check
      .mockResolvedValueOnce({ rows: [{ count: 4 }] }) // already 4 readings today
      .mockResolvedValueOnce({}); // ROLLBACK

    const res = await request(app)
      .post('/api/readings')
      .set('Authorization', `Bearer ${tokenUser1}`)
      .send({
        reading_date: TODAY,
        time_slot: 'After dinner',
        glucose_value: 135,
      });

    expect(res.status).toBe(400);
    expect(res.body.message).toBe('You can add only 4 readings per day.');
    expect(mockClient.query).toHaveBeenCalledWith('ROLLBACK');
    expect(mockClient.release).toHaveBeenCalledTimes(1);
  });
});

describe('GET /api/readings and GET /api/readings/:id', () => {
  test('gets all readings belonging to the authenticated user (mocked DB)', async () => {
    const rows = [
      { id: 2, user_id: 1, reading_date: TODAY, time_slot: 'After breakfast', glucose_value: 130 },
      { id: 1, user_id: 1, reading_date: TODAY, time_slot: 'Morning (fasting)', glucose_value: 92 },
    ];
    db.query.mockResolvedValueOnce({ rows });

    const res = await request(app)
      .get('/api/readings')
      .set('Authorization', `Bearer ${tokenUser1}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.count).toBe(2);
    expect(res.body.data.readings).toEqual(rows);
    expect(db.query.mock.calls[0][1]).toEqual([1]);
  });

  test('gets a single reading by ID for the authenticated user (mocked DB)', async () => {
    const row = {
      id: 1,
      user_id: 1,
      reading_date: TODAY,
      time_slot: 'Morning (fasting)',
      glucose_value: 92,
    };
    db.query.mockResolvedValueOnce({ rows: [row] });

    const res = await request(app)
      .get('/api/readings/1')
      .set('Authorization', `Bearer ${tokenUser1}`);

    expect(res.status).toBe(200);
    expect(res.body.data.reading).toEqual(row);
    expect(db.query.mock.calls[0][1]).toEqual([1, 1]);
  });

  test('returns 404 when reading belongs to another user or does not exist (mocked DB)', async () => {
    db.query.mockResolvedValueOnce({ rows: [] });

    const res = await request(app)
      .get('/api/readings/99')
      .set('Authorization', `Bearer ${tokenUser1}`);

    expect(res.status).toBe(404);
    expect(res.body.message).toBe('Reading not found.');
  });
});

describe('PUT /api/readings/:id', () => {
  test('updates an existing reading inside a transaction (mocked DB)', async () => {
    const existing = {
      id: 1,
      user_id: 1,
      reading_date: TODAY,
      time_slot: 'Morning (fasting)',
      glucose_value: 92,
    };
    const updated = { ...existing, glucose_value: 105 };

    mockClient.query
      .mockResolvedValueOnce({}) // BEGIN
      .mockResolvedValueOnce({ rows: [{ id: 1 }] }) // lock user
      .mockResolvedValueOnce({ rows: [existing] }) // fetch existing owned reading
      .mockResolvedValueOnce({ rows: [updated] }) // UPDATE ... RETURNING
      .mockResolvedValueOnce({}); // COMMIT

    const res = await request(app)
      .put('/api/readings/1')
      .set('Authorization', `Bearer ${tokenUser1}`)
      .send({ glucose_value: 105 });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.reading).toEqual(updated);
    expect(mockClient.query).toHaveBeenCalledWith('COMMIT');
    expect(mockClient.release).toHaveBeenCalledTimes(1);
  });

  test('returns 404 when attempting to update another user reading (mocked DB)', async () => {
    mockClient.query
      .mockResolvedValueOnce({}) // BEGIN
      .mockResolvedValueOnce({ rows: [{ id: 1 }] }) // lock user
      .mockResolvedValueOnce({ rows: [] }) // no owned reading with that ID
      .mockResolvedValueOnce({}); // ROLLBACK

    const res = await request(app)
      .put('/api/readings/99')
      .set('Authorization', `Bearer ${tokenUser1}`)
      .send({ glucose_value: 105 });

    expect(res.status).toBe(404);
    expect(res.body.message).toBe('Reading not found.');
    expect(mockClient.query).toHaveBeenCalledWith('ROLLBACK');
  });
});

describe('DELETE /api/readings/:id', () => {
  test('deletes a reading belonging to the authenticated user (mocked DB)', async () => {
    db.query.mockResolvedValueOnce({ rows: [{ id: 1 }] });

    const res = await request(app)
      .delete('/api/readings/1')
      .set('Authorization', `Bearer ${tokenUser1}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toBe('Reading deleted successfully.');
    expect(db.query.mock.calls[0][1]).toEqual([1, 1]);
  });

  test('returns 404 when attempting to delete another user reading (mocked DB)', async () => {
    db.query.mockResolvedValueOnce({ rows: [] });

    const res = await request(app)
      .delete('/api/readings/99')
      .set('Authorization', `Bearer ${tokenUser1}`);

    expect(res.status).toBe(404);
    expect(res.body.message).toBe('Reading not found.');
  });
});
