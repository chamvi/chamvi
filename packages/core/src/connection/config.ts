/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { ValidationError } from '@chamvi/errors';
import { randomUUID } from 'node:crypto';
import { isObject } from 'smob';
import { systemClock } from '../clock/module.ts';
import {
    ConnectionChangedError,
    ConnectionHeldError,
    DecryptionFailedError,
    InvalidAgentDefinitionError,
} from '../errors/index.ts';
import { open, seal } from '../keyring/module.ts';
import { DEFAULT_CONNECTION_LEASE_TTL_MS } from './constants.ts';
import {
    dataKeyContextOf,
    isExpectedConfig,
    lockKeyOf,
    secretAadOf,
} from './helpers.ts';
import type {
    ConnectionConfig,
    ConnectionConfigStoreOptions,
    ConnectionConfigUpdate,
    ConnectionConfigUpdateOptions,
    ConnectionConfigView,
    ConnectionConfigWrite,
    ConnectionFence,
    ConnectionValues,
    IConnectionConfigStore,
} from './types.ts';
import type { Connection } from '@chamvi/core-kit';
import { assertConnectionConfigWrite, assertConnectionName } from './validate.ts';

/** The secrets `update` sets; a ValidationError for a value that is not a plain object (a string would map to fields `0`, `1`, ...). */
const secretsToSet = (update: ConnectionConfigUpdate): Record<string, string> => {
    const set = update.secrets?.set;

    if (set === undefined) {
        return {};
    }

    if (!isObject(set)) {
        throw new ValidationError('A connection config secrets.set must be an object of string values.');
    }

    return set;
};

const hasSecretsToSet = (update: ConnectionConfigUpdate) => Object.keys(secretsToSet(update)).length > 0;

const encodeSecret = (value: string): Uint8Array => {
    // a lone surrogate would encode to U+FFFD: what is sealed must be what was saved
    if (typeof value !== 'string' || !value.isWellFormed()) {
        throw new ValidationError('A connection secret value must be a well-formed string.');
    }

    return new TextEncoder().encode(value);
};

/** The config write of `update`; `dataKey` is needed only when it sets a secret. */
function toConfigWrite(name: string, update: ConnectionConfigUpdate, dataKey?: Uint8Array): ConnectionConfigWrite {
    const { settings, secrets } = update;
    const set = secretsToSet(update);

    return {
        ...(settings && { settings }),
        ...(dataKey && secrets?.set && {
            // fromEntries defines own properties: an assignment of `__proto__` would set the prototype instead
            setSecrets: Object.fromEntries(Object.entries(set).map(([field, value]) => [
                field,
                seal(dataKey, encodeSecret(value), secretAadOf(name, field)),
            ])),
        }),
        // a non-array passes through, so the write's validation refuses it instead of spreading a string
        ...(secrets?.clear && { clearSecrets: Array.isArray(secrets.clear) ? [...secrets.clear] : secrets.clear as string[] }),
    };
}

/**
 * The connection config store over the connection service. Throws
 * InvalidAgentDefinitionError without a connection service; `keyring` is
 * resolved only when a data key is really needed.
 */
export function createConnectionConfigStore(options: ConnectionConfigStoreOptions): IConnectionConfigStore {
    const {
        connectionService: connections,
        keyring,
        lockService,
    } = options;
    const clock = options.clock ?? systemClock;

    if (!connections) {
        throw new InvalidAgentDefinitionError('A connection config store needs a connection service.');
    }

    /** Runs `use` with the unwrapped data key of connection `name` and zeroes it afterwards. */
    const withDataKey = <T>(
        name: string,
        key: Pick<Connection, 'keyId' | 'wrappedKey'>,
        use: (dataKey: Uint8Array) => T,
    ): T => {
        const dataKey = keyring().unwrap(
            { keyId: key.keyId, wrapped: key.wrappedKey },
            dataKeyContextOf(name),
        );

        try {
            return use(dataKey);
        } finally {
            dataKey.fill(0);
        }
    };

    /** What of `config` does not open: all of it without its data key, else single secrets. Another failure is thrown. */
    const inspectConfig = (name: string, config: ConnectionConfig): { isKeyLost: boolean; secrets: string[] } => {
        const opens = (dataKey: Uint8Array, field: string, sealed: Uint8Array): boolean => {
            try {
                open(dataKey, sealed, secretAadOf(name, field)).fill(0);

                return true;
            } catch (error) {
                if (error instanceof DecryptionFailedError) {
                    return false;
                }

                throw error;
            }
        };

        try {
            return withDataKey(name, config, (dataKey) => ({
                isKeyLost: false,
                secrets: [...config.secrets].filter(([field, sealed]) => !opens(dataKey, field, sealed)).map(([field]) => field).sort(),
            }));
        } catch (error) {
            if (error instanceof DecryptionFailedError) {
                return { isKeyLost: true, secrets: config.secrets.keys().toArray().sort() };
            }

            throw error;
        }
    };

    /**
     * Runs `use` under a one-shot lease of connection `name`;
     * ConnectionHeldError while another holds it. It is not renewed: `use`
     * deletes the row or replaces its data key in one transaction with the
     * fence. Before that locks the lease row, an expired lease is a
     * LeaseLostError and nothing is written; from then on the row stays
     * locked until the commit, so a takeover waits however long the
     * transaction runs, and reads the new data key. Without the fence another
     * holder could open on the old key and later write entries under a
     * discarded one. A write that keeps the key and the entries needs none.
     */
    const withLease = async <T>(name: string, owner: string, use: (fence: ConnectionFence) => Promise<T>): Promise<T> => {
        const lock = lockKeyOf(name);
        const holder = `${owner}:${randomUUID()}`;

        if (await lockService.acquire(lock, holder, DEFAULT_CONNECTION_LEASE_TTL_MS) === undefined) {
            throw new ConnectionHeldError(name);
        }

        try {
            return await use({ lock, owner: holder });
        } finally {
            // a failed release: the lease then expires on its own after its ttl
            await lockService.release(lock, holder).catch(() => undefined);
        }
    };

    return {
        async create(name: string, type: string, update: ConnectionConfigUpdate): Promise<boolean> {
            assertConnectionName(name);

            // a taken name needs no key material, so an app without a keyring still learns it is taken
            if (await connections.findOne(name)) {
                return false;
            }

            const { key, wrapped } = keyring().createDataKey(dataKeyContextOf(name));
            let write: ConnectionConfigWrite;

            try {
                write = toConfigWrite(name, update, key);
            } finally {
                key.fill(0);
            }

            // the whole write is checked before the row exists: a malformed one leaves nothing behind
            assertConnectionConfigWrite(write, { wrappedKey: wrapped.wrapped });

            const now = new Date(clock.now());
            const inserted = await connections.create({
                name,
                type,
                keyId: wrapped.keyId,
                wrappedKey: wrapped.wrapped,
                createdAt: now,
                updatedAt: now,
            });

            if (!inserted) {
                return false;
            }

            if (Object.keys(write).length > 0) {
                // the row is bare until this write: a writer that filled it meanwhile keeps it, and this create is refused.
                // A failure leaves the bare row for a retry to fill (an update expecting revision 0), never a delete:
                // a session may hold the lease and its entries by then
                // the fresh wrapped key is this insert's alone, so it also tells this row from one created after a delete
                await connections.writeConfig(name, write, { wrappedKey: wrapped.wrapped, revision: 0 });
            }

            return true;
        },

        async describe(name: string): Promise<ConnectionConfigView | undefined> {
            const config = await connections.findConfig(name);

            if (!config) {
                return undefined;
            }

            return {
                settings: config.settings,
                secretsSet: config.secrets.keys().toArray().sort(),
                revision: config.revision,
                generation: config.generation,
            };
        },

        async read(name: string) {
            // one snapshot: the data key is the one the secrets read with it are sealed under
            const config = await connections.findConfig(name);

            if (!config) {
                return undefined;
            }

            // ignoreBOM keeps a leading U+FEFF: the default decoder would strip it from a stored secret
            const decoder = new TextDecoder('utf-8', { ignoreBOM: true });
            const secrets = config.secrets.size > 0 ?
                withDataKey(name, config, (dataKey) => Object.fromEntries(
                    config.secrets.entries().map(([field, sealed]) => [
                        field,
                        decoder.decode(open(dataKey, sealed, secretAadOf(name, field))),
                    ]),
                )) :
                {};
            // spread defines own properties: an assignment of `__proto__` would set the prototype instead
            const values = { ...config.settings, ...secrets } as ConnectionValues;

            return {
                values,
                revision: config.revision,
                generation: config.generation,
            };
        },

        async findUnreadableSecrets(name: string): Promise<string[]> {
            const config = await connections.findConfig(name);

            return config && config.secrets.size > 0 ? inspectConfig(name, config).secrets : [];
        },

        async update(name: string, update: ConnectionConfigUpdate, options: ConnectionConfigUpdateOptions = {}): Promise<number> {
            const connection = await connections.findOneOrFail(name);
            const write = hasSecretsToSet(update) ?
                withDataKey(name, connection, (dataKey) => toConfigWrite(name, update, dataKey)) :
                toConfigWrite(name, update);

            // the guard on the wrapped key refuses a secret sealed under a key a recreate replaced meanwhile,
            // the ones on the revision and the generation a save checked against a snapshot another save, a replace
            // or a delete and create replaced
            return connections.writeConfig(name, write, {
                wrappedKey: connection.wrappedKey,
                revision: options.revision,
                generation: options.generation,
            });
        },

        async delete(name: string, owner: string): Promise<void> {
            assertConnectionName(name);

            await withLease(name, owner, (fence) => connections.delete(name, fence));
        },

        async reset(
            name: string,
            owner: string,
            update: ConnectionConfigUpdate = {},
            options: ConnectionConfigUpdateOptions = {},
        ): Promise<number | undefined> {
            assertConnectionName(name);

            return withLease(name, owner, async (fence) => {
                const connection = await connections.findOneOrFail(name);
                const config = await connections.findConfig(name);

                if (!config || config.generation !== connection.id || !isExpectedConfig(config, options)) {
                    throw new ConnectionChangedError(name);
                }

                const { isKeyLost, secrets } = inspectConfig(name, config);
                const expected = { revision: config.revision, generation: config.generation };

                if (!isKeyLost) {
                    if (secrets.length === 0) {
                        return undefined;
                    }

                    // the key still opens the entries and the other secrets: only what is damaged goes
                    const saved = withDataKey(name, config, (dataKey) => toConfigWrite(name, update, dataKey));
                    const damaged = secrets.filter((field) => !Object.hasOwn(saved.setSecrets ?? {}, field));

                    return connections.writeConfig(name, {
                        ...saved,
                        clearSecrets: [...saved.clearSecrets ?? [], ...damaged],
                    }, { ...expected, wrappedKey: config.wrappedKey });
                }

                const { key, wrapped } = keyring().createDataKey(dataKeyContextOf(name));
                let write: ConnectionConfigWrite;

                try {
                    // every stored secret goes, so nothing is left to clear
                    write = toConfigWrite(name, { settings: update.settings, secrets: { set: update.secrets?.set } }, key);
                } finally {
                    key.fill(0);
                }

                // the service keeps the row's id, createdAt and settings; a save since the read above refuses the replace
                return connections.replace({
                    name,
                    type: connection.type,
                    keyId: wrapped.keyId,
                    wrappedKey: wrapped.wrapped,
                    createdAt: connection.createdAt,
                    updatedAt: new Date(clock.now()),
                }, fence, { config: write, expected });
            });
        },
    };
}
