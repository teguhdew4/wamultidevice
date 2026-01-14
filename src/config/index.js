require('dotenv').config();

module.exports = {
  port: process.env.PORT || 3000,
  logLevel: process.env.LOG_LEVEL || 'info',
  sessionsDir: process.env.SESSIONS_DIR || './sessions',

  // MongoDB (optional)
  mongoUri: process.env.MONGODB_URI || '',

  // Authentication
  authEnabled: process.env.AUTH_ENABLED === 'true',
  jwtSecret: process.env.JWT_SECRET || 'your-super-secret-jwt-key-change-in-production',
  jwtExpiry: process.env.JWT_EXPIRY || '7d',
  apiKey: process.env.API_KEY || '',

  // Default admin credentials (change in production!)
  adminUsername: process.env.ADMIN_USERNAME || 'admin',
  adminPassword: process.env.ADMIN_PASSWORD || 'admin123',

  // IP Whitelist (comma-separated, supports CIDR: 192.168.1.0/24)
  ipWhitelist: process.env.IP_WHITELIST
    ? process.env.IP_WHITELIST.split(',').map(ip => ip.trim()).filter(ip => ip)
    : []
};
