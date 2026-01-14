const express = require('express');
const router = express.Router();

module.exports = (sessionManager) => {
    /**
     * Create new session
     * POST /api/session/create
     */
    router.post('/create', async (req, res) => {
        const { sessionId } = req.body;

        if (!sessionId) {
            return res.status(400).json({
                success: false,
                message: 'sessionId is required'
            });
        }

        // Validate sessionId format
        if (!/^[a-zA-Z0-9_-]+$/.test(sessionId)) {
            return res.status(400).json({
                success: false,
                message: 'sessionId can only contain letters, numbers, underscores, and hyphens'
            });
        }

        const result = await sessionManager.createSession(sessionId);
        res.status(result.success ? 200 : 400).json(result);
    });

    /**
     * Get session status
     * GET /api/session/:id
     */
    router.get('/:id', (req, res) => {
        const session = sessionManager.getSession(req.params.id);

        if (!session) {
            return res.status(404).json({
                success: false,
                message: 'Session not found'
            });
        }

        res.json({
            success: true,
            sessionId: req.params.id,
            status: session.status,
            hasQr: !!session.qr,
            qrCode: session.qr
        });
    });

    /**
     * Get all sessions
     * GET /api/sessions
     */
    router.get('/', (req, res) => {
        const sessions = sessionManager.getAllSessions();
        res.json({
            success: true,
            count: sessions.length,
            sessions
        });
    });

    /**
     * Delete session
     * DELETE /api/session/:id
     */
    router.delete('/:id', async (req, res) => {
        const result = await sessionManager.deleteSession(req.params.id);
        res.status(result.success ? 200 : 404).json(result);
    });

    return router;
};
