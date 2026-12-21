const request = require('supertest');
const AppError = require('../src/utils/AppError');
const { errorHandler } = require('../src/middleware/errorMiddleware');

jest.mock('../src/config/db', () => ({
  query: jest.fn(),
  testConnection: jest.fn(),
  pool: { query: jest.fn(), connect: jest.fn(), end: jest.fn() },
}));

const app = require('../src/app');

const createMockRes = () => {
  const res = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res;
};

describe('Centralized 404 and request-parsing error handling', () => {
  test('returns 404 JSON for unknown routes and hides X-Powered-By header', async () => {
    const res = await request(app).get('/api/does-not-exist');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      success: false,
      message: 'Route not found: GET /api/does-not-exist',
    });
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  test('returns 400 JSON for malformed JSON request body', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{ bad json');

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      success: false,
      message: 'Invalid JSON format in request body.',
    });
  });

  test('returns 400 JSON for oversized JSON payload (>10kb)', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: 'A'.repeat(12000), email: 'a@example.com', password: 'Password123' });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      success: false,
      message: 'Request body is too large.',
    });
  });

  test('returns consistent 400 format for validation errors', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: '', email: 'invalid', password: '123' });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBeDefined();
    expect(Array.isArray(res.body.errors)).toBe(true);
  });
});

describe('Centralized errorHandler mapping', () => {
  const originalEnv = process.env.NODE_ENV;

  afterEach(() => {
    process.env.NODE_ENV = originalEnv;
  });

  test('handles AppError with custom statusCode', () => {
    const res = createMockRes();
    const err = new AppError('Forbidden resource.', 403);

    errorHandler(err, {}, res, jest.fn());

    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({
      success: false,
      message: 'Forbidden resource.',
    });
  });

  test('maps PostgreSQL 23505 duplicate email to 409', () => {
    const res = createMockRes();
    const err = { code: '23505', constraint: 'uq_users_email' };

    errorHandler(err, {}, res, jest.fn());

    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json).toHaveBeenCalledWith({
      success: false,
      message: 'An account with this email already exists.',
    });
  });

  test('maps PostgreSQL 23505 duplicate reading slot to 409', () => {
    const res = createMockRes();
    const err = { code: '23505', constraint: 'uq_readings_user_date_slot' };

    errorHandler(err, {}, res, jest.fn());

    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json).toHaveBeenCalledWith({
      success: false,
      message: 'You already have a reading for this time slot and date.',
    });
  });

  test('maps PostgreSQL 23514 check violation to 400', () => {
    const res = createMockRes();
    const err = { code: '23514', constraint: 'chk_readings_glucose_range' };

    errorHandler(err, {}, res, jest.fn());

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      success: false,
      message: 'Value must be between 40 and 600 mg/dl.',
    });
  });

  test('maps PostgreSQL 22P02 invalid input syntax to 400', () => {
    const res = createMockRes();
    const err = { code: '22P02' };

    errorHandler(err, {}, res, jest.fn());

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      success: false,
      message: 'Invalid input format.',
    });
  });

  test('maps ECONNREFUSED to 503 without exposing credentials', () => {
    const res = createMockRes();
    const err = { code: 'ECONNREFUSED', message: 'connect postgres://secret@host:5432' };

    errorHandler(err, {}, res, jest.fn());

    expect(res.status).toHaveBeenCalledWith(503);
    expect(res.json).toHaveBeenCalledWith({
      success: false,
      message: 'Database service is temporarily unavailable.',
    });
  });

  test('hides stack traces and SQL details for unexpected errors in production', () => {
    process.env.NODE_ENV = 'production';
    const res = createMockRes();
    const err = new Error('SELECT password FROM users WHERE id = 1 failed: secret_pw');

    errorHandler(err, {}, res, jest.fn());

    expect(res.status).toHaveBeenCalledWith(500);
    const body = res.json.mock.calls[0][0];
    expect(body).toEqual({
      success: false,
      message: 'Internal server error.',
    });
    expect(JSON.stringify(body)).not.toMatch(/SELECT|password|secret_pw|stack/i);
  });
});
