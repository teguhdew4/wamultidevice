const express = require('express');
const Webhook = require('../models/Webhook');
const webhookService = require('../services/WebhookService');
const logger = require('../utils/logger');

const router = express.Router();

/**
 * Get all webhooks
 * GET /api/webhooks
 */
router.get('/', async (req, res) => {
    try {
        const webhooks = await Webhook.find().sort({ createdAt: -1 });
        res.json({ success: true, webhooks });
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to get webhooks');
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * Get single webhook
 * GET /api/webhooks/:id
 */
router.get('/:id', async (req, res) => {
    try {
        const webhook = await Webhook.findById(req.params.id);
        if (!webhook) {
            return res.status(404).json({ success: false, message: 'Webhook not found' });
        }
        res.json({ success: true, webhook });
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to get webhook');
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * Create webhook
 * POST /api/webhooks
 */
router.post('/', async (req, res) => {
    try {
        const { name, url, events, headers, method, sessionId, isActive } = req.body;

        if (!name || !url) {
            return res.status(400).json({
                success: false,
                message: 'name and url are required'
            });
        }

        // Validate URL
        try {
            new URL(url);
        } catch (e) {
            return res.status(400).json({
                success: false,
                message: 'Invalid URL format'
            });
        }

        const webhook = new Webhook({
            name,
            url,
            events: events || ['message.received'],
            headers: headers || {},
            method: method || 'POST',
            sessionId: sessionId || null,
            isActive: isActive !== false
        });

        await webhook.save();

        logger.info({ webhookId: webhook._id, name: webhook.name }, 'Webhook created');

        res.status(201).json({
            success: true,
            message: 'Webhook created',
            webhook
        });
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to create webhook');
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * Update webhook
 * PUT /api/webhooks/:id
 */
router.put('/:id', async (req, res) => {
    try {
        const webhook = await Webhook.findByIdAndUpdate(
            req.params.id,
            req.body,
            { new: true, runValidators: true }
        );

        if (!webhook) {
            return res.status(404).json({ success: false, message: 'Webhook not found' });
        }

        logger.info({ webhookId: webhook._id, name: webhook.name }, 'Webhook updated');

        res.json({
            success: true,
            message: 'Webhook updated',
            webhook
        });
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to update webhook');
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * Delete webhook
 * DELETE /api/webhooks/:id
 */
router.delete('/:id', async (req, res) => {
    try {
        const webhook = await Webhook.findByIdAndDelete(req.params.id);

        if (!webhook) {
            return res.status(404).json({ success: false, message: 'Webhook not found' });
        }

        logger.info({ webhookId: req.params.id }, 'Webhook deleted');

        res.json({
            success: true,
            message: 'Webhook deleted'
        });
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to delete webhook');
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * Toggle webhook status
 * POST /api/webhooks/:id/toggle
 */
router.post('/:id/toggle', async (req, res) => {
    try {
        const webhook = await Webhook.findById(req.params.id);

        if (!webhook) {
            return res.status(404).json({ success: false, message: 'Webhook not found' });
        }

        webhook.isActive = !webhook.isActive;
        await webhook.save();

        res.json({
            success: true,
            message: `Webhook ${webhook.isActive ? 'activated' : 'deactivated'}`,
            webhook
        });
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to toggle webhook');
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * Test webhook
 * POST /api/webhooks/:id/test
 */
router.post('/:id/test', async (req, res) => {
    try {
        const result = await webhookService.test(req.params.id);
        res.json(result);
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to test webhook');
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * Get available events
 * GET /api/webhooks/events/list
 */
router.get('/events/list', async (req, res) => {
    const events = [
        { value: 'message.received', label: 'Message Received' },
        { value: 'message.sent', label: 'Message Sent' },
        { value: 'session.connected', label: 'Session Connected' },
        { value: 'session.disconnected', label: 'Session Disconnected' },
        { value: 'session.qr', label: 'QR Code Generated' }
    ];
    res.json({ success: true, events });
});

module.exports = router;
