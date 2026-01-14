const mongoose = require('mongoose');

const autoReplySchema = new mongoose.Schema({
    name: {
        type: String,
        required: true,
        trim: true
    },
    keyword: {
        type: String,
        required: true,
        trim: true
    },
    matchType: {
        type: String,
        enum: ['exact', 'contains', 'startsWith', 'regex'],
        default: 'contains'
    },
    response: {
        type: String,
        required: true
    },
    responseType: {
        type: String,
        enum: ['text', 'image', 'document'],
        default: 'text'
    },
    mediaUrl: {
        type: String,
        default: null
    },
    isActive: {
        type: Boolean,
        default: true
    },
    sessionId: {
        type: String,
        default: null  // null = applies to all sessions
    },
    priority: {
        type: Number,
        default: 0  // Higher priority rules are checked first
    },
    triggerCount: {
        type: Number,
        default: 0
    },
    lastTriggered: {
        type: Date,
        default: null
    }
}, {
    timestamps: true
});

// Index for efficient lookups
autoReplySchema.index({ isActive: 1, priority: -1 });
autoReplySchema.index({ sessionId: 1, isActive: 1 });

const AutoReply = mongoose.model('AutoReply', autoReplySchema);

module.exports = AutoReply;
