const mongoose = require('mongoose');

const contactSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true,
        trim: true,
        index: true
    },
    phone: {
        type: String,
        required: true,
        unique: true,
        trim: true,
        index: true
    },
    email: {
        type: String,
        trim: true,
        lowercase: true,
        default: null
    },
    company: {
        type: String,
        trim: true,
        default: null
    },
    notes: {
        type: String,
        default: null
    },
    groups: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Group'
    }],
    tags: [{
        type: String,
        trim: true
    }],
    isActive: {
        type: Boolean,
        default: true
    },
    lastContacted: {
        type: Date,
        default: null
    }
}, {
    timestamps: true
});

// Normalize phone number before save
contactSchema.pre('save', function (next) {
    // Remove all non-digit characters
    let phone = this.phone.replace(/\D/g, '');

    // Convert 08xx to 628xx format
    if (phone.startsWith('0')) {
        phone = '62' + phone.substring(1);
    }

    this.phone = phone;
    next();
});

// Text index for search
contactSchema.index({ name: 'text', phone: 'text', email: 'text', company: 'text' });

// Compound indexes
contactSchema.index({ createdAt: -1 });
contactSchema.index({ groups: 1 });
contactSchema.index({ isActive: 1, name: 1 });

const Contact = mongoose.model('Contact', contactSchema);

module.exports = Contact;
