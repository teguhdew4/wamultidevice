const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');
const rateLimit = require('express-rate-limit');
const config = require('./config');
const logger = require('./utils/logger');
const { connectDatabase } = require('./database/connection');
const SessionManager = require('./services/SessionManager');
const MessageHandler = require('./services/MessageHandler');
const sessionRoutes = require('./routes/session');
const messageRoutes = require('./routes/message');
const authRoutes = require('./routes/auth');
const contactRoutes = require('./routes/contact');
const settingsRoutes = require('./routes/settings');
const autoReplyRoutes = require('./routes/autoReply');
const chatbotRoutes = require('./routes/chatbot');
const scheduledRoutes = require('./routes/scheduled');
const webhookRoutes = require('./routes/webhook');
const statsRoutes = require('./routes/stats');
const authMiddleware = require('./middleware/auth');
const ipWhitelist = require('./middleware/ipWhitelist');
const AutoReplyService = require('./services/AutoReplyService');
const ChatbotService = require('./services/ChatbotService');
const SchedulerService = require('./services/SchedulerService');
const webhookService = require('./services/WebhookService');

// Initialize Express app
const app = express();
const server = http.createServer(app);

// Initialize Socket.IO
const io = new Server(server, {
    cors: {
        origin: '*',
        methods: ['GET', 'POST']
    }
});

// Initialize services
const sessionManager = new SessionManager(io);
const messageHandler = new MessageHandler(sessionManager);
const autoReplyService = new AutoReplyService(messageHandler);

// Make autoReplyService available to SessionManager
sessionManager.autoReplyService = autoReplyService;

// Initialize ChatbotService
const chatbotService = new ChatbotService(messageHandler);
sessionManager.chatbotService = chatbotService;

// Assign WebhookService to SessionManager
sessionManager.webhookService = webhookService;

// Connect to MongoDB (optional)
if (config.mongoUri) {
    connectDatabase();

    // Start scheduler after DB connection
    const schedulerService = new SchedulerService(messageHandler, sessionManager);
    schedulerService.start(30000); // Check every 30 seconds
}

// Rate limiting
const apiLimiter = rateLimit({
    windowMs: 60 * 1000, // 1 minute
    max: 100, // 100 requests per minute
    message: { success: false, message: 'Too many requests, please try again later' },
    standardHeaders: true,
    legacyHeaders: false
});

const messageLimiter = rateLimit({
    windowMs: 60 * 1000, // 1 minute
    max: 20, // 20 messages per minute
    message: { success: false, message: 'Message rate limit exceeded, please slow down' },
    keyGenerator: (req) => req.body.sessionId || req.ip,
    standardHeaders: true,
    legacyHeaders: false
});

// Middleware
// Trust proxy for Docker/nginx (important for correct IP detection)
app.set('trust proxy', true);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve static files (Dashboard)
app.use(express.static(path.join(__dirname, '../public')));

// CORS middleware
app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization, X-API-Key');
    res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    if (req.method === 'OPTIONS') {
        return res.sendStatus(200);
    }
    next();
});

// Request logging middleware
app.use((req, res, next) => {
    logger.info({ method: req.method, path: req.path }, 'Request received');
    next();
});

// Apply rate limiting and IP whitelist to API routes
app.use('/api', apiLimiter);
app.use('/api', ipWhitelist);

// Auth routes (no auth required)
app.use('/api/auth', authRoutes);

// Protected API Routes (auth required if enabled)
const protectRoutes = config.authEnabled ? authMiddleware : (req, res, next) => next();

app.use('/api/session', protectRoutes, sessionRoutes(sessionManager));
app.use('/api/sessions', protectRoutes, sessionRoutes(sessionManager));
app.use('/api/message', protectRoutes, messageLimiter, messageRoutes(messageHandler));
app.use('/api/contacts', protectRoutes, contactRoutes);
app.use('/api/groups', protectRoutes, contactRoutes);
app.use('/api/settings', protectRoutes, settingsRoutes);
app.use('/api/auto-reply', protectRoutes, autoReplyRoutes);
app.use('/api/chatbot', protectRoutes, chatbotRoutes);
app.use('/api/scheduled', protectRoutes, scheduledRoutes);
app.use('/api/webhooks', protectRoutes, webhookRoutes);
app.use('/api/stats', protectRoutes, statsRoutes);

// Health check endpoint
app.get('/health', (req, res) => {
    res.json({
        status: 'ok',
        uptime: process.uptime(),
        timestamp: new Date().toISOString(),
        mongodb: config.mongoUri ? 'configured' : 'not configured',
        auth: config.authEnabled ? 'enabled' : 'disabled'
    });
});

// API documentation endpoint
app.get('/api', (req, res) => {
    res.json({
        name: 'WhatsApp Multi-Device Gateway',
        version: '2.0.0',
        dashboard: '/',
        endpoints: {
            health: 'GET /health',
            auth: {
                login: 'POST /api/auth/login',
                register: 'POST /api/auth/register'
            },
            sessions: {
                create: 'POST /api/session/create',
                get: 'GET /api/session/:id',
                list: 'GET /api/sessions',
                delete: 'DELETE /api/session/:id'
            },
            messages: {
                sendText: 'POST /api/message/send',
                sendImage: 'POST /api/message/send-image',
                sendDocument: 'POST /api/message/send-document',
                sendLocation: 'POST /api/message/send-location',
                checkNumber: 'POST /api/message/check-number',
                history: 'GET /api/message/history/:sessionId'
            }
        },
        websocket: {
            events: ['qr', 'connection.update', 'message', 'message.sent', 'logged.out']
        },
        rateLimit: {
            api: '100 requests/minute',
            messages: '20 messages/minute per session'
        }
    });
});

// Error handling middleware
app.use((err, req, res, next) => {
    logger.error({ error: err.message, stack: err.stack }, 'Unhandled error');
    res.status(500).json({
        success: false,
        message: 'Internal server error'
    });
});

// Catch-all: serve dashboard for non-API routes
app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, '../public/index.html'));
});

// Socket.IO connection handling
io.on('connection', (socket) => {
    logger.info({ socketId: socket.id }, 'Client connected to WebSocket');

    // Allow clients to subscribe to specific session events
    socket.on('subscribe', (sessionId) => {
        socket.join(sessionId);
        logger.info({ socketId: socket.id, sessionId }, 'Client subscribed to session');
    });

    socket.on('unsubscribe', (sessionId) => {
        socket.leave(sessionId);
        logger.info({ socketId: socket.id, sessionId }, 'Client unsubscribed from session');
    });

    socket.on('disconnect', () => {
        logger.info({ socketId: socket.id }, 'Client disconnected from WebSocket');
    });
});

// Start server
server.listen(config.port, () => {
    logger.info({ port: config.port }, '🚀 WhatsApp Gateway server started');
    console.log(`
╔══════════════════════════════════════════════════════════════╗
║          WhatsApp Multi-Device Gateway v2.0                  ║
╠══════════════════════════════════════════════════════════════╣
║  Dashboard:    http://localhost:${config.port}                        ║
║  API Docs:     http://localhost:${config.port}/api                    ║
║  Health:       http://localhost:${config.port}/health                 ║
╠══════════════════════════════════════════════════════════════╣
║  Auth:         ${config.authEnabled ? 'ENABLED ' : 'DISABLED'}                                       ║
║  MongoDB:      ${config.mongoUri ? 'CONNECTED' : 'NOT CONFIGURED'}                                   ║
╚══════════════════════════════════════════════════════════════╝
  `);
});

// Graceful shutdown
process.on('SIGINT', () => {
    logger.info('Shutting down gracefully...');
    server.close(() => {
        logger.info('Server closed');
        process.exit(0);
    });
});

process.on('SIGTERM', () => {
    logger.info('Shutting down gracefully...');
    server.close(() => {
        logger.info('Server closed');
        process.exit(0);
    });
});
