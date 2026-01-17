const logger = require('../utils/logger');
const config = require('../config');

/**
 * IP Whitelist Middleware
 * Restricts API access to whitelisted IP addresses only
 */
function ipWhitelist(req, res, next) {
    // Get client IP
    const clientIP = getClientIP(req);

    // Skip if whitelist is not configured or empty
    if (!config.ipWhitelist || config.ipWhitelist.length === 0) {
        logger.debug({ clientIP, path: req.path }, 'IP whitelist disabled, allowing request');
        return next();
    }

    // Check if IP is whitelisted
    if (isWhitelisted(clientIP, config.ipWhitelist)) {
        logger.debug({ clientIP, path: req.path }, 'IP whitelisted, allowing request');
        return next();
    }

    // Log blocked access
    logger.warn({
        clientIP,
        path: req.path,
        method: req.method
    }, 'IP blocked by whitelist');

    return res.status(403).json({
        success: false,
        message: 'Access denied. Your IP is not whitelisted.',
        clientIP
    });
}

/**
 * Get client IP from request
 * Handles proxies and various headers
 */
function getClientIP(req) {
    // Check various headers (for proxies)
    const forwarded = req.headers['x-forwarded-for'];
    if (forwarded) {
        // x-forwarded-for can be a comma-separated list
        return forwarded.split(',')[0].trim();
    }

    const realIP = req.headers['x-real-ip'];
    if (realIP) {
        return realIP;
    }

    // Fallback to connection IP
    return req.connection?.remoteAddress ||
        req.socket?.remoteAddress ||
        req.ip ||
        'unknown';
}

/**
 * Check if IP is in whitelist
 * Supports exact match and CIDR notation
 */
function isWhitelisted(clientIP, whitelist) {
    // Normalize IPv4-mapped IPv6 addresses
    const normalizedIP = normalizeIP(clientIP);

    for (const entry of whitelist) {
        const normalizedEntry = normalizeIP(entry);

        // Check for exact match
        if (normalizedIP === normalizedEntry) {
            return true;
        }

        // Check for CIDR range (e.g., 192.168.1.0/24)
        if (entry.includes('/')) {
            if (isIPInCIDR(normalizedIP, entry)) {
                return true;
            }
        }

        // Always allow localhost variations
        if (isLocalhost(normalizedIP)) {
            return true;
        }
    }

    return false;
}

/**
 * Normalize IP address (handle IPv4-mapped IPv6)
 */
function normalizeIP(ip) {
    if (!ip) return ip;

    // Handle ::ffff:127.0.0.1 format (IPv4-mapped IPv6)
    if (ip.startsWith('::ffff:')) {
        return ip.substring(7);
    }

    // Handle ::1 (IPv6 localhost)
    if (ip === '::1') {
        return '127.0.0.1';
    }

    return ip;
}

/**
 * Check if IP is localhost or Docker internal network
 */
function isLocalhost(ip) {
    const localhostAddresses = [
        '127.0.0.1',
        'localhost',
        '::1',
        '::ffff:127.0.0.1'
    ];

    if (localhostAddresses.includes(ip)) {
        return true;
    }

    // Allow Docker internal networks (172.16.0.0/12, 10.0.0.0/8, 192.168.0.0/16)
    if (ip.startsWith('172.') || ip.startsWith('10.') || ip.startsWith('192.168.')) {
        return true;
    }

    return false;
}

/**
 * Check if IP is within CIDR range
 */
function isIPInCIDR(ip, cidr) {
    try {
        const [range, bits] = cidr.split('/');
        const mask = parseInt(bits, 10);

        if (isNaN(mask) || mask < 0 || mask > 32) {
            return false;
        }

        const ipNum = ipToNumber(ip);
        const rangeNum = ipToNumber(range);
        const maskNum = ~((1 << (32 - mask)) - 1) >>> 0;

        return (ipNum & maskNum) === (rangeNum & maskNum);
    } catch (e) {
        return false;
    }
}

/**
 * Convert IP address to number for comparison
 */
function ipToNumber(ip) {
    const parts = ip.split('.');
    if (parts.length !== 4) return 0;

    return parts.reduce((acc, part) => {
        return (acc << 8) + parseInt(part, 10);
    }, 0) >>> 0;
}

module.exports = ipWhitelist;
