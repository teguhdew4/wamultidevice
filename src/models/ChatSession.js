const mongoose = require('mongoose');

const chatSessionSchema = new mongoose.Schema({
    // WhatsApp session ID
    sessionId: {
        type: String,
        required: true
    },
    // User's phone number (JID)
    phoneNumber: {
        type: String,
        required: true
    },
    // Reference to the chat flow
    flowId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'ChatFlow',
        required: true
    },
    // Current node in the flow
    currentNodeId: {
        type: String,
        required: true
    },
    // Collected data from inputs
    data: {
        type: Map,
        of: String,
        default: {}
    },
    // Session state
    state: {
        type: String,
        enum: ['active', 'completed', 'expired', 'cancelled'],
        default: 'active'
    },
    // Message history in this session
    history: [{
        role: {
            type: String,
            enum: ['user', 'bot']
        },
        content: String,
        timestamp: {
            type: Date,
            default: Date.now
        }
    }],
    // Session expiration
    expiresAt: {
        type: Date,
        required: true
    }
}, {
    timestamps: true
});

// Index for finding active sessions
chatSessionSchema.index({ sessionId: 1, phoneNumber: 1, state: 1 });
chatSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

// Static method to find active session
chatSessionSchema.statics.findActiveSession = async function (sessionId, phoneNumber) {
    return this.findOne({
        sessionId,
        phoneNumber,
        state: 'active',
        expiresAt: { $gt: new Date() }
    }).populate('flowId');
};

const ChatSession = mongoose.model('ChatSession', chatSessionSchema);

module.exports = ChatSession;
