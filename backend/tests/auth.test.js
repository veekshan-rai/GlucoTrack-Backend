const request = require('supertest');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');

// Mock the database layer so these tests can run without a live Neon connection.
// NOTE: Live PostgreSQL integration tests will be executed in Phase 8 once Neon is connected.
jest.mock('../src/config/db', () => ({
  query: jest.fn(),
  testConnection: jest.fn(),
  pool: { query: jest.fn(), connect: jest.fn(), end: jest.fn() },
}));

const db = require('../src/config/db');
const app = require('../src/app');

const TEST_JWT_SECRET = 'test_secret_key_for_jest_only_not_for_production';

beforeAll(() => {
  process.env.JWT_SECRET = TEST_JWT_SECRET;
  process.env.JWT_EXPIRES_IN = '1d';
  process.env.BCRYPT_SALT_ROUNDS = '4'; // Lower rounds only for fast unit tests
});

beforeEach(() => {
  jest.clearAllMocks();
});

describe('POST /api/auth/register', () => {
  test('registers a new user successfully and does not return password hash (mocked DB)', async () => {
    db.query
      .mockResolvedValueOnce({ rows: [] }) // email lookup returns no existing user
      .mockResolvedValueOnce({
        rows: [
          {
            id: 1,
            name: 'Aarav Sharma',
            email: 'aarav@example.com',
            created_at: '2026-12-21T10:00:00.000Z',
          },
        ],
      });

    const res = await request(app).post('/api/auth/register').send({
      name: 'Aarav Sharma',
      email: 'aarav@example.com',
      password: 'Password123',
    });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user).toEqual({
      id: 1,
      name: 'Aarav Sharma',
      email: 'aarav@example.com',
      created_at: '2026-12-21T10:00:00.000Z',
    });
    expect(res.body.data.user.password).toBeUndefined();

    // Verify bcrypt hashed the password before inserting into PostgreSQL
    const insertCallParams = db.query.mock.calls[1][1];
    expect(insertCallParams[2]).not.toBe('Password123');
    expect(await bcrypt.compare('Password123', insertCallParams[2])).toBe(true);
  });

  test('rejects duplicate email registration with 409 (mocked DB)', async () => {
    db.query.mockResolvedValueOnce({ rows: [{ id: 1 }] });

    const res = await request(app).post('/api/auth/register').send({
      name: 'Aarav Sharma',
      email: 'aarav@example.com',
      password: 'Password123',
    });

    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toMatch(/already exists/i);
  });

  test('rejects invalid registration data with 400 (no DB needed)', async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: '',
      email: 'not-an-email',
      password: 'short',
    });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.errors).toHaveLength(3);
    expect(db.query).not.toHaveBeenCalled();
  });
});

describe('POST /api/auth/login', () => {
  test('logs in successfully and returns a valid JWT without password hash (mocked DB)', async () => {
    const hashedPassword = await bcrypt.hash('Password123', 4);
    db.query.mockResolvedValueOnce({
      rows: [
        {
          id: 42,
          name: 'Aarav Sharma',
          email: 'aarav@example.com',
          password: hashedPassword,
          created_at: '2026-12-21T10:00:00.000Z',
        },
      ],
    });

    const res = await request(app).post('/api/auth/login').send({
      email: 'aarav@example.com',
      password: 'Password123',
    });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.token).toBeDefined();
    expect(res.body.data.user.password).toBeUndefined();

    const decoded = jwt.verify(res.body.data.token, TEST_JWT_SECRET);
    expect(decoded.userId).toBe(42);
  });

  test('rejects incorrect password with generic 401 message (mocked DB)', async () => {
    const hashedPassword = await bcrypt.hash('Password123', 4);
    db.query.mockResolvedValueOnce({
      rows: [
        {
          id: 42,
          name: 'Aarav Sharma',
          email: 'aarav@example.com',
          password: hashedPassword,
          created_at: '2026-12-21T10:00:00.000Z',
        },
      ],
    });

    const res = await request(app).post('/api/auth/login').send({
      email: 'aarav@example.com',
      password: 'WrongPassword',
    });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Invalid email or password.');
  });

  test('rejects unknown email with the same generic 401 message (mocked DB)', async () => {
    db.query.mockResolvedValueOnce({ rows: [] });

    const res = await request(app).post('/api/auth/login').send({
      email: 'missing@example.com',
      password: 'Password123',
    });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Invalid email or password.');
  });
});

describe('Protected route JWT middleware (GET /api/auth/me)', () => {
  test('rejects missing JWT with 401 (no DB needed)', async () => {
    const res = await request(app).get('/api/auth/me');

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  test('rejects invalid JWT with 401 (no DB needed)', async () => {
    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer invalid.jwt.token');

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toMatch(/invalid/i);
  });

  test('rejects expired JWT with 401 (no DB needed)', async () => {
    const expiredToken = jwt.sign({ userId: 42 }, TEST_JWT_SECRET, {
      expiresIn: '-1s',
    });

    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${expiredToken}`);

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toMatch(/expired/i);
  });

  test('allows access to protected route with a valid JWT (no DB needed)', async () => {
    const validToken = jwt.sign({ userId: 42 }, TEST_JWT_SECRET, {
      expiresIn: '1h',
    });

    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${validToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user).toEqual({ id: 42 });
  });
});
