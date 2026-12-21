const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const db = require('../config/db');

/**
 * Reads bcrypt salt rounds from environment variables (defaults to 10).
 */
const getSaltRounds = () => {
  const parsed = Number(process.env.BCRYPT_SALT_ROUNDS);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 10;
};

/**
 * Reads JWT signing secret from environment variables.
 * Never hardcode a fallback secret in production code.
 */
const getJwtSecret = () => {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    const error = new Error('JWT_SECRET is not configured in environment variables.');
    error.statusCode = 500;
    throw error;
  }
  return secret;
};

/**
 * Generates a signed JWT containing the authenticated user's ID.
 */
const generateToken = (user) => {
  const payload = {
    userId: user.id,
  };

  return jwt.sign(payload, getJwtSecret(), {
    expiresIn: process.env.JWT_EXPIRES_IN || '1d',
  });
};

/**
 * Registers a new user account.
 *
 * 1. Normalizes email to lowercase.
 * 2. Checks whether the email already exists.
 * 3. Hashes the password with bcrypt (never stores plaintext).
 * 4. Inserts the user using a parameterized SQL query.
 * 5. Returns safe user fields (never returns password hash).
 */
const registerUser = async ({ name, email, password }) => {
  const normalizedEmail = email.trim().toLowerCase();

  // Check if an account with this email already exists
  const existingUser = await db.query(
    'SELECT id FROM users WHERE email = $1',
    [normalizedEmail]
  );

  if (existingUser.rows.length > 0) {
    const error = new Error('An account with this email already exists.');
    error.statusCode = 409;
    throw error;
  }

  // Hash password with bcrypt
  const saltRounds = getSaltRounds();
  const hashedPassword = await bcrypt.hash(password, saltRounds);

  // Insert user and return only safe columns (never return password)
  try {
    const result = await db.query(
      `INSERT INTO users (name, email, password)
       VALUES ($1, $2, $3)
       RETURNING id, name, email, created_at`,
      [name.trim(), normalizedEmail, hashedPassword]
    );

    return result.rows[0];
  } catch (dbError) {
    // Handle race condition where another request registered the same email concurrently
    if (dbError.code === '23505') {
      const error = new Error('An account with this email already exists.');
      error.statusCode = 409;
      throw error;
    }
    throw dbError;
  }
};

/**
 * Authenticates a user with email and password.
 *
 * Uses a generic error message for both unknown email and wrong password
 * so attackers cannot enumerate registered email addresses.
 */
const loginUser = async ({ email, password }) => {
  const normalizedEmail = email.trim().toLowerCase();

  const result = await db.query(
    `SELECT id, name, email, password, created_at
     FROM users
     WHERE email = $1`,
    [normalizedEmail]
  );

  const invalidCredentialsError = () => {
    const error = new Error('Invalid email or password.');
    error.statusCode = 401;
    return error;
  };

  if (result.rows.length === 0) {
    throw invalidCredentialsError();
  }

  const user = result.rows[0];
  const isPasswordMatch = await bcrypt.compare(password, user.password);

  if (!isPasswordMatch) {
    throw invalidCredentialsError();
  }

  const token = generateToken(user);

  // Explicitly construct safe user object without password hash
  return {
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      created_at: user.created_at,
    },
  };
};

module.exports = {
  registerUser,
  loginUser,
  generateToken,
};
