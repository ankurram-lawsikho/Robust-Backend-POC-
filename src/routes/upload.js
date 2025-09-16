const express = require('express');
const path = require('path');
const fs = require('fs').promises;
const { param } = require('express-validator');
const { authenticate, authorize } = require('../middleware/auth');
const { uploadRateLimit } = require('../middleware/security');
const { upload, validateUploadedFile, generateFileHash, handleUploadError } = require('../middleware/fileUpload');
const { handleValidationErrors } = require('../middleware/validation');
const { asyncHandler, NotFoundError, ValidationError } = require('../middleware/errorHandler');
const { toJSON, toJSONArray, formatPaginatedResponse } = require('../utils/responseFormatter');
const FileUpload = require('../entities/FileUpload');

const router = express.Router();

// Upload single file
router.post('/single',
  authenticate,
  uploadRateLimit,
  upload.single('file'),
  validateUploadedFile,
  handleUploadError,
  asyncHandler(async (req, res) => {
    if (!req.file) {
      throw new ValidationError('No file uploaded');
    }

    // Generate file hash
    const fileHash = await generateFileHash(req.file.path);

    // Check for duplicate files
    const existingFile = await FileUpload.findByHash(fileHash);
    if (existingFile) {
      // Delete the duplicate file
      await fs.unlink(req.file.path);
      
      return res.json({
        success: true,
        message: 'File already exists',
        data: {
          file: toJSON(existingFile)
        }
      });
    }

    // Determine file category
    let category = 'other';
    if (req.file.mimetype.startsWith('image/')) {
      category = 'image';
    } else if (req.file.mimetype === 'application/pdf') {
      category = 'document';
    } else if (req.file.mimetype.startsWith('text/')) {
      category = 'text';
    }

    // Create file upload record
    const fileUpload = await FileUpload.createFileUpload({
      originalName: req.file.originalname,
      fileName: req.file.filename,
      mimeType: req.file.mimetype,
      fileExtension: path.extname(req.file.originalname).toLowerCase(),
      fileSize: req.file.size,
      fileHash,
      filePath: req.file.path,
      status: 'uploaded',
      isScanned: false,
      category,
      uploadedBy: req.user.id
    });

    res.status(201).json({
      success: true,
      message: 'File uploaded successfully',
      data: {
          file: toJSON(fileUpload)
      }
    });
  })
);

// Upload multiple files
router.post('/multiple',
  authenticate,
  uploadRateLimit,
  upload.array('files', 5), // Maximum 5 files
  validateUploadedFile,
  handleUploadError,
  asyncHandler(async (req, res) => {
    if (!req.files || req.files.length === 0) {
      throw new ValidationError('No files uploaded');
    }

    const uploadedFiles = [];
    const errors = [];

    for (const file of req.files) {
      try {
        // Generate file hash
        const fileHash = await generateFileHash(file.path);

        // Check for duplicate files
        const existingFile = await FileUpload.findByHash(fileHash);
        if (existingFile) {
          // Delete the duplicate file
          await fs.unlink(file.path);
          uploadedFiles.push(toJSON(existingFile));
          continue;
        }

        // Determine file category
        let category = 'other';
        if (file.mimetype.startsWith('image/')) {
          category = 'image';
        } else if (file.mimetype === 'application/pdf') {
          category = 'document';
        } else if (file.mimetype.startsWith('text/')) {
          category = 'text';
        }

        // Create file upload record
        const fileUpload = await FileUpload.createFileUpload({
          originalName: file.originalname,
          fileName: file.filename,
          mimeType: file.mimetype,
          fileExtension: path.extname(file.originalname).toLowerCase(),
          fileSize: file.size,
          fileHash,
          filePath: file.path,
          status: 'uploaded',
          isScanned: false,
          category,
          uploadedBy: req.user.id
        });

        uploadedFiles.push(toJSON(fileUpload));
      } catch (error) {
        // Clean up file on error
        try {
          await fs.unlink(file.path);
        } catch (unlinkError) {
          console.error('Failed to delete file:', unlinkError);
        }
        
        errors.push({
          fileName: file.originalname,
          error: error.message
        });
      }
    }

    res.status(201).json({
      success: true,
      message: `${uploadedFiles.length} files uploaded successfully`,
      data: {
        files: uploadedFiles,
        errors: errors.length > 0 ? errors : undefined
      }
    });
  })
);

// Get user's uploaded files
router.get('/my-files',
  authenticate,
  asyncHandler(async (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = Math.min(parseInt(req.query.limit) || 20, 100);
    const category = req.query.category;

    const [files, total] = await FileUpload.findByUser(req.user.id, page, limit);

    // Filter by category if specified
    let filteredFiles = files;
    if (category) {
      filteredFiles = files.filter(file => file.category === category);
    }

    res.json({
      success: true,
      data: {
        files: toJSONArray(filteredFiles),
        pagination: {
          page,
          limit,
          total: filteredFiles.length,
          pages: Math.ceil(filteredFiles.length / limit)
        }
      }
    });
  })
);

// Get single file info
router.get('/:id',
  authenticate,
  [
    param('id').isInt({ min: 1 }).withMessage('File ID must be a positive integer')
  ],
  handleValidationErrors,
  asyncHandler(async (req, res) => {
    const fileId = parseInt(req.params.id);
    const file = await FileUpload.findById(fileId);

    if (!file) {
      throw new NotFoundError('File not found');
    }

    // Check if user owns the file or is admin
    if (file.uploadedBy !== req.user.id && req.user.role !== 'admin') {
      throw new NotFoundError('File not found');
    }

    res.json({
      success: true,
      data: {
        file: toJSON(file)
      }
    });
  })
);

// Download file
router.get('/:id/download',
  authenticate,
  [
    param('id').isInt({ min: 1 }).withMessage('File ID must be a positive integer')
  ],
  handleValidationErrors,
  asyncHandler(async (req, res) => {
    const fileId = parseInt(req.params.id);
    const file = await FileUpload.findById(fileId);

    if (!file) {
      throw new NotFoundError('File not found');
    }

    // Check if user owns the file or is admin
    if (file.uploadedBy !== req.user.id && req.user.role !== 'admin') {
      throw new NotFoundError('File not found');
    }

    // Check if file is approved
    if (file.status !== 'approved') {
      throw new ValidationError('File is not available for download');
    }

    // Check if file exists on disk
    try {
      await fs.access(file.filePath);
    } catch (error) {
      throw new NotFoundError('File not found on disk');
    }

    // Set appropriate headers
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${file.originalName}"`);
    res.setHeader('Content-Length', file.fileSize);

    // Stream the file
    const fileStream = require('fs').createReadStream(file.filePath);
    fileStream.pipe(res);
  })
);

// Delete file
router.delete('/:id',
  authenticate,
  [
    param('id').isInt({ min: 1 }).withMessage('File ID must be a positive integer')
  ],
  handleValidationErrors,
  asyncHandler(async (req, res) => {
    const fileId = parseInt(req.params.id);
    const file = await FileUpload.findById(fileId);

    if (!file) {
      throw new NotFoundError('File not found');
    }

    // Check if user owns the file or is admin
    if (file.uploadedBy !== req.user.id && req.user.role !== 'admin') {
      throw new NotFoundError('File not found');
    }

    // Delete file from disk
    try {
      await fs.unlink(file.filePath);
    } catch (error) {
      console.error('Failed to delete file from disk:', error);
    }

    // Delete file record from database
    await FileUpload.deleteFileUpload(fileId);

    res.json({
      success: true,
      message: 'File deleted successfully'
    });
  })
);

// Admin: Get all files
router.get('/admin/all',
  authenticate,
  authorize('admin'),
  asyncHandler(async (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = Math.min(parseInt(req.query.limit) || 20, 100);
    const status = req.query.status;

    // This would need to be implemented in FileUpload entity
    // For now, we'll return a simple response
    res.json({
      success: true,
      message: 'All files retrieved successfully',
      data: {
        files: [],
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

// Admin: Get pending files for scanning
router.get('/admin/pending',
  authenticate,
  authorize('admin'),
  asyncHandler(async (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = Math.min(parseInt(req.query.limit) || 20, 100);

    const [files, total] = await FileUpload.findPendingScan(page, limit);

    res.json({
      success: true,
      data: {
        files: toJSONArray(files),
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

// Admin: Approve file
router.patch('/:id/approve',
  authenticate,
  authorize('admin'),
  [
    param('id').isInt({ min: 1 }).withMessage('File ID must be a positive integer')
  ],
  handleValidationErrors,
  asyncHandler(async (req, res) => {
    const fileId = parseInt(req.params.id);
    const file = await FileUpload.findById(fileId);

    if (!file) {
      throw new NotFoundError('File not found');
    }

    const updatedFile = await FileUpload.updateFileUpload(fileId, {
      status: 'approved',
      isScanned: true,
      scanResult: 'approved_by_admin'
    });

    res.json({
      success: true,
      message: 'File approved successfully',
      data: {
        file: toJSON(updatedFile)
      }
    });
  })
);

// Admin: Quarantine file
router.patch('/:id/quarantine',
  authenticate,
  authorize('admin'),
  [
    param('id').isInt({ min: 1 }).withMessage('File ID must be a positive integer')
  ],
  handleValidationErrors,
  asyncHandler(async (req, res) => {
    const fileId = parseInt(req.params.id);
    const file = await FileUpload.findById(fileId);

    if (!file) {
      throw new NotFoundError('File not found');
    }

    const updatedFile = await FileUpload.updateFileUpload(fileId, {
      status: 'quarantined',
      isScanned: true,
      scanResult: 'quarantined_by_admin'
    });

    res.json({
      success: true,
      message: 'File quarantined successfully',
      data: {
        file: toJSON(updatedFile)
      }
    });
  })
);

// Get file statistics
router.get('/stats/overview',
  authenticate,
  authorize('admin'),
  asyncHandler(async (req, res) => {
    const stats = await FileUpload.getFileStats();

    res.json({
      success: true,
      data: {
        stats
      }
    });
  })
);

module.exports = router;
