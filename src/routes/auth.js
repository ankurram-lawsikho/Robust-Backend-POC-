const express = require('express');
const bcrypt = require('bcryptjs');
const { body } = require('express-validator');
const { validate, handleValidationErrors, schemas } = require('../middleware/validation');
const { authenticate, generateToken, updateLastLogin, blacklistToken } = require('../middleware/auth');
const { authRateLimit } = require('../middleware/security');
const { asyncHandler, AuthenticationError, ConflictError, NotFoundError } = require('../middleware/errorHandler');
const { toJSON } = require('../utils/responseFormatter');
const { validatePassword, hashPassword } = require('../utils/passwordUtils');
const User = require('../entities/User');

const router = express.Router();

// Register endpoint
router.post('/register', 
  authRateLimit, // 5 attempts per 15 minutes
  validate(schemas.user),
  asyncHandler(async (req, res) => {
    const { email, password, firstName, lastName, age } = req.body;

    // Check if user already exists
    const existingUser = await User.findByEmail(email);
    if (existingUser) {
      throw new ConflictError('User with this email already exists');
    }

    // Hash password
    const hashedPassword = await hashPassword(password);

    // Create new user
    const user = await User.createUser({
      email,
      password: hashedPassword,
      firstName,
      lastName,
      age: age || null,
      isActive: true,
      role: 'user'
    });

    // Generate token
    const token = generateToken(user.id, user.role);

    res.status(201).json({
      success: true,
      message: 'User registered successfully',
      data: {
        user: toJSON(user),
        token
      }
    });
  })
);

// Login endpoint
router.post('/login',
  authRateLimit, // 5 attempts per 15 minutes
  validate(schemas.login),
  asyncHandler(async (req, res) => {
    const { email, password } = req.body;

    // Find user with password
    const user = await User.findByEmailWithPassword(email);
    if (!user) {
      throw new AuthenticationError('Invalid email or password');
    }

    // Check if user is active
    if (!user.isActive) {
      throw new AuthenticationError('Account is deactivated');
    }

    // Validate password
    const isValidPassword = await validatePassword(password, user.password);
    if (!isValidPassword) {
      throw new AuthenticationError('Invalid email or password');
    }

    // Update last login
    await updateLastLogin(user.id);

    // Generate token
    const token = generateToken(user.id, user.role);

    res.json({
      success: true,
      message: 'Login successful',
      data: {
        user: toJSON(user),
        token
      }
    });
  })
);

// Logout endpoint
router.post('/logout',
  authenticate,
  asyncHandler(async (req, res) => {
    const authHeader = req.headers.authorization;
    const token = authHeader.substring(7);
    
    // Blacklist the token
    await blacklistToken(token);

    res.json({
      success: true,
      message: 'Logout successful'
    });
  })
);

// Get current user profile
router.get('/profile',
  authenticate,
  asyncHandler(async (req, res) => {
    const user = await User.findByEmail(req.user.email);
    
    if (!user) {
      throw new NotFoundError('User not found');
    }

    res.json({
      success: true,
      data: {
        user: toJSON(user)
      }
    });
  })
);

// Update user profile
router.put('/profile',
  authenticate,
  validate(schemas.userUpdate),
  asyncHandler(async (req, res) => {
    const { email, firstName, lastName, age } = req.body;
    const userId = req.user.id;

    // Check if email is being changed and if it's already taken
    if (email && email !== req.user.email) {
      const existingUser = await User.findByEmail(email);
      if (existingUser) {
        throw new ConflictError('Email already in use');
      }
    }

    // Update user
    const updatedUser = await User.updateUser(userId, {
      email: email || req.user.email,
      firstName: firstName || req.user.firstName,
      lastName: lastName || req.user.lastName,
      age: age !== undefined ? age : null
    });

    res.json({
      success: true,
      message: 'Profile updated successfully',
      data: {
        user: toJSON(updatedUser)
      }
    });
  })
);

// Change password
router.put('/change-password',
  authenticate,
  [
    body('currentPassword').notEmpty().withMessage('Current password is required'),
    body('newPassword')
      .isLength({ min: 8, max: 128 })
      .withMessage('New password must be between 8 and 128 characters')
      .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]/)
      .withMessage('New password must contain at least one lowercase letter, one uppercase letter, one number, and one special character'),
    body('confirmPassword').custom((value, { req }) => {
      if (value !== req.body.newPassword) {
        throw new Error('Password confirmation does not match');
      }
      return true;
    })
  ],
  handleValidationErrors,
  asyncHandler(async (req, res) => {
    const { currentPassword, newPassword } = req.body;
    const userId = req.user.id;

    // Get user with password
    const user = await User.findByEmailWithPassword(req.user.email);
    if (!user) {
      throw new NotFoundError('User not found');
    }

    // Verify current password
    const isValidPassword = await validatePassword(currentPassword, user.password);
    if (!isValidPassword) {
      throw new AuthenticationError('Current password is incorrect');
    }

    // Hash new password
    const hashedNewPassword = await hashPassword(newPassword);

    // Update password
    await User.updateUser(userId, { password: hashedNewPassword });

    res.json({
      success: true,
      message: 'Password changed successfully'
    });
  })
);

// Refresh token endpoint
router.post('/refresh',
  authenticate,
  asyncHandler(async (req, res) => {
    const user = await User.findByEmail(req.user.email);
    
    if (!user || !user.isActive) {
      throw new AuthenticationError('User not found or inactive');
    }

    // Generate new token
    const token = generateToken(user.id, user.role);

    res.json({
      success: true,
      message: 'Token refreshed successfully',
      data: {
        token
      }
    });
  })
);

// Admin: Get all users (with pagination)
router.get('/users',
  authenticate,
  asyncHandler(async (req, res) => {
    // Check if user is admin
    if (req.user.role !== 'admin') {
      throw new AuthenticationError('Admin access required');
    }

    const page = parseInt(req.query.page) || 1;
    const limit = Math.min(parseInt(req.query.limit) || 10, 100);
    const skip = (page - 1) * limit;

    // This would need to be implemented in User entity
    // For now, we'll return a simple response
    res.json({
      success: true,
      message: 'Users retrieved successfully',
      data: {
        users: [],
        pagination: {
          page,
          limit,
          total: 0,
          pages: 0
        }
      }
    });
  })
);

module.exports = router;
