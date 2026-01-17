const logger = require('../utils/logger');
const Settings = require('../models/Settings');

class MessageHandler {
    constructor(sessionManager) {
        this.sessionManager = sessionManager;
        // Track last message time per session
        this.lastMessageTime = new Map();
    }

    /**
     * Get delay value based on settings
     */
    async getDelayMs() {
        try {
            const settings = await Settings.getSettings();
            const { delay } = settings;

            if (!delay.enabled) {
                return 0;
            }

            if (delay.randomDelay) {
                // Random delay between min and max
                const range = delay.maxDelay - delay.minDelay;
                return delay.minDelay + Math.floor(Math.random() * range);
            }

            return delay.minDelay;
        } catch (error) {
            // Return default delay if settings fail
            return 1000;
        }
    }

    /**
     * Wait for delay before sending message
     */
    async waitForDelay(sessionId) {
        const now = Date.now();
        const lastTime = this.lastMessageTime.get(sessionId) || 0;
        const delayMs = await this.getDelayMs();

        if (delayMs > 0) {
            const elapsed = now - lastTime;
            const waitTime = Math.max(0, delayMs - elapsed);

            if (waitTime > 0) {
                logger.info({ sessionId, waitTime }, 'Waiting before sending message');
                await new Promise(resolve => setTimeout(resolve, waitTime));
            }
        }

        // Update last message time
        this.lastMessageTime.set(sessionId, Date.now());
    }

    /**
     * Show typing indicator if enabled
     */
    async showTypingIndicator(sock, jid) {
        try {
            const settings = await Settings.getSettings();
            if (settings.delay.typingIndicator && settings.delay.enabled) {
                await sock.sendPresenceUpdate('composing', jid);
                // Wait a bit to show typing
                await new Promise(resolve => setTimeout(resolve, 500));
                await sock.sendPresenceUpdate('paused', jid);
            }
        } catch (error) {
            // Ignore typing indicator errors
        }
    }

    /**
     * Format phone number to WhatsApp JID
     * Supports formats: +62xxx, 0xxx, 62xxx
     */
    formatJid(number) {
        // Remove all non-numeric characters except + at the start
        let cleaned = number.trim();

        // Handle +62 format - remove the + sign
        if (cleaned.startsWith('+')) {
            cleaned = cleaned.substring(1);
        }

        // Remove all non-numeric characters
        cleaned = cleaned.replace(/\D/g, '');

        // Add country code if starting with 0 (Indonesian local format)
        if (cleaned.startsWith('0')) {
            cleaned = '62' + cleaned.substring(1);
        }

        return `${cleaned}@s.whatsapp.net`;
    }

    /**
     * Send text message
     */
    async sendTextMessage(sessionId, to, text, quotedMessageId = null) {
        const sock = this.sessionManager.getSocket(sessionId);

        if (!sock) {
            return { success: false, message: 'Session not found or not connected' };
        }

        const jid = this.formatJid(to);

        try {
            // Wait for delay
            await this.waitForDelay(sessionId);

            // Show typing indicator
            await this.showTypingIndicator(sock, jid);

            const messageOptions = { text };

            if (quotedMessageId) {
                messageOptions.quoted = { key: { id: quotedMessageId } };
            }

            const result = await sock.sendMessage(jid, messageOptions);

            logger.info({ sessionId, to: jid }, 'Text message sent');

            return {
                success: true,
                messageId: result.key.id,
                to: jid,
                timestamp: result.messageTimestamp
            };
        } catch (error) {
            logger.error({ sessionId, to: jid, error: error.message }, 'Failed to send text message');
            return { success: false, message: error.message };
        }
    }

    /**
     * Send image message
     */
    async sendImageMessage(sessionId, to, imageUrl, caption = '') {
        const sock = this.sessionManager.getSocket(sessionId);

        if (!sock) {
            return { success: false, message: 'Session not found or not connected' };
        }

        const jid = this.formatJid(to);

        try {
            // Wait for delay
            await this.waitForDelay(sessionId);

            // Show typing indicator
            await this.showTypingIndicator(sock, jid);

            const result = await sock.sendMessage(jid, {
                image: { url: imageUrl },
                caption
            });

            logger.info({ sessionId, to: jid }, 'Image message sent');

            return {
                success: true,
                messageId: result.key.id,
                to: jid,
                timestamp: result.messageTimestamp
            };
        } catch (error) {
            logger.error({ sessionId, to: jid, error: error.message }, 'Failed to send image message');
            return { success: false, message: error.message };
        }
    }

    /**
     * Send document message
     */
    async sendDocumentMessage(sessionId, to, documentUrl, filename, mimetype = 'application/pdf') {
        const sock = this.sessionManager.getSocket(sessionId);

        if (!sock) {
            return { success: false, message: 'Session not found or not connected' };
        }

        const jid = this.formatJid(to);

        try {
            // Wait for delay
            await this.waitForDelay(sessionId);

            // Show typing indicator
            await this.showTypingIndicator(sock, jid);

            const result = await sock.sendMessage(jid, {
                document: { url: documentUrl },
                mimetype,
                fileName: filename
            });

            logger.info({ sessionId, to: jid }, 'Document message sent');

            return {
                success: true,
                messageId: result.key.id,
                to: jid,
                timestamp: result.messageTimestamp
            };
        } catch (error) {
            logger.error({ sessionId, to: jid, error: error.message }, 'Failed to send document message');
            return { success: false, message: error.message };
        }
    }

    /**
     * Send location message
     */
    async sendLocationMessage(sessionId, to, latitude, longitude, name = '') {
        const sock = this.sessionManager.getSocket(sessionId);

        if (!sock) {
            return { success: false, message: 'Session not found or not connected' };
        }

        const jid = this.formatJid(to);

        try {
            // Wait for delay
            await this.waitForDelay(sessionId);

            // Show typing indicator
            await this.showTypingIndicator(sock, jid);

            const result = await sock.sendMessage(jid, {
                location: {
                    degreesLatitude: latitude,
                    degreesLongitude: longitude,
                    name
                }
            });

            logger.info({ sessionId, to: jid }, 'Location message sent');

            return {
                success: true,
                messageId: result.key.id,
                to: jid,
                timestamp: result.messageTimestamp
            };
        } catch (error) {
            logger.error({ sessionId, to: jid, error: error.message }, 'Failed to send location message');
            return { success: false, message: error.message };
        }
    }

    /**
     * Check if number is registered on WhatsApp
     */
    async isRegistered(sessionId, number) {
        const sock = this.sessionManager.getSocket(sessionId);

        if (!sock) {
            return { success: false, message: 'Session not found or not connected' };
        }

        const jid = this.formatJid(number);

        try {
            const [result] = await sock.onWhatsApp(jid);

            return {
                success: true,
                registered: result?.exists || false,
                jid: result?.jid
            };
        } catch (error) {
            logger.error({ sessionId, number, error: error.message }, 'Failed to check registration');
            return { success: false, message: error.message };
        }
    }
}

module.exports = MessageHandler;
