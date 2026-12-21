const { Pool } = require('pg');
const dotenv = require('dotenv');

dotenv.config();

/**
 * PostgreSQL connection pool.
 *
 * Think of Pool like HikariCP DataSource in Spring Boot:
 * instead of opening a brand-new database connection for every HTTP request,
 * it keeps a pool of reusable connections ready for fast, concurrent queries.
 */
const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT) || 5432,
  database: process.env.DB_NAME || 'glucotrack_db',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || '',
  max: 10, // Maximum number of clients in the pool
  idleTimeoutMillis: 30000, // Close idle clients after 30 seconds
  connectionTimeoutMillis: 5000, // Return an error if connection takes > 5s
});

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
