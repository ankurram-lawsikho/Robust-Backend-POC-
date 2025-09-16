/**
 * Password utility functions
 */
const bcrypt = require('bcryptjs');

/**
 * Validates a password against a hashed password
 * @param {string} candidatePassword - The password to validate
 * @param {string} hashedPassword - The hashed password to compare against
 * @returns {Promise<boolean>} - True if password is valid
 */
const validatePassword = async (candidatePassword, hashedPassword) => {
  if (!candidatePassword || !hashedPassword) {
    return false;
  }
  return await bcrypt.compare(candidatePassword, hashedPassword);
};

/**
 * Hashes a password
 * @param {string} password - The password to hash
 * @returns {Promise<string>} - The hashed password
 */
const hashPassword = async (password) => {
  const saltRounds = 12;
  return await bcrypt.hash(password, saltRounds);
};

module.exports = {
  validatePassword,
  hashPassword
};
