const multer = require('multer');
const path = require('path');
const crypto = require('crypto');
const fs = require('fs').promises;
const { ValidationError } = require('./errorHandler');

// Ensure upload directories exist
const ensureUploadDirs = async () => {
  const uploadDir = path.join(__dirname, '../../uploads');
  const thumbnailsDir = path.join(uploadDir, 'thumbnails');
  
  try {
    await fs.mkdir(uploadDir, { recursive: true });
    await fs.mkdir(thumbnailsDir, { recursive: true });
  } catch (error) {
    console.error('Failed to create upload directories:', error);
  }
};

// File filter for security
const fileFilter = (req, file, cb) => {
  const allowedMimeTypes = [
    'image/jpeg',
    'image/png',
    'image/gif',
    'image/webp',
    'application/pdf',
    'text/plain',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ];

  const allowedExtensions = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.pdf', '.txt', '.doc', '.docx'];
  const fileExtension = path.extname(file.originalname).toLowerCase();

  // Check MIME type
  if (!allowedMimeTypes.includes(file.mimetype)) {
    return cb(new ValidationError('File type not allowed'), false);
  }

  // Check file extension
  if (!allowedExtensions.includes(fileExtension)) {
    return cb(new ValidationError('File extension not allowed'), false);
  }

  // Check for suspicious file names
  const suspiciousPatterns = [
    /\.(exe|bat|cmd|com|pif|scr|vbs|js|jar|php|asp|aspx|jsp)$/i,
    /\.(sh|bash|zsh|fish)$/i,
    /\.(sql|db|sqlite)$/i
  ];

  if (suspiciousPatterns.some(pattern => pattern.test(file.originalname))) {
    return cb(new ValidationError('Potentially malicious file detected'), false);
  }

  cb(null, true);
};

// Storage configuration
const storage = multer.diskStorage({
  destination: async (req, file, cb) => {
    await ensureUploadDirs();
    cb(null, path.join(__dirname, '../../uploads'));
  },
  filename: (req, file, cb) => {
    // Generate secure filename
    const timestamp = Date.now();
    const randomString = crypto.randomBytes(16).toString('hex');
    const fileExtension = path.extname(file.originalname).toLowerCase();
    const safeFilename = `${timestamp}_${randomString}${fileExtension}`;
    
    cb(null, safeFilename);
  }
});

// Multer configuration
const upload = multer({
  storage: storage,
  fileFilter: fileFilter,
  limits: {
    fileSize: parseInt(process.env.MAX_FILE_SIZE) || 5 * 1024 * 1024, // 5MB default
    files: 5, // Maximum 5 files per request
    fieldSize: 1024 * 1024, // 1MB for field data
    fieldNameSize: 100,
    fieldValueSize: 1024 * 1024
  }
});

// File validation middleware
const validateUploadedFile = async (req, res, next) => {
  try {
    if (!req.file && !req.files) {
      return next();
    }

    const files = req.files || [req.file];
    
    for (const file of files) {
      // Additional file validation
      await validateFileContent(file);
    }

    next();
  } catch (error) {
    // Clean up uploaded files if validation fails
    if (req.file) {
      try {
        await fs.unlink(req.file.path);
      } catch (unlinkError) {
        console.error('Failed to delete file:', unlinkError);
      }
    }
    
    if (req.files) {
      for (const file of req.files) {
        try {
          await fs.unlink(file.path);
        } catch (unlinkError) {
          console.error('Failed to delete file:', unlinkError);
        }
      }
    }
    
    next(error);
  }
};

// File content validation
const validateFileContent = async (file) => {
  try {
    const fileBuffer = await fs.readFile(file.path);
    
    // Check file size
    if (fileBuffer.length > (parseInt(process.env.MAX_FILE_SIZE) || 5 * 1024 * 1024)) {
      throw new ValidationError('File size exceeds maximum allowed size');
    }

    // Check for empty files
    if (fileBuffer.length === 0) {
      throw new ValidationError('Empty files are not allowed');
    }

    // Basic file signature validation
    const fileSignature = fileBuffer.slice(0, 10);
    
    // Image file signatures
    const imageSignatures = {
      'image/jpeg': [0xFF, 0xD8, 0xFF],
      'image/png': [0x89, 0x50, 0x4E, 0x47],
      'image/gif': [0x47, 0x49, 0x46],
      'image/webp': [0x52, 0x49, 0x46, 0x46]
    };

    // PDF signature
    const pdfSignature = [0x25, 0x50, 0x44, 0x46]; // %PDF

    // Check if file signature matches declared MIME type
    if (file.mimetype.startsWith('image/')) {
      const expectedSignature = imageSignatures[file.mimetype];
      if (expectedSignature) {
        const matches = expectedSignature.every((byte, index) => 
          fileSignature[index] === byte
        );
        
        if (!matches) {
          throw new ValidationError('File content does not match declared type');
        }
      }
    } else if (file.mimetype === 'application/pdf') {
      const matches = pdfSignature.every((byte, index) => 
        fileSignature[index] === byte
      );
      
      if (!matches) {
        throw new ValidationError('File content does not match declared type');
      }
    }

    // Check for embedded scripts in images (basic check)
    if (file.mimetype.startsWith('image/')) {
      const fileContent = fileBuffer.toString('utf8', 0, Math.min(1000, fileBuffer.length));
      const scriptPatterns = [
        /<script/i,
        /javascript:/i,
        /vbscript:/i,
        /onload=/i,
        /onerror=/i
      ];
      
      if (scriptPatterns.some(pattern => pattern.test(fileContent))) {
        throw new ValidationError('Potentially malicious content detected in image');
      }
    }

  } catch (error) {
    if (error instanceof ValidationError) {
      throw error;
    }
    throw new ValidationError('File validation failed');
  }
};

// Generate file hash
const generateFileHash = async (filePath) => {
  try {
    const fileBuffer = await fs.readFile(filePath);
    return crypto.createHash('sha256').update(fileBuffer).digest('hex');
  } catch (error) {
    throw new ValidationError('Failed to generate file hash');
  }
};

// Clean up old files middleware
const cleanupOldFiles = async (req, res, next) => {
  try {
    // This would typically run as a scheduled job, but we can add it here for demo
    const uploadDir = path.join(__dirname, '../../uploads');
    const files = await fs.readdir(uploadDir);
    const now = Date.now();
    const maxAge = 7 * 24 * 60 * 60 * 1000; // 7 days

    for (const file of files) {
      const filePath = path.join(uploadDir, file);
      const stats = await fs.stat(filePath);
      
      if (now - stats.mtime.getTime() > maxAge) {
        await fs.unlink(filePath);
        console.log(`Cleaned up old file: ${file}`);
      }
    }
  } catch (error) {
    console.error('File cleanup error:', error);
  }
  
  next();
};

// File upload error handler
const handleUploadError = (error, req, res, next) => {
  if (error instanceof multer.MulterError) {
    switch (error.code) {
      case 'LIMIT_FILE_SIZE':
        return res.status(400).json({
          success: false,
          message: 'File too large',
          maxSize: `${Math.round((parseInt(process.env.MAX_FILE_SIZE) || 5 * 1024 * 1024) / 1024 / 1024)}MB`
        });
      case 'LIMIT_FILE_COUNT':
        return res.status(400).json({
          success: false,
          message: 'Too many files',
          maxFiles: 5
        });
      case 'LIMIT_UNEXPECTED_FILE':
        return res.status(400).json({
          success: false,
          message: 'Unexpected file field'
        });
      default:
        return res.status(400).json({
          success: false,
          message: 'File upload error'
        });
    }
  }
  
  next(error);
};

module.exports = {
  upload,
  validateUploadedFile,
  generateFileHash,
  cleanupOldFiles,
  handleUploadError,
  ensureUploadDirs
};
