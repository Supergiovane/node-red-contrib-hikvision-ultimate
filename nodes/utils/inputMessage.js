'use strict';

// 09/12/2026 Shared handling of the message that triggered a node (issue #107).
// inputMessageMode:
//   "previousInputMessage" (default): the output is a new message, the input message is in msg.previousInputMessage.
//   "merge": the output is the input message, with the node's own properties set on it.
// trigger:
//   "true" (default): only msg.payload === true asks the node to act.
//   "any": any input message asks the node to act.

function normalizeInputMessageMode(value) {
    return value === 'merge' ? 'merge' : 'previousInputMessage';
}

function normalizeTrigger(value) {
    return value === 'any' ? 'any' : 'true';
}

// Returns the message to send. outMsg holds the properties set by the node.
// An empty topic from the node does not replace the topic of the input message.
function withInputMessage(mode, inputMsg, outMsg) {
    if (inputMsg === null || inputMsg === undefined || typeof inputMsg !== 'object') return outMsg;
    if (normalizeInputMessageMode(mode) === 'merge') {
        const own = Object.assign({}, outMsg);
        delete own.previousInputMessage;
        if ((own.topic === undefined || own.topic === '') && inputMsg.topic !== undefined) delete own.topic;
        return Object.assign({}, inputMsg, own);
    }
    outMsg.previousInputMessage = inputMsg;
    return outMsg;
}

module.exports = { normalizeInputMessageMode, normalizeTrigger, withInputMessage };
