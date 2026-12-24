/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { LanguageModel, ModelMessage } from 'ai';
import { isObject } from 'smob';

function identityOf(model: LanguageModel): { provider: string; modelId: string } {
    return typeof model === 'string' ? { provider: '', modelId: model } : model;
}

/** Whether the model's provider package speaks Anthropic's own message format and reads its options. */
export function isAnthropicProvider(model: LanguageModel): boolean {
    const { provider } = identityOf(model);

    // @ai-sdk/amazon-bedrock/anthropic names itself bedrock.anthropic.messages
    return provider === 'anthropic' || provider.startsWith('anthropic.') || provider.startsWith('bedrock.anthropic.');
}

/**
 * Whether the model is one of Anthropic's, on any provider that names it
 * (Bedrock, Vertex, a gateway). A Bedrock inference profile's ARN does not:
 * hasAnthropicReasoning() tells by what the model answered.
 */
export function isAnthropicModel(model: LanguageModel): boolean {
    return isAnthropicProvider(model) || /anthropic|claude/i.test(identityOf(model).modelId);
}

/** What the Anthropic and Bedrock providers keep a thinking block's proof under. */
const REASONING_PROVIDERS = ['anthropic', 'bedrock', 'amazonBedrock'];
const REASONING_PROOFS = ['signature', 'redactedData', 'redactedContent'];

/** Whether a reasoning part of the messages is a thinking block Anthropic checks when it is sent back. */
export function hasAnthropicReasoning(messages: readonly ModelMessage[]): boolean {
    return messages.some(({ content }) => typeof content !== 'string' && content.some((part) => {
        if (part.type !== 'reasoning') {
            return false;
        }

        return REASONING_PROVIDERS.some((provider) => {
            const options = part.providerOptions?.[provider];

            return isObject(options) && REASONING_PROOFS.some((key) => typeof options[key] === 'string');
        });
    }));
}
