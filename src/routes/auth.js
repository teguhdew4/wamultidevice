const express = require('express');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const config = require('../config');
const logger = require('../utils/logger');

const router = express.Router();

// In-memory user store (replace with database in production)
const users = new Map();

// Initialize default admin user
const initAdmin = async () => {
    const hashedPassword = await bcrypt.hash(config.adminPassword, 10);
    users.set(config.adminUsername, {
        username: config.adminUsername,
        password: hashedPassword,
        role: 'admin',
        createdAt: new Date()
    });
};
initAdmin();

/**
 * Login
 * POST /api/auth/login
 */
router.post('/login', async (req, res) => {
    const { username, password } = req.body;

    if (!username || !password) {
        return res.status(400).json({
            success: false,
            message: 'Username and password are required'
        });
    }

    const user = users.get(username);
    if (!user) {
        return res.status(401).json({
            success: false,
            message: 'Invalid credentials'
        });
    }

    const validPassword = await bcrypt.compare(password, user.password);
    if (!validPassword) {
        return res.status(401).json({
            success: false,
            message: 'Invalid credentials'
        });
    }

    const token = jwt.sign(
        { username: user.username, role: user.role },
        config.jwtSecret,
        { expiresIn: config.jwtExpiry }
    );

    logger.info({ username }, 'User logged in');

    res.json({
        success: true,
        message: 'Login successful',
        token,
        user: {
            username: user.username,
            role: user.role
        }
    });
});

/**
 * Register new user
 * POST /api/auth/register
 */
router.post('/register', async (req, res) => {
    const { username, password } = req.body;

    if (!username || !password) {
        return res.status(400).json({
            success: false,
            message: 'Username and password are required'
        });
    }

    if (password.length < 6) {
        return res.status(400).json({
            success: false,
            message: 'Password must be at least 6 characters'
        });
    }

    if (users.has(username)) {
        return res.status(400).json({
            success: false,
            message: 'Username already exists'
        });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    users.set(username, {
        username,
        password: hashedPassword,
        role: 'user',
        createdAt: new Date()
    });

    const token = jwt.sign(
        { username, role: 'user' },
        config.jwtSecret,
        { expiresIn: config.jwtExpiry }
    );

    logger.info({ username }, 'New user registered');

    res.status(201).json({
        success: true,
        message: 'Registration successful',
        token,
        user: {
            username,
            role: 'user'
        }
    });
});

/**
 * Get current user info
 * GET /api/auth/me
 */
router.get('/me', (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({
            success: false,
            message: 'No token provided'
        });
    }

    const token = authHeader.substring(7);

    try {
        const decoded = jwt.verify(token, config.jwtSecret);
        res.json({
            success: true,
            user: {
                username: decoded.username,
                role: decoded.role
            }
        });
    } catch (error) {
        res.status(401).json({
            success: false,
            message: 'Invalid token'
        });
    }
});

module.exports = router;
