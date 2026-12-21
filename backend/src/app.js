const express = require('express');
const cors = require('cors');
const { testConnection } = require('./config/db');
const authRoutes = require('./routes/authRoutes');
const readingRoutes = require('./routes/readingRoutes');
const reportRoutes = require('./routes/reportRoutes');
const { notFoundHandler, errorHandler } = require('./middleware/errorMiddleware');

const app = express();

// Hide Express framework header
app.disable('x-powered-by');

// Configure CORS (restrict origins in production via CORS_ORIGIN in .env)
const corsOptions = process.env.CORS_ORIGIN
  ? { origin: process.env.CORS_ORIGIN.split(',').map((origin) => origin.trim()) }
  : {};

// Global middleware (similar to Servlet filters / Spring interceptors)
app.use(cors(corsOptions));
app.use(express.json({ limit: '10kb' }));

/**
 * Health check endpoint.
 * Useful for verifying the API server and database connectivity.
 * Equivalent to Spring Boot Actuator's /actuator/health.
 */
app.get('/api/health', async (req, res) => {
  try {
    const dbStatus = await testConnection();
    return res.status(200).json({
      success: true,
      message: 'GlucoTrack API is running and database is connected.',
      database: dbStatus,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    return res.status(503).json({
      success: false,
      message: 'GlucoTrack API is running, but database connection failed.',
      database: {
        connected: false,
        error: error.code || 'CONNECTION_ERROR',
      },
      timestamp: new Date().toISOString(),
    });
  }
});

// API routes
app.use('/api/auth', authRoutes);
app.use('/api/readings', readingRoutes);
app.use('/api/reports', reportRoutes);

// Centralized 404 and error-handling middleware (MUST be registered after all routes)
app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
