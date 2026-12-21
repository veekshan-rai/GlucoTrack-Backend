const express = require('express');
const authMiddleware = require('../middleware/authMiddleware');
const readingController = require('../controllers/readingController');
const {
  createReadingValidation,
  updateReadingValidation,
  readingIdValidation,
  handleValidationErrors,
} = require('../validators/readingValidator');

const router = express.Router();

// Protect every reading route with JWT authentication
router.use(authMiddleware);

router.post('/', createReadingValidation, handleValidationErrors, readingController.createReading);
router.get('/', readingController.getAllReadings);
router.get('/:id', readingIdValidation, handleValidationErrors, readingController.getReadingById);
router.put('/:id', updateReadingValidation, handleValidationErrors, readingController.updateReading);
router.delete('/:id', readingIdValidation, handleValidationErrors, readingController.deleteReading);

module.exports = router;
