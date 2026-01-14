const mongoose = require('mongoose');

const nodeSchema = new mongoose.Schema({
    id: {
        type: String,
        required: true
    },
    type: {
        type: String,
        enum: ['message', 'menu', 'input', 'action', 'condition'],
        required: true
    },
    content: {
        type: String,
        default: ''
    },
    // For menu type - options with buttons
    options: [{
        text: String,
        value: String,
        nextNodeId: String
    }],
    // For input type - variable to store input
    variableName: {
        type: String,
        default: null
    },
    // For action type - action to perform
    action: {
        type: String,
        enum: ['sendMessage', 'collectData', 'endChat', 'transferAgent'],
        default: null
    },
    // Next node to go to (for non-menu types)
    nextNodeId: {
        type: String,
        default: null
    }
}, { _id: false });

const chatFlowSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true,
        trim: true
    },
    description: {
        type: String,
        default: ''
    },
    triggerKeyword: {
        type: String,
        required: true,
        trim: true
    },
    triggerMatchType: {
        type: String,
        enum: ['exact', 'contains', 'startsWith', 'regex'],
        default: 'contains'
    },
    // Flow nodes
    nodes: [nodeSchema],
    // Starting node ID
    startNodeId: {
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
    // Timeout for chat session (in minutes)
    sessionTimeout: {
        type: Number,
        default: 30
    },
    triggerCount: {
        type: Number,
        default: 0
    }
}, {
    timestamps: true
});

chatFlowSchema.index({ isActive: 1, triggerKeyword: 1 });
chatFlowSchema.index({ sessionId: 1, isActive: 1 });

const ChatFlow = mongoose.model('ChatFlow', chatFlowSchema);

module.exports = ChatFlow;
