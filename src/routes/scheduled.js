const express = require('express');
const ScheduledMessage = require('../models/ScheduledMessage');
const logger = require('../utils/logger');

const router = express.Router();

/**
 * Get all scheduled messages
 * GET /api/scheduled
 */
router.get('/', async (req, res) => {
    try {
        const { status, sessionId } = req.query;
        const query = {};

        if (status) query.status = status;
        if (sessionId) query.sessionId = sessionId;

        const messages = await ScheduledMessage.find(query)
            .sort({ scheduledAt: 1 })
            .populate('contactId', 'name phone');

        res.json({ success: true, messages });
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to get scheduled messages');
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * Get single scheduled message
 * GET /api/scheduled/:id
 */
router.get('/:id', async (req, res) => {
    try {
        const message = await ScheduledMessage.findById(req.params.id)
            .populate('contactId', 'name phone');

        if (!message) {
            return res.status(404).json({ success: false, message: 'Message not found' });
        }

        res.json({ success: true, message });
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to get scheduled message');
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * Create scheduled message
 * POST /api/scheduled
 */
router.post('/', async (req, res) => {
    try {
        const { sessionId, to, message, messageType, mediaUrl, scheduledAt, repeat, contactId } = req.body;

        if (!sessionId || !to || !message || !scheduledAt) {
            return res.status(400).json({
                success: false,
                message: 'sessionId, to, message, and scheduledAt are required'
            });
        }

        // Validate scheduled time is in the future
        const scheduleDate = new Date(scheduledAt);
        if (scheduleDate <= new Date()) {
            return res.status(400).json({
                success: false,
                message: 'scheduledAt must be in the future'
            });
        }

        const scheduledMessage = new ScheduledMessage({
            sessionId,
            to,
            message,
            messageType: messageType || 'text',
            mediaUrl,
            scheduledAt: scheduleDate,
            repeat: repeat || 'none',
            contactId
        });

        await scheduledMessage.save();

        logger.info({ messageId: scheduledMessage._id, scheduledAt: scheduleDate }, 'Message scheduled');

        res.status(201).json({
            success: true,
            message: 'Message scheduled',
            scheduledMessage
        });
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to schedule message');
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * Update scheduled message
 * PUT /api/scheduled/:id
 */
router.put('/:id', async (req, res) => {
    try {
        const existing = await ScheduledMessage.findById(req.params.id);

        if (!existing) {
            return res.status(404).json({ success: false, message: 'Message not found' });
        }

        // Only allow updates to pending messages
        if (existing.status !== 'pending') {
            return res.status(400).json({
                success: false,
                message: 'Can only update pending messages'
            });
        }

        const message = await ScheduledMessage.findByIdAndUpdate(
            req.params.id,
            req.body,
            { new: true, runValidators: true }
        );

        logger.info({ messageId: message._id }, 'Scheduled message updated');

        res.json({
            success: true,
            message: 'Message updated',
            scheduledMessage: message
        });
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to update scheduled message');
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * Cancel scheduled message
 * POST /api/scheduled/:id/cancel
 */
router.post('/:id/cancel', async (req, res) => {
    try {
        const message = await ScheduledMessage.findById(req.params.id);

        if (!message) {
            return res.status(404).json({ success: false, message: 'Message not found' });
        }

        if (message.status !== 'pending') {
            return res.status(400).json({
                success: false,
                message: 'Can only cancel pending messages'
            });
        }

        message.status = 'cancelled';
        await message.save();

        logger.info({ messageId: message._id }, 'Scheduled message cancelled');

        res.json({
            success: true,
            message: 'Message cancelled',
            scheduledMessage: message
        });
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to cancel scheduled message');
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * Delete scheduled message
 * DELETE /api/scheduled/:id
 */
router.delete('/:id', async (req, res) => {
    try {
        const message = await ScheduledMessage.findByIdAndDelete(req.params.id);

        if (!message) {
            return res.status(404).json({ success: false, message: 'Message not found' });
        }

        logger.info({ messageId: req.params.id }, 'Scheduled message deleted');

        res.json({
            success: true,
            message: 'Message deleted'
        });
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to delete scheduled message');
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * Get scheduled message stats
 * GET /api/scheduled/stats/summary
 */
router.get('/stats/summary', async (req, res) => {
    try {
        const stats = await ScheduledMessage.aggregate([
            {
                $group: {
                    _id: '$status',
                    count: { $sum: 1 }
                }
            }
        ]);

        const result = {
            pending: 0,
            sent: 0,
            failed: 0,
            cancelled: 0
        };

        stats.forEach(s => {
            result[s._id] = s.count;
        });

        res.json({ success: true, stats: result });
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to get scheduled message stats');
        res.status(500).json({ success: false, message: error.message });
    }
});

module.exports = router;
