const mongoose = require('mongoose');
const config = require('../config');
const logger = require('../utils/logger');

async function connectDatabase() {
    if (!config.mongoUri) {
        logger.warn('MongoDB URI not configured, skipping database connection');
        return null;
    }

    try {
        await mongoose.connect(config.mongoUri, {
            maxPoolSize: 10
        });

        logger.info('Connected to MongoDB');

        mongoose.connection.on('error', (err) => {
            logger.error({ error: err.message }, 'MongoDB connection error');
        });

        mongoose.connection.on('disconnected', () => {
            logger.warn('MongoDB disconnected');
        });

        return mongoose.connection;
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to connect to MongoDB');
        return null;
    }
}

module.exports = { connectDatabase, mongoose };
