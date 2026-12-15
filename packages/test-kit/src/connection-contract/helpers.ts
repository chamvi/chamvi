/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type {
    ConnectionEntryRecord,
    ConnectionRecord,
    ConnectionSecretRecord,
    Lock,
} from '@chamvi/core-kit';
import { testUuid } from '../fixture/helpers.ts';

/** Bytes by value. */
export const bytes = (...values: number[]) => new Uint8Array(values);

/** A connection row with the id of `label`. */
export function connectionOf(label: string, name: string, overrides: Partial<ConnectionRecord> = {}): ConnectionRecord {
    return {
        id: testUuid(label),
        name,
        type: 'whatsapp',
        keyId: 'k1',
        wrappedKey: bytes(1, 2, 3),
        settings: {},
        configRevision: 0,
        createdAt: new Date(1_000),
        updatedAt: new Date(1_000),
        ...overrides,
    };
}

/** An entry row with the id of `label`. */
export function entryOf(label: string, connectionId: string, key: string, value: Uint8Array): ConnectionEntryRecord {
    return {
        id: testUuid(label),
        connectionId,
        key,
        value,
    };
}

/** A secret row with the id of `label`. */
export function secretOf(label: string, connectionId: string, name: string, value: Uint8Array): ConnectionSecretRecord {
    return {
        id: testUuid(label),
        connectionId,
        name,
        value,
    };
}

/** A lock row with the id of `label`. */
export function lockOf(label: string, key: string, owner: string, expiresAt: number): Lock {
    return {
        id: testUuid(label),
        key,
        owner,
        expiresAt: new Date(expiresAt),
        token: 1,
    };
}
