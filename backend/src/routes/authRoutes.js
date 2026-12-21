const express = require('express');
const authController = require('../controllers/authController');
const authMiddleware = require('../middleware/authMiddleware');
const {
  registerValidation,
  loginValidation,
  handleValidationErrors,
} = require('../validators/authValidator');

const router = express.Router();

// Public authentication endpoints
router.post('/register', registerValidation, handleValidationErrors, authController.register);
router.post('/login', loginValidation, handleValidationErrors, authController.login);

/**
 * Protected route to verify JWT authentication works end-to-end.
 * Useful in Phase 3 testing before reading/report routes are added.
 */
router.get('/me', authMiddleware, (req, res) => {
  return res.status(200).json({
    success: true,
    message: 'Authenticated successfully.',
    data: {
      user: req.user,
    },
  });
});

module.exports = router;
