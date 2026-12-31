/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { SECRET_HEADER_PATTERN } from '../constants.ts';
import type { ModelProviderInput } from '../types.ts';

/** A shorter value is a placeholder (`none`, `ollama`): replacing it would garble the error it stands in. */
const SECRET_MIN_LENGTH = 8;

const REDACTED = '[redacted]';

/** What of a provider must not reach an error: its key and the values of its credential headers, longest first. */
export function providerSecretsOf({ apiKey = '', headers = {} }: ModelProviderInput): string[] {
    return [apiKey, ...Object.entries(headers).filter(([name]) => SECRET_HEADER_PATTERN.test(name)).map(([, value]) => value)]
        .map((value) => value.trim())
        .filter((value) => value.length >= SECRET_MIN_LENGTH)
        .toSorted((a, b) => b.length - a.length);
}

/**
 * `base` (default the global fetch), with `secrets` replaced in what a failed
 * answer says: the AI SDK puts its text into the error, which the run stores.
 */
export function createRedactingFetch(base: typeof fetch | undefined, secrets: readonly string[]): typeof fetch {
    const redact = (text: string) => secrets.reduce((rest, secret) => rest.replaceAll(secret, REDACTED), text);

    return async (input, init) => {
        const response = await (base ?? fetch)(input, init);

        if (response.ok || secrets.length === 0) {
            return response;
        }

        const text = await response.clone().text();
        const redacted = redact(text);
        const statusText = redact(response.statusText);

        if (redacted === text && statusText === response.statusText) {
            return response;
        }

        const headers = new Headers(response.headers);

        // they describe the body as it was sent
        headers.delete('content-encoding');
        headers.delete('content-length');

        return new Response(redacted, {
            status: response.status,
            statusText,
            headers,
        });
    };
}
