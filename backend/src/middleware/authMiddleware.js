const jwt = require('jsonwebtoken');

/**
 * JWT Authentication Middleware.
 *
 * Think of this like a OncePerRequestFilter in Spring Security:
 * 1. Reads the Authorization header ("Bearer <token>").
 * 2. Verifies the token signature and expiration using JWT_SECRET.
 * 3. Extracts the authenticated userId and attaches it to req.user.
 * 4. Rejects missing, malformed, invalid, or expired tokens with HTTP 401.
 *
 * Never trusts a userId sent from the frontend body or query parameters.
 */
const authMiddleware = (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      success: false,
      message: 'Authentication required. Please provide a valid Bearer token.',
    });
  }

  const token = authHeader.split(' ')[1];
  const secret = process.env.JWT_SECRET;

  if (!secret) {
    return res.status(500).json({
      success: false,
      message: 'Server authentication configuration error.',
    });
  }

  try {
    const decoded = jwt.verify(token, secret);

    if (!decoded || !decoded.userId) {
      return res.status(401).json({
        success: false,
        message: 'Invalid token payload.',
      });
    }

    req.user = {
      id: decoded.userId,
    };

    return next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({
        success: false,
        message: 'Token has expired. Please log in again.',
      });
    }

    return res.status(401).json({
      success: false,
      message: 'Invalid authentication token.',
    });
  }
};

module.exports = authMiddleware;
