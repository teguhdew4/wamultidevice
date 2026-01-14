const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion } = require('@whiskeysockets/baileys');
const { Boom } = require('@hapi/boom');
const path = require('path');
const fs = require('fs');
const qrcode = require('qrcode-terminal');
const config = require('../config');
const logger = require('../utils/logger');

class SessionManager {
    constructor(io) {
        this.sessions = new Map();
        this.io = io;
    }

    /**
     * Create a new WhatsApp session
     */
    async createSession(sessionId) {
        if (this.sessions.has(sessionId)) {
            return { success: false, message: 'Session already exists' };
        }

        const sessionDir = path.join(config.sessionsDir, sessionId);

        // Ensure session directory exists
        if (!fs.existsSync(sessionDir)) {
            fs.mkdirSync(sessionDir, { recursive: true });
        }

        try {
            const { state, saveCreds } = await useMultiFileAuthState(sessionDir);
            const { version } = await fetchLatestBaileysVersion();

            const sock = makeWASocket({
                version,
                auth: state,
                printQRInTerminal: true,
                logger: logger.child({ session: sessionId }),
                browser: ['WhatsApp Gateway', 'Chrome', '1.0.0'],
                markOnlineOnConnect: false
            });

            // Store session
            this.sessions.set(sessionId, {
                socket: sock,
                status: 'connecting',
                qr: null
            });

            // Handle connection events
            sock.ev.on('connection.update', async (update) => {
                const { connection, lastDisconnect, qr } = update;

                if (qr) {
                    // Generate QR code
                    qrcode.generate(qr, { small: true });
                    this.sessions.get(sessionId).qr = qr;
                    this.sessions.get(sessionId).status = 'waiting_qr';

                    // Emit to WebSocket clients
                    this.io.emit('qr', { sessionId, qrCode: qr });
                    logger.info({ sessionId }, 'QR Code generated');
                }

                if (connection === 'close') {
                    const statusCode = (lastDisconnect?.error)?.output?.statusCode;
                    const shouldReconnect = statusCode !== DisconnectReason.loggedOut;

                    logger.warn({ sessionId, statusCode }, 'Connection closed');

                    if (shouldReconnect) {
                        logger.info({ sessionId }, 'Reconnecting...');
                        this.sessions.delete(sessionId);
                        await this.createSession(sessionId);
                    } else {
                        logger.info({ sessionId }, 'Session logged out');
                        this.sessions.delete(sessionId);
                        // Clean up session files
                        if (fs.existsSync(sessionDir)) {
                            fs.rmSync(sessionDir, { recursive: true });
                        }
                        this.io.emit('logged.out', { sessionId });
                    }

                    this.io.emit('connection.update', { sessionId, status: 'disconnected' });
                }

                if (connection === 'open') {
                    this.sessions.get(sessionId).status = 'connected';
                    this.sessions.get(sessionId).qr = null;
                    logger.info({ sessionId }, 'Connected to WhatsApp');
                    this.io.emit('connection.update', { sessionId, status: 'connected' });
                }
            });

            // Handle incoming messages
            sock.ev.on('messages.upsert', async (event) => {
                for (const message of event.messages) {
                    if (!message.key.fromMe && event.type === 'notify') {
                        const msg = {
                            sessionId,
                            from: message.key.remoteJid,
                            messageId: message.key.id,
                            text: message.message?.conversation ||
                                message.message?.extendedTextMessage?.text ||
                                message.message?.imageMessage?.caption ||
                                message.message?.videoMessage?.caption ||
                                null,
                            type: this._getMessageType(message.message),
                            timestamp: message.messageTimestamp,
                            pushName: message.pushName
                        };

                        logger.info({ sessionId, from: msg.from }, 'Message received');
                        this.io.emit('message', { sessionId, message: msg });

                        // Process auto-reply if service is available and message has text
                        if (this.autoReplyService && msg.text) {
                            this.autoReplyService.processMessage(sessionId, msg.from, msg.text)
                                .catch(err => logger.error({ error: err.message }, 'Auto-reply failed'));
                        }

                        // Process chatbot if service is available and message has text
                        if (this.chatbotService && msg.text) {
                            this.chatbotService.processMessage(sessionId, msg.from, msg.text)
                                .catch(err => logger.error({ error: err.message }, 'Chatbot failed'));
                        }

                        // Trigger webhooks for incoming message
                        if (this.webhookService) {
                            this.webhookService.trigger('message.received', msg)
                                .catch(err => logger.error({ error: err.message }, 'Webhook trigger failed'));
                        }
                    }
                }
            });

            // Save credentials on update
            sock.ev.on('creds.update', saveCreds);

            return { success: true, message: 'Session created', sessionId };
        } catch (error) {
            logger.error({ sessionId, error: error.message }, 'Failed to create session');
            return { success: false, message: error.message };
        }
    }

    /**
     * Get message type from message object
     */
    _getMessageType(message) {
        if (!message) return 'unknown';
        if (message.conversation || message.extendedTextMessage) return 'text';
        if (message.imageMessage) return 'image';
        if (message.videoMessage) return 'video';
        if (message.audioMessage) return 'audio';
        if (message.documentMessage) return 'document';
        if (message.stickerMessage) return 'sticker';
        if (message.contactMessage) return 'contact';
        if (message.locationMessage) return 'location';
        return 'unknown';
    }

    /**
     * Get session by ID
     */
    getSession(sessionId) {
        return this.sessions.get(sessionId);
    }

    /**
     * Get all sessions with their status
     */
    getAllSessions() {
        const sessions = [];
        for (const [id, session] of this.sessions) {
            sessions.push({
                sessionId: id,
                status: session.status,
                hasQr: !!session.qr
            });
        }
        return sessions;
    }

    /**
     * Delete a session
     */
    async deleteSession(sessionId) {
        const session = this.sessions.get(sessionId);
        if (!session) {
            return { success: false, message: 'Session not found' };
        }

        try {
            await session.socket.logout();
        } catch (e) {
            // Socket might already be closed
        }

        this.sessions.delete(sessionId);

        // Remove session files
        const sessionDir = path.join(config.sessionsDir, sessionId);
        if (fs.existsSync(sessionDir)) {
            fs.rmSync(sessionDir, { recursive: true });
        }

        logger.info({ sessionId }, 'Session deleted');
        return { success: true, message: 'Session deleted' };
    }

    /**
     * Get socket for sending messages
     */
    getSocket(sessionId) {
        const session = this.sessions.get(sessionId);
        return session?.socket;
    }
}

module.exports = SessionManager;
