const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const { pool } = require('../src/config/db');

/**
 * Initializes the PostgreSQL database by executing scripts/schema.sql
 * inside a single transaction.
 *
 * Usage:
 *   npm run init-db
 *
 * Safe to run multiple times because schema.sql uses IF NOT EXISTS.
 * Works with both local PostgreSQL and Neon PostgreSQL.
 */
const initDatabase = async () => {
  const schemaPath = path.join(__dirname, 'schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf8');

  const client = await pool.connect();

  try {
    console.log('Connected to PostgreSQL. Running schema.sql...');
    await client.query('BEGIN');
    await client.query(sql);
    await client.query('COMMIT');
    console.log('Database schema initialized successfully.');
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Failed to initialize database schema. Transaction rolled back.');
    console.error('Error:', error.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
};

initDatabase();
