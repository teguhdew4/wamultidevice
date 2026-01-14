const express = require('express');
const router = express.Router();

module.exports = (messageHandler) => {
    /**
     * Send text message
     * POST /api/message/send
     */
    router.post('/send', async (req, res) => {
        const { sessionId, to, text, quotedMessageId } = req.body;

        if (!sessionId || !to || !text) {
            return res.status(400).json({
                success: false,
                message: 'sessionId, to, and text are required'
            });
        }

        const result = await messageHandler.sendTextMessage(sessionId, to, text, quotedMessageId);
        res.status(result.success ? 200 : 400).json(result);
    });

    /**
     * Send image message
     * POST /api/message/send-image
     */
    router.post('/send-image', async (req, res) => {
        const { sessionId, to, imageUrl, caption } = req.body;

        if (!sessionId || !to || !imageUrl) {
            return res.status(400).json({
                success: false,
                message: 'sessionId, to, and imageUrl are required'
            });
        }

        const result = await messageHandler.sendImageMessage(sessionId, to, imageUrl, caption);
        res.status(result.success ? 200 : 400).json(result);
    });

    /**
     * Send document message
     * POST /api/message/send-document
     */
    router.post('/send-document', async (req, res) => {
        const { sessionId, to, documentUrl, filename, mimetype } = req.body;

        if (!sessionId || !to || !documentUrl || !filename) {
            return res.status(400).json({
                success: false,
                message: 'sessionId, to, documentUrl, and filename are required'
            });
        }

        const result = await messageHandler.sendDocumentMessage(sessionId, to, documentUrl, filename, mimetype);
        res.status(result.success ? 200 : 400).json(result);
    });

    /**
     * Send location message
     * POST /api/message/send-location
     */
    router.post('/send-location', async (req, res) => {
        const { sessionId, to, latitude, longitude, name } = req.body;

        if (!sessionId || !to || latitude === undefined || longitude === undefined) {
            return res.status(400).json({
                success: false,
                message: 'sessionId, to, latitude, and longitude are required'
            });
        }

        const result = await messageHandler.sendLocationMessage(sessionId, to, latitude, longitude, name);
        res.status(result.success ? 200 : 400).json(result);
    });

    /**
     * Check if number is registered on WhatsApp
     * POST /api/message/check-number
     */
    router.post('/check-number', async (req, res) => {
        const { sessionId, number } = req.body;

        if (!sessionId || !number) {
            return res.status(400).json({
                success: false,
                message: 'sessionId and number are required'
            });
        }

        const result = await messageHandler.isRegistered(sessionId, number);
        res.status(result.success ? 200 : 400).json(result);
    });

    /**
     * Send bulk personalized messages
     * POST /api/message/bulk
     */
    router.post('/bulk', async (req, res) => {
        const { sessionId, template, recipients, delayMs = 2000 } = req.body;

        if (!sessionId || !template || !recipients || !Array.isArray(recipients)) {
            return res.status(400).json({
                success: false,
                message: 'sessionId, template, and recipients array are required'
            });
        }

        if (recipients.length === 0) {
            return res.status(400).json({
                success: false,
                message: 'recipients array cannot be empty'
            });
        }

        // Limit batch size
        if (recipients.length > 100) {
            return res.status(400).json({
                success: false,
                message: 'Maximum 100 recipients per batch'
            });
        }

        // Process messages in background
        const results = [];
        const errors = [];

        // Start sending in background
        (async () => {
            for (let i = 0; i < recipients.length; i++) {
                const recipient = recipients[i];

                try {
                    // Replace variables in template
                    let message = template;
                    for (const [key, value] of Object.entries(recipient)) {
                        if (key !== 'phone') {
                            message = message.replace(new RegExp(`\\{${key}\\}`, 'g'), value);
                        }
                    }

                    // Send message
                    const result = await messageHandler.sendTextMessage(
                        sessionId,
                        recipient.phone,
                        message
                    );

                    if (result.success) {
                        results.push({ phone: recipient.phone, status: 'sent', messageId: result.messageId });
                    } else {
                        errors.push({ phone: recipient.phone, status: 'failed', error: result.message });
                    }
                } catch (error) {
                    errors.push({ phone: recipient.phone, status: 'failed', error: error.message });
                }

                // Delay between messages (except for last one)
                if (i < recipients.length - 1 && delayMs > 0) {
                    await new Promise(resolve => setTimeout(resolve, delayMs));
                }
            }
        })();

        // Return immediately with accepted status
        res.status(202).json({
            success: true,
            message: `Bulk send started for ${recipients.length} recipients`,
            total: recipients.length
        });
    });

    /**
     * Preview personalized message
     * POST /api/message/preview
     */
    router.post('/preview', (req, res) => {
        const { template, variables } = req.body;

        if (!template) {
            return res.status(400).json({
                success: false,
                message: 'template is required'
            });
        }

        // Replace variables in template
        let preview = template;
        if (variables && typeof variables === 'object') {
            for (const [key, value] of Object.entries(variables)) {
                preview = preview.replace(new RegExp(`\\{${key}\\}`, 'g'), value);
            }
        }

        // Find unreplaced variables
        const unreplaced = preview.match(/\{(\w+)\}/g) || [];

        res.json({
            success: true,
            preview,
            unreplacedVariables: unreplaced.map(v => v.slice(1, -1))
        });
    });

    /**
     * Extract variables from template
     * POST /api/message/extract-variables
     */
    router.post('/extract-variables', (req, res) => {
        const { template } = req.body;

        if (!template) {
            return res.status(400).json({
                success: false,
                message: 'template is required'
            });
        }

        const variables = template.match(/\{(\w+)\}/g) || [];
        const uniqueVariables = [...new Set(variables.map(v => v.slice(1, -1)))];

        res.json({
            success: true,
            variables: uniqueVariables
        });
    });

    return router;
};
