const { EntitySchema } = require('typeorm');
const validator = require('validator');
const crypto = require('crypto');
const path = require('path');

const FileUploadSchema = new EntitySchema({
  name: 'FileUpload',
  tableName: 'file_uploads',
  columns: {
    id: {
      primary: true,
      type: 'int',
      generated: true
    },
    originalName: {
      type: 'varchar',
      length: 255,
      nullable: false
    },
    fileName: {
      type: 'varchar',
      length: 255,
      nullable: false,
      unique: true
    },
    mimeType: {
      type: 'varchar',
      length: 100,
      nullable: false
    },
    fileExtension: {
      type: 'varchar',
      length: 20,
      nullable: false
    },
    fileSize: {
      type: 'bigint',
      nullable: false
    },
    fileHash: {
      type: 'varchar',
      length: 64,
      nullable: false
    },
    filePath: {
      type: 'varchar',
      length: 500,
      nullable: false
    },
    status: {
      type: 'varchar',
      length: 50,
      default: 'uploaded'
    },
    isScanned: {
      type: 'boolean',
      default: false
    },
    scanResult: {
      type: 'text',
      nullable: true
    },
    category: {
      type: 'varchar',
      length: 100,
      nullable: true
    },
    uploadedBy: {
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
    uploadedBy: {
      target: 'User',
      type: 'many-to-one',
      joinColumn: { name: 'uploadedBy' }
    }
  }
});

class FileUpload {
  constructor() {
    this.id = null;
    this.originalName = null;
    this.fileName = null;
    this.mimeType = null;
    this.fileExtension = null;
    this.fileSize = null;
    this.fileHash = null;
    this.filePath = null;
    this.status = 'uploaded';
    this.isScanned = false;
    this.scanResult = null;
    this.category = null;
    this.uploadedBy = null;
    this.createdAt = null;
    this.updatedAt = null;
  }

  // Validation methods
  validateAndProcess() {
    // Validate original name
    if (!validator.isLength(this.originalName, { min: 1, max: 255 })) {
      throw new Error('Original filename must be between 1 and 255 characters');
    }

    // Sanitize original name
    this.originalName = this.originalName.replace(/[^a-zA-Z0-9._-]/g, '_');

    // Validate MIME type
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

    if (!allowedMimeTypes.includes(this.mimeType)) {
      throw new Error('File type not allowed');
    }

    // Validate file extension
    const allowedExtensions = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.pdf', '.txt', '.doc', '.docx'];
    if (!allowedExtensions.includes(this.fileExtension.toLowerCase())) {
      throw new Error('File extension not allowed');
    }

    // Validate file size (5MB limit)
    const maxSize = 5 * 1024 * 1024; // 5MB
    if (this.fileSize > maxSize) {
      throw new Error('File size exceeds maximum allowed size of 5MB');
    }

    // Validate file hash
    if (!validator.isLength(this.fileHash, { min: 32, max: 64 })) {
      throw new Error('Invalid file hash');
    }

    // Validate file path
    if (!validator.isLength(this.filePath, { min: 1, max: 500 })) {
      throw new Error('Invalid file path');
    }

    // Validate status
    const allowedStatuses = ['uploaded', 'processing', 'scanned', 'approved', 'rejected', 'quarantined'];
    if (!allowedStatuses.includes(this.status)) {
      throw new Error('Invalid file status');
    }

    // Validate category
    if (this.category && !validator.isLength(this.category, { min: 1, max: 100 })) {
      throw new Error('Category must be between 1 and 100 characters');
    }
  }

  // Instance methods
  generateFileName() {
    const timestamp = Date.now();
    const randomString = crypto.randomBytes(16).toString('hex');
    return `${timestamp}_${randomString}${this.fileExtension}`;
  }

  calculateFileHash(buffer) {
    return crypto.createHash('sha256').update(buffer).digest('hex');
  }

  getFileUrl() {
    return `/uploads/${this.fileName}`;
  }

  getThumbnailUrl() {
    if (this.mimeType.startsWith('image/')) {
      const nameWithoutExt = path.parse(this.fileName).name;
      return `/uploads/thumbnails/${nameWithoutExt}_thumb.jpg`;
    }
    return null;
  }

  isImage() {
    return this.mimeType.startsWith('image/');
  }

  isDocument() {
    return this.mimeType.startsWith('application/') || this.mimeType === 'text/plain';
  }

  markAsScanned(result) {
    this.isScanned = true;
    this.scanResult = result;
    this.status = result === 'clean' ? 'approved' : 'quarantined';
  }

  toJSON() {
    const { getFileUrl, getThumbnailUrl, isImage, isDocument } = require('../utils/fileUtils');
    
    return {
      id: this.id,
      originalName: this.originalName,
      fileName: this.fileName,
      mimeType: this.mimeType,
      fileExtension: this.fileExtension,
      fileSize: this.fileSize,
      fileHash: this.fileHash,
      status: this.status,
      isScanned: this.isScanned,
      scanResult: this.scanResult,
      category: this.category,
      uploadedBy: this.uploadedBy,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
      fileUrl: getFileUrl(this),
      thumbnailUrl: getThumbnailUrl(this),
      isImage: isImage(this),
      isDocument: isDocument(this)
    };
  }

  // Static methods
  static async createFileUpload(fileData) {
    const AppDataSource = require('../config/database');
    if (!AppDataSource.isInitialized) {
      throw new Error('Database not initialized');
    }
    const fileUploadRepository = AppDataSource.getRepository('FileUpload');
    const fileUpload = fileUploadRepository.create(fileData);
    return await fileUploadRepository.save(fileUpload);
  }

  static async findById(id) {
    const AppDataSource = require('../config/database');
    if (!AppDataSource.isInitialized) {
      throw new Error('Database not initialized');
    }
    const fileUploadRepository = AppDataSource.getRepository('FileUpload');
    return await fileUploadRepository.findOne({
      where: { id },
      relations: ['uploadedBy']
    });
  }

  static async findByHash(fileHash) {
    const AppDataSource = require('../config/database');
    if (!AppDataSource.isInitialized) {
      throw new Error('Database not initialized');
    }
    const fileUploadRepository = AppDataSource.getRepository('FileUpload');
    return await fileUploadRepository.findOne({
      where: { fileHash }
    });
  }

  static async findByUser(userId, page = 1, limit = 20) {
    const AppDataSource = require('../config/database');
    if (!AppDataSource.isInitialized) {
      throw new Error('Database not initialized');
    }
    const fileUploadRepository = AppDataSource.getRepository('FileUpload');
    const skip = (page - 1) * limit;
    
    return await fileUploadRepository.findAndCount({
      where: { uploadedBy: userId },
      order: { createdAt: 'DESC' },
      skip,
      take: limit
    });
  }

  static async findPendingScan(page = 1, limit = 20) {
    const AppDataSource = require('../config/database');
    if (!AppDataSource.isInitialized) {
      throw new Error('Database not initialized');
    }
    const fileUploadRepository = AppDataSource.getRepository('FileUpload');
    const skip = (page - 1) * limit;
    
    return await fileUploadRepository.findAndCount({
      where: { isScanned: false },
      order: { createdAt: 'ASC' },
      skip,
      take: limit
    });
  }

  static async findQuarantined(page = 1, limit = 20) {
    const AppDataSource = require('../config/database');
    if (!AppDataSource.isInitialized) {
      throw new Error('Database not initialized');
    }
    const fileUploadRepository = AppDataSource.getRepository('FileUpload');
    const skip = (page - 1) * limit;
    
    return await fileUploadRepository.findAndCount({
      where: { status: 'quarantined' },
      order: { createdAt: 'DESC' },
      skip,
      take: limit
    });
  }

  static async updateFileUpload(id, updateData) {
    const AppDataSource = require('../config/database');
    if (!AppDataSource.isInitialized) {
      throw new Error('Database not initialized');
    }
    const fileUploadRepository = AppDataSource.getRepository('FileUpload');
    await fileUploadRepository.update(id, updateData);
    return await fileUploadRepository.findOne({ where: { id } });
  }

  static async deleteFileUpload(id) {
    const AppDataSource = require('../config/database');
    if (!AppDataSource.isInitialized) {
      throw new Error('Database not initialized');
    }
    const fileUploadRepository = AppDataSource.getRepository('FileUpload');
    return await fileUploadRepository.delete(id);
  }

  static async getFileStats() {
    const AppDataSource = require('../config/database');
    const fileUploadRepository = AppDataSource.getRepository('FileUpload');
    
    const [total, approved, quarantined, pending] = await Promise.all([
      fileUploadRepository.count(),
      fileUploadRepository.count({ where: { status: 'approved' } }),
      fileUploadRepository.count({ where: { status: 'quarantined' } }),
      fileUploadRepository.count({ where: { isScanned: false } })
    ]);

    return {
      total,
      approved,
      quarantined,
      pending,
      approvalRate: total > 0 ? (approved / total * 100).toFixed(2) : 0
    };
  }
}

// Set the schema for the class
FileUpload.schema = FileUploadSchema;

module.exports = FileUpload;
module.exports.FileUploadSchema = FileUploadSchema;