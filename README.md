# Robust Backend Security POC

A comprehensive proof of concept demonstrating robust backend security with input validation and key security mechanisms to prevent common vulnerabilities and enforce data integrity.

## 🛡️ Security Features

### Input Validation
- **Strong Type Checks**: Joi schema validation with strict type enforcement
- **Length Restrictions**: Configurable min/max length validation for all fields
- **Data Sanitization**: HTML sanitization to prevent XSS attacks
- **Centralized Rules**: Consistent validation across all APIs using reusable schemas

### Security Controls
- **SQL Injection Prevention**: TypeORM with parameterized queries and entity validation
- **XSS Protection**: Data escaping and encoding with sanitize-html
- **File Upload Security**: Type, size, extension validation with content scanning
- **Request Throttling**: Rate limiting and request size limits to prevent DoS
- **Secure Error Handling**: No sensitive stack traces exposed in production

### Authentication & Authorization
- **JWT Authentication**: Secure token-based authentication with blacklisting
- **Role-Based Access Control**: User, admin, and moderator roles
- **Resource Ownership**: Users can only access their own resources
- **Session Management**: Last login tracking and token refresh

### Additional Security Measures
- **Security Headers**: Helmet.js for comprehensive security headers
- **CORS Protection**: Configurable cross-origin resource sharing
- **Request Timeouts**: Prevents hanging requests
- **File Content Validation**: File signature verification and malware scanning
- **Audit Logging**: Security event logging for monitoring

## 🚀 Quick Start

### Prerequisites
- Node.js (v16 or higher)
- PostgreSQL (v12 or higher)
- Redis (optional, for advanced rate limiting)

### Installation

1. **Clone and install dependencies:**
```bash
npm install
```

2. **Set up environment variables:**
```bash
cp env.example .env
# Edit .env with your database credentials
```

3. **Configure PostgreSQL database:**
```sql
CREATE DATABASE security_poc_db;
```

4. **Start the server:**
```bash
npm run dev
```

The server will start on `http://localhost:3000`

## 📚 API Documentation

### Swagger UI
Visit `http://localhost:3000/api-docs` for interactive API documentation with Swagger UI.

**Features:**
- **Interactive Testing**: Test API endpoints directly from the browser
- **Authentication**: Built-in JWT token authentication testing
- **Request/Response Examples**: Complete examples for all endpoints
- **Security Documentation**: Detailed security features and requirements
- **Schema Validation**: Request/response schema validation

### Legacy Documentation
Visit `http://localhost:3000/api/docs` for the legacy JSON API documentation (redirects to Swagger UI).

### Authentication Endpoints

#### Register User
```http
POST /api/auth/register
Content-Type: application/json

{
  "email": "user@example.com",
  "password": "SecurePass123!",
  "firstName": "John",
  "lastName": "Doe",
  "age": 25
}
```

#### Login
```http
POST /api/auth/login
Content-Type: application/json

{
  "email": "user@example.com",
  "password": "SecurePass123!"
}
```

#### Get Profile
```http
GET /api/auth/profile
Authorization: Bearer <jwt_token>
```

### Posts Endpoints

#### Get All Posts
```http
GET /api/posts?page=1&limit=10&search=keyword
```

#### Create Post
```http
POST /api/posts
Authorization: Bearer <jwt_token>
Content-Type: application/json

{
  "title": "My Secure Post",
  "content": "This is the content of my post with <strong>HTML</strong>",
  "tags": ["security", "backend"]
}
```

#### Add Comment
```http
POST /api/posts/1/comments
Authorization: Bearer <jwt_token>
Content-Type: application/json

{
  "content": "Great post! This is a secure comment."
}
```

### File Upload Endpoints

#### Upload Single File
```http
POST /api/upload/single
Authorization: Bearer <jwt_token>
Content-Type: multipart/form-data

file: <file>
```

#### Upload Multiple Files
```http
POST /api/upload/multiple
Authorization: Bearer <jwt_token>
Content-Type: multipart/form-data

files: <file1>, <file2>, <file3>
```

## 🔒 Security Implementation Details

### Input Validation

The POC uses a two-layer validation approach:

1. **Joi Schema Validation**: Comprehensive validation with custom error messages
2. **Express-Validator**: Additional validation for specific use cases

```javascript
// Example validation schema
const userSchema = Joi.object({
  email: Joi.string().email().required().max(255),
  password: Joi.string().min(8).max(128).pattern(
    /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]/
  ).required(),
  firstName: Joi.string().min(2).max(50).required()
});
```

### SQL Injection Prevention

TypeORM entities include built-in validation and use parameterized queries:

```javascript
@Entity('users')
class User {
  @BeforeInsert()
  @BeforeUpdate()
  async validateAndHashPassword() {
    // Validation logic here
    if (!validator.isEmail(this.email)) {
      throw new Error('Invalid email format');
    }
  }
}
```

### XSS Protection

All user input is sanitized using sanitize-html:

```javascript
// Sanitize HTML content
this.content = sanitizeHtml(this.content, {
  allowedTags: ['p', 'br', 'strong', 'em', 'u'],
  allowedAttributes: {},
  allowedSchemes: []
});
```

### File Upload Security

Comprehensive file validation including:

- **MIME Type Validation**: Only allowed file types
- **File Extension Check**: Double verification of file type
- **File Size Limits**: Configurable maximum file size
- **Content Scanning**: File signature verification
- **Malware Detection**: Basic pattern matching for suspicious content

```javascript
const fileFilter = (req, file, cb) => {
  const allowedMimeTypes = [
    'image/jpeg', 'image/png', 'image/gif',
    'application/pdf', 'text/plain'
  ];
  
  if (!allowedMimeTypes.includes(file.mimetype)) {
    return cb(new ValidationError('File type not allowed'), false);
  }
  
  cb(null, true);
};
```

### Rate Limiting

Multiple layers of rate limiting:

- **General Rate Limiting**: 100 requests per 15 minutes per IP
- **Authentication Rate Limiting**: 5 attempts per 15 minutes
- **File Upload Rate Limiting**: 10 uploads per hour
- **User-Specific Rate Limiting**: 1000 requests per 15 minutes per user

### Error Handling

Secure error handling that doesn't expose sensitive information:

```javascript
const errorHandler = (err, req, res, next) => {
  // Log error for debugging (development only)
  if (process.env.NODE_ENV === 'development') {
    console.error('Error Details:', err);
  }

  // Return sanitized error response
  const errorResponse = {
    success: false,
    message: error.message,
    ...(process.env.NODE_ENV === 'development' && {
      stack: err.stack
    })
  };

  res.status(error.statusCode).json(errorResponse);
};
```

## 🧪 Testing Security Features

### Test Input Validation
```bash
# Test weak password
curl -X POST http://localhost:3000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"weak","firstName":"Test","lastName":"User"}'

# Test SQL injection attempt
curl -X POST http://localhost:3000/api/posts \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"title":"Test","content":"\"; DROP TABLE users; --"}'
```

### Test Rate Limiting
```bash
# Make multiple requests to test rate limiting
for i in {1..10}; do
  curl -X GET http://localhost:3000/api/posts
done
```

### Test File Upload Security
```bash
# Try uploading a malicious file
curl -X POST http://localhost:3000/api/upload/single \
  -H "Authorization: Bearer <token>" \
  -F "file=@malicious.exe"
```

## 📁 Project Structure

```
src/
├── config/
│   └── database.js          # TypeORM configuration
├── entities/
│   ├── User.js             # User entity with validation
│   ├── Post.js             # Post entity with sanitization
│   ├── Comment.js          # Comment entity with spam detection
│   └── FileUpload.js       # File upload entity with security
├── middleware/
│   ├── auth.js             # Authentication & authorization
│   ├── validation.js       # Input validation with Joi
│   ├── security.js         # Security headers & rate limiting
│   ├── errorHandler.js     # Secure error handling
│   └── fileUpload.js       # File upload security
├── routes/
│   ├── auth.js             # Authentication routes
│   ├── posts.js            # Posts & comments routes
│   └── upload.js           # File upload routes
└── server.js               # Main server file
```

## 🔧 Configuration

### Environment Variables

```env
# Database
DB_HOST=localhost
DB_PORT=5432
DB_USERNAME=postgres
DB_PASSWORD=password
DB_NAME=security_poc_db

# Security
JWT_SECRET=your-super-secret-jwt-key
BCRYPT_ROUNDS=12

# Rate Limiting
RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX_REQUESTS=100

# File Upload
MAX_FILE_SIZE=5242880
ALLOWED_FILE_TYPES=image/jpeg,image/png,image/gif,application/pdf
```

## 🚨 Security Best Practices Demonstrated

1. **Never Trust User Input**: All input is validated and sanitized
2. **Principle of Least Privilege**: Users can only access their own resources
3. **Defense in Depth**: Multiple layers of security controls
4. **Secure by Default**: Security features enabled by default
5. **Fail Securely**: Errors don't expose sensitive information
6. **Audit Everything**: Security events are logged
7. **Keep Dependencies Updated**: Using latest stable versions
8. **Environment Separation**: Different configs for dev/prod

## 📊 Monitoring & Logging

The POC includes comprehensive logging for security monitoring:

- **Authentication Events**: Login attempts, token usage
- **Authorization Failures**: Access denied events
- **File Upload Events**: Upload attempts, validation failures
- **Rate Limiting Events**: Throttled requests
- **Error Events**: All errors with context (development only)

## 🔄 Production Deployment

For production deployment:

1. **Set NODE_ENV=production**
2. **Use strong JWT secrets**
3. **Enable HTTPS**
4. **Configure proper CORS origins**
5. **Set up monitoring and alerting**
6. **Regular security audits**
7. **Keep dependencies updated**

## 📝 License

MIT License - feel free to use this POC for learning and development purposes.

## 🤝 Contributing

This is a proof of concept. For production use, consider:

- Adding comprehensive test coverage
- Implementing additional security scanning
- Adding monitoring and alerting
- Performance optimization
- Documentation improvements

---

**⚠️ Disclaimer**: This is a proof of concept for educational purposes. For production applications, conduct thorough security audits and implement additional security measures as needed.
