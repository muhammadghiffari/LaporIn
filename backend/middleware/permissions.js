/**
 * Permission Middleware
 * 
 * Middleware untuk check permission berdasarkan role
 */

const { hasAnyPermission, hasAllPermissions } = require('../utils/permissions');

/**
 * Middleware untuk require permission tertentu
 * @param {string|string[]} permissions - Permission atau array permissions
 * @param {object} options - Options
 * @param {boolean} options.requireAll - Jika true, require semua permissions. Jika false, require salah satu (default: false)
 * @returns {function} - Express middleware
 */
const requirePermission = (permissions, options = {}) => {
  const { requireAll = false } = options;
  const permissionArray = Array.isArray(permissions) ? permissions : [permissions];
  
  return (req, res, next) => {
    const role = req.user?.role;
    
    if (!role) {
      return res.status(401).json({ 
        error: 'Unauthorized',
        message: 'User role tidak ditemukan' 
      });
    }
    
    // Check permission
    let hasAccess = false;
    if (requireAll) {
      hasAccess = hasAllPermissions(role, permissionArray);
    } else {
      hasAccess = hasAnyPermission(role, permissionArray);
    }
    
    if (!hasAccess) {
      return res.status(403).json({ 
        error: 'Forbidden',
        message: 'Anda tidak memiliki permission untuk mengakses resource ini',
        required: permissionArray,
        role: role
      });
    }
    
    next();
  };
};

module.exports = { requirePermission };
