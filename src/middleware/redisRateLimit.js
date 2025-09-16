const redis = require('redis');
const { promisify } = require('util');

// Redis client configuration
const redisConfig = {
  host: process.env.REDIS_HOST || 'localhost',
  port: process.env.REDIS_PORT || 6379,
  password: process.env.REDIS_PASSWORD || undefined,
  retry_strategy: (options) => {
    if (options.error && options.error.code === 'ECONNREFUSED') {
      console.warn('Redis connection refused, falling back to memory-based rate limiting');
      return new Error('Redis connection refused');
    }
    if (options.total_retry_time > 1000 * 60 * 60) {
      console.error('Redis retry time exhausted');
      return new Error('Retry time exhausted');
    }
    if (options.attempt > 10) {
      console.error('Redis max retry attempts reached');
      return undefined;
    }
    return Math.min(options.attempt * 100, 3000);
  }
};

// Create Redis client
let redisClient;
let isRedisConnected = false;

const initializeRedis = async () => {
  try {
    redisClient = redis.createClient(redisConfig);
    
    redisClient.on('connect', () => {
      console.log('✅ Redis connected successfully');
      isRedisConnected = true;
    });
    
    redisClient.on('error', (err) => {
      console.warn('⚠️ Redis connection error:', err.message);
      isRedisConnected = false;
    });
    
    redisClient.on('end', () => {
      console.log('🔌 Redis connection ended');
      isRedisConnected = false;
    });
    
    await redisClient.connect();
    return true;
  } catch (error) {
    console.warn('⚠️ Failed to connect to Redis:', error.message);
    console.log('📝 Falling back to memory-based rate limiting');
    isRedisConnected = false;
    return false;
  }
};

// Initialize Redis connection
initializeRedis();

// Memory-based fallback storage
const memoryStore = new Map();

// Redis-based rate limiter
const createRedisRateLimit = (windowMs, maxRequests, keyGenerator, message) => {
  return async (req, res, next) => {
    try {
      const key = keyGenerator(req);
      const now = Date.now();
      const windowStart = now - windowMs;
      
      if (isRedisConnected && redisClient) {
        // Use Redis for distributed rate limiting
        const multi = redisClient.multi();
        
        // Remove expired entries
        multi.zRemRangeByScore(key, 0, windowStart);
        
        // Count current requests
        multi.zCard(key);
        
        // Add current request
        multi.zAdd(key, { score: now, value: now.toString() });
        
        // Set expiration
        multi.expire(key, Math.ceil(windowMs / 1000));
        
        const results = await multi.exec();
        const currentRequests = results[1];
        
        if (currentRequests >= maxRequests) {
          return res.status(429).json({
            success: false,
            message: message || 'Too many requests, please try again later',
            retryAfter: Math.ceil(windowMs / 1000),
            limit: maxRequests,
            remaining: 0
          });
        }
        
        // Add rate limit headers
        res.set({
          'X-RateLimit-Limit': maxRequests,
          'X-RateLimit-Remaining': Math.max(0, maxRequests - currentRequests - 1),
          'X-RateLimit-Reset': new Date(now + windowMs).toISOString()
        });
        
      } else {
        // Fallback to memory-based rate limiting
        if (!memoryStore.has(key)) {
          memoryStore.set(key, []);
        }
        
        const requests = memoryStore.get(key);
        const validRequests = requests.filter(timestamp => timestamp > windowStart);
        
        if (validRequests.length >= maxRequests) {
          return res.status(429).json({
            success: false,
            message: message || 'Too many requests, please try again later',
            retryAfter: Math.ceil(windowMs / 1000),
            limit: maxRequests,
            remaining: 0
          });
        }
        
        validRequests.push(now);
        memoryStore.set(key, validRequests);
        
        // Add rate limit headers
        res.set({
          'X-RateLimit-Limit': maxRequests,
          'X-RateLimit-Remaining': Math.max(0, maxRequests - validRequests.length),
          'X-RateLimit-Reset': new Date(now + windowMs).toISOString()
        });
      }
      
      next();
    } catch (error) {
      console.error('Rate limiting error:', error);
      // Allow request to proceed if rate limiting fails
      next();
    }
  };
};

// Key generators for different rate limiting strategies
const keyGenerators = {
  // Rate limit by IP address
  byIP: (req) => `rate_limit:ip:${req.ip}`,
  
  // Rate limit by user ID (for authenticated users)
  byUser: (req) => `rate_limit:user:${req.user?.id || 'anonymous'}`,
  
  // Rate limit by email (for auth endpoints)
  byEmail: (req) => `rate_limit:email:${req.body?.email || 'unknown'}`,
  
  // Rate limit by endpoint
  byEndpoint: (req) => `rate_limit:endpoint:${req.method}:${req.path}`,
  
  // Combined IP and endpoint
  byIPAndEndpoint: (req) => `rate_limit:${req.ip}:${req.method}:${req.path}`,
  
  // Combined user and endpoint
  byUserAndEndpoint: (req) => `rate_limit:user:${req.user?.id || 'anonymous'}:${req.method}:${req.path}`
};

// Predefined rate limiters
const rateLimiters = {
  // General API rate limiting
  general: createRedisRateLimit(
    15 * 60 * 1000, // 15 minutes
    100, // 100 requests per window
    keyGenerators.byIP,
    'Too many requests from this IP, please try again later'
  ),
  
  // Strict rate limiting for authentication
  auth: createRedisRateLimit(
    15 * 60 * 1000, // 15 minutes
    5, // 5 attempts per window
    keyGenerators.byEmail,
    'Too many authentication attempts, please try again later'
  ),
  
  // File upload rate limiting
  upload: createRedisRateLimit(
    60 * 60 * 1000, // 1 hour
    10, // 10 uploads per hour
    keyGenerators.byUser,
    'Too many file uploads, please try again later'
  ),
  
  // User-specific rate limiting
  user: createRedisRateLimit(
    15 * 60 * 1000, // 15 minutes
    1000, // 1000 requests per window
    keyGenerators.byUser,
    'Too many requests for this user account'
  ),
  
  // Endpoint-specific rate limiting
  endpoint: (endpoint, maxRequests = 50) => createRedisRateLimit(
    15 * 60 * 1000, // 15 minutes
    maxRequests,
    (req) => keyGenerators.byIPAndEndpoint(req),
    `Too many requests to ${endpoint}`
  ),
  
  // Login attempt rate limiting
  login: createRedisRateLimit(
    15 * 60 * 1000, // 15 minutes
    3, // 3 login attempts per window
    keyGenerators.byEmail,
    'Too many login attempts, please try again later'
  ),
  
  // Password reset rate limiting
  passwordReset: createRedisRateLimit(
    60 * 60 * 1000, // 1 hour
    3, // 3 password reset attempts per hour
    keyGenerators.byEmail,
    'Too many password reset attempts, please try again later'
  )
};

// Session management with Redis
const sessionManager = {
  // Store session data
  setSession: async (key, data, ttl = 24 * 60 * 60) => { // 24 hours default
    if (isRedisConnected && redisClient) {
      try {
        await redisClient.setEx(key, ttl, JSON.stringify(data));
        return true;
      } catch (error) {
        console.error('Failed to set session in Redis:', error);
        return false;
      }
    }
    return false;
  },
  
  // Get session data
  getSession: async (key) => {
    if (isRedisConnected && redisClient) {
      try {
        const data = await redisClient.get(key);
        return data ? JSON.parse(data) : null;
      } catch (error) {
        console.error('Failed to get session from Redis:', error);
        return null;
      }
    }
    return null;
  },
  
  // Delete session
  deleteSession: async (key) => {
    if (isRedisConnected && redisClient) {
      try {
        await redisClient.del(key);
        return true;
      } catch (error) {
        console.error('Failed to delete session from Redis:', error);
        return false;
      }
    }
    return false;
  },
  
  // Extend session TTL
  extendSession: async (key, ttl = 24 * 60 * 60) => {
    if (isRedisConnected && redisClient) {
      try {
        await redisClient.expire(key, ttl);
        return true;
      } catch (error) {
        console.error('Failed to extend session in Redis:', error);
        return false;
      }
    }
    return false;
  }
};

// Token blacklist with Redis
const tokenBlacklist = {
  // Add token to blacklist
  add: async (token, ttl = 24 * 60 * 60) => { // 24 hours default
    if (isRedisConnected && redisClient) {
      try {
        await redisClient.setEx(`blacklist:${token}`, ttl, '1');
        return true;
      } catch (error) {
        console.error('Failed to blacklist token in Redis:', error);
        return false;
      }
    }
    return false;
  },
  
  // Check if token is blacklisted
  isBlacklisted: async (token) => {
    if (isRedisConnected && redisClient) {
      try {
        const result = await redisClient.get(`blacklist:${token}`);
        return result !== null;
      } catch (error) {
        console.error('Failed to check token blacklist in Redis:', error);
        return false;
      }
    }
    return false;
  },
  
  // Remove token from blacklist
  remove: async (token) => {
    if (isRedisConnected && redisClient) {
      try {
        await redisClient.del(`blacklist:${token}`);
        return true;
      } catch (error) {
        console.error('Failed to remove token from blacklist in Redis:', error);
        return false;
      }
    }
    return false;
  }
};

// Cleanup function for graceful shutdown
const cleanup = async () => {
  if (redisClient && isRedisConnected) {
    try {
      await redisClient.quit();
      console.log('✅ Redis connection closed gracefully');
    } catch (error) {
      console.error('Error closing Redis connection:', error);
    }
  }
};

// Handle process termination
process.on('SIGTERM', cleanup);
process.on('SIGINT', cleanup);

module.exports = {
  rateLimiters,
  sessionManager,
  tokenBlacklist,
  isRedisConnected: () => isRedisConnected,
  cleanup
};
