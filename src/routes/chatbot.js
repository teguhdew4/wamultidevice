const express = require('express');
const ChatFlow = require('../models/ChatFlow');
const ChatSession = require('../models/ChatSession');
const logger = require('../utils/logger');

const router = express.Router();

/**
 * Get all chat flows
 * GET /api/chatbot/flows
 */
router.get('/flows', async (req, res) => {
    try {
        const flows = await ChatFlow.find().sort({ createdAt: -1 });
        res.json({ success: true, flows });
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to get chat flows');
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * Get single chat flow
 * GET /api/chatbot/flows/:id
 */
router.get('/flows/:id', async (req, res) => {
    try {
        const flow = await ChatFlow.findById(req.params.id);
        if (!flow) {
            return res.status(404).json({ success: false, message: 'Flow not found' });
        }
        res.json({ success: true, flow });
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to get chat flow');
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * Create chat flow
 * POST /api/chatbot/flows
 */
router.post('/flows', async (req, res) => {
    try {
        const { name, description, triggerKeyword, triggerMatchType, nodes, startNodeId, sessionTimeout, isActive } = req.body;

        if (!name || !triggerKeyword) {
            return res.status(400).json({
                success: false,
                message: 'name and triggerKeyword are required'
            });
        }

        const flow = new ChatFlow({
            name,
            description,
            triggerKeyword,
            triggerMatchType: triggerMatchType || 'contains',
            nodes: nodes || [],
            startNodeId,
            sessionTimeout: sessionTimeout || 30,
            isActive: isActive !== false
        });

        await flow.save();

        logger.info({ flowId: flow._id, name: flow.name }, 'Chat flow created');

        res.status(201).json({
            success: true,
            message: 'Chat flow created',
            flow
        });
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to create chat flow');
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * Update chat flow
 * PUT /api/chatbot/flows/:id
 */
router.put('/flows/:id', async (req, res) => {
    try {
        const flow = await ChatFlow.findByIdAndUpdate(
            req.params.id,
            req.body,
            { new: true, runValidators: true }
        );

        if (!flow) {
            return res.status(404).json({ success: false, message: 'Flow not found' });
        }

        logger.info({ flowId: flow._id, name: flow.name }, 'Chat flow updated');

        res.json({
            success: true,
            message: 'Chat flow updated',
            flow
        });
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to update chat flow');
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * Delete chat flow
 * DELETE /api/chatbot/flows/:id
 */
router.delete('/flows/:id', async (req, res) => {
    try {
        const flow = await ChatFlow.findByIdAndDelete(req.params.id);

        if (!flow) {
            return res.status(404).json({ success: false, message: 'Flow not found' });
        }

        // End all active sessions for this flow
        await ChatSession.updateMany(
            { flowId: req.params.id, state: 'active' },
            { state: 'cancelled' }
        );

        logger.info({ flowId: req.params.id }, 'Chat flow deleted');

        res.json({
            success: true,
            message: 'Chat flow deleted'
        });
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to delete chat flow');
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * Toggle chat flow status
 * POST /api/chatbot/flows/:id/toggle
 */
router.post('/flows/:id/toggle', async (req, res) => {
    try {
        const flow = await ChatFlow.findById(req.params.id);

        if (!flow) {
            return res.status(404).json({ success: false, message: 'Flow not found' });
        }

        flow.isActive = !flow.isActive;
        await flow.save();

        logger.info({ flowId: flow._id, isActive: flow.isActive }, 'Chat flow toggled');

        res.json({
            success: true,
            message: `Flow ${flow.isActive ? 'activated' : 'deactivated'}`,
            flow
        });
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to toggle chat flow');
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * Get active chat sessions
 * GET /api/chatbot/sessions
 */
router.get('/sessions', async (req, res) => {
    try {
        const sessions = await ChatSession.find({ state: 'active' })
            .populate('flowId', 'name')
            .sort({ createdAt: -1 });
        res.json({ success: true, sessions });
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to get chat sessions');
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * End a chat session
 * POST /api/chatbot/sessions/:id/end
 */
router.post('/sessions/:id/end', async (req, res) => {
    try {
        const session = await ChatSession.findByIdAndUpdate(
            req.params.id,
            { state: 'cancelled' },
            { new: true }
        );

        if (!session) {
            return res.status(404).json({ success: false, message: 'Session not found' });
        }

        res.json({
            success: true,
            message: 'Session ended',
            session
        });
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to end chat session');
        res.status(500).json({ success: false, message: error.message });
    }
});

module.exports = router;
