const mongoose = require('mongoose');

const settingsSchema = new mongoose.Schema({
    // Singleton pattern - only one settings document
    _id: {
        type: String,
        default: 'global'
    },

    // Delay settings
    delay: {
        enabled: {
            type: Boolean,
            default: true
        },
        minDelay: {
            type: Number,
            default: 1000, // 1 second
            min: 0,
            max: 30000
        },
        maxDelay: {
            type: Number,
            default: 3000, // 3 seconds
            min: 0,
            max: 60000
        },
        randomDelay: {
            type: Boolean,
            default: true
        },
        typingIndicator: {
            type: Boolean,
            default: true
        }
    }
}, {
    timestamps: true
});

// Static method to get settings (creates default if not exists)
settingsSchema.statics.getSettings = async function () {
    let settings = await this.findById('global');
    if (!settings) {
        settings = await this.create({ _id: 'global' });
    }
    return settings;
};

// Static method to update settings
settingsSchema.statics.updateSettings = async function (data) {
    const settings = await this.findByIdAndUpdate(
        'global',
        { $set: data },
        { new: true, upsert: true, runValidators: true }
    );
    return settings;
};

const Settings = mongoose.model('Settings', settingsSchema);

module.exports = Settings;
