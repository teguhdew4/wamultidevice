const express = require('express');
const Settings = require('../models/Settings');
const logger = require('../utils/logger');

const router = express.Router();

/**
 * Get current settings
 * GET /api/settings
 */
router.get('/', async (req, res) => {
    try {
        const settings = await Settings.getSettings();
        const config = require('../config');
        res.json({
            success: true,
            settings: {
                ...settings,
                apiKey: config.apiKey
            }
        });
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to get settings');
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * Update settings
 * PUT /api/settings
 */
router.put('/', async (req, res) => {
    try {
        const { delay } = req.body;

        const updateData = {};

        if (delay !== undefined) {
            // Validate delay settings
            if (delay.minDelay !== undefined) {
                updateData['delay.minDelay'] = Math.max(0, Math.min(30000, delay.minDelay));
            }
            if (delay.maxDelay !== undefined) {
                updateData['delay.maxDelay'] = Math.max(0, Math.min(60000, delay.maxDelay));
            }
            if (delay.enabled !== undefined) {
                updateData['delay.enabled'] = Boolean(delay.enabled);
            }
            if (delay.randomDelay !== undefined) {
                updateData['delay.randomDelay'] = Boolean(delay.randomDelay);
            }
            if (delay.typingIndicator !== undefined) {
                updateData['delay.typingIndicator'] = Boolean(delay.typingIndicator);
            }
        }

        const settings = await Settings.updateSettings(updateData);

        logger.info({ settings: settings.delay }, 'Settings updated');

        res.json({
            success: true,
            message: 'Settings updated',
            settings
        });
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to update settings');
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * Get delay settings only (for internal use)
 * GET /api/settings/delay
 */
router.get('/delay', async (req, res) => {
    try {
        const settings = await Settings.getSettings();
        res.json({
            success: true,
            delay: settings.delay
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * Get IP whitelist
 * GET /api/settings/ip-whitelist
 */
router.get('/ip-whitelist', (req, res) => {
    const config = require('../config');
    res.json({
        success: true,
        whitelist: config.ipWhitelist || [],
        enabled: (config.ipWhitelist || []).length > 0
    });
});

/**
 * Add IP to whitelist
 * POST /api/settings/ip-whitelist
 */
router.post('/ip-whitelist', (req, res) => {
    const { ip } = req.body;

    if (!ip) {
        return res.status(400).json({ success: false, message: 'IP is required' });
    }

    // Validate IP format (basic check)
    const ipRegex = /^(\d{1,3}\.){3}\d{1,3}(\/\d{1,2})?$/;
    if (!ipRegex.test(ip)) {
        return res.status(400).json({ success: false, message: 'Invalid IP format' });
    }

    const config = require('../config');

    if (!config.ipWhitelist.includes(ip)) {
        config.ipWhitelist.push(ip);
    }

    logger.info({ ip }, 'IP added to whitelist');

    res.json({
        success: true,
        message: 'IP added to whitelist',
        whitelist: config.ipWhitelist
    });
});

/**
 * Remove IP from whitelist
 * DELETE /api/settings/ip-whitelist/:ip
 */
router.delete('/ip-whitelist/:ip', (req, res) => {
    const ip = req.params.ip;
    const config = require('../config');

    const index = config.ipWhitelist.indexOf(ip);
    if (index > -1) {
        config.ipWhitelist.splice(index, 1);
        logger.info({ ip }, 'IP removed from whitelist');
    }

    res.json({
        success: true,
        message: 'IP removed from whitelist',
        whitelist: config.ipWhitelist
    });
});

/**
 * Clear all IPs from whitelist
 * DELETE /api/settings/ip-whitelist
 */
router.delete('/ip-whitelist', (req, res) => {
    const config = require('../config');
    config.ipWhitelist = [];
    logger.info('IP whitelist cleared');

    res.json({
        success: true,
        message: 'IP whitelist cleared',
        whitelist: []
    });
});

module.exports = router;
