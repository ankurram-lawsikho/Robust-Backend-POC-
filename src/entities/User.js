const { EntitySchema } = require('typeorm');
const bcrypt = require('bcryptjs');
const validator = require('validator');

const UserSchema = new EntitySchema({
  name: 'User',
  tableName: 'users',
  columns: {
    id: {
      primary: true,
      type: 'int',
      generated: true
    },
    email: {
      type: 'varchar',
      length: 255,
      unique: true,
      nullable: false
    },
    password: {
      type: 'varchar',
      length: 255,
      nullable: false,
      select: false // Don't include password in queries by default
    },
    firstName: {
      type: 'varchar',
      length: 50,
      nullable: false
    },
    lastName: {
      type: 'varchar',
      length: 50,
      nullable: false
    },
    age: {
      type: 'int',
      nullable: true,
      default: null
    },
    isActive: {
      type: 'boolean',
      default: false
    },
    isEmailVerified: {
      type: 'boolean',
      default: false
    },
    role: {
      type: 'varchar',
      length: 20,
      default: 'user'
    },
    lastLoginAt: {
      type: 'timestamp',
      nullable: true,
      default: null
    },
    createdAt: {
      type: 'timestamp',
      createDate: true
    },
    updatedAt: {
      type: 'timestamp',
      updateDate: true
    }
  },
  relations: {
    posts: {
      target: 'Post',
      type: 'one-to-many',
      inverseSide: 'author'
    },
    comments: {
      target: 'Comment',
      type: 'one-to-many',
      inverseSide: 'author'
    }
  }
});

class User {
  constructor() {
    this.id = null;
    this.email = null;
    this.password = null;
    this.firstName = null;
    this.lastName = null;
    this.age = null;
    this.isActive = false;
    this.isEmailVerified = false;
    this.role = 'user';
    this.lastLoginAt = null;
    this.createdAt = null;
    this.updatedAt = null;
  }

  // Validation and security methods
  async validateAndHashPassword() {
    // Validate email format
    if (!validator.isEmail(this.email)) {
      throw new Error('Invalid email format');
    }

    // Normalize email
    this.email = validator.normalizeEmail(this.email);

    // Validate name fields
    if (!validator.isLength(this.firstName, { min: 2, max: 50 })) {
      throw new Error('First name must be between 2 and 50 characters');
    }

    if (!validator.isLength(this.lastName, { min: 2, max: 50 })) {
      throw new Error('Last name must be between 2 and 50 characters');
    }

    // Validate age if provided
    if (this.age !== null && this.age !== undefined) {
      if (!validator.isInt(this.age.toString(), { min: 13, max: 120 })) {
        throw new Error('Age must be between 13 and 120');
      }
    }

    // Validate role
    const allowedRoles = ['user', 'admin', 'moderator'];
    if (!allowedRoles.includes(this.role)) {
      throw new Error('Invalid role');
    }

    // Hash password if it's new or changed
    if (this.password && !this.password.startsWith('$2a$')) {
      // Password strength validation
      if (!validator.isStrongPassword(this.password, {
        minLength: 8,
        minLowercase: 1,
        minUppercase: 1,
        minNumbers: 1,
        minSymbols: 1
      })) {
        throw new Error('Password must be at least 8 characters long and contain at least one lowercase letter, one uppercase letter, one number, and one special character');
      }

      const saltRounds = parseInt(process.env.BCRYPT_ROUNDS) || 12;
      this.password = await bcrypt.hash(this.password, saltRounds);
    }
  }

  // Instance methods
  async validatePassword(candidatePassword) {
    return await bcrypt.compare(candidatePassword, this.password);
  }

  toJSON() {
    const { password, ...userWithoutPassword } = this;
    return userWithoutPassword;
  }

  // Static methods for security
  static async findByEmail(email) {
    const AppDataSource = require('../config/database');
    if (!AppDataSource.isInitialized) {
      throw new Error('Database not initialized');
    }
    const userRepository = AppDataSource.getRepository('User');
    return await userRepository.findOne({
      where: { email: validator.normalizeEmail(email) },
      select: ['id', 'email', 'firstName', 'lastName', 'age', 'isActive', 'isEmailVerified', 'role', 'lastLoginAt', 'createdAt', 'updatedAt']
    });
  }

  static async findByEmailWithPassword(email) {
    const AppDataSource = require('../config/database');
    if (!AppDataSource.isInitialized) {
      throw new Error('Database not initialized');
    }
    const userRepository = AppDataSource.getRepository('User');
    return await userRepository.findOne({
      where: { email: validator.normalizeEmail(email) }
    });
  }

  static async createUser(userData) {
    const AppDataSource = require('../config/database');
    if (!AppDataSource.isInitialized) {
      throw new Error('Database not initialized');
    }
    const userRepository = AppDataSource.getRepository('User');
    const user = userRepository.create(userData);
    return await userRepository.save(user);
  }

  static async updateUser(id, updateData) {
    const AppDataSource = require('../config/database');
    if (!AppDataSource.isInitialized) {
      throw new Error('Database not initialized');
    }
    const userRepository = AppDataSource.getRepository('User');
    await userRepository.update(id, updateData);
    return await userRepository.findOne({ where: { id } });
  }

  static async deleteUser(id) {
    const AppDataSource = require('../config/database');
    if (!AppDataSource.isInitialized) {
      throw new Error('Database not initialized');
    }
    const userRepository = AppDataSource.getRepository('User');
    return await userRepository.delete(id);
  }
}

// Set the schema for the class
User.schema = UserSchema;

module.exports = User;
module.exports.UserSchema = UserSchema;