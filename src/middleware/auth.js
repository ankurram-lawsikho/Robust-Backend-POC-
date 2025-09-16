const jwt = require('jsonwebtoken');
const { AuthenticationError, AuthorizationError } = require('./errorHandler');
const User = require('../entities/User');
const { tokenBlacklist } = require('./redisRateLimit');

// JWT token generation
const generateToken = (userId, role = 'user') => {
  const payload = {
    userId,
    role,
    iat: Math.floor(Date.now() / 1000)
  };

  return jwt.sign(payload, process.env.JWT_SECRET, {
    expiresIn: '24h',
    issuer: 'security-poc',
    audience: 'security-poc-users'
  });
};

// JWT token verification
const verifyToken = (token) => {
  try {
    return jwt.verify(token, process.env.JWT_SECRET, {
      issuer: 'security-poc',
      audience: 'security-poc-users'
    });
  } catch (error) {
    throw new AuthenticationError('Invalid or expired token');
  }
};

// Authentication middleware
const authenticate = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AuthenticationError('Access token required');
    }

    const token = authHeader.substring(7); // Remove 'Bearer ' prefix
    
    if (!token) {
      throw new AuthenticationError('Access token required');
    }

    const decoded = verifyToken(token);
    
    // Verify user still exists and is active
    const user = await User.findByEmail(decoded.userId);
    if (!user || !user.isActive) {
      throw new AuthenticationError('User not found or inactive');
    }

    // Add user info to request
    req.user = {
      id: user.id,
      email: user.email,
      role: user.role,
      firstName: user.firstName,
      lastName: user.lastName
    };

    next();
  } catch (error) {
    next(error);
  }
};

// Authorization middleware
const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return next(new AuthenticationError('Authentication required'));
    }

    if (!roles.includes(req.user.role)) {
      return next(new AuthorizationError('Insufficient permissions'));
    }

    next();
  };
};

// Optional authentication (doesn't fail if no token)
const optionalAuth = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.substring(7);
      const decoded = verifyToken(token);
      
      const user = await User.findByEmail(decoded.userId);
      if (user && user.isActive) {
        req.user = {
          id: user.id,
          email: user.email,
          role: user.role,
          firstName: user.firstName,
          lastName: user.lastName
        };
      }
    }
    
    next();
  } catch (error) {
    // Continue without authentication for optional auth
    next();
  }
};

// Resource ownership middleware
const checkOwnership = (resourceUserIdField = 'authorId') => {
  return (req, res, next) => {
    if (!req.user) {
      return next(new AuthenticationError('Authentication required'));
    }

    // Admin can access any resource
    if (req.user.role === 'admin') {
      return next();
    }

    // Check if user owns the resource
    const resourceUserId = req.params[resourceUserIdField] || req.body[resourceUserIdField];
    
    if (resourceUserId && parseInt(resourceUserId) !== req.user.id) {
      return next(new AuthorizationError('Access denied to this resource'));
    }

    next();
  };
};

// Rate limiting for authenticated users
const authRateLimit = (maxRequests = 1000, windowMs = 15 * 60 * 1000) => {
  const userRequests = new Map();

  return (req, res, next) => {
    if (!req.user) {
      return next();
    }

    const userId = req.user.id;
    const now = Date.now();
    const windowStart = now - windowMs;

    // Clean old entries
    if (userRequests.has(userId)) {
      const requests = userRequests.get(userId).filter(time => time > windowStart);
      userRequests.set(userId, requests);
    } else {
      userRequests.set(userId, []);
    }

    const userRequestTimes = userRequests.get(userId);

    if (userRequestTimes.length >= maxRequests) {
      return res.status(429).json({
        success: false,
        message: 'Too many requests for this user account',
        retryAfter: Math.ceil(windowMs / 1000)
      });
    }

    userRequestTimes.push(now);
    next();
  };
};

// Session management
const updateLastLogin = async (userId) => {
  try {
    await User.updateUser(userId, { lastLoginAt: new Date() });
  } catch (error) {
    console.error('Failed to update last login:', error);
  }
};

// Token blacklist (for logout functionality) - using Redis
const blacklistToken = async (token) => {
  try {
    await tokenBlacklist.add(token, 24 * 60 * 60); // 24 hours TTL
  } catch (error) {
    console.error('Failed to blacklist token:', error);
  }
};

const isTokenBlacklisted = async (token) => {
  try {
    return await tokenBlacklist.isBlacklisted(token);
  } catch (error) {
    console.error('Failed to check token blacklist:', error);
    return false;
  }
};

// Enhanced authentication middleware with blacklist check
const authenticateWithBlacklist = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AuthenticationError('Access token required');
    }

    const token = authHeader.substring(7);
    
    if (await isTokenBlacklisted(token)) {
      throw new AuthenticationError('Token has been revoked');
    }

    const decoded = verifyToken(token);
    
    const user = await User.findByEmail(decoded.userId);
    if (!user || !user.isActive) {
      throw new AuthenticationError('User not found or inactive');
    }

    req.user = {
      id: user.id,
      email: user.email,
      role: user.role,
      firstName: user.firstName,
      lastName: user.lastName
    };

    next();
  } catch (error) {
    next(error);
  }
};

module.exports = {
  generateToken,
  verifyToken,
  authenticate,
  authenticateWithBlacklist,
  authorize,
  optionalAuth,
  checkOwnership,
  authRateLimit,
  updateLastLogin,
  blacklistToken,
  isTokenBlacklisted
};
