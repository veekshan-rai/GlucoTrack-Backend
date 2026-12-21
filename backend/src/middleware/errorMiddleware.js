const AppError = require('../utils/AppError');

/**
 * Handles requests to undefined routes by forwarding a 404 AppError
 * to the centralized error handler.
 */
const notFoundHandler = (req, res, next) => {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404));
};

/**
 * Maps known PostgreSQL error codes to safe, readable HTTP status codes & messages.
 * Never returns raw SQL queries, constraint internals, or connection details.
 */
const mapDatabaseError = (err) => {
  switch (err.code) {
    case '23505': // unique_violation
      if (err.constraint === 'uq_users_email') {
        return {
          statusCode: 409,
          message: 'An account with this email already exists.',
        };
      }
      if (err.constraint === 'uq_readings_user_date_slot') {
        return {
          statusCode: 409,
          message: 'You already have a reading for this time slot and date.',
        };
      }
      return {
        statusCode: 409,
        message: 'A record with this information already exists.',
      };

    case '23503': // foreign_key_violation
      return {
        statusCode: 400,
        message: 'Referenced record does not exist.',
      };

    case '23514': // check_violation
      if (err.constraint === 'chk_readings_glucose_range') {
        return {
          statusCode: 400,
          message: 'Value must be between 40 and 600 mg/dl.',
        };
      }
      if (err.constraint === 'chk_readings_time_slot') {
        return {
          statusCode: 400,
          message: 'Invalid time slot value.',
        };
      }
      return {
        statusCode: 400,
        message: 'Invalid data violates database rules.',
      };

    case '22P02': // invalid_text_representation
      return {
        statusCode: 400,
        message: 'Invalid input format.',
      };

    case 'ECONNREFUSED':
    case '08006':
    case '57P01':
      return {
        statusCode: 503,
        message: 'Database service is temporarily unavailable.',
      };

    default:
      return null;
  }
};

/**
 * Centralized Express Error-Handling Middleware.
 *
 * IMPORTANT: Express identifies error middleware specifically by its 4 parameters:
 *   (err, req, res, next)
 *
 * Equivalent to @RestControllerAdvice + @ExceptionHandler in Spring Boot.
 *
 * Never exposes stack traces, SQL queries, database passwords, or internal details
 * in production responses.
 */
// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  const isProduction = process.env.NODE_ENV === 'production';

  // 1. Malformed JSON request body from express.json()
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({
      success: false,
      message: 'Invalid JSON format in request body.',
    });
  }

  // 2. Payload too large from express.json({ limit })
  if (err.type === 'entity.too.large') {
    return res.status(400).json({
      success: false,
      message: 'Request body is too large.',
    });
  }

  // 3. JWT errors
  if (err.name === 'TokenExpiredError') {
    return res.status(401).json({
      success: false,
      message: 'Token has expired. Please log in again.',
    });
  }

  if (err.name === 'JsonWebTokenError') {
    return res.status(401).json({
      success: false,
      message: 'Invalid authentication token.',
    });
  }

  // 4. Known PostgreSQL error codes
  if (err.code) {
    const dbError = mapDatabaseError(err);
    if (dbError) {
      return res.status(dbError.statusCode).json({
        success: false,
        message: dbError.message,
      });
    }
  }

  // 5. Known operational errors (AppError or errors with explicit statusCode < 500)
  if (err.isOperational || (err.statusCode && err.statusCode >= 400 && err.statusCode < 500)) {
    return res.status(err.statusCode).json({
      success: false,
      message: err.message,
    });
  }

  // 6. Unexpected server errors (log safely server-side, never leak to clients)
  if (process.env.NODE_ENV !== 'test') {
    console.error('[Error]', err.name, isProduction ? err.message : err.stack);
  }

  return res.status(500).json({
    success: false,
    message: 'Internal server error.',
  });
};

module.exports = {
  notFoundHandler,
  errorHandler,
};
