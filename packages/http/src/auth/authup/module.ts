/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { PolicyDefaultValidators, buildAuthorizationSnapshot, isAuthorizationCatalogStaleError } from '@authup/access';
import type { AuthorizationCatalog } from '@authup/access';
import type { TokenVerificationData } from '@authup/server-adapter-kit';
import { verifyRequest } from '@authup/server-adapter-web';
import type { PermissionAuthorization, PermissionIdentity } from '@chamvi/access';
import { ErrorCode, ServiceUnavailableError, UnauthorizedError } from '@chamvi/errors';
import { InvalidAgentDefinitionError, systemClock } from '@chamvi/core';
import { isObject } from 'smob';
import type { Authenticator } from '../types.ts';
import { createCatalogCache } from './catalog.ts';
import { createSharedLookup } from './lookup.ts';
import { buildPrincipalSnapshot } from './snapshot.ts';
import type { AuthupOptions } from './types.ts';

const CATALOG_MAX_AGE_MS = 60_000;

/** The `@authup/errors` codes of a verifier that could not reach authup (a transitive package, so matched by code). */
const UPSTREAM_CODES = new Set<unknown>(['upstream_error', 'upstream_timeout']);

function grantsGlobal(scope: unknown): boolean {
    return typeof scope === 'string' && scope.split(' ').includes('global');
}

const optionalString = (value: unknown): string | null => (typeof value === 'string' && value.length > 0 ? value : null);

/** The identity an `identity` policy evaluates; none for a subject kind other than user or client. */
function readIdentity(data: TokenVerificationData, sub: string): PermissionIdentity | undefined {
    if (data.sub_kind !== 'user' && data.sub_kind !== 'client') {
        return undefined;
    }

    return {
        type: data.sub_kind,
        id: sub,
        realmId: optionalString(data.realm_id),
        realmName: optionalString(data.realm_name),
        clientId: optionalString(data.client_id),
    };
}

/**
 * Verifies authup access tokens. Grants are read only from tokens with the
 * `global` scope and a user or client subject; any other token keeps its
 * identity and grants nothing. The principal carries upstream's two-layer
 * snapshot of authup's catalog (`GET /authorization`) and the grants as its
 * `authorization`, with `realm()` as the realm every check reaches into; its
 * `bindings` stay empty. A grant of a definition the catalog still
 * lacks after one refresh is dropped, a policy it lacks never passes, and
 * every other grant stays. With `client()`, the owner client id travels on the
 * authorization as `client` and the snapshot keeps only that client's
 * definitions in the realm. A catalog, realm or owner client that cannot be
 * read grants nothing and goes to `onError`. A verifier failing with a core
 * `TimeoutError` answers 503, any other failure 401. In local mode authup
 * yields no permissions: grants need remote mode.
 */
export function authup(options: AuthupOptions): Authenticator {
    const maxAgeMs = options.catalogMaxAgeMs ?? CATALOG_MAX_AGE_MS;

    if (!Number.isFinite(maxAgeMs) || maxAgeMs <= 0) {
        throw new InvalidAgentDefinitionError('authup: catalogMaxAgeMs must be a positive finite number.');
    }

    // eslint-disable-next-line no-console
    const report = options.onError ?? ((error: unknown) => console.error('[chamvi]', error));
    // the custom policy types named once: they are a property of the deployment, not of one load
    const unsupported = new Set<string>();
    const catalog = createCatalogCache(async () => {
        try {
            const document = await options.catalog();

            // a body that is not a catalog is a failed read, forgotten like a rejection
            // (building a snapshot is upstream's one check of the whole document)
            await buildAuthorizationSnapshot({ catalog: document as AuthorizationCatalog, grants: [] });

            // a fresh object per load: a loader that updates and returns one object
            // must not meet the projection cached for that object's earlier content
            const parsed = structuredClone(document) as AuthorizationCatalog;
            const unreachable = parsed.permissions
                .filter((entry) => entry.realmId === null && entry.policies === null)
                .map((entry) => entry.name);

            // served, but every grant of these drops silently: say why, once per load
            if (unreachable.length > 0) {
                report(new InvalidAgentDefinitionError(
                    `authup: the catalog withholds the global definitions ${unreachable.join(', ')}; ` +
                    'grant the client\'s permission_read with a realm scope of ownOrNull or wider.',
                ));
            }

            const types = (parsed.meta?.policyTypes ?? [])
                .filter((type) => !Object.hasOwn(PolicyDefaultValidators, type) && !unsupported.has(type));

            if (types.length > 0) {
                types.forEach((type) => unsupported.add(type));
                report(new InvalidAgentDefinitionError(
                    `authup: the server registers the policy types ${types.join(', ')}, which chamvi cannot evaluate: ` +
                    'a permission or grant restricted by a policy of such a type is denied here.',
                ));
            }

            return parsed;
        } catch (error) {
            // once per failed fetch: concurrent callers share the rejected load
            report(error);

            throw error;
        }
    }, { clock: options.clock ?? systemClock, maxAgeMs });

    // per loaded catalog, the confirmed absent references already reported
    const reported = new WeakMap<object, Set<string>>();
    const reportMissing = (document: object, missing: string[]) => {
        const known = reported.get(document) ?? new Set<string>();
        const found = missing.filter((reference) => !known.has(reference));

        if (!(found.length > 0)) {
            return;
        }

        reported.set(document, new Set([...known, ...found]));
        report(new InvalidAgentDefinitionError(
            `authup: grants name ${found.join(', ')}, which the refreshed catalog lacks: a grant of such a definition is dropped, and such a policy never passes.`,
        ));
    };

    const realmOf = createSharedLookup(options.realm, 'realm', report);
    const clientOf = options.client ? createSharedLookup(options.client, 'client', report) : undefined;

    const resolve = async (data: TokenVerificationData, identity: PermissionIdentity | undefined): Promise<PermissionAuthorization | undefined> => {
        if (!identity || !grantsGlobal(data.scope) || !Array.isArray(data.permissions) || data.permissions.length === 0) {
            return undefined;
        }

        let realm: string;
        let client: string | undefined;

        try {
            realm = await realmOf();
            client = clientOf ? await clientOf() : undefined;
        } catch {
            return undefined;
        }

        try {
            return await catalog.withCatalog(async (view) => {
                try {
                    const { snapshot, missing } = await buildPrincipalSnapshot({
                        view,
                        grants: data.permissions,
                        realm,
                        ...(client ? { client } : {}),
                        subjectKind: identity.type,
                        tokenClient: identity.clientId ?? null,
                    });

                    reportMissing(view.catalog as object, missing);

                    return {
                        snapshot,
                        realm,
                        ...(client ? { client } : {}),
                    };
                } catch (error) {
                    // the cache reads the catalog again and calls back
                    if (isAuthorizationCatalogStaleError(error)) {
                        throw error;
                    }

                    report(error);

                    return undefined;
                }
            });
        } catch (error) {
            // anything else is a failed load, which the loader reported
            if (isAuthorizationCatalogStaleError(error)) {
                report(error);
            }

            return undefined;
        }
    };

    return async (request) => {
        let data;

        try {
            data = await verifyRequest(request, {
                tokenVerifier: options.verifier,
                certificateThumbprintByRequest: options.certificateThumbprintByRequest,
            });
        } catch (cause) {
            // authup did not answer in time: the token is not known to be invalid
            if (isObject(cause) && cause.code === ErrorCode.TIMEOUT) {
                throw new ServiceUnavailableError({ message: 'The access token could not be verified in time.', cause });
            }

            // introspection, the verifier's token mint or the JWK fetch failed: an outage, not an invalid token
            if (isObject(cause) && UPSTREAM_CODES.has(cause.code)) {
                throw new ServiceUnavailableError({ message: 'The access token could not be verified: authup is unreachable.', cause });
            }

            throw new UnauthorizedError({ message: 'The access token is invalid.', cause });
        }

        if (!data) {
            return undefined;
        }

        if (typeof data.sub !== 'string' || data.sub.length === 0) {
            throw new UnauthorizedError({ message: 'The access token names no subject.' });
        }

        const identity = readIdentity(data, data.sub);
        const authorization = await resolve(data, identity);

        return {
            id: data.sub,
            kind: 'authup',
            bindings: [],
            ...(authorization ? { authorization } : {}),
            ...(identity ? { identity } : {}),
            claims: { ...data },
        };
    };
}
