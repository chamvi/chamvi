/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { ITokenVerifier, TokenVerificationData } from '@authup/server-adapter-kit';
import { Permission, can, canSome } from '@chamvi/access';
import { TimeoutError } from '@chamvi/core';
import { ControllableClock } from '@chamvi/test-kit';
import { describe, expect, it } from 'vitest';
import { authup } from '@chamvi/http';
import type { AuthupOptions, Principal } from '@chamvi/http';

const REALM = 'c641912c-21e5-4cb4-84b6-169e2b2bb023';
const USER = '245e3c5d-5747-4fbd-8554-c33d34780c58';

const POLICIES = {
    default: {
        type: 'composite',
        decisionStrategy: 'unanimous',
        children: [{ type: 'identity' }, { type: 'permissionBinding' }],
    },
    triage: { type: 'attributes', query: { name: 'triage' } },
};

const definition = (name: string) => ({
    name,
    realmId: null,
    clientId: null,
    decisionStrategy: null,
    policies: ['default'],
});

const CATALOG = {
    policies: POLICIES,
    permissions: [definition(Permission.AGENT_RUN), definition(Permission.RUN_READ)],
};

const GRANTS = [
    {
        name: Permission.AGENT_RUN,
        realm_scope: 'own' as const,
        policies: ['triage'],
    },
    {
        name: Permission.RUN_READ,
        realm_scope: 'own' as const,
        policies: [],
    },
];

function verifierFor(data: TokenVerificationData): ITokenVerifier {
    return {
        verify: async (token) => {
            if (token === 'good') {
                return data;
            }

            throw new Error('invalid_token');
        },
    };
}

function tokenData(overrides: Partial<TokenVerificationData> = {}): TokenVerificationData {
    return {
        sub: USER,
        sub_kind: 'user',
        realm_id: REALM,
        realm_name: 'master',
        scope: 'global',
        permissions: GRANTS,
        ...overrides,
    } as TokenVerificationData;
}

type Setup = {
    data?: TokenVerificationData;
    catalogs?: unknown[];
    realm?: () => Promise<string>;
    clock?: ControllableClock;
    catalogMaxAgeMs?: number;
};

function setup(input: Setup = {}) {
    const catalogs = input.catalogs ?? [CATALOG];
    const errors: unknown[] = [];
    let loads = 0;

    const options: AuthupOptions = {
        verifier: verifierFor(input.data ?? tokenData()),
        catalog: async () => {
            const next = catalogs[Math.min(loads, catalogs.length - 1)];

            loads++;

            if (Error.isError(next)) {
                throw next;
            }

            return next;
        },
        realm: input.realm ?? (async () => REALM),
        ...(input.clock ? { clock: input.clock } : {}),
        ...(typeof input.catalogMaxAgeMs === 'undefined' ? {} : { catalogMaxAgeMs: input.catalogMaxAgeMs }),
        onError: (error) => {
            errors.push(error);
        },
    };

    return {
        authenticate: authup(options),
        errors,
        loads: () => loads,
    };
}

/** Whether a principal may read runs (an unrestricted grant of the fixture). */
async function granted(principal: Principal | undefined): Promise<boolean> {
    return principal ? can(principal, Permission.RUN_READ, { attributes: { agent: 'triage' } }) : false;
}

const request = (authorization?: string) => new Request('http://test', { headers: authorization ? { authorization } : {} });

describe('authup', () => {
    it('carries the snapshot of a global token, with the identity and no bindings', async () => {
        const { authenticate } = setup();
        const principal = await authenticate(request('Bearer good'));

        expect(principal).toMatchObject({
            id: USER,
            kind: 'authup',
            identity: {
                type: 'user',
                id: USER,
                realmId: REALM,
                realmName: 'master',
            },
        });
        expect(principal?.bindings).toEqual([]);
        expect(principal?.authorization?.realm).toBe(REALM);
        expect(principal?.authorization?.snapshot.grants?.map((binding) => binding.permission.name)).toEqual([
            Permission.AGENT_RUN,
            Permission.RUN_READ,
        ]);
        expect(JSON.parse(JSON.stringify(principal?.authorization))).toEqual(principal?.authorization);
        expect(principal?.claims?.sub).toBe(USER);
    });

    it('honors the policy of a restricted grant end to end', async () => {
        const principal = (await setup().authenticate(request('Bearer good')))!;
        const now = new Date('2026-11-11T10:00:00Z');

        expect(await can(principal, Permission.AGENT_RUN, { attributes: { name: 'triage', private: false }, now })).toBe(true);
        expect(await can(principal, Permission.AGENT_RUN, { attributes: { name: 'other', private: false }, now })).toBe(false);
        expect(await can(principal, Permission.RUN_READ, { attributes: { agent: 'other' }, now })).toBe(true);
    });

    it('refreshes a stale catalog once and builds against the fresh one', async () => {
        const stale = { policies: POLICIES, permissions: [definition(Permission.RUN_READ)] };
        const {
            authenticate,
            errors,
            loads,
        } = setup({ catalogs: [stale, CATALOG] });
        const principal = await authenticate(request('Bearer good'));

        expect(loads()).toBe(2);
        expect(errors).toEqual([]);
        expect(await can(principal!, Permission.AGENT_RUN, { attributes: { name: 'triage' } })).toBe(true);
    });

    describe('a grant of a definition the refreshed catalog still lacks', () => {
        const lacking = { policies: POLICIES, permissions: [definition(Permission.RUN_READ)] };

        it('is dropped alone, after one refresh, reported once', async () => {
            const {
                authenticate,
                errors,
                loads,
            } = setup({ catalogs: [lacking] });
            const principal = (await authenticate(request('Bearer good')))!;

            expect(loads()).toBe(2);
            expect(errors).toHaveLength(1);
            expect((errors[0] as Error).message).toContain(Permission.AGENT_RUN);
            expect(await granted(principal)).toBe(true);
            expect(await can(principal, Permission.AGENT_RUN, { attributes: { name: 'triage', private: false } })).toBe(false);
            expect(await canSome(principal, Permission.AGENT_RUN)).toBe(false);
            expect(principal.authorization?.snapshot.grants?.map((grant) => grant.permission.name)).toEqual([Permission.RUN_READ]);
        });

        it('neither reads the catalog again nor reports again until the catalog is replaced', async () => {
            const clock = new ControllableClock(new Date('2026-11-11T10:00:00Z'));
            const {
                authenticate,
                errors,
                loads,
            } = setup({ catalogs: [lacking, lacking, CATALOG], clock });

            await authenticate(request('Bearer good'));

            const later = await Promise.all([1, 2, 3].map(() => authenticate(request('Bearer good'))));

            expect(loads()).toBe(2);
            expect(errors).toHaveLength(1);
            expect(await Promise.all(later.map(granted))).toEqual([true, true, true]);

            clock.advance(60_000);

            const principal = (await authenticate(request('Bearer good')))!;

            expect(loads()).toBe(3);
            expect(await can(principal, Permission.AGENT_RUN, { attributes: { name: 'triage' } })).toBe(true);
        });

        it('reports once for concurrent logins, and every one keeps its other grants', async () => {
            const {
                authenticate,
                errors,
                loads,
            } = setup({ catalogs: [lacking] });
            const principals = await Promise.all([1, 2, 3, 4].map(() => authenticate(request('Bearer good'))));

            expect(await Promise.all(principals.map(granted))).toEqual([true, true, true, true]);
            expect(loads()).toBe(2);
            expect(errors).toHaveLength(1);
        });

        it('grants nothing with the widest reach and no policy, also through a definition of the same name elsewhere', async () => {
            const { authenticate } = setup({
                catalogs: [{ policies: POLICIES, permissions: [definition(Permission.AGENT_RUN), definition(Permission.RUN_READ)] }],
                data: tokenData({
                    permissions: [
                        {
                            name: Permission.AGENT_RUN,
                            realm_id: REALM,
                            realm_scope: 'any',
                        },
                        { name: '*', realm_scope: 'any' },
                        { name: Permission.RUN_READ, realm_scope: 'own' },
                    ] as never,
                }),
            });
            const principal = (await authenticate(request('Bearer good')))!;

            expect(await granted(principal)).toBe(true);

            for (const name of Object.values(Permission)) {
                expect(await can(principal, name, { attributes: { name: 'triage', private: false } }), name).toBe(name === Permission.RUN_READ);
            }

            expect(await can(principal, '*')).toBe(false);
        });

        it('drops every dead grant, reported in one error, and leaves nothing when all are dead', async () => {
            const {
                authenticate, 
                errors, 
                loads, 
            } = setup({ catalogs: [{ policies: POLICIES, permissions: [] }] });
            const principal = (await authenticate(request('Bearer good')))!;

            expect(loads()).toBe(2);
            expect(errors).toHaveLength(1);
            expect((errors[0] as Error).message).toContain(Permission.AGENT_RUN);
            expect((errors[0] as Error).message).toContain(Permission.RUN_READ);
            expect(principal.authorization?.snapshot).toEqual({ definitions: [], grants: [] });
            expect(await granted(principal)).toBe(false);
        });

        describe('next to a definition whose binding check is inverted', () => {
            const tree = (inner: Record<string, unknown>, outer: Record<string, unknown> = {}) => ({
                type: 'composite',
                decisionStrategy: 'unanimous',
                children: [{ type: 'identity' }, { type: 'permissionBinding', ...inner }],
                ...outer,
            });
            // AGENT_READ passes for who holds no grant of it; the grant below named it while the realm owned it
            const catalogOf = (inverted: unknown) => ({
                policies: { ...POLICIES, inverted },
                permissions: [...CATALOG.permissions, { ...definition(Permission.AGENT_READ), policies: ['inverted'] }],
            });
            const DEAD = {
                name: Permission.AGENT_READ,
                realm_id: REALM,
                realm_scope: 'any',
            };
            const ALIVE = { name: Permission.RUN_READ, realm_scope: 'own' };

            it.each([
                ['itself', tree({ invert: true })],
                ['by its composite', tree({}, { invert: true })],
                ['by an outer composite', {
                    type: 'composite',
                    invert: true,
                    children: [tree({})],
                }],
            ])('never drops it, which would pass the check: inverted %s', async (_label, inverted) => {
                const {
                    authenticate, 
                    errors, 
                    loads, 
                } = setup({
                    catalogs: [catalogOf(inverted)],
                    data: tokenData({ permissions: [ALIVE, DEAD] as never }),
                });
                const principal = (await authenticate(request('Bearer good')))!;

                expect(principal.authorization).toBeUndefined();
                expect(await can(principal, Permission.AGENT_READ)).toBe(false);
                expect(await canSome(principal, Permission.AGENT_READ)).toBe(false);
                expect(loads()).toBe(2);
                expect(errors).toHaveLength(1);
            });

            it('never drops it either when another login confirmed the definition missing', async () => {
                const errors: unknown[] = [];
                const logins: Record<string, TokenVerificationData> = {
                    plain: tokenData({ permissions: [ALIVE] as never }),
                    dead: tokenData({ permissions: [ALIVE, DEAD] as never }),
                    policy: tokenData({ permissions: [{ ...ALIVE, policies: ['gone'] }] as never }),
                };
                const authenticate = authup({
                    verifier: { verify: async (token) => logins[token]! },
                    catalog: async () => catalogOf(tree({ invert: true })),
                    realm: async () => REALM,
                    onError: (error) => {
                        errors.push(error);
                    },
                });

                expect((await authenticate(request('Bearer plain')))?.authorization).toBeDefined();
                expect((await authenticate(request('Bearer dead')))?.authorization).toBeUndefined();
                expect((await authenticate(request('Bearer dead')))?.authorization).toBeUndefined();
                expect(errors).toHaveLength(2);
                // a missing policy keeps its grant, so nothing reads as ungranted
                expect((await authenticate(request('Bearer policy')))?.authorization?.snapshot.grants).toHaveLength(1);
            });

            it('drops it when the inverted definition is none the login can reach', async () => {
                const { authenticate } = setup({
                    catalogs: [{
                        policies: { ...POLICIES, inverted: tree({ invert: true }) },
                        permissions: [...CATALOG.permissions, { ...definition('release_manage'), policies: ['inverted'] }],
                    }],
                    data: tokenData({ permissions: [ALIVE, { name: 'release_old', realm_scope: 'any' }] as never }),
                });
                const principal = (await authenticate(request('Bearer good')))!;

                expect(await granted(principal)).toBe(true);
                expect(await can(principal, 'release_manage')).toBe(false);
                expect(await can(principal, 'release_old')).toBe(false);
            });
        });

        it('a malformed grant next to a dead one still fails the whole authorization, reported once', async () => {
            const { authenticate, errors } = setup({
                catalogs: [lacking],
                data: tokenData({ permissions: [...GRANTS, { name: Permission.RUN_READ, realm_scope: 'children' }] as never }),
            });

            expect((await authenticate(request('Bearer good')))?.authorization).toBeUndefined();
            expect(errors).toHaveLength(1);
        });

        it('a failed refresh grants nothing', async () => {
            const failure = new Error('down');
            const { authenticate, errors } = setup({ catalogs: [lacking, failure] });

            expect((await authenticate(request('Bearer good')))?.authorization).toBeUndefined();
            expect(errors).toEqual([failure]);
        });
    });

    describe('a grant naming a policy the refreshed catalog still lacks', () => {
        const PASS = { type: 'attributes', query: { name: 'triage' } };
        const FAIL = { type: 'attributes', query: { name: 'nothing' } };
        const attributes = { name: 'triage', private: false };

        /** The decision over a grant of `policies`, by a catalog that declares `missing` as given, or lacks it. */
        async function decide(input: {
            strategy: string | null;
            invert: boolean;
            policies: string[];
            missing?: unknown;
        }) {
            const { authenticate, errors } = setup({
                catalogs: [{
                    policies: {
                        pass: PASS,
                        fail: FAIL,
                        binding: {
                            type: 'composite',
                            decisionStrategy: 'unanimous',
                            children: [{ type: 'identity' }, { type: 'permissionBinding', invert: input.invert }],
                        },
                        ...(input.missing ? { missing: input.missing } : {}),
                    },
                    permissions: [
                        {
                            ...definition(Permission.AGENT_RUN), 
                            decisionStrategy: input.strategy, 
                            policies: ['binding'], 
                        },
                        { ...definition(Permission.RUN_READ), policies: ['binding'] },
                    ],
                }],
                data: tokenData({
                    permissions: [{
                        name: Permission.AGENT_RUN,
                        realm_scope: 'own',
                        policies: input.policies,
                    }] as never,
                }),
            });
            const principal = (await authenticate(request('Bearer good')))!;

            return {
                errors: errors.length,
                can: await can(principal, Permission.AGENT_RUN, { attributes }),
                canSome: await canSome(principal, Permission.AGENT_RUN),
            };
        }

        const cases = [null, 'unanimous', 'affirmative', 'consensus'].flatMap((strategy) => [false, true]
            .flatMap((invert) => [['missing'], ['pass', 'missing'], ['missing', 'pass'], ['fail', 'missing'], ['pass', 'pass', 'missing']]
                .map((policies) => ({
                    strategy,
                    invert,
                    policies,
                }))));

        it.each(cases)('never passes where the policy could have denied: $strategy, inverted $invert, $policies', async (input) => {
            const lacking = await decide(input);
            const passing = await decide({ ...input, missing: PASS });
            const failing = await decide({ ...input, missing: FAIL });

            expect(lacking.errors).toBe(1);
            expect(passing.errors).toBe(0);
            expect(lacking.can && !(passing.can && failing.can)).toBe(false);
            expect(lacking.canSome && !(passing.canSome && failing.canSome)).toBe(false);
        });

        it('denies a grant restricted by it alone and keeps the other grants', async () => {
            const {
                authenticate, 
                errors, 
                loads, 
            } = setup({ catalogs: [{ policies: { default: POLICIES.default }, permissions: CATALOG.permissions }] });
            const principal = (await authenticate(request('Bearer good')))!;

            expect(loads()).toBe(2);
            expect(errors).toHaveLength(1);
            expect(await can(principal, Permission.AGENT_RUN, { attributes })).toBe(false);
            expect(await canSome(principal, Permission.AGENT_RUN)).toBe(false);
            expect(await granted(principal)).toBe(true);
        });
    });

    it('grants nothing and reports the error once when the catalog cannot be read', async () => {
        const failure = new Error('403 permission_read');
        const { authenticate, errors } = setup({ catalogs: [failure, CATALOG] });

        expect(await authenticate(request('Bearer good'))).toMatchObject({ id: USER, bindings: [] });
        expect(errors).toEqual([failure]);

        // the next request fetches again
        expect(await granted(await authenticate(request('Bearer good')))).toBe(true);
        expect(errors).toEqual([failure]);
    });

    it('reports a failed catalog fetch once for concurrent requests', async () => {
        const failure = new Error('down');
        const {
            authenticate,
            errors,
            loads,
        } = setup({ catalogs: [failure] });

        await Promise.all([1, 2, 3].map(() => authenticate(request('Bearer good'))));

        expect(loads()).toBe(1);
        expect(errors).toEqual([failure]);
    });

    it('reports once per load when global definitions arrive out of the client\'s reach', async () => {
        const unreachable = {
            policies: POLICIES,
            permissions: [
                { ...definition(Permission.AGENT_RUN), policies: null },
                { ...definition(Permission.RUN_READ), policies: null },
                // a foreign realm's definition out of reach is expected, not reported
                {
                    ...definition('foreign_read'),
                    realmId: '0b6b5a8e-6d0a-4f4f-9d43-9f1f5a4b7c11',
                    policies: null,
                },
                { ...definition('own_read'), realmId: REALM },
            ],
        };
        const { authenticate, errors } = setup({ catalogs: [unreachable] });

        await Promise.all([1, 2].map(() => authenticate(request('Bearer good'))));

        expect(await granted(await authenticate(request('Bearer good')))).toBe(false);
        expect(errors).toHaveLength(1);

        const { message } = errors[0] as Error;

        expect(message).toContain('ownOrNull');
        expect(message).toContain(Permission.AGENT_RUN);
        expect(message).not.toContain('foreign_read');
    });

    it('does not report a missing policy of a grant the login does not use', async () => {
        const elsewhere = '0b6b5a8e-6d0a-4f4f-9d43-9f1f5a4b7c11';
        const { authenticate, errors } = setup({
            data: tokenData({
                permissions: [...GRANTS as object[], {
                    name: 'foreign_read',
                    realm_id: elsewhere,
                    policies: ['gone'],
                }] as TokenVerificationData['permissions'],
            }),
            catalogs: [{
                ...CATALOG,
                permissions: [...CATALOG.permissions, { ...definition('foreign_read'), realmId: elsewhere }],
            }],
        });

        expect(await granted(await authenticate(request('Bearer good')))).toBe(true);
        expect(errors).toEqual([]);
    });

    it('names the custom policy types it cannot evaluate once, and again only for a new one', async () => {
        const clock = new ControllableClock(new Date('2026-11-11T10:00:00Z'));
        const withTypes = (...policyTypes: string[]) => ({ ...CATALOG, meta: { policyTypes } });
        const {
            authenticate, 
            errors, 
            loads, 
        } = setup({
            // a built-in type among them is one chamvi evaluates
            catalogs: [withTypes('attributes', 'ipRange'), withTypes('ipRange'), withTypes('ipRange', 'remote')],
            clock,
        });

        expect(await granted(await authenticate(request('Bearer good')))).toBe(true);
        expect(errors).toHaveLength(1);
        expect((errors[0] as Error).message).toContain('policy types ipRange,');

        clock.advance(60_000);
        await authenticate(request('Bearer good'));
        expect(loads()).toBe(2);
        expect(errors).toHaveLength(1);

        clock.advance(60_000);
        await authenticate(request('Bearer good'));
        expect(loads()).toBe(3);
        expect(errors).toHaveLength(2);
        expect((errors[1] as Error).message).toContain('policy types remote,');
    });

    it('treats a body that is not a catalog as a failed load, reported once and read again', async () => {
        const {
            authenticate,
            errors,
            loads,
        } = setup({ catalogs: [{ message: 'maintenance' }, CATALOG] });

        await Promise.all([1, 2].map(() => authenticate(request('Bearer good'))));

        expect(loads()).toBe(1);
        expect(errors).toHaveLength(1);

        expect(await granted(await authenticate(request('Bearer good')))).toBe(true);
        expect(loads()).toBe(2);
        expect(errors).toHaveLength(1);
    });

    it('reads the catalog again once it is older than catalogMaxAgeMs', async () => {
        const clock = new ControllableClock(new Date('2026-11-11T10:00:00Z'));
        const tightened = {
            policies: { ...POLICIES, triage: { type: 'attributes', query: { name: 'nothing' } } },
            permissions: CATALOG.permissions,
        };
        const { authenticate, loads } = setup({
            catalogs: [CATALOG, tightened],
            clock,
            catalogMaxAgeMs: 30_000,
        });
        const now = new Date(clock.now());
        const attributes = { name: 'triage', private: false };

        expect(await can((await authenticate(request('Bearer good')))!, Permission.AGENT_RUN, { attributes, now })).toBe(true);

        clock.advance(29_999);
        expect(await can((await authenticate(request('Bearer good')))!, Permission.AGENT_RUN, { attributes, now })).toBe(true);
        expect(loads()).toBe(1);

        clock.advance(1);
        expect(await can((await authenticate(request('Bearer good')))!, Permission.AGENT_RUN, { attributes, now })).toBe(false);
        expect(loads()).toBe(2);
    });

    it('builds against the updated content when the loader returns the same object again', async () => {
        const clock = new ControllableClock(new Date('2026-11-11T10:00:00Z'));
        const shared = {
            policies: { ...POLICIES } as Record<string, unknown>,
            permissions: CATALOG.permissions,
        };
        const { authenticate, loads } = setup({
            catalogs: [shared],
            clock,
            catalogMaxAgeMs: 30_000,
        });
        const now = new Date(clock.now());
        const attributes = { name: 'triage', private: false };

        expect(await can((await authenticate(request('Bearer good')))!, Permission.AGENT_RUN, { attributes, now })).toBe(true);

        shared.policies.triage = { type: 'attributes', query: { name: 'nothing' } };
        clock.advance(30_000);

        expect(await can((await authenticate(request('Bearer good')))!, Permission.AGENT_RUN, { attributes, now })).toBe(false);
        expect(loads()).toBe(2);
    });

    it('reads the catalog again after a minute by default', async () => {
        const clock = new ControllableClock(new Date('2026-11-11T10:00:00Z'));
        const { authenticate, loads } = setup({ clock });

        await authenticate(request('Bearer good'));
        clock.advance(59_999);
        await authenticate(request('Bearer good'));
        expect(loads()).toBe(1);

        clock.advance(1);
        await authenticate(request('Bearer good'));
        expect(loads()).toBe(2);
    });

    it.each([[0], [-1], [NaN], [Infinity]])('rejects catalogMaxAgeMs %s', (catalogMaxAgeMs) => {
        expect(() => setup({ catalogMaxAgeMs })).toThrow('authup: catalogMaxAgeMs must be a positive finite number.');
    });

    it('grants nothing and reports when the realm cannot be resolved', async () => {
        const failure = new Error('no realm');
        const { authenticate, errors } = setup({
            realm: async () => {
                throw failure;
            },
        });

        const principal = await authenticate(request('Bearer good'));

        expect(principal).toMatchObject({ bindings: [] });
        expect(principal?.authorization).toBeUndefined();
        expect(errors).toEqual([failure]);
    });

    it('reports a failed realm lookup once for the logins that shared it', async () => {
        let calls = 0;
        const { authenticate, errors } = setup({
            realm: async () => {
                calls++;
                await Promise.resolve();

                throw new Error(`no realm ${calls}`);
            },
        });

        const principals = await Promise.all([1, 2, 3].map(() => authenticate(request('Bearer good'))));

        expect(principals.every((principal) => principal?.authorization === undefined)).toBe(true);
        expect(errors).toEqual([new Error('no realm 1')]);

        // a later login looks up again and its failure is its own
        await authenticate(request('Bearer good'));

        expect(errors).toEqual([new Error('no realm 1'), new Error('no realm 2')]);
    });

    it('shares one catalog load between concurrent requests and later ones', async () => {
        const { authenticate, loads } = setup();

        await Promise.all([1, 2, 3].map(() => authenticate(request('Bearer good'))));
        await authenticate(request('Bearer good'));

        expect(loads()).toBe(1);
    });

    it.each([['openid email'], [undefined], ['globally']])('keeps the identity but grants nothing for scope %j', async (scope) => {
        const data = tokenData();

        if (scope === undefined) {
            delete data.scope;
        } else {
            data.scope = scope;
        }

        const { authenticate, loads } = setup({ data });

        expect(await authenticate(request('Bearer good'))).toMatchObject({
            id: USER,
            identity: { id: USER },
            bindings: [],
        });
        expect(loads()).toBe(0);
    });

    it('grants nothing to a subject of an unknown kind', async () => {
        const { authenticate, loads } = setup({ data: tokenData({ sub_kind: 'robot' as never }) });
        const principal = await authenticate(request('Bearer good'));

        expect(principal).toMatchObject({ id: USER, bindings: [] });
        expect(principal?.identity).toBeUndefined();
        expect(loads()).toBe(0);
    });

    it('reads a client identity', async () => {
        const client = 'c641912c-21e5-4cb4-84b6-169e2b2bb025';
        const { authenticate } = setup({
            data: tokenData({
                sub: client,
                sub_kind: 'client',
                client_id: client,
            }),
        });

        expect((await authenticate(request('Bearer good')))?.identity).toEqual({
            type: 'client',
            id: client,
            realmId: REALM,
            realmName: 'master',
            clientId: client,
        });
    });

    it('resolves undefined without a header', async () => {
        expect(await setup().authenticate(request())).toBeUndefined();
    });

    it('rejects a token the verifier rejects with 401', async () => {
        await expect(setup().authenticate(request('Bearer bad'))).rejects.toMatchObject({
            code: 'unauthorized',
            message: 'The access token is invalid.',
        });
    });

    it.each([[undefined], ['']])('rejects a verified token with sub %j with 401', async (sub) => {
        const data = tokenData();

        if (sub === undefined) {
            delete data.sub;
        } else {
            data.sub = sub;
        }

        await expect(setup({ data }).authenticate(request('Bearer good'))).rejects.toMatchObject({
            code: 'unauthorized',
            message: 'The access token names no subject.',
        });
    });

    it('answers 503 for a verification that timed out and 401 for any other failure', async () => {
        const timedOut: AuthupOptions = {
            verifier: {
                verify: async () => {
                    throw new TimeoutError(10, 'authup: the token verification did not answer within 10ms.');
                },
            },
            catalog: async () => CATALOG,
            realm: async () => REALM,
        };

        await expect(authup(timedOut)(request('Bearer good'))).rejects.toMatchObject({
            code: 'service_unavailable',
            message: 'The access token could not be verified in time.',
        });
        await expect(setup().authenticate(request('Bearer bad'))).rejects.toMatchObject({ code: 'unauthorized' });
    });

    it.each([['upstream_error'], ['upstream_timeout']])('answers 503 when the verifier reports authup unreachable (%s)', async (code) => {
        const unreachable: AuthupOptions = {
            verifier: {
                verify: async () => {
                    throw Object.assign(new Error('authup is unreachable.'), { code });
                },
            },
            catalog: async () => CATALOG,
            realm: async () => REALM,
        };

        await expect(authup(unreachable)(request('Bearer good'))).rejects.toMatchObject({
            code: 'service_unavailable',
            message: 'The access token could not be verified: authup is unreachable.',
        });
    });

    it('rejects a malformed header with 401', async () => {
        await expect(setup().authenticate(request('Bearer'))).rejects.toMatchObject({ code: 'unauthorized' });
    });
    describe('the snapshot', () => {
        const OTHER_REALM = 'c641912c-21e5-4cb4-84b6-169e2b2bb024';
        const CLIENT = 'c641912c-21e5-4cb4-84b6-169e2b2bb025';
        const extended = (...definitions: Record<string, unknown>[]) => ({
            policies: {
                ...POLICIES,
                users: { type: 'identity', types: ['user'] },
                invertedBinding: {
                    type: 'composite',
                    decisionStrategy: 'unanimous',
                    children: [{ type: 'identity' }, { type: 'permissionBinding', invert: true }],
                },
            },
            permissions: [...CATALOG.permissions, ...definitions],
        });
        const principalFor = async (catalog: unknown, grants: unknown[], data: Partial<TokenVerificationData> = {}) => {
            const { authenticate, errors } = setup({ catalogs: [catalog], data: tokenData({ permissions: grants as never, ...data }) });

            return { principal: (await authenticate(request('Bearer good')))!, errors };
        };

        it('denies an own grant for an identity of another realm and passes an any grant', async () => {
            const foreign = { realm_id: OTHER_REALM, realm_name: 'other' };
            const own = await principalFor(CATALOG, [{ name: Permission.RUN_READ, realm_scope: 'own' }], foreign);
            const any = await principalFor(CATALOG, [{ name: Permission.RUN_READ, realm_scope: 'any' }], foreign);

            expect(await granted(own.principal)).toBe(false);
            expect(await granted(any.principal)).toBe(true);
        });

        it('denies reach none, passes ownOrNull and reads a missing reach as own', async () => {
            const none = await principalFor(CATALOG, [{ name: Permission.RUN_READ, realm_scope: 'none' }]);
            const ownOrNull = await principalFor(CATALOG, [{ name: Permission.RUN_READ, realm_scope: 'ownOrNull' }]);
            const missing = await principalFor(CATALOG, [{ name: Permission.RUN_READ }]);
            const missingForeign = await principalFor(CATALOG, [{ name: Permission.RUN_READ }], { realm_id: OTHER_REALM });

            expect(await granted(none.principal)).toBe(false);
            expect(await granted(ownOrNull.principal)).toBe(true);
            expect(await granted(missing.principal)).toBe(true);
            expect(await granted(missingForeign.principal)).toBe(false);
        });

        it('keeps an app-defined name with a grant, and it passes with its junction policy', async () => {
            const { principal } = await principalFor(
                extended(definition('release_manage')),
                [...GRANTS, {
                    name: 'release_manage',
                    realm_scope: 'own',
                    policies: ['triage'],
                }],
            );

            expect(principal.authorization?.snapshot.definitions.map((entry) => entry.permission.name)).toContain('release_manage');
            expect(await can(principal, 'release_manage', { attributes: { name: 'triage' } })).toBe(true);
            expect(await can(principal, 'release_manage', { attributes: { name: 'other' } })).toBe(false);
        });

        it('keeps every chamvi definition but no other definition without a grant', async () => {
            const { principal } = await principalFor(
                extended(definition(Permission.AGENT_READ), definition('user_read')),
                GRANTS,
            );
            const names = principal.authorization?.snapshot.definitions.map((entry) => entry.permission.name);

            expect(names).toEqual([Permission.AGENT_RUN, Permission.RUN_READ, Permission.AGENT_READ]);
            expect(await can(principal, Permission.AGENT_READ)).toBe(false);
            expect(await can(principal, 'user_read')).toBe(false);
        });

        it('denies a grant of a definition owned by another realm or by a client', async () => {
            const { principal } = await principalFor(
                extended(
                    { ...definition('release_manage'), realmId: OTHER_REALM },
                    { ...definition('release_read'), clientId: CLIENT },
                ),
                [
                    {
                        name: 'release_manage',
                        realm_id: OTHER_REALM,
                        realm_scope: 'any',
                    },
                    {
                        name: 'release_read',
                        client_id: CLIENT,
                        realm_scope: 'any',
                    },
                ],
            );

            expect(await can(principal, 'release_manage')).toBe(false);
            expect(await can(principal, 'release_read')).toBe(false);
        });

        it('passes a grant of a definition owned by chamvi\'s realm through the bare name', async () => {
            const { principal } = await principalFor(
                extended({ ...definition('release_manage'), realmId: REALM }),
                [{
                    name: 'release_manage',
                    realm_id: REALM,
                    realm_scope: 'own',
                }],
            );

            expect(await can(principal, 'release_manage')).toBe(true);
        });

        it('denies the grant of a definition whose policies the catalog withholds and keeps the others', async () => {
            const { principal } = await principalFor(
                extended({ ...definition(Permission.AGENT_READ), policies: null }),
                [{ name: Permission.AGENT_READ, realm_scope: 'own' }, { name: Permission.RUN_READ, realm_scope: 'own' }],
            );

            expect(await can(principal, Permission.AGENT_READ)).toBe(false);
            expect(await granted(principal)).toBe(true);
        });

        it('decides a definition with an inverted binding check as upstream does: the holder of a grant is denied', async () => {
            const { principal } = await principalFor(
                extended({ ...definition('release_manage'), policies: ['invertedBinding'] }),
                [{ name: 'release_manage', realm_scope: 'own' }],
            );

            expect(await can(principal, 'release_manage')).toBe(false);
        });

        it('passes a chamvi definition whose inverted binding check no grant satisfies, as the authup server does', async () => {
            const { principal } = await principalFor(
                extended({ ...definition(Permission.AGENT_READ), policies: ['invertedBinding'] }),
                GRANTS,
            );

            // grants more than before: the former flattening dropped the definition
            expect(await can(principal, Permission.AGENT_READ)).toBe(true);
        });

        it('fails the login\'s authorization on a malformed grant, reported once', async () => {
            const { principal, errors } = await principalFor(CATALOG, [{ name: '' }, { name: Permission.RUN_READ, realm_scope: 'own' }]);

            expect(principal.authorization).toBeUndefined();
            expect(await granted(principal)).toBe(false);
            expect(errors).toHaveLength(1);
        });

        it.each([
            ['an unknown realm_scope', { realm_scope: 'children' }],
            ['policies that are no array', { realm_scope: 'any', policies: 'p1' }],
        ])('never drops a malformed grant (%s) of a definition whose binding check is inverted', async (_label, shape) => {
            const { principal, errors } = await principalFor(
                extended({ ...definition('release_manage'), policies: ['invertedBinding'] }),
                [{ name: 'release_manage', ...shape }],
            );

            expect(principal.authorization).toBeUndefined();
            expect(await can(principal, 'release_manage', { attributes: { name: 'x' } })).toBe(false);
            expect(await canSome(principal, 'release_manage')).toBe(false);
            expect(errors).toHaveLength(1);
        });

        it('never gives own reach to an identity of another realm whose realm name is the app realm id', async () => {
            const { principal } = await principalFor(
                CATALOG,
                [{ name: Permission.RUN_READ, realm_scope: 'own' }],
                { realm_id: OTHER_REALM, realm_name: REALM },
            );

            expect(await granted(principal)).toBe(false);
        });

        it('keeps only global and app-realm definitions, and drops the grants of the others', async () => {
            const owned = (owner: Record<string, unknown>) => ({ ...definition(Permission.RUN_READ), ...owner });
            const { principal } = await principalFor(
                extended(
                    owned({ realmId: OTHER_REALM }),
                    owned({ clientId: CLIENT }),
                    owned({ realmId: REALM }),
                    { ...definition('release_read'), clientId: CLIENT },
                ),
                [
                    {
                        name: Permission.RUN_READ,
                        realm_id: OTHER_REALM,
                        realm_scope: 'any',
                    },
                    {
                        name: Permission.RUN_READ,
                        client_id: CLIENT,
                        realm_scope: 'any',
                    },
                    {
                        name: 'release_read',
                        client_id: CLIENT,
                        realm_scope: 'any',
                    },
                ],
            );
            const owners = (list: { permission: { realmId?: string | null; clientId?: string | null } }[] = []) => list
                .map((entry) => [entry.permission.realmId ?? null, entry.permission.clientId ?? null]);

            expect(owners(principal.authorization?.snapshot.definitions).every(([realmId, clientId]) => clientId === null &&
                (realmId === null || realmId === REALM))).toBe(true);
            expect(principal.authorization?.snapshot.grants).toEqual([]);
            expect(await granted(principal)).toBe(false);
        });

        it('shares no objects with the catalog', async () => {
            const { principal } = await principalFor(CATALOG, GRANTS);

            (principal.authorization!.snapshot.grants![0]!.policies![0] as { query: { name: string } }).query.name = 'other';

            expect(POLICIES.triage).toEqual({ type: 'attributes', query: { name: 'triage' } });
        });
    });
});
