const express = require('express');
const authMiddleware = require('../middleware/authMiddleware');
const reportController = require('../controllers/reportController');
const {
  requiredDateQueryValidation,
  optionalDateQueryValidation,
  handleValidationErrors,
} = require('../validators/reportValidator');

const router = express.Router();

// Protect every report endpoint with JWT authentication
router.use(authMiddleware);

router.get(
  '/daily',
  requiredDateQueryValidation,
  handleValidationErrors,
  reportController.getDailyReport
);

router.get(
  '/month-to-date',
  requiredDateQueryValidation,
  handleValidationErrors,
  reportController.getMonthToDateReport
);

router.get(
  '/previous-month',
  optionalDateQueryValidation,
  handleValidationErrors,
  reportController.getPreviousMonthReport
);

module.exports = router;
