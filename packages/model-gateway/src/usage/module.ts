/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { createParser } from 'eventsource-parser';
import type { EventSourceParser } from 'eventsource-parser';
import { isObject } from 'smob';
import type { Usage } from '@chamvi/core-kit';

const INPUT_KEYS = ['input_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens'] as const;

/** Reads the usage of one answer of the Anthropic Messages API on the side. */
export class UsageReader {
    /** Whether the answer gave its final usage. */
    isFinal = false;

    protected counts: Record<string, number> = {};

    protected decoder = new TextDecoder();

    protected parser: EventSourceParser = createParser({ onEvent: ({ data }) => this.readEvent(data) });

    /** The next bytes of an event stream. */
    push(chunk: Uint8Array): void {
        this.parser.feed(this.decoder.decode(chunk, { stream: true }));
    }

    /** A whole JSON answer. */
    readMessage(bytes: Uint8Array): void {
        const message = parseJson(Buffer.from(bytes).toString());

        this.isFinal = isObject(message) && this.count(message.usage);
    }

    /** What the answer cost; without its final usage its input (`estimate` when it named none) and all it could generate. */
    usage(estimate: number, maxTokens: number): Usage {
        const input = INPUT_KEYS.reduce((sum, key) => sum + (this.counts[key] ?? 0), 0);

        return this.isFinal ?
            { inputTokens: input, outputTokens: this.counts.output_tokens ?? 0 } :
            { inputTokens: input || estimate, outputTokens: maxTokens };
    }

    protected readEvent(data: string): void {
        const event = parseJson(data);

        if (!isObject(event)) {
            return;
        }

        if (event.type === 'message_start' && isObject(event.message)) {
            this.count(event.message.usage);
        }

        if (event.type !== 'message_delta') {
            return;
        }

        const isCounted = this.count(event.usage);

        this.isFinal ||= isCounted && isObject(event.delta) && typeof event.delta.stop_reason === 'string';
    }

    /** The counts of an event replace the earlier ones: they are cumulative. */
    protected count(usage: unknown): boolean {
        if (!isObject(usage)) {
            return false;
        }

        for (const key of [...INPUT_KEYS, 'output_tokens']) {
            const value: unknown = usage[key];

            if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) {
                this.counts[key] = value;
            }
        }

        return typeof usage.output_tokens === 'number';
    }
}

function parseJson(text: string): unknown {
    try {
        return JSON.parse(text);
    } catch {
        return undefined;
    }
}
