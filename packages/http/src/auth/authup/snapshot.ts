/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { AuthorizationGrant, AuthorizationSnapshot, PermissionPolicyBinding } from '@authup/access';
import { buildAuthorizationSnapshot, buildPermissionKey, isAuthorizationCatalogStaleError } from '@authup/access';
import { PERMISSION_NAMES } from '@chamvi/access';
import { InvalidAgentDefinitionError } from '@chamvi/core';
import { isObject } from 'smob';

type SnapshotInput = {
    /** authup's `GET /authorization` body. */
    catalog: unknown;
    /** The introspected grants (`permissions` of the token), as received. */
    grants: unknown;
    /** The realm chamvi's resources belong to. */
    realm: string;
    /** The owner client id: only its definitions in `realm` are reachable. */
    client?: string;
    /** The kind of the token's subject: a user's grants are narrowed to the token's client. */
    subjectKind?: 'user' | 'client';
    /** The client the token was issued to (`client_id`). */
    tokenClient?: string | null;
    /**
     * The references (`permission:<key>`, `policy:<id>`) a refreshed catalog
     * was confirmed to lack: a grant of such a definition is dropped, such a
     * policy is withheld on its grant (it can never be what lets it pass).
     */
    absent?: ReadonlySet<string>;
};

type ConfirmedSnapshot = {
    snapshot: AuthorizationSnapshot;
    /** The references `catalog` lacks beyond the given `absent`. */
    missing: string[];
};

const keyOf = (binding: PermissionPolicyBinding): string => buildPermissionKey({
    name: binding.permission.name,
    realmId: binding.permission.realmId ?? null,
    clientId: binding.permission.clientId ?? null,
});

/** Whether the policy tree passes for a missing grant: a binding check that is inverted itself or by a composite around it. */
function hasInvertedBinding(policy: unknown, inverted = false): boolean {
    if (!isObject(policy)) {
        return false;
    }

    const invert = inverted || policy.invert === true;

    return (invert && policy.type === 'permissionBinding') ||
        (Array.isArray(policy.children) && policy.children.some((child) => hasInvertedBinding(child, invert)));
}

/** Whether `absent` drops one of the grants, which the catalog's schema already accepted. */
function dropsGrant(grants: unknown, absent: ReadonlySet<string>): boolean {
    return (grants as AuthorizationGrant[]).some((grant) => absent.has(`permission:${buildPermissionKey({
        name: grant.name,
        realmId: grant.realm_id ?? null,
        clientId: grant.client_id ?? null,
    })}`));
}

/**
 * The snapshot a principal carries: upstream's `buildAuthorizationSnapshot`
 * over the catalog and every grant as received (a malformed grant makes it
 * throw: dropping one could turn an inverted binding check into a pass).
 * Of the reachable definitions it keeps the `chamvi_*` ones and those a grant
 * names: with `client`, those owned by that client in `realm`; without, those
 * owned by nobody or by `realm` (never by a client or another realm, which no
 * check reaches); the grants of a definition it leaves out go with it
 * (upstream checks a binding per definition namespace, so no kept
 * definition reads them). A user's grant of a definition owned by a client
 * other than the token's is dropped first, as authup itself does (#3606; a
 * token issued to no client keeps them); a client identity is not narrowed. Throws `AuthorizationCatalogStaleError` when a
 * grant names a definition or policy the catalog lacks and `absent` does not list,
 * and `InvalidAgentDefinitionError` when a grant is dropped next to a kept
 * definition with an inverted binding check: the grant may be that
 * definition's under an earlier name or owner (introspected grants are
 * cached), and without it the check would pass.
 */
export async function buildPrincipalSnapshot(input: SnapshotInput): Promise<AuthorizationSnapshot> {
    const snapshot = await buildAuthorizationSnapshot(
        { catalog: input.catalog, grants: input.grants },
        input.absent ? { catalogAbsent: input.absent } : {},
    );
    const tokenClient = input.tokenClient ?? null;
    // as authup: a user's grant owned by a client applies through a token of that client or of none
    const grants = (snapshot.grants ?? []).filter((grant) => input.subjectKind !== 'user' ||
        tokenClient === null ||
        (grant.permission.clientId ?? null) === null ||
        grant.permission.clientId === tokenClient);
    const granted = new Set(grants.map(keyOf));
    const names: readonly string[] = PERMISSION_NAMES;
    const reachable = (binding: PermissionPolicyBinding) => {
        const realmId = binding.permission.realmId ?? null;
        const clientId = binding.permission.clientId ?? null;

        if (input.client) {
            return clientId === input.client && realmId === input.realm;
        }

        return clientId === null && (realmId === null || realmId === input.realm);
    };
    const definitions = snapshot.definitions.filter((definition) => reachable(definition) &&
        (names.includes(definition.permission.name) || granted.has(keyOf(definition))));
    const kept = new Set(definitions.map(keyOf));
    const inverted = definitions.find((definition) => (definition.policies ?? []).some((policy) => hasInvertedBinding(policy)));

    if (inverted && input.absent && dropsGrant(input.grants, input.absent)) {
        throw new InvalidAgentDefinitionError(
            `authup: a grant names a definition the catalog lacks, and ${inverted.permission.name} passes for a login without its grant: this login gets no grants.`,
        );
    }

    return {
        definitions,
        grants: grants.filter((grant) => kept.has(keyOf(grant))),
    };
}

/**
 * The snapshot over a catalog read after the grants: what it lacks is gone,
 * not stale, so only the grants naming it lose their effect. Every round
 * adds one reference of the grants, so the rounds are bounded by them; any
 * other failure, and a reference reported twice or not at all, throws.
 */
export async function buildConfirmedSnapshot(input: SnapshotInput): Promise<ConfirmedSnapshot> {
    // a copy: concurrent logins must not see each other's references half-way
    const absent = new Set(input.absent);
    const missing: string[] = [];

    for (;;) {
        try {
            return { snapshot: await buildPrincipalSnapshot({ ...input, absent }), missing };
        } catch (error) {
            const reference = isAuthorizationCatalogStaleError(error) ? error.reference : undefined;

            if (reference === undefined || absent.has(reference)) {
                throw error;
            }

            absent.add(reference);
            missing.push(reference);
        }
    }
}
