/**
 * File utility functions
 */
const path = require('path');

/**
 * Gets the file URL for a file upload
 * @param {Object} fileUpload - The file upload object
 * @returns {string} - The file URL
 */
const getFileUrl = (fileUpload) => {
  if (!fileUpload || !fileUpload.fileName) return null;
  return `/uploads/${fileUpload.fileName}`;
};

/**
 * Gets the thumbnail URL for a file upload
 * @param {Object} fileUpload - The file upload object
 * @returns {string|null} - The thumbnail URL or null if not an image
 */
const getThumbnailUrl = (fileUpload) => {
  if (!fileUpload || !fileUpload.mimeType || !fileUpload.fileName) return null;
  
  if (fileUpload.mimeType.startsWith('image/')) {
    const nameWithoutExt = path.parse(fileUpload.fileName).name;
    return `/uploads/thumbnails/${nameWithoutExt}_thumb.jpg`;
  }
  return null;
};

/**
 * Checks if a file upload is an image
 * @param {Object} fileUpload - The file upload object
 * @returns {boolean} - True if the file is an image
 */
const isImage = (fileUpload) => {
  if (!fileUpload || !fileUpload.mimeType) return false;
  return fileUpload.mimeType.startsWith('image/');
};

/**
 * Checks if a file upload is a document
 * @param {Object} fileUpload - The file upload object
 * @returns {boolean} - True if the file is a document
 */
const isDocument = (fileUpload) => {
  if (!fileUpload || !fileUpload.mimeType) return false;
  const documentTypes = [
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/plain'
  ];
  return documentTypes.includes(fileUpload.mimeType);
};

/**
 * Calculates file hash
 * @param {Buffer} buffer - The file buffer
 * @returns {string} - The SHA256 hash
 */
const calculateFileHash = (buffer) => {
  const crypto = require('crypto');
  return crypto.createHash('sha256').update(buffer).digest('hex');
};

module.exports = {
  getFileUrl,
  getThumbnailUrl,
  isImage,
  isDocument,
  calculateFileHash
};
