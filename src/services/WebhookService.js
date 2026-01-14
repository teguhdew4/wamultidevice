const Webhook = require('../models/Webhook');
const logger = require('../utils/logger');

class WebhookService {
    constructor() {
        this.queue = [];
        this.isProcessing = false;
    }

    /**
     * Trigger webhooks for an event
     */
    async trigger(event, data) {
        try {
            // Find active webhooks for this event
            const webhooks = await Webhook.find({
                isActive: true,
                events: event,
                $or: [
                    { sessionId: null },
                    { sessionId: data.sessionId }
                ]
            });

            for (const webhook of webhooks) {
                // Queue the webhook call
                this.queueWebhook(webhook, event, data);
            }
        } catch (error) {
            logger.error({ error: error.message, event }, 'Webhook trigger failed');
        }
    }

    /**
     * Queue a webhook call
     */
    queueWebhook(webhook, event, data) {
        this.queue.push({ webhook, event, data });
        this.processQueue();
    }

    /**
     * Process webhook queue
     */
    async processQueue() {
        if (this.isProcessing || this.queue.length === 0) return;

        this.isProcessing = true;

        while (this.queue.length > 0) {
            const item = this.queue.shift();
            await this.sendWebhook(item.webhook, item.event, item.data);
        }

        this.isProcessing = false;
    }

    /**
     * Send webhook request
     */
    async sendWebhook(webhook, event, data) {
        const payload = {
            event,
            timestamp: new Date().toISOString(),
            data
        };

        try {
            const headers = {
                'Content-Type': 'application/json',
                'User-Agent': 'WhatsApp-Gateway-Webhook/1.0'
            };

            // Add custom headers
            if (webhook.headers) {
                for (const [key, value] of webhook.headers) {
                    headers[key] = value;
                }
            }

            const response = await fetch(webhook.url, {
                method: webhook.method || 'POST',
                headers,
                body: JSON.stringify(payload),
                timeout: 10000  // 10 second timeout
            });

            if (response.ok) {
                // Update success stats
                await Webhook.findByIdAndUpdate(webhook._id, {
                    $inc: { successCount: 1 },
                    lastTriggered: new Date(),
                    lastError: null
                });

                logger.info({
                    webhookId: webhook._id,
                    event,
                    url: webhook.url
                }, 'Webhook sent successfully');
            } else {
                throw new Error(`HTTP ${response.status}: ${response.statusText}`);
            }

        } catch (error) {
            // Update fail stats
            await Webhook.findByIdAndUpdate(webhook._id, {
                $inc: { failCount: 1 },
                lastTriggered: new Date(),
                lastError: error.message
            });

            logger.error({
                webhookId: webhook._id,
                event,
                url: webhook.url,
                error: error.message
            }, 'Webhook failed');
        }
    }

    /**
     * Test a webhook
     */
    async test(webhookId) {
        const webhook = await Webhook.findById(webhookId);
        if (!webhook) {
            return { success: false, message: 'Webhook not found' };
        }

        const testData = {
            sessionId: 'test',
            from: '628123456789@s.whatsapp.net',
            messageId: 'test-message-id',
            text: 'This is a test message from WhatsApp Gateway',
            type: 'text',
            timestamp: Date.now(),
            pushName: 'Test User'
        };

        try {
            await this.sendWebhook(webhook, 'test', testData);
            return { success: true, message: 'Test webhook sent' };
        } catch (error) {
            return { success: false, message: error.message };
        }
    }
}

// Singleton instance
const webhookService = new WebhookService();

module.exports = webhookService;
