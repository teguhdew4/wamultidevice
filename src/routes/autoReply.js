const express = require('express');
const AutoReply = require('../models/AutoReply');
const logger = require('../utils/logger');

const router = express.Router();

/**
 * Get all auto-reply rules
 * GET /api/auto-reply
 */
router.get('/', async (req, res) => {
    try {
        const { sessionId } = req.query;
        const query = sessionId ? { sessionId } : {};

        const rules = await AutoReply.find(query).sort({ priority: -1, createdAt: -1 });

        res.json({
            success: true,
            rules
        });
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to get auto-reply rules');
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * Get single auto-reply rule
 * GET /api/auto-reply/:id
 */
router.get('/:id', async (req, res) => {
    try {
        const rule = await AutoReply.findById(req.params.id);

        if (!rule) {
            return res.status(404).json({ success: false, message: 'Rule not found' });
        }

        res.json({ success: true, rule });
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to get auto-reply rule');
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * Create auto-reply rule
 * POST /api/auto-reply
 */
router.post('/', async (req, res) => {
    try {
        const { name, keyword, matchType, response, responseType, mediaUrl, sessionId, priority, isActive } = req.body;

        if (!name || !keyword || !response) {
            return res.status(400).json({
                success: false,
                message: 'name, keyword, and response are required'
            });
        }

        const rule = new AutoReply({
            name,
            keyword,
            matchType: matchType || 'contains',
            response,
            responseType: responseType || 'text',
            mediaUrl,
            sessionId: sessionId || null,
            priority: priority || 0,
            isActive: isActive !== false
        });

        await rule.save();

        logger.info({ ruleId: rule._id, name: rule.name }, 'Auto-reply rule created');

        res.status(201).json({
            success: true,
            message: 'Auto-reply rule created',
            rule
        });
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to create auto-reply rule');
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * Update auto-reply rule
 * PUT /api/auto-reply/:id
 */
router.put('/:id', async (req, res) => {
    try {
        const { name, keyword, matchType, response, responseType, mediaUrl, sessionId, priority, isActive } = req.body;

        const rule = await AutoReply.findByIdAndUpdate(
            req.params.id,
            {
                name,
                keyword,
                matchType,
                response,
                responseType,
                mediaUrl,
                sessionId,
                priority,
                isActive
            },
            { new: true, runValidators: true }
        );

        if (!rule) {
            return res.status(404).json({ success: false, message: 'Rule not found' });
        }

        logger.info({ ruleId: rule._id, name: rule.name }, 'Auto-reply rule updated');

        res.json({
            success: true,
            message: 'Auto-reply rule updated',
            rule
        });
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to update auto-reply rule');
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * Delete auto-reply rule
 * DELETE /api/auto-reply/:id
 */
router.delete('/:id', async (req, res) => {
    try {
        const rule = await AutoReply.findByIdAndDelete(req.params.id);

        if (!rule) {
            return res.status(404).json({ success: false, message: 'Rule not found' });
        }

        logger.info({ ruleId: req.params.id }, 'Auto-reply rule deleted');

        res.json({
            success: true,
            message: 'Auto-reply rule deleted'
        });
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to delete auto-reply rule');
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * Toggle auto-reply rule status
 * POST /api/auto-reply/:id/toggle
 */
router.post('/:id/toggle', async (req, res) => {
    try {
        const rule = await AutoReply.findById(req.params.id);

        if (!rule) {
            return res.status(404).json({ success: false, message: 'Rule not found' });
        }

        rule.isActive = !rule.isActive;
        await rule.save();

        logger.info({ ruleId: rule._id, isActive: rule.isActive }, 'Auto-reply rule toggled');

        res.json({
            success: true,
            message: `Rule ${rule.isActive ? 'activated' : 'deactivated'}`,
            rule
        });
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to toggle auto-reply rule');
        res.status(500).json({ success: false, message: error.message });
    }
});

module.exports = router;
