const mongoose = require('mongoose');

const scheduledMessageSchema = new mongoose.Schema({
    // WhatsApp session to use
    sessionId: {
        type: String,
        required: true
    },
    // Recipient phone number
    to: {
        type: String,
        required: true
    },
    // Message content
    message: {
        type: String,
        required: true
    },
    // Message type
    messageType: {
        type: String,
        enum: ['text', 'image', 'document'],
        default: 'text'
    },
    // Media URL for image/document
    mediaUrl: {
        type: String,
        default: null
    },
    // Scheduled time
    scheduledAt: {
        type: Date,
        required: true
    },
    // Status
    status: {
        type: String,
        enum: ['pending', 'sent', 'failed', 'cancelled'],
        default: 'pending'
    },
    // Repeat settings
    repeat: {
        type: String,
        enum: ['none', 'daily', 'weekly', 'monthly'],
        default: 'none'
    },
    // Error message if failed
    error: {
        type: String,
        default: null
    },
    // When the message was actually sent
    sentAt: {
        type: Date,
        default: null
    },
    // Reference to contact (optional)
    contactId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Contact',
        default: null
    }
}, {
    timestamps: true
});

// Index for finding pending messages
scheduledMessageSchema.index({ status: 1, scheduledAt: 1 });
scheduledMessageSchema.index({ sessionId: 1, status: 1 });

const ScheduledMessage = mongoose.model('ScheduledMessage', scheduledMessageSchema);

module.exports = ScheduledMessage;
