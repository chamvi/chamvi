/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { DecryptionFailedError, open, seal } from '@chamvi/core';
import type { IKeyring } from '@chamvi/core';
import { RUN_TOKEN_AAD, RUN_TOKEN_PREFIX } from './constants.ts';
import type { RunTokenClaims } from './types.ts';

function encode(bytes: Uint8Array): string {
    return Buffer.from(bytes).toString('base64url');
}

function decode(text: string): Uint8Array {
    return new Uint8Array(Buffer.from(text, 'base64url'));
}

/** `<prefix><key id>.<data key, wrapped>.<claims, sealed>`: any replica with the keyring opens it, so it needs no table. */
export function sealRunToken(keyring: IKeyring, claims: RunTokenClaims): string {
    const { key, wrapped } = keyring.createDataKey(RUN_TOKEN_AAD);
    const payload = seal(key, Buffer.from(JSON.stringify(claims)), RUN_TOKEN_AAD);

    return `${RUN_TOKEN_PREFIX}${wrapped.keyId}.${encode(wrapped.wrapped)}.${encode(payload)}`;
}

/** The claims of a token this keyring sealed, else undefined. */
export function openRunToken(keyring: IKeyring, token: string): RunTokenClaims | undefined {
    const [keyId, wrapped, payload, ...rest] = token.startsWith(RUN_TOKEN_PREFIX) ? token.slice(RUN_TOKEN_PREFIX.length).split('.') : [];

    if (!keyId || !wrapped || !payload || rest.length > 0) {
        return undefined;
    }

    try {
        const key = keyring.unwrap({ keyId, wrapped: decode(wrapped) }, RUN_TOKEN_AAD);

        return JSON.parse(Buffer.from(open(key, decode(payload), RUN_TOKEN_AAD)).toString()) as RunTokenClaims;
    } catch (error) {
        if (error instanceof DecryptionFailedError) {
            return undefined;
        }

        throw error;
    }
}
