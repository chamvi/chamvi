/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { isPermissionAuthorization, isPermissionBinding } from '@chamvi/access';
import { InvalidAgentDefinitionError } from '@chamvi/core';
import type { Invoker } from '@chamvi/core-kit';
import { UnauthorizedError } from '@chamvi/errors';
import { withResponseServerTiming } from 'routup';
import type { IAppEvent } from 'routup';
import { isObject } from 'smob';
import { useHttpContext } from '../../app/helpers/index.ts';
import type { HttpContext } from '../../app/types.ts';
import { PRINCIPAL } from '../constants.ts';
import type { Authenticator, Principal } from '../types.ts';

/**
 * Claims read as the invoker's display name, first non-empty string wins.
 * Never `email`: the name reaches every reader of the run.
 */
const NAME_CLAIMS = ['name', 'preferred_username'] as const;

/**
 * The run invoker (or approver) for a principal: a snapshot of `id`,
 * `kind`, `bindings`, `authorization` and `identity`, plus a display `name` from the claims
 * (`name`, then `preferred_username`; never `email`). Never carries the
 * claims themselves.
 */
export function toInvoker(principal: Principal): Invoker {
    const name = NAME_CLAIMS
        .map((key) => principal.claims?.[key])
        .find((value): value is string => typeof value === 'string' && value.length > 0);

    return {
        id: principal.id,
        kind: principal.kind,
        ...(name !== undefined ? { name } : {}),
        bindings: [...principal.bindings],
        ...(principal.authorization !== undefined ? { authorization: structuredClone(principal.authorization) } : {}),
        ...(principal.identity !== undefined ? { identity: { ...principal.identity } } : {}),
    };
}

/** Who made a change, as stored with it: `<kind>:<id>`, never a name or an email. */
export function principalKeyOf({ kind, id }: Principal): string {
    return `${kind}:${id}`;
}

/**
 * The bearer token of a request: `undefined` without an authorization
 * header, 401 for another scheme or an empty value.
 */
export function readBearerToken(request: Request): string | undefined {
    const header = request.headers.get('authorization');

    if (header === null) {
        return undefined;
    }

    const match = /^bearer +(\S+) *$/i.exec(header);

    if (!match?.[1]) {
        throw new UnauthorizedError({ message: 'The authorization header is malformed.' });
    }

    return match[1];
}

/**
 * True for a principal every route can rely on: a non-empty `id` and `kind`,
 * `bindings` an array of permission bindings, when given an `authorization`
 * that passes `isPermissionAuthorization` (shallow) and an `identity` of type
 * `user` or `client` with a non-empty `id`.
 */
export function isPrincipal(value: Principal): boolean {
    return typeof value.id === 'string' &&
        value.id.length > 0 &&
        typeof value.kind === 'string' &&
        value.kind.length > 0 &&
        Array.isArray(value.bindings) &&
        value.bindings.every((binding) => isPermissionBinding(binding)) &&
        (value.authorization === undefined || isPermissionAuthorization(value.authorization)) &&
        (value.identity === undefined || isIdentity(value.identity));
}

function isIdentity(value: unknown): boolean {
    return isObject(value) &&
        (value.type === 'user' || value.type === 'client') &&
        typeof value.id === 'string' &&
        value.id.length > 0;
}

/**
 * Runs `authenticators` in order over `request`: the first principal wins;
 * a throw is remembered (and rethrown when no later one resolves), so the
 * chain goes on; none at all is a 401. A principal `isPrincipal` refuses is
 * a server misconfiguration (InvalidAgentDefinitionError).
 */
export async function resolvePrincipal(request: Request, authenticators: readonly Authenticator[]): Promise<Principal> {
    let rejection: unknown;

    for (const authenticator of authenticators) {
        let principal: Principal | undefined;

        try {
            principal = await authenticator(request);
        } catch (error) {
            rejection ??= error;

            continue;
        }

        if (!principal) {
            continue;
        }

        // a server misconfiguration (500 and onError), never a client error nor a reason to try the next authenticator
        if (!isPrincipal(principal)) {
            throw new InvalidAgentDefinitionError('An authenticator resolved a principal without a non-empty id and kind, a bindings array of permission bindings and a well-formed authorization.');
        }

        return principal;
    }

    throw rejection ?? new UnauthorizedError({ message: 'Authentication required.' });
}

/**
 * Runs the authenticator chain once per request; the first principal wins.
 * With `serverTiming`, the one run is timed as the `auth` metric.
 */
export function authenticate(event: IAppEvent, ctx: HttpContext): Promise<Principal> {
    let pending = event.store[PRINCIPAL] as Promise<Principal> | undefined;

    if (!pending) {
        pending = ctx.serverTiming ?
            withResponseServerTiming(event, 'auth', () => resolvePrincipal(event.request, ctx.authenticators)) :
            resolvePrincipal(event.request, ctx.authenticators);
        event.store[PRINCIPAL] = pending;
    }

    return pending;
}

/**
 * The principal of a request inside `createHttpApp`: `authenticate` with the
 * event's context, memoized per request; a 401 without one.
 */
export function usePrincipal(event: IAppEvent): Promise<Principal> {
    return authenticate(event, useHttpContext(event));
}
