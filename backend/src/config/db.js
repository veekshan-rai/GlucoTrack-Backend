const { Pool } = require('pg');
const dotenv = require('dotenv');

dotenv.config();

/**
 * PostgreSQL connection pool.
 *
 * Supports both:
 * 1. Neon / cloud PostgreSQL via DATABASE_URL (with SSL enabled).
 * 2. Local PostgreSQL via individual DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD vars.
 *
 * Think of Pool like HikariCP DataSource in Spring Boot:
 * it keeps reusable connections ready for fast, concurrent queries.
 */
const poolConfig = process.env.DATABASE_URL
  ? {
      connectionString: process.env.DATABASE_URL,
      ssl: {
        rejectUnauthorized: true,
      },
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
    }
  : {
      host: process.env.DB_HOST || 'localhost',
      port: Number(process.env.DB_PORT) || 5432,
      database: process.env.DB_NAME || 'glucotrack_db',
      user: process.env.DB_USER || 'postgres',
      password: process.env.DB_PASSWORD || '',
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
    };

const pool = new Pool(poolConfig);

// Log unexpected errors on idle clients so the app stays observable
pool.on('error', (err) => {
  console.error('Unexpected PostgreSQL pool error:', err.message);
});

/**
 * Verifies that the database is reachable by running a lightweight query.
 * Returns { connected: true, serverTime } on success, or throws on failure.
 */
const testConnection = async () => {
  const result = await pool.query('SELECT NOW() AS server_time');
  return {
    connected: true,
    serverTime: result.rows[0].server_time,
  };
};

module.exports = {
  pool,
  query: (text, params) => pool.query(text, params),
  testConnection,
};
