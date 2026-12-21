/**
 * Reusable custom error class for operational (expected) API errors.
 *
 * Think of this like a custom RuntimeException with @ResponseStatus in Spring Boot.
 * Marking errors with isOperational = true lets our centralized errorMiddleware
 * distinguish safe, user-facing errors (400/401/403/404/409) from unexpected bugs (500).
 */
class AppError extends Error {
  constructor(message, statusCode = 500) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}

module.exports = AppError;
