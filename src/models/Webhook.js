const mongoose = require('mongoose');

const webhookSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true,
        trim: true
    },
    url: {
        type: String,
        required: true,
        trim: true
    },
    // Events to trigger webhook
    events: [{
        type: String,
        enum: [
            'message.received',
            'message.sent',
            'session.connected',
            'session.disconnected',
            'session.qr'
        ]
    }],
    // Custom headers (for API keys, auth, etc)
    headers: {
        type: Map,
        of: String,
        default: {}
    },
    // HTTP method
    method: {
        type: String,
        enum: ['POST', 'PUT'],
        default: 'POST'
    },
    isActive: {
        type: Boolean,
        default: true
    },
    // Apply to specific session or all (null)
    sessionId: {
        type: String,
        default: null
    },
    // Stats
    successCount: {
        type: Number,
        default: 0
    },
    failCount: {
        type: Number,
        default: 0
    },
    lastTriggered: {
        type: Date,
        default: null
    },
    lastError: {
        type: String,
        default: null
    }
}, {
    timestamps: true
});

webhookSchema.index({ isActive: 1, events: 1 });
webhookSchema.index({ sessionId: 1, isActive: 1 });

const Webhook = mongoose.model('Webhook', webhookSchema);

module.exports = Webhook;
