const express = require('express');
const Message = require('../models/Message');
const AutoReply = require('../models/AutoReply');
const ScheduledMessage = require('../models/ScheduledMessage');
const Webhook = require('../models/Webhook');
const logger = require('../utils/logger');

const router = express.Router();

/**
 * Get dashboard summary stats
 * GET /api/stats/summary
 */
router.get('/summary', async (req, res) => {
    try {
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const [
            totalMessages,
            todayMessages,
            incomingMessages,
            outgoingMessages,
            activeAutoReplies,
            pendingScheduled,
            activeWebhooks
        ] = await Promise.all([
            Message.countDocuments(),
            Message.countDocuments({ timestamp: { $gte: today } }),
            Message.countDocuments({ direction: 'incoming' }),
            Message.countDocuments({ direction: 'outgoing' }),
            AutoReply.countDocuments({ isActive: true }),
            ScheduledMessage.countDocuments({ status: 'pending' }),
            Webhook.countDocuments({ isActive: true })
        ]);

        res.json({
            success: true,
            stats: {
                totalMessages,
                todayMessages,
                incomingMessages,
                outgoingMessages,
                activeAutoReplies,
                pendingScheduled,
                activeWebhooks
            }
        });
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to get summary stats');
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * Get daily message statistics
 * GET /api/stats/daily
 */
router.get('/daily', async (req, res) => {
    try {
        const { days = 30, sessionId } = req.query;
        const startDate = new Date();
        startDate.setDate(startDate.getDate() - parseInt(days));
        startDate.setHours(0, 0, 0, 0);

        const matchQuery = { timestamp: { $gte: startDate } };
        if (sessionId) matchQuery.sessionId = sessionId;

        const stats = await Message.aggregate([
            { $match: matchQuery },
            {
                $group: {
                    _id: {
                        date: { $dateToString: { format: '%Y-%m-%d', date: '$timestamp' } },
                        direction: '$direction'
                    },
                    count: { $sum: 1 }
                }
            },
            {
                $group: {
                    _id: '$_id.date',
                    incoming: {
                        $sum: { $cond: [{ $eq: ['$_id.direction', 'incoming'] }, '$count', 0] }
                    },
                    outgoing: {
                        $sum: { $cond: [{ $eq: ['$_id.direction', 'outgoing'] }, '$count', 0] }
                    },
                    total: { $sum: '$count' }
                }
            },
            { $sort: { _id: 1 } }
        ]);

        // Fill missing dates with zeros
        const result = [];
        const dateMap = new Map(stats.map(s => [s._id, s]));

        for (let d = new Date(startDate); d <= new Date(); d.setDate(d.getDate() + 1)) {
            const dateStr = d.toISOString().split('T')[0];
            result.push(dateMap.get(dateStr) || {
                _id: dateStr,
                incoming: 0,
                outgoing: 0,
                total: 0
            });
        }

        res.json({
            success: true,
            period: { start: startDate, end: new Date() },
            stats: result
        });
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to get daily stats');
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * Get monthly message statistics
 * GET /api/stats/monthly
 */
router.get('/monthly', async (req, res) => {
    try {
        const { months = 12, sessionId } = req.query;
        const startDate = new Date();
        startDate.setMonth(startDate.getMonth() - parseInt(months));
        startDate.setDate(1);
        startDate.setHours(0, 0, 0, 0);

        const matchQuery = { timestamp: { $gte: startDate } };
        if (sessionId) matchQuery.sessionId = sessionId;

        const stats = await Message.aggregate([
            { $match: matchQuery },
            {
                $group: {
                    _id: {
                        month: { $dateToString: { format: '%Y-%m', date: '$timestamp' } },
                        direction: '$direction'
                    },
                    count: { $sum: 1 }
                }
            },
            {
                $group: {
                    _id: '$_id.month',
                    incoming: {
                        $sum: { $cond: [{ $eq: ['$_id.direction', 'incoming'] }, '$count', 0] }
                    },
                    outgoing: {
                        $sum: { $cond: [{ $eq: ['$_id.direction', 'outgoing'] }, '$count', 0] }
                    },
                    total: { $sum: '$count' }
                }
            },
            { $sort: { _id: 1 } }
        ]);

        res.json({
            success: true,
            period: { start: startDate, end: new Date() },
            stats
        });
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to get monthly stats');
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * Get hourly distribution
 * GET /api/stats/hourly
 */
router.get('/hourly', async (req, res) => {
    try {
        const { days = 7, sessionId } = req.query;
        const startDate = new Date();
        startDate.setDate(startDate.getDate() - parseInt(days));

        const matchQuery = { timestamp: { $gte: startDate } };
        if (sessionId) matchQuery.sessionId = sessionId;

        const stats = await Message.aggregate([
            { $match: matchQuery },
            {
                $group: {
                    _id: { $hour: '$timestamp' },
                    count: { $sum: 1 }
                }
            },
            { $sort: { _id: 1 } }
        ]);

        // Fill all 24 hours
        const result = Array(24).fill(0);
        stats.forEach(s => {
            result[s._id] = s.count;
        });

        res.json({
            success: true,
            stats: result.map((count, hour) => ({ hour, count }))
        });
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to get hourly stats');
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * Get message type distribution
 * GET /api/stats/types
 */
router.get('/types', async (req, res) => {
    try {
        const { days = 30, sessionId } = req.query;
        const startDate = new Date();
        startDate.setDate(startDate.getDate() - parseInt(days));

        const matchQuery = { timestamp: { $gte: startDate } };
        if (sessionId) matchQuery.sessionId = sessionId;

        const stats = await Message.aggregate([
            { $match: matchQuery },
            {
                $group: {
                    _id: '$type',
                    count: { $sum: 1 }
                }
            },
            { $sort: { count: -1 } }
        ]);

        res.json({
            success: true,
            stats
        });
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to get message type stats');
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * Get top contacts
 * GET /api/stats/top-contacts
 */
router.get('/top-contacts', async (req, res) => {
    try {
        const { limit = 10, days = 30, sessionId } = req.query;
        const startDate = new Date();
        startDate.setDate(startDate.getDate() - parseInt(days));

        const matchQuery = {
            timestamp: { $gte: startDate },
            direction: 'incoming'
        };
        if (sessionId) matchQuery.sessionId = sessionId;

        const stats = await Message.aggregate([
            { $match: matchQuery },
            {
                $group: {
                    _id: '$from',
                    messageCount: { $sum: 1 },
                    lastMessage: { $max: '$timestamp' },
                    pushName: { $last: '$pushName' }
                }
            },
            { $sort: { messageCount: -1 } },
            { $limit: parseInt(limit) }
        ]);

        res.json({
            success: true,
            stats: stats.map(s => ({
                phone: s._id.replace('@s.whatsapp.net', ''),
                name: s.pushName || 'Unknown',
                messageCount: s.messageCount,
                lastMessage: s.lastMessage
            }))
        });
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to get top contacts');
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * Get session statistics
 * GET /api/stats/sessions
 */
router.get('/sessions', async (req, res) => {
    try {
        const { days = 30 } = req.query;
        const startDate = new Date();
        startDate.setDate(startDate.getDate() - parseInt(days));

        const stats = await Message.aggregate([
            { $match: { timestamp: { $gte: startDate } } },
            {
                $group: {
                    _id: '$sessionId',
                    incoming: {
                        $sum: { $cond: [{ $eq: ['$direction', 'incoming'] }, 1, 0] }
                    },
                    outgoing: {
                        $sum: { $cond: [{ $eq: ['$direction', 'outgoing'] }, 1, 0] }
                    },
                    total: { $sum: 1 }
                }
            },
            { $sort: { total: -1 } }
        ]);

        res.json({
            success: true,
            stats: stats.map(s => ({
                sessionId: s._id,
                incoming: s.incoming,
                outgoing: s.outgoing,
                total: s.total
            }))
        });
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to get session stats');
        res.status(500).json({ success: false, message: error.message });
    }
});

module.exports = router;
