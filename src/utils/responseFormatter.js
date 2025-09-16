/**
 * Utility functions for formatting API responses
 */
const { getFileUrl, getThumbnailUrl, isImage, isDocument } = require('./fileUtils');

/**
 * Safely converts an entity object to JSON format
 * @param {Object} entity - The entity object to convert
 * @returns {Object} - The formatted object
 */
const toJSON = (entity) => {
  if (!entity) return null;
  
  // If the entity has a toJSON method, use it
  if (typeof entity.toJSON === 'function') {
    return entity.toJSON();
  }
  
  // Handle FileUpload objects specially
  if (entity.fileName && entity.mimeType) {
    const { password, ...safeEntity } = entity;
    return {
      ...safeEntity,
      fileUrl: getFileUrl(entity),
      thumbnailUrl: getThumbnailUrl(entity),
      isImage: isImage(entity),
      isDocument: isDocument(entity)
    };
  }
  
  // Otherwise, create a safe copy without sensitive fields
  const { password, ...safeEntity } = entity;
  return safeEntity;
};

/**
 * Formats an array of entities to JSON
 * @param {Array} entities - Array of entity objects
 * @returns {Array} - Array of formatted objects
 */
const toJSONArray = (entities) => {
  if (!Array.isArray(entities)) return [];
  return entities.map(entity => toJSON(entity));
};

/**
 * Formats a paginated response
 * @param {Array} data - Array of entities
 * @param {Object} pagination - Pagination info
 * @returns {Object} - Formatted response
 */
const formatPaginatedResponse = (data, pagination) => {
  return {
    data: toJSONArray(data),
    pagination: {
      page: pagination.page || 1,
      limit: pagination.limit || 10,
      total: pagination.total || 0,
      pages: Math.ceil((pagination.total || 0) / (pagination.limit || 10))
    }
  };
};

module.exports = {
  toJSON,
  toJSONArray,
  formatPaginatedResponse
};
