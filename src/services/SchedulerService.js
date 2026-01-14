const ScheduledMessage = require('../models/ScheduledMessage');
const logger = require('../utils/logger');

class SchedulerService {
    constructor(messageHandler, sessionManager) {
        this.messageHandler = messageHandler;
        this.sessionManager = sessionManager;
        this.intervalId = null;
        this.isRunning = false;
    }

    /**
     * Start the scheduler
     */
    start(intervalMs = 30000) {  // Check every 30 seconds
        if (this.isRunning) {
            logger.info('Scheduler already running');
            return;
        }

        this.isRunning = true;
        this.intervalId = setInterval(() => {
            this.processScheduledMessages();
        }, intervalMs);

        // Run immediately on start
        this.processScheduledMessages();

        logger.info({ intervalMs }, 'Scheduler started');
    }

    /**
     * Stop the scheduler
     */
    stop() {
        if (this.intervalId) {
            clearInterval(this.intervalId);
            this.intervalId = null;
        }
        this.isRunning = false;
        logger.info('Scheduler stopped');
    }

    /**
     * Process all due scheduled messages
     */
    async processScheduledMessages() {
        try {
            const now = new Date();

            // Find all pending messages that are due
            const messages = await ScheduledMessage.find({
                status: 'pending',
                scheduledAt: { $lte: now }
            }).limit(50);  // Process up to 50 at a time

            for (const msg of messages) {
                await this.sendScheduledMessage(msg);
            }

        } catch (error) {
            logger.error({ error: error.message }, 'Scheduler processing failed');
        }
    }

    /**
     * Send a scheduled message
     */
    async sendScheduledMessage(msg) {
        try {
            // Check if session is connected
            const session = this.sessionManager.getSession(msg.sessionId);
            if (!session || session.status !== 'connected') {
                logger.warn({ messageId: msg._id, sessionId: msg.sessionId }, 'Session not connected for scheduled message');

                // Update status to failed
                await ScheduledMessage.findByIdAndUpdate(msg._id, {
                    status: 'failed',
                    error: 'Session not connected'
                });
                return;
            }

            let result;

            // Send based on message type
            switch (msg.messageType) {
                case 'image':
                    result = await this.messageHandler.sendImageMessage(
                        msg.sessionId,
                        msg.to,
                        msg.mediaUrl,
                        msg.message
                    );
                    break;

                case 'document':
                    result = await this.messageHandler.sendDocumentMessage(
                        msg.sessionId,
                        msg.to,
                        msg.mediaUrl,
                        'document'
                    );
                    break;

                default:
                    result = await this.messageHandler.sendTextMessage(
                        msg.sessionId,
                        msg.to,
                        msg.message
                    );
            }

            if (result.success) {
                logger.info({ messageId: msg._id, to: msg.to }, 'Scheduled message sent');

                // Update status
                await ScheduledMessage.findByIdAndUpdate(msg._id, {
                    status: 'sent',
                    sentAt: new Date(),
                    error: null
                });

                // Handle repeating messages
                if (msg.repeat !== 'none') {
                    await this.scheduleNextRepeat(msg);
                }

            } else {
                await ScheduledMessage.findByIdAndUpdate(msg._id, {
                    status: 'failed',
                    error: result.message
                });
            }

        } catch (error) {
            logger.error({ messageId: msg._id, error: error.message }, 'Failed to send scheduled message');

            await ScheduledMessage.findByIdAndUpdate(msg._id, {
                status: 'failed',
                error: error.message
            });
        }
    }

    /**
     * Schedule next repeat
     */
    async scheduleNextRepeat(msg) {
        const nextDate = new Date(msg.scheduledAt);

        switch (msg.repeat) {
            case 'daily':
                nextDate.setDate(nextDate.getDate() + 1);
                break;
            case 'weekly':
                nextDate.setDate(nextDate.getDate() + 7);
                break;
            case 'monthly':
                nextDate.setMonth(nextDate.getMonth() + 1);
                break;
            default:
                return;
        }

        const newMessage = new ScheduledMessage({
            sessionId: msg.sessionId,
            to: msg.to,
            message: msg.message,
            messageType: msg.messageType,
            mediaUrl: msg.mediaUrl,
            scheduledAt: nextDate,
            repeat: msg.repeat,
            contactId: msg.contactId
        });

        await newMessage.save();

        logger.info({
            originalId: msg._id,
            newId: newMessage._id,
            scheduledAt: nextDate
        }, 'Next repeat scheduled');
    }
}

module.exports = SchedulerService;
