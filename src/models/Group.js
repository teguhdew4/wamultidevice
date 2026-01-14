const mongoose = require('mongoose');

const groupSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true,
        unique: true,
        trim: true
    },
    description: {
        type: String,
        default: null
    },
    color: {
        type: String,
        default: '#6366f1' // Default indigo color
    },
    icon: {
        type: String,
        default: '👥'
    }
}, {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true }
});

// Virtual to get member count
groupSchema.virtual('memberCount', {
    ref: 'Contact',
    localField: '_id',
    foreignField: 'groups',
    count: true
});

// Index for sorting
groupSchema.index({ name: 1 });
groupSchema.index({ createdAt: -1 });

const Group = mongoose.model('Group', groupSchema);

module.exports = Group;
