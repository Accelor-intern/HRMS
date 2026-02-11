// utils/employeeQueryHelper.js

/**
 * Adds a filter to exclude resigned employees from queries
 * @param {Object} existingQuery - The existing MongoDB query object
 * @param {Object} options - Configuration options
 * @param {boolean} options.includeResigned - Whether to include resigned employees (default: false)
 * @param {string} options.searchQuery - If provided, search will include resigned employees
 * @returns {Object} Modified query object
 */
export const filterResignedEmployees = (existingQuery = {}, options = {}) => {
  const { includeResigned = false, searchQuery = null } = options;

  // If search query exists, don't filter resigned (allow finding them by search)
  if (searchQuery && searchQuery.trim() !== '') {
    return existingQuery;
  }

  // If explicitly including resigned, return as-is
  if (includeResigned) {
    return existingQuery;
  }

  // Add resigned filter
  return {
    ...existingQuery,
    status: { $ne: 'Resigned' }
  };
};

/**
 * Helper to check if a search term is being used
 * @param {Object} reqQuery - Express req.query object
 * @returns {string|null} Search term if exists
 */
export const getSearchTerm = (reqQuery) => {
  return reqQuery.search || reqQuery.searchTerm || reqQuery.name || reqQuery.employeeId || null;
};