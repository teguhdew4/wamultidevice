const jwt = require('jsonwebtoken');
const config = require('../config');
const logger = require('../utils/logger');

/**
 * Authentication middleware
 * Supports both JWT Bearer token and API Key
 */
function authMiddleware(req, res, next) {
    // Skip auth if not enabled
    if (!config.authEnabled) {
        return next();
    }

    // Check for API Key header
    const apiKey = req.headers['x-api-key'];
    if (apiKey && config.apiKey && apiKey === config.apiKey) {
        req.authType = 'apiKey';
        return next();
    }

    // Check for Bearer token
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({
            success: false,
            message: 'Authentication required. Provide Bearer token or X-API-Key header.'
        });
    }

    const token = authHeader.substring(7);

    try {
        const decoded = jwt.verify(token, config.jwtSecret);
        req.user = decoded;
        req.authType = 'jwt';
        next();
    } catch (error) {
        logger.warn({ error: error.message }, 'Invalid token');
        return res.status(401).json({
            success: false,
            message: 'Invalid or expired token'
        });
    }
}

module.exports = authMiddleware;
