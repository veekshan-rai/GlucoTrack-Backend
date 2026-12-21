const { query, validationResult } = require('express-validator');

/**
 * Helper to get today's date string in YYYY-MM-DD format.
 */
const getTodayDateString = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

/**
 * Validates that a YYYY-MM-DD string represents a real calendar date.
 */
const isRealDateString = (value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);

  return (
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
  );
};

/**
 * Shared validator for required ?date=YYYY-MM-DD query parameter.
 */
const requiredDateQueryValidation = [
  query('date')
    .notEmpty()
    .withMessage('Query parameter "date" is required (YYYY-MM-DD).')
    .bail()
    .trim()
    .matches(/^\d{4}-\d{2}-\d{2}$/)
    .withMessage('Date must be in YYYY-MM-DD format.')
    .bail()
    .custom((value) => {
      if (!isRealDateString(value)) {
        throw new Error('Please provide a valid calendar date.');
      }
      if (value > getTodayDateString()) {
        throw new Error('Date cannot be in the future.');
      }
      return true;
    }),
];

/**
 * Optional ?date=YYYY-MM-DD validator for GET /api/reports/previous-month.
 * Defaults to today when omitted.
 */
const optionalDateQueryValidation = [
  query('date')
    .optional()
    .trim()
    .matches(/^\d{4}-\d{2}-\d{2}$/)
    .withMessage('Date must be in YYYY-MM-DD format.')
    .bail()
    .custom((value) => {
      if (!isRealDateString(value)) {
        throw new Error('Please provide a valid calendar date.');
      }
      return true;
    }),
];

/**
 * Middleware that checks express-validator results and returns HTTP 400 if invalid.
 */
const handleValidationErrors = (req, res, next) => {
  const errors = validationResult(req);

  if (!errors.isEmpty()) {
    return res.status(400).json({
      success: false,
      message: errors.array()[0].msg,
      errors: errors.array().map((err) => ({
        field: err.path,
        message: err.msg,
      })),
    });
  }

  return next();
};

module.exports = {
  getTodayDateString,
  requiredDateQueryValidation,
  optionalDateQueryValidation,
  handleValidationErrors,
};
