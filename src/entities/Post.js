const { EntitySchema } = require('typeorm');
const validator = require('validator');
const sanitizeHtml = require('sanitize-html');

const PostSchema = new EntitySchema({
  name: 'Post',
  tableName: 'posts',
  columns: {
    id: {
      primary: true,
      type: 'int',
      generated: true
    },
    title: {
      type: 'varchar',
      length: 200,
      nullable: false
    },
    content: {
      type: 'text',
      nullable: false
    },
    excerpt: {
      type: 'varchar',
      length: 500,
      nullable: true
    },
    tags: {
      type: 'json',
      nullable: true,
      default: []
    },
    isPublished: {
      type: 'boolean',
      default: true
    },
    viewCount: {
      type: 'int',
      default: 0
    },
    likeCount: {
      type: 'int',
      default: 0
    },
    status: {
      type: 'varchar',
      length: 50,
      default: 'draft'
    },
    publishedAt: {
      type: 'timestamp',
      nullable: true
    },
    authorId: {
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
      inverseSide: 'posts'
    },
    comments: {
      target: 'Comment',
      type: 'one-to-many',
      inverseSide: 'post'
    }
  }
});

class Post {
  constructor() {
    this.id = null;
    this.title = null;
    this.content = null;
    this.excerpt = null;
    this.tags = [];
    this.isPublished = true;
    this.viewCount = 0;
    this.likeCount = 0;
    this.status = 'draft';
    this.publishedAt = null;
    this.authorId = null;
    this.createdAt = null;
    this.updatedAt = null;
  }

  // Validation methods
  validateAndSanitize() {
    // Validate title
    if (!validator.isLength(this.title, { min: 3, max: 200 })) {
      throw new Error('Title must be between 3 and 200 characters');
    }

    // Sanitize title
    this.title = sanitizeHtml(this.title, {
      allowedTags: [],
      allowedAttributes: {}
    }).trim();

    // Validate content
    if (!validator.isLength(this.content, { min: 10, max: 5000 })) {
      throw new Error('Content must be between 10 and 5000 characters');
    }

    // Sanitize content but allow some safe HTML tags
    this.content = sanitizeHtml(this.content, {
      allowedTags: ['p', 'br', 'strong', 'em', 'u', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'blockquote'],
      allowedAttributes: {},
      allowedSchemes: []
    });

    // Generate excerpt if not provided
    if (!this.excerpt && this.content) {
      this.excerpt = this.content.replace(/<[^>]*>/g, '').substring(0, 200) + '...';
    }

    // Validate excerpt
    if (this.excerpt && !validator.isLength(this.excerpt, { max: 500 })) {
      throw new Error('Excerpt must be less than 500 characters');
    }

    // Validate tags
    if (this.tags && Array.isArray(this.tags)) {
      if (this.tags.length > 10) {
        throw new Error('Maximum 10 tags allowed');
      }

      this.tags = this.tags.map(tag => {
        if (!validator.isLength(tag, { min: 1, max: 50 })) {
          throw new Error('Each tag must be between 1 and 50 characters');
        }
        return sanitizeHtml(tag, {
          allowedTags: [],
          allowedAttributes: {}
        }).trim().toLowerCase();
      }).filter(tag => tag.length > 0);
    }

    // Validate status
    const allowedStatuses = ['draft', 'published', 'archived'];
    if (!allowedStatuses.includes(this.status)) {
      throw new Error('Invalid status');
    }

    // Set publishedAt if status is published and not already set
    if (this.status === 'published' && !this.publishedAt) {
      this.publishedAt = new Date();
    }

    // Validate numeric fields
    if (this.viewCount < 0) {
      throw new Error('View count cannot be negative');
    }

    if (this.likeCount < 0) {
      throw new Error('Like count cannot be negative');
    }
  }

  // Instance methods
  incrementViewCount() {
    this.viewCount = (this.viewCount || 0) + 1;
  }

  incrementLikeCount() {
    this.likeCount = (this.likeCount || 0) + 1;
  }

  decrementLikeCount() {
    this.likeCount = Math.max(0, (this.likeCount || 0) - 1);
  }

  toJSON() {
    return {
      id: this.id,
      title: this.title,
      content: this.content,
      excerpt: this.excerpt,
      tags: this.tags,
      isPublished: this.isPublished,
      viewCount: this.viewCount,
      likeCount: this.likeCount,
      status: this.status,
      publishedAt: this.publishedAt,
      authorId: this.authorId,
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
  static async createPost(postData) {
    const AppDataSource = require('../config/database');
    if (!AppDataSource.isInitialized) {
      throw new Error('Database not initialized');
    }
    const postRepository = AppDataSource.getRepository('Post');
    const post = postRepository.create(postData);
    return await postRepository.save(post);
  }

  static async findById(id) {
    const AppDataSource = require('../config/database');
    if (!AppDataSource.isInitialized) {
      throw new Error('Database not initialized');
    }
    const postRepository = AppDataSource.getRepository('Post');
    return await postRepository.findOne({
      where: { id },
      relations: ['author', 'comments']
    });
  }

  static async findPublishedPosts(page = 1, limit = 10) {
    const AppDataSource = require('../config/database');
    if (!AppDataSource.isInitialized) {
      throw new Error('Database not initialized');
    }
    const postRepository = AppDataSource.getRepository('Post');
    const skip = (page - 1) * limit;
    
    return await postRepository.findAndCount({
      where: { 
        status: 'published',
        isPublished: true 
      },
      relations: ['author'],
      order: { publishedAt: 'DESC' },
      skip,
      take: limit
    });
  }

  static async findByAuthor(authorId, page = 1, limit = 10) {
    const AppDataSource = require('../config/database');
    if (!AppDataSource.isInitialized) {
      throw new Error('Database not initialized');
    }
    const postRepository = AppDataSource.getRepository('Post');
    const skip = (page - 1) * limit;
    
    return await postRepository.findAndCount({
      where: { authorId },
      relations: ['author'],
      order: { createdAt: 'DESC' },
      skip,
      take: limit
    });
  }

  static async searchPosts(query, page = 1, limit = 10) {
    const AppDataSource = require('../config/database');
    if (!AppDataSource.isInitialized) {
      throw new Error('Database not initialized');
    }
    const postRepository = AppDataSource.getRepository('Post');
    const skip = (page - 1) * limit;
    
    return await postRepository
      .createQueryBuilder('post')
      .leftJoinAndSelect('post.author', 'author')
      .where('post.status = :status', { status: 'published' })
      .andWhere('post.isPublished = :isPublished', { isPublished: true })
      .andWhere('(post.title ILIKE :query OR post.content ILIKE :query OR post.excerpt ILIKE :query)', {
        query: `%${query}%`
      })
      .orderBy('post.publishedAt', 'DESC')
      .skip(skip)
      .take(limit)
      .getManyAndCount();
  }

  static async updatePost(id, updateData) {
    const AppDataSource = require('../config/database');
    if (!AppDataSource.isInitialized) {
      throw new Error('Database not initialized');
    }
    const postRepository = AppDataSource.getRepository('Post');
    await postRepository.update(id, updateData);
    return await postRepository.findOne({
      where: { id },
      relations: ['author']
    });
  }

  static async deletePost(id) {
    const AppDataSource = require('../config/database');
    if (!AppDataSource.isInitialized) {
      throw new Error('Database not initialized');
    }
    const postRepository = AppDataSource.getRepository('Post');
    return await postRepository.delete(id);
  }
}

// Set the schema for the class
Post.schema = PostSchema;

module.exports = Post;
module.exports.PostSchema = PostSchema;