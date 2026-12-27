/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { Client, createClientTokenCreator } from '@authup/core-http-kit';
import { TokenVerifier } from '@authup/server-adapter-kit';
import type { ITokenVerifier } from '@authup/server-adapter-kit';
import { InvalidAgentDefinitionError } from '@chamvi/core';
import { envString, envUrl } from '../env/module.ts';
import { readAuthupRealm } from '../module/helpers/ui-auth.ts';
import { AUTHUP_SERVER_CLIENT_ID_DEFAULT } from './constants.ts';
import type { AuthupModuleOptions } from './types.ts';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** True for an authup entity id (a uuid), which is used as is; anything else is a name (of a client or a realm). */
export function isEntityId(value: string): boolean {
    return UUID_PATTERN.test(value);
}

/** The first call's promise, shared until it rejects; a rejection is forgotten, so the next call loads again. */
export function once<T>(load: () => Promise<T>): () => Promise<T> {
    let pending: Promise<T> | undefined;

    return () => {
        if (!pending) {
            const current = load();

            pending = current;
            current.catch(() => {
                if (pending === current) {
                    pending = undefined;
                }
            });
        }

        return pending;
    };
}

/**
 * The authup server of `AUTHUP_URL` (options win), reached as the client
 * `AUTHUP_SERVER_CLIENT_ID` (default `chamvi-server`) of the realm `AUTHUP_REALM`
 * (default `master`) with `AUTHUP_SERVER_CLIENT_SECRET`: the remote token verifier,
 * the permission catalog, the client's own realm and the id of a client by name.
 * The catalog is read fresh on every call (the authenticator caches it); the
 * realm is introspected once. Every request is cancelled after `timeoutMs`.
 */
export function createAuthupRemote(options: AuthupModuleOptions, timeoutMs: number): {
    verifier: () => ITokenVerifier;
    catalog: () => Promise<unknown>;
    /** The realm of the configured client, from the introspection of its own token: one lookup per call. */
    realm: () => Promise<string>;
    /** The id of the one client named `name` in `realm`; `InvalidAgentDefinitionError` for none or several. */
    client: (name: string, realm: string) => Promise<string>;
} {
    const env = options.env ?? process.env;
    const url = options.url ?? envUrl(env, 'AUTHUP_URL', { required: true, protocols: ['http:', 'https:'] });
    const id = options.clientId ?? envString(env, 'AUTHUP_SERVER_CLIENT_ID') ?? AUTHUP_SERVER_CLIENT_ID_DEFAULT;
    const secret = options.clientSecret ?? envString(env, 'AUTHUP_SERVER_CLIENT_SECRET', { required: true });
    const realm = options.clientRealm ?? readAuthupRealm(env);

    const client = new Client({ baseURL: url, timeout: timeoutMs });
    const creator = createClientTokenCreator(
        {
            id,
            secret,
            ...(isEntityId(realm) ? { realmId: realm } : { realmName: realm }),
        },
        { client: { baseURL: url, timeout: timeoutMs } },
    );
    const authorizationHeader = async () => `Bearer ${(await creator()).access_token}`;

    return {
        verifier: () => new TokenVerifier({
            baseURL: url,
            creator,
            // seconds
            timeout: timeoutMs / 1_000,
        }),
        catalog: async () => client.authorization.get({ authorizationHeader: await authorizationHeader() }),
        realm: async () => {
            const header = await authorizationHeader();
            const data = await client.token.introspect(
                { token: header.slice('Bearer '.length) },
                { authorizationHeader: header },
            );

            if (typeof data.realm_id !== 'string' || data.realm_id.length === 0) {
                throw new InvalidAgentDefinitionError('authup: the introspection of the client\'s own token carries no realm_id.');
            }

            return data.realm_id;
        },
        client: async (name, realm) => {
            // a client of its own: the entity APIs take no per-request authorization header
            const lookup = new Client({ baseURL: url, timeout: timeoutMs });

            lookup.setHeader('authorization', await authorizationHeader());

            const { data } = await lookup.client.getMany({ filters: { name, realmId: realm }, pagination: { limit: 2 } });

            if (data.length !== 1 || typeof data[0]?.id !== 'string' || data[0].id.length === 0) {
                throw new InvalidAgentDefinitionError(`authup: the permission client "${name}" does not resolve to one client of realm ${realm}.`);
            }

            return data[0].id;
        },
    };
}
