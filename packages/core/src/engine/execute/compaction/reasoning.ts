/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { ModelMessage } from 'ai';

/**
 * The messages without their reasoning parts; a message that held nothing
 * else is left out, so none is empty. Anthropic binds a thinking block to
 * everything before it and refuses one whose history changed; leaving out
 * all of them is valid, one in between is not.
 */
export function withoutReasoning(messages: readonly ModelMessage[]): ModelMessage[] {
    return messages.flatMap((message): ModelMessage[] => {
        if (message.role !== 'assistant' || typeof message.content === 'string') {
            return [message];
        }

        const content = message.content.filter((part) => part.type !== 'reasoning');

        if (content.length === message.content.length) {
            return [message];
        }

        return content.length > 0 ? [{ ...message, content }] : [];
    });
}
