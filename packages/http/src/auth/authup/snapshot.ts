/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type {
    AuthorizationCatalog,
    AuthorizationCatalogView,
    AuthorizationGrant,
    AuthorizationSnapshot,
    PermissionPolicyBinding,
} from '@authup/access';
import { buildPermissionKey } from '@authup/access';
import { PERMISSION_NAMES } from '@chamvi/access';
import { InvalidAgentDefinitionError } from '@chamvi/core';
import { isObject } from 'smob';

type SnapshotInput = {
    /** The pinned read of authup's catalog; it throws when a grant names what the catalog may only lack as stale. */
    view: AuthorizationCatalogView;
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
};

type PrincipalSnapshot = {
    snapshot: AuthorizationSnapshot;
    /** The references (`permission:<key>`, `policy:<id>`) of the grants the catalog lacks. */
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

/**
 * What the grants name and the catalog lacks. The view built a snapshot of
 * them, so the grants are well-formed and each of these is confirmed absent:
 * a grant of such a definition was dropped, such a policy withheld. A policy
 * counts only on a grant of `used`, the definitions the snapshot keeps grants of.
 */
function findMissing(catalog: AuthorizationCatalog, grants: AuthorizationGrant[], used: ReadonlySet<string>): string[] {
    const definitions = new Set(catalog.permissions.map((entry) => buildPermissionKey(entry)));
    const missing = new Set<string>();

    for (const grant of grants) {
        const key = buildPermissionKey({
            name: grant.name,
            realmId: grant.realm_id ?? null,
            clientId: grant.client_id ?? null,
        });

        if (!definitions.has(key)) {
            missing.add(`permission:${key}`);
        } else if (used.has(key)) {
            for (const id of grant.policies ?? []) {
                if (!Object.hasOwn(catalog.policies, id)) {
                    missing.add(`policy:${id}`);
                }
            }
        }
    }

    return [...missing];
}

/**
 * The snapshot a principal carries: upstream's snapshot
 * over the pinned catalog and every grant as received (a malformed grant makes it
 * throw: dropping one could turn an inverted binding check into a pass).
 * Of the reachable definitions it keeps the `chamvi_*` ones and those a grant
 * names: with `client`, those owned by that client in `realm`; without, those
 * owned by nobody or by `realm` (never by a client or another realm, which no
 * check reaches); the grants of a definition it leaves out go with it
 * (upstream checks a binding per definition namespace, so no kept
 * definition reads them). A user's grant of a definition owned by a client
 * other than the token's is dropped first, as authup itself does (#3606; a
 * token issued to no client keeps them); a client identity is not narrowed. Throws `AuthorizationCatalogStaleError` when a
 * grant names a definition or policy the catalog lacks and no refetch confirmed absent,
 * and `InvalidAgentDefinitionError` when a grant is dropped next to a kept
 * definition with an inverted binding check: the grant may be that
 * definition's under an earlier name or owner (introspected grants are
 * cached), and without it the check would pass.
 */
export async function buildPrincipalSnapshot(input: SnapshotInput): Promise<PrincipalSnapshot> {
    // as received: the view refuses a malformed one
    const received = input.grants as AuthorizationGrant[];
    const snapshot = await input.view.buildSnapshot(received);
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
    const usable = grants.filter((grant) => kept.has(keyOf(grant)));
    const missing = findMissing(input.view.catalog as AuthorizationCatalog, received, new Set(usable.map(keyOf)));
    const inverted = definitions.find((definition) => (definition.policies ?? []).some((policy) => hasInvertedBinding(policy)));

    const dropped = missing.some((reference) => reference.startsWith('permission:'));

    if (inverted && dropped) {
        throw new InvalidAgentDefinitionError(
            `authup: a grant names a definition the catalog lacks, and ${inverted.permission.name} passes for a login without its grant: this login gets no grants.`,
        );
    }

    return {
        snapshot: {
            definitions,
            grants: usable,
        },
        missing,
    };
}
