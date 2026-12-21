const dotenv = require('dotenv');

// Load environment variables before importing modules that read process.env
dotenv.config();

const app = require('./app');
const { testConnection } = require('./config/db');

const PORT = Number(process.env.PORT) || 5000;

const startServer = async () => {
  try {
    const dbStatus = await testConnection();
    console.log(`PostgreSQL connected successfully (server time: ${dbStatus.serverTime})`);
  } catch (error) {
    console.warn(
      `Warning: Could not connect to PostgreSQL on startup (${error.code || error.message}). ` +
        'Ensure PostgreSQL is running and backend/.env credentials are correct.'
    );
  }

  app.listen(PORT, () => {
    console.log(`GlucoTrack backend server running on http://localhost:${PORT}`);
  });
};

startServer();
