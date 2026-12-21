const { body, param, validationResult } = require('express-validator');

const ALLOWED_TIME_SLOTS = [
  'Morning (fasting)',
  'After breakfast',
  'After lunch',
  'After dinner',
];

/**
 * Helper to get today's date string in YYYY-MM-DD format (UTC-independent local date).
 */
const getTodayDateString = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

/**
 * Validates that a YYYY-MM-DD string represents a real calendar date
 * (for example, rejects 2026-02-31).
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
 * Shared validator for reading_date (YYYY-MM-DD, real date, not in future).
 */
const readingDateRules = (field) =>
  field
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
    });

/**
 * Shared validator for glucose_value (whole number between 40 and 600).
 * Checks that the raw value is an integer (not a decimal like 110.5 or string "abc").
 */
const glucoseValueRules = (field) =>
  field.custom((value) => {
    if (value === undefined || value === null || value === '') {
      throw new Error('Please enter a glucose value.');
    }

    // Reject booleans, arrays, objects, decimals, and non-numeric strings
    if (typeof value === 'boolean' || Array.isArray(value)) {
      throw new Error('Value must be between 40 and 600 mg/dl.');
    }

    const stringValue = String(value).trim();
    if (!/^-?\d+$/.test(stringValue)) {
      throw new Error('Value must be between 40 and 600 mg/dl.');
    }

    const num = Number(stringValue);
    if (!Number.isInteger(num) || num < 40 || num > 600) {
      throw new Error('Value must be between 40 and 600 mg/dl.');
    }

    return true;
  });

/**
 * Validation rules for POST /api/readings
 */
const createReadingValidation = [
  body('reading_date')
    .notEmpty()
    .withMessage('Reading date is required.')
    .bail()
    .custom((value) => typeof value === 'string')
    .withMessage('Date must be in YYYY-MM-DD format.')
    .bail(),
  readingDateRules(body('reading_date')),

  body('time_slot')
    .trim()
    .notEmpty()
    .withMessage('Time slot is required.')
    .bail()
    .isIn(ALLOWED_TIME_SLOTS)
    .withMessage(`Time slot must be one of: ${ALLOWED_TIME_SLOTS.join(', ')}.`),

  glucoseValueRules(body('glucose_value')),
];

/**
 * Validation rules for PUT /api/readings/:id
 * Allows updating reading_date, time_slot, and/or glucose_value (at least one required).
 */
const updateReadingValidation = [
  param('id')
    .isInt({ min: 1 })
    .withMessage('Reading ID must be a positive integer.'),

  body().custom((bodyValue) => {
    const hasField =
      bodyValue &&
      (bodyValue.reading_date !== undefined ||
        bodyValue.time_slot !== undefined ||
        bodyValue.glucose_value !== undefined);

    if (!hasField) {
      throw new Error(
        'Provide at least one field to update: reading_date, time_slot, or glucose_value.'
      );
    }
    return true;
  }),

  readingDateRules(body('reading_date').optional()),

  body('time_slot')
    .optional()
    .trim()
    .notEmpty()
    .withMessage('Time slot cannot be empty.')
    .bail()
    .isIn(ALLOWED_TIME_SLOTS)
    .withMessage(`Time slot must be one of: ${ALLOWED_TIME_SLOTS.join(', ')}.`),

  glucoseValueRules(body('glucose_value').optional()),
];

/**
 * Validation rules for routes with :id parameter (GET / PUT / DELETE).
 */
const readingIdValidation = [
  param('id')
    .isInt({ min: 1 })
    .withMessage('Reading ID must be a positive integer.'),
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
  ALLOWED_TIME_SLOTS,
  createReadingValidation,
  updateReadingValidation,
  readingIdValidation,
  handleValidationErrors,
};
