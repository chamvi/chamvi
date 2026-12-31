/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { Connection } from '@chamvi/core-kit';
import {
    ConnectionChangedError,
    DecryptionFailedError,
    InvalidAgentDefinitionError,
    RepositoryNotFoundError,
} from '../errors/index.ts';
import type { IKeyring, WrappedKey } from '../keyring/types.ts';
import { dataKeyContextOf } from './helpers.ts';
import type { ConnectionRewrap, ConnectionRewrapOptions } from './types.ts';

/** How often a row whose data key is replaced between the read and the write is read again. */
const REWRAP_ATTEMPTS = 5;

/** The data key of `connection` under the active key; undefined when it does not open. */
function wrapUnderActiveKey(keyring: IKeyring, connection: Connection): WrappedKey | undefined {
    const context = dataKeyContextOf(connection.name);
    let dataKey: Uint8Array;

    try {
        dataKey = keyring.unwrap({ keyId: connection.keyId, wrapped: connection.wrappedKey }, context);
    } catch (error) {
        if (error instanceof DecryptionFailedError) {
            return undefined;
        }

        throw error;
    }

    try {
        return keyring.wrap(dataKey, context);
    } finally {
        dataKey.fill(0);
    }
}

/** Rewraps one connection as read; undefined once it was deleted. */
async function rewrapConnectionKey(options: ConnectionRewrapOptions, listed: Connection): Promise<ConnectionRewrap | undefined> {
    const { connectionService, keyring } = options;
    const { name } = listed;
    let connection: Connection | undefined = listed;

    for (let attempt = 1; connection; attempt++) {
        const { keyId, wrappedKey } = connection;
        const key = wrapUnderActiveKey(keyring, connection);

        if (!key) {
            return {
                name, 
                keyId, 
                status: 'unreadable', 
            };
        }

        if (keyId === keyring.activeId) {
            return {
                name, 
                keyId, 
                status: 'active', 
            };
        }

        try {
            await connectionService.rewrapKey(name, key, { wrappedKey });

            return {
                name, 
                keyId, 
                status: 'rewrapped', 
            };
        } catch (error) {
            if (error instanceof RepositoryNotFoundError) {
                return undefined;
            }

            if (!(error instanceof ConnectionChangedError) || attempt >= REWRAP_ATTEMPTS) {
                throw error;
            }
        }

        // a recreate or a reset stored another data key, or another rewrap was first
        connection = await connectionService.findOne(name);
    }

    return undefined;
}

/**
 * Wraps the data key of every stored connection under the active key of
 * `keyring`, one row after another, by name. The data keys stay the same, so
 * the sealed secrets and entries, the revision and a running session are
 * untouched and no lease is taken. A data key that does not open is reported
 * (`unreadable`), its row left as it is; a connection deleted meanwhile is
 * left out. Repeatable: a failure in between leaves whole rows only.
 */
export async function rewrapConnectionKeys(options: ConnectionRewrapOptions): Promise<ConnectionRewrap[]> {
    if (!options.connectionService) {
        throw new InvalidAgentDefinitionError('Rewrapping connection keys needs a connection service.');
    }

    const results: ConnectionRewrap[] = [];

    for (const connection of await options.connectionService.find()) {
        const result = await rewrapConnectionKey(options, connection);

        if (result) {
            results.push(result);
        }
    }

    return results;
}
