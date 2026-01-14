const AutoReply = require('../models/AutoReply');
const logger = require('../utils/logger');

class AutoReplyService {
    constructor(messageHandler) {
        this.messageHandler = messageHandler;
    }

    /**
     * Process incoming message for auto-reply
     */
    async processMessage(sessionId, from, text) {
        if (!text) return null;

        try {
            // Get active auto-reply rules, sorted by priority
            const rules = await AutoReply.find({
                isActive: true,
                $or: [
                    { sessionId: null },
                    { sessionId: sessionId }
                ]
            }).sort({ priority: -1 });

            for (const rule of rules) {
                if (this.matchKeyword(text, rule)) {
                    logger.info({
                        sessionId,
                        from,
                        ruleName: rule.name,
                        keyword: rule.keyword
                    }, 'Auto-reply triggered');

                    // Send response
                    await this.sendResponse(sessionId, from, rule);

                    // Update trigger stats
                    await AutoReply.findByIdAndUpdate(rule._id, {
                        $inc: { triggerCount: 1 },
                        lastTriggered: new Date()
                    });

                    return rule;
                }
            }

            return null;
        } catch (error) {
            logger.error({ error: error.message }, 'Auto-reply processing failed');
            return null;
        }
    }

    /**
     * Check if text matches keyword rule
     */
    matchKeyword(text, rule) {
        const lowerText = text.toLowerCase();
        const lowerKeyword = rule.keyword.toLowerCase();

        switch (rule.matchType) {
            case 'exact':
                return lowerText === lowerKeyword;

            case 'contains':
                return lowerText.includes(lowerKeyword);

            case 'startsWith':
                return lowerText.startsWith(lowerKeyword);

            case 'regex':
                try {
                    const regex = new RegExp(rule.keyword, 'i');
                    return regex.test(text);
                } catch (e) {
                    return false;
                }

            default:
                return false;
        }
    }

    /**
     * Send auto-reply response
     */
    async sendResponse(sessionId, to, rule) {
        // Extract phone number from JID
        const phoneNumber = to.replace('@s.whatsapp.net', '');

        switch (rule.responseType) {
            case 'text':
                await this.messageHandler.sendTextMessage(sessionId, phoneNumber, rule.response);
                break;

            case 'image':
                if (rule.mediaUrl) {
                    await this.messageHandler.sendImageMessage(sessionId, phoneNumber, rule.mediaUrl, rule.response);
                }
                break;

            case 'document':
                if (rule.mediaUrl) {
                    await this.messageHandler.sendDocumentMessage(sessionId, phoneNumber, rule.mediaUrl, 'document');
                }
                break;

            default:
                await this.messageHandler.sendTextMessage(sessionId, phoneNumber, rule.response);
        }
    }
}

module.exports = AutoReplyService;
