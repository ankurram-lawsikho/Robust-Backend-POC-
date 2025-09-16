const express = require('express');
const { param, query } = require('express-validator');
const { validate, handleValidationErrors, schemas, validationRules } = require('../middleware/validation');
const { authenticate, authorize, optionalAuth, checkOwnership } = require('../middleware/auth');
const { generalRateLimit } = require('../middleware/security');
const { asyncHandler, NotFoundError, AuthorizationError } = require('../middleware/errorHandler');
const { toJSON, toJSONArray, formatPaginatedResponse } = require('../utils/responseFormatter');
const Post = require('../entities/Post');
const Comment = require('../entities/Comment');

const router = express.Router();

// Get all published posts (public endpoint)
router.get('/',
  optionalAuth,
  generalRateLimit,
  [
    validationRules.query,
    validationRules.limit
  ],
  handleValidationErrors,
  asyncHandler(async (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = Math.min(parseInt(req.query.limit) || 10, 50);
    const search = req.query.search;

    let posts, total;

    if (search) {
      [posts, total] = await Post.searchPosts(search, page, limit);
    } else {
      [posts, total] = await Post.findPublishedPosts(page, limit);
    }

    res.json({
      success: true,
      data: {
        posts: toJSONArray(posts),
        pagination: {
          page,
          limit,
          total,
          pages: Math.ceil(total / limit)
        }
      }
    });
  })
);

// Get single post by ID (public endpoint)
router.get('/:id',
  optionalAuth,
  generalRateLimit,
  [validationRules.id],
  handleValidationErrors,
  asyncHandler(async (req, res) => {
    const postId = parseInt(req.params.id);
    const post = await Post.findById(postId);

    if (!post) {
      throw new NotFoundError('Post not found');
    }

    // Only show published posts to non-authors
    if (post.status !== 'published' && (!req.user || req.user.id !== post.authorId)) {
      throw new NotFoundError('Post not found');
    }

    // Increment view count for published posts
    if (post.status === 'published' && post.isPublished) {
      post.incrementViewCount();
      await Post.updatePost(postId, { viewCount: post.viewCount });
    }

    res.json({
      success: true,
      data: {
        post: toJSON(post)
      }
    });
  })
);

// Create new post (authenticated users only)
router.post('/',
  authenticate,
  generalRateLimit,
  validate(schemas.post),
  asyncHandler(async (req, res) => {
    const { title, content, tags } = req.body;
    const authorId = req.user.id;

    const post = await Post.createPost({
      title,
      content,
      tags: tags || [],
      authorId,
      status: 'draft',
      isPublished: false
    });

    res.status(201).json({
      success: true,
      message: 'Post created successfully',
      data: {
        post: toJSON(post)
      }
    });
  })
);

// Update post (author or admin only)
router.put('/:id',
  authenticate,
  generalRateLimit,
  [validationRules.id],
  handleValidationErrors,
  validate(schemas.post),
  asyncHandler(async (req, res) => {
    const postId = parseInt(req.params.id);
    const { title, content, tags } = req.body;

    // Check if post exists
    const existingPost = await Post.findById(postId);
    if (!existingPost) {
      throw new NotFoundError('Post not found');
    }

    // Check ownership or admin role
    if (existingPost.authorId !== req.user.id && req.user.role !== 'admin') {
      throw new AuthorizationError('Access denied to this post');
    }

    const updatedPost = await Post.updatePost(postId, {
      title,
      content,
      tags: tags || []
    });

    res.json({
      success: true,
      message: 'Post updated successfully',
      data: {
        post: toJSON(updatedPost)
      }
    });
  })
);

// Publish post (author or admin only)
router.patch('/:id/publish',
  authenticate,
  generalRateLimit,
  [validationRules.id],
  handleValidationErrors,
  asyncHandler(async (req, res) => {
    const postId = parseInt(req.params.id);

    const post = await Post.findById(postId);
    if (!post) {
      throw new NotFoundError('Post not found');
    }

    if (post.authorId !== req.user.id && req.user.role !== 'admin') {
      throw new AuthorizationError('Access denied to this post');
    }

    const updatedPost = await Post.updatePost(postId, {
      status: 'published',
      isPublished: true,
      publishedAt: new Date()
    });

    res.json({
      success: true,
      message: 'Post published successfully',
      data: {
        post: toJSON(updatedPost)
      }
    });
  })
);

// Like/Unlike post
router.patch('/:id/like',
  authenticate,
  generalRateLimit,
  [validationRules.id],
  handleValidationErrors,
  asyncHandler(async (req, res) => {
    const postId = parseInt(req.params.id);

    const post = await Post.findById(postId);
    if (!post) {
      throw new NotFoundError('Post not found');
    }

    // For simplicity, we'll just increment the like count
    // In a real app, you'd track individual likes per user
    post.incrementLikeCount();
    const updatedPost = await Post.updatePost(postId, { likeCount: post.likeCount });

    res.json({
      success: true,
      message: 'Post liked successfully',
      data: {
        post: toJSON(updatedPost)
      }
    });
  })
);

// Delete post (author or admin only)
router.delete('/:id',
  authenticate,
  generalRateLimit,
  [validationRules.id],
  handleValidationErrors,
  asyncHandler(async (req, res) => {
    const postId = parseInt(req.params.id);

    const post = await Post.findById(postId);
    if (!post) {
      throw new NotFoundError('Post not found');
    }

    if (post.authorId !== req.user.id && req.user.role !== 'admin') {
      throw new AuthorizationError('Access denied to this post');
    }

    await Post.deletePost(postId);

    res.json({
      success: true,
      message: 'Post deleted successfully'
    });
  })
);

// Get user's posts
router.get('/user/:userId',
  optionalAuth,
  generalRateLimit,
  [
    param('userId').isInt({ min: 1 }).withMessage('User ID must be a positive integer'),
    validationRules.query,
    validationRules.limit
  ],
  handleValidationErrors,
  asyncHandler(async (req, res) => {
    const userId = parseInt(req.params.userId);
    const page = parseInt(req.query.page) || 1;
    const limit = Math.min(parseInt(req.query.limit) || 10, 50);

    const [posts, total] = await Post.findByAuthor(userId, page, limit);

    // Filter posts based on user permissions
    const filteredPosts = posts.filter(post => {
      // Show all posts to the author or admin
      if (req.user && (req.user.id === userId || req.user.role === 'admin')) {
        return true;
      }
      // Show only published posts to others
      return post.status === 'published' && post.isPublished;
    });

    res.json({
      success: true,
      data: {
        posts: toJSONArray(filteredPosts),
        pagination: {
          page,
          limit,
          total: filteredPosts.length,
          pages: Math.ceil(filteredPosts.length / limit)
        }
      }
    });
  })
);

// Get post comments
router.get('/:id/comments',
  optionalAuth,
  generalRateLimit,
  [
    validationRules.id,
    validationRules.query,
    validationRules.limit
  ],
  handleValidationErrors,
  asyncHandler(async (req, res) => {
    const postId = parseInt(req.params.id);
    const page = parseInt(req.query.page) || 1;
    const limit = Math.min(parseInt(req.query.limit) || 20, 100);

    // Check if post exists
    const post = await Post.findById(postId);
    if (!post) {
      throw new NotFoundError('Post not found');
    }

    const [comments, total] = await Comment.findByPost(postId, page, limit);

    res.json({
      success: true,
      data: {
        comments: toJSONArray(comments),
        pagination: {
          page,
          limit,
          total,
          pages: Math.ceil(total / limit)
        }
      }
    });
  })
);

// Add comment to post
router.post('/:id/comments',
  authenticate,
  generalRateLimit,
  [validationRules.id],
  handleValidationErrors,
  validate(schemas.comment),
  asyncHandler(async (req, res) => {
    const postId = parseInt(req.params.id);
    const { content } = req.body;
    const authorId = req.user.id;

    // Check if post exists
    const post = await Post.findById(postId);
    if (!post) {
      throw new NotFoundError('Post not found');
    }

    // Only allow comments on published posts
    if (post.status !== 'published' || !post.isPublished) {
      throw new NotFoundError('Cannot comment on unpublished posts');
    }

    const comment = await Comment.createComment({
      content,
      postId,
      authorId,
      isApproved: req.user.role === 'admin' // Auto-approve admin comments
    });

    res.status(201).json({
      success: true,
      message: 'Comment added successfully',
      data: {
        comment: toJSON(comment)
      }
    });
  })
);

// Admin: Get all posts (including drafts)
router.get('/admin/all',
  authenticate,
  authorize('admin'),
  generalRateLimit,
  [
    validationRules.query,
    validationRules.limit
  ],
  handleValidationErrors,
  asyncHandler(async (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = Math.min(parseInt(req.query.limit) || 10, 100);

    // This would need to be implemented in Post entity
    // For now, we'll return a simple response
    res.json({
      success: true,
      message: 'All posts retrieved successfully',
      data: {
        posts: [],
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
