const ChatFlow = require('../models/ChatFlow');
const ChatSession = require('../models/ChatSession');
const logger = require('../utils/logger');

class ChatbotService {
    constructor(messageHandler) {
        this.messageHandler = messageHandler;
    }

    /**
     * Process incoming message for chatbot
     */
    async processMessage(sessionId, from, text) {
        if (!text) return null;

        try {
            // Check for active chat session first
            let chatSession = await ChatSession.findActiveSession(sessionId, from);

            if (chatSession) {
                // Continue existing conversation
                return await this.continueFlow(chatSession, text);
            }

            // No active session - check for trigger keywords
            const flow = await this.matchTrigger(sessionId, text);
            if (flow) {
                // Start new chat session
                return await this.startFlow(sessionId, from, flow, text);
            }

            return null;
        } catch (error) {
            logger.error({ error: error.message }, 'Chatbot processing failed');
            return null;
        }
    }

    /**
     * Match trigger keyword to start a flow
     */
    async matchTrigger(sessionId, text) {
        const flows = await ChatFlow.find({
            isActive: true,
            $or: [
                { sessionId: null },
                { sessionId: sessionId }
            ]
        });

        for (const flow of flows) {
            if (this.matchKeyword(text, flow.triggerKeyword, flow.triggerMatchType)) {
                return flow;
            }
        }

        return null;
    }

    /**
     * Match keyword based on match type
     */
    matchKeyword(text, keyword, matchType) {
        const lowerText = text.toLowerCase();
        const lowerKeyword = keyword.toLowerCase();

        switch (matchType) {
            case 'exact':
                return lowerText === lowerKeyword;
            case 'contains':
                return lowerText.includes(lowerKeyword);
            case 'startsWith':
                return lowerText.startsWith(lowerKeyword);
            case 'regex':
                try {
                    return new RegExp(keyword, 'i').test(text);
                } catch (e) {
                    return false;
                }
            default:
                return false;
        }
    }

    /**
     * Start a new chat flow
     */
    async startFlow(sessionId, from, flow, triggerMessage) {
        // Create new session
        const timeout = flow.sessionTimeout || 30;
        const expiresAt = new Date(Date.now() + timeout * 60 * 1000);

        const chatSession = new ChatSession({
            sessionId,
            phoneNumber: from,
            flowId: flow._id,
            currentNodeId: flow.startNodeId || flow.nodes[0]?.id,
            expiresAt,
            history: [{
                role: 'user',
                content: triggerMessage
            }]
        });

        await chatSession.save();

        // Update trigger count
        await ChatFlow.findByIdAndUpdate(flow._id, {
            $inc: { triggerCount: 1 }
        });

        logger.info({ sessionId, from, flowName: flow.name }, 'Chatbot flow started');

        // Send first node
        const startNode = flow.nodes.find(n => n.id === chatSession.currentNodeId);
        if (startNode) {
            await this.sendNode(sessionId, from, startNode, chatSession);
        }

        return flow;
    }

    /**
     * Continue an existing flow
     */
    async continueFlow(chatSession, userInput) {
        const flow = chatSession.flowId;
        if (!flow) return null;

        // Add user message to history
        chatSession.history.push({
            role: 'user',
            content: userInput
        });

        // Get current node
        const currentNode = flow.nodes.find(n => n.id === chatSession.currentNodeId);
        if (!currentNode) {
            chatSession.state = 'completed';
            await chatSession.save();
            return null;
        }

        // Process based on current node type
        let nextNodeId = null;

        switch (currentNode.type) {
            case 'menu':
                // Find matching option
                const option = this.findMenuOption(currentNode.options, userInput);
                if (option) {
                    nextNodeId = option.nextNodeId;
                } else {
                    // Invalid selection - resend menu
                    const phone = chatSession.phoneNumber.replace('@s.whatsapp.net', '');
                    await this.messageHandler.sendTextMessage(
                        chatSession.sessionId,
                        phone,
                        'Pilihan tidak valid. Silakan pilih dari menu:'
                    );
                    await this.sendNode(chatSession.sessionId, chatSession.phoneNumber, currentNode, chatSession);
                    await chatSession.save();
                    return flow;
                }
                break;

            case 'input':
                // Store input in data
                if (currentNode.variableName) {
                    chatSession.data.set(currentNode.variableName, userInput);
                }
                nextNodeId = currentNode.nextNodeId;
                break;

            default:
                nextNodeId = currentNode.nextNodeId;
        }

        // Move to next node
        if (nextNodeId) {
            chatSession.currentNodeId = nextNodeId;
            const nextNode = flow.nodes.find(n => n.id === nextNodeId);

            if (nextNode) {
                await this.sendNode(chatSession.sessionId, chatSession.phoneNumber, nextNode, chatSession);

                // Check if flow ended
                if (nextNode.type === 'action' && nextNode.action === 'endChat') {
                    chatSession.state = 'completed';
                }
            } else {
                chatSession.state = 'completed';
            }
        } else {
            chatSession.state = 'completed';
        }

        await chatSession.save();
        return flow;
    }

    /**
     * Find matching menu option
     */
    findMenuOption(options, userInput) {
        const input = userInput.trim().toLowerCase();

        // Try to match by number (1, 2, 3...)
        const num = parseInt(input);
        if (!isNaN(num) && num > 0 && num <= options.length) {
            return options[num - 1];
        }

        // Try to match by text
        return options.find(opt =>
            opt.text.toLowerCase().includes(input) ||
            opt.value?.toLowerCase() === input
        );
    }

    /**
     * Send a node's content to user
     */
    async sendNode(sessionId, from, node, chatSession) {
        const phone = from.replace('@s.whatsapp.net', '');
        let message = this.replaceVariables(node.content, chatSession.data);

        switch (node.type) {
            case 'message':
                await this.messageHandler.sendTextMessage(sessionId, phone, message);
                break;

            case 'menu':
                // Build menu message
                let menuText = message + '\n\n';
                node.options.forEach((opt, i) => {
                    menuText += `${i + 1}. ${opt.text}\n`;
                });
                menuText += '\nBalas dengan nomor pilihan Anda.';
                await this.messageHandler.sendTextMessage(sessionId, phone, menuText);
                break;

            case 'input':
                await this.messageHandler.sendTextMessage(sessionId, phone, message);
                break;

            case 'action':
                if (node.action === 'endChat') {
                    if (message) {
                        await this.messageHandler.sendTextMessage(sessionId, phone, message);
                    }
                }
                break;
        }

        // Add to history
        chatSession.history.push({
            role: 'bot',
            content: message
        });
    }

    /**
     * Replace variables in text with collected data
     */
    replaceVariables(text, data) {
        if (!text || !data) return text;

        let result = text;
        for (const [key, value] of data) {
            result = result.replace(new RegExp(`\\{${key}\\}`, 'g'), value);
        }
        return result;
    }
}

module.exports = ChatbotService;
