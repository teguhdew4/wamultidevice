const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema({
    sessionId: {
        type: String,
        required: true,
        index: true
    },
    messageId: {
        type: String,
        required: true
    },
    from: {
        type: String,
        required: true
    },
    to: {
        type: String,
        required: true
    },
    type: {
        type: String,
        enum: ['text', 'image', 'video', 'audio', 'document', 'sticker', 'location', 'contact', 'unknown'],
        default: 'text'
    },
    content: {
        type: String,
        default: ''
    },
    mediaUrl: {
        type: String,
        default: null
    },
    direction: {
        type: String,
        enum: ['incoming', 'outgoing'],
        required: true
    },
    status: {
        type: String,
        enum: ['pending', 'sent', 'delivered', 'read', 'failed'],
        default: 'pending'
    },
    pushName: {
        type: String,
        default: null
    },
    timestamp: {
        type: Date,
        default: Date.now,
        index: true
    }
}, {
    timestamps: true
});

// Compound index for efficient queries
messageSchema.index({ sessionId: 1, timestamp: -1 });
messageSchema.index({ sessionId: 1, from: 1, timestamp: -1 });

const Message = mongoose.model('Message', messageSchema);

module.exports = Message;
