const { EntitySchema } = require('typeorm');
const validator = require('validator');
const sanitizeHtml = require('sanitize-html');

const CommentSchema = new EntitySchema({
  name: 'Comment',
  tableName: 'comments',
  columns: {
    id: {
      primary: true,
      type: 'int',
      generated: true
    },
    content: {
      type: 'text',
      nullable: false
    },
    isApproved: {
      type: 'boolean',
      default: true
    },
    isEdited: {
      type: 'boolean',
      default: false
    },
    likeCount: {
      type: 'int',
      default: 0
    },
    parentCommentId: {
      type: 'int',
      nullable: true
    },
    authorId: {
      type: 'int',
      nullable: false
    },
    postId: {
      type: 'int',
      nullable: false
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
    author: {
      target: 'User',
      type: 'many-to-one',
      joinColumn: { name: 'authorId' },
      inverseSide: 'comments'
    },
    post: {
      target: 'Post',
      type: 'many-to-one',
      joinColumn: { name: 'postId' },
      inverseSide: 'comments'
    }
  }
});

class Comment {
  constructor() {
    this.id = null;
    this.content = null;
    this.isApproved = true;
    this.isEdited = false;
    this.likeCount = 0;
    this.parentCommentId = null;
    this.authorId = null;
    this.postId = null;
    this.createdAt = null;
    this.updatedAt = null;
  }

  // Validation methods
  validateAndSanitize() {
    // Validate content
    if (!validator.isLength(this.content, { min: 1, max: 1000 })) {
      throw new Error('Comment content must be between 1 and 1000 characters');
    }

    // Sanitize content but allow some safe HTML tags
    this.content = sanitizeHtml(this.content, {
      allowedTags: ['p', 'br', 'strong', 'em', 'u'],
      allowedAttributes: {},
      allowedSchemes: []
    }).trim();

    // Validate parent comment ID if provided
    if (this.parentCommentId && !validator.isInt(this.parentCommentId.toString(), { min: 1 })) {
      throw new Error('Invalid parent comment ID');
    }

    // Validate like count
    if (this.likeCount < 0) {
      throw new Error('Like count cannot be negative');
    }

    // Check for spam patterns (basic implementation)
    const spamPatterns = [
      /(https?:\/\/[^\s]+)/gi, // URLs
      /(www\.[^\s]+)/gi, // www links
      /(bit\.ly|tinyurl|goo\.gl)/gi, // URL shorteners
      /(free|win|click|buy now|limited time)/gi // Common spam words
    ];

    const isSpam = spamPatterns.some(pattern => pattern.test(this.content));
    if (isSpam) {
      this.isApproved = false;
    }
  }

  // Instance methods
  incrementLikeCount() {
    this.likeCount = (this.likeCount || 0) + 1;
  }

  decrementLikeCount() {
    this.likeCount = Math.max(0, (this.likeCount || 0) - 1);
  }

  markAsEdited() {
    this.isEdited = true;
  }

  toJSON() {
    return {
      id: this.id,
      content: this.content,
      isApproved: this.isApproved,
      isEdited: this.isEdited,
      likeCount: this.likeCount,
      parentCommentId: this.parentCommentId,
      authorId: this.authorId,
      postId: this.postId,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
      author: this.author ? {
        id: this.author.id,
        firstName: this.author.firstName,
        lastName: this.author.lastName,
        email: this.author.email
      } : undefined
    };
  }

  // Static methods
  static async createComment(commentData) {
    const AppDataSource = require('../config/database');
    if (!AppDataSource.isInitialized) {
      throw new Error('Database not initialized');
    }
    const commentRepository = AppDataSource.getRepository('Comment');
    const comment = commentRepository.create(commentData);
    return await commentRepository.save(comment);
  }

  static async findById(id) {
    const AppDataSource = require('../config/database');
    if (!AppDataSource.isInitialized) {
      throw new Error('Database not initialized');
    }
    const commentRepository = AppDataSource.getRepository('Comment');
    return await commentRepository.findOne({
      where: { id },
      relations: ['author', 'post']
    });
  }

  static async findByPost(postId, page = 1, limit = 20) {
    const AppDataSource = require('../config/database');
    if (!AppDataSource.isInitialized) {
      throw new Error('Database not initialized');
    }
    const commentRepository = AppDataSource.getRepository('Comment');
    const skip = (page - 1) * limit;
    
    return await commentRepository.findAndCount({
      where: { 
        postId,
        isApproved: true 
      },
      relations: ['author'],
      order: { createdAt: 'ASC' },
      skip,
      take: limit
    });
  }

  static async findByAuthor(authorId, page = 1, limit = 20) {
    const AppDataSource = require('../config/database');
    if (!AppDataSource.isInitialized) {
      throw new Error('Database not initialized');
    }
    const commentRepository = AppDataSource.getRepository('Comment');
    const skip = (page - 1) * limit;
    
    return await commentRepository.findAndCount({
      where: { authorId },
      relations: ['author', 'post'],
      order: { createdAt: 'DESC' },
      skip,
      take: limit
    });
  }

  static async findPendingApproval(page = 1, limit = 20) {
    const AppDataSource = require('../config/database');
    if (!AppDataSource.isInitialized) {
      throw new Error('Database not initialized');
    }
    const commentRepository = AppDataSource.getRepository('Comment');
    const skip = (page - 1) * limit;
    
    return await commentRepository.findAndCount({
      where: { isApproved: false },
      relations: ['author', 'post'],
      order: { createdAt: 'ASC' },
      skip,
      take: limit
    });
  }

  static async updateComment(id, updateData) {
    const AppDataSource = require('../config/database');
    if (!AppDataSource.isInitialized) {
      throw new Error('Database not initialized');
    }
    const commentRepository = AppDataSource.getRepository('Comment');
    updateData.isEdited = true;
    await commentRepository.update(id, updateData);
    return await commentRepository.findOne({
      where: { id },
      relations: ['author', 'post']
    });
  }

  static async approveComment(id) {
    const AppDataSource = require('../config/database');
    if (!AppDataSource.isInitialized) {
      throw new Error('Database not initialized');
    }
    const commentRepository = AppDataSource.getRepository('Comment');
    return await commentRepository.update(id, { isApproved: true });
  }

  static async deleteComment(id) {
    const AppDataSource = require('../config/database');
    if (!AppDataSource.isInitialized) {
      throw new Error('Database not initialized');
    }
    const commentRepository = AppDataSource.getRepository('Comment');
    return await commentRepository.delete(id);
  }

  static async getCommentStats() {
    const AppDataSource = require('../config/database');
    const commentRepository = AppDataSource.getRepository('Comment');
    
    const [total, approved, pending] = await Promise.all([
      commentRepository.count(),
      commentRepository.count({ where: { isApproved: true } }),
      commentRepository.count({ where: { isApproved: false } })
    ]);

    return {
      total,
      approved,
      pending,
      approvalRate: total > 0 ? (approved / total * 100).toFixed(2) : 0
    };
  }
}

// Set the schema for the class
Comment.schema = CommentSchema;

module.exports = Comment;
module.exports.CommentSchema = CommentSchema;