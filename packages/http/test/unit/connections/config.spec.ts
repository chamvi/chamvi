/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { randomBytes } from 'node:crypto';
import {
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { Permission } from '@chamvi/access';
import {
    InvalidAgentDefinitionError,
    createConnectionConfigStore,
    createKeyring,
} from '@chamvi/core';
import type { ConnectionTypeDefinition } from '@chamvi/core';
import { ControllableClock, createTestEngine } from '@chamvi/test-kit';
import {
    ADMIN_TOKEN,
    call,
    createTestApp,
    restricted,
    tokenFor,
} from '../../utils/app.ts';
import {
    PASSWORD,
    connectionWorld,
    declareMail,
    mailDefinition,
    putAsForm,
    readJson,
    withConnectionConfigs,
} from '../../utils/connections.ts';

const CREATE = Permission.CONNECTION_CREATE;

describe('connection configuration', () => {
    it('carries multiline in GET /connection-types', async () => {
        const base = mailDefinition();
        const definition = { ...base, fields: base.fields.map((field) => (field.key === 'password' ? { ...field, multiline: true } : field)) };
        const { app } = connectionWorld({ definition });
        const [type] = (await readJson(await call(app, 'GET', '/connection-types', { token: tokenFor() }))).data;

        expect(type.fields[2]).toMatchObject({ key: 'password', multiline: true });
        expect(type.fields[0]).not.toHaveProperty('multiline');
    });

    it('carries the condition of a field in GET /connection-types', async () => {
        const base = mailDefinition();
        const requiredWhen = { field: 'host', in: ['a'] };
        const definition = { ...base, fields: base.fields.map((field) => (field.key === 'password' ? { ...field, requiredWhen } : field)) };
        const { app } = connectionWorld({ definition });
        const [type] = (await readJson(await call(app, 'GET', '/connection-types', { token: tokenFor() }))).data;

        expect(type.fields[2]).toMatchObject({ key: 'password', requiredWhen });
        expect(type.fields[0]).not.toHaveProperty('requiredWhen');
    });

    describe('listing', () => {
        it('lists a declared connection with no handle', async () => {
            const { app } = connectionWorld({ declared: (definition) => [declareMail(definition, 'mail-work', {}, { account: 'work' })] });

            const response = await call(app, 'GET', '/connections', { token: tokenFor(restricted(Permission.CONNECTION_READ, { name: 'mail-work' })) });

            expect(response.status).toBe(200);
            expect((await readJson(response)).data).toEqual([{
                name: 'mail-work',
                type: 'mail',
                status: 'disconnected',
                live: false,
                account: 'work',
                state: 'not_configured',
                editable: true,
                deletable: false,
            }]);
        });

        it('hides a declared connection from a principal without read', async () => {
            const { app } = connectionWorld({ declared: (definition) => [declareMail(definition, 'mail-work')] });

            const response = await call(app, 'GET', '/connections', { token: tokenFor(restricted(Permission.CONNECTION_READ, { name: 'other' })) });

            expect((await readJson(response)).data).toEqual([]);
        });

        it('lists an account created after the start', async () => {
            const { app, real } = connectionWorld();

            await real.create('mail-new', 'mail', { settings: { host: 'h' } });

            const response = await call(app, 'GET', '/connections', { token: ADMIN_TOKEN });

            expect((await readJson(response)).data).toEqual([expect.objectContaining({
                name: 'mail-new',
                type: 'mail',
                account: 'new',
                status: 'disconnected',
                live: false,
                state: 'incomplete',
                missing: ['Password'],
                editable: true,
                deletable: true,
            })]);
        });

        it('lists the types without their functions', async () => {
            const { app } = connectionWorld();

            const response = await call(app, 'GET', '/connection-types', { token: tokenFor() });
            const [type] = (await readJson(response)).data;

            expect(response.status).toBe(200);
            expect(type).toMatchObject({
                type: 'mail',
                label: 'Mail',
                multiple: true,
                creatable: true,
                testable: false,
            });
            expect(type.fields[2]).toEqual({
                key: 'password',
                label: 'Password',
                kind: 'secret',
                required: true,
            });
        });

        it('lists types read-only on a store without connections', async () => {
            const { app } = connectionWorld({ noConfigs: true });

            const [type] = (await readJson(await call(app, 'GET', '/connection-types', { token: tokenFor() }))).data;

            expect(type.creatable).toBe(false);
        });

        it('refuses connection types on an engine without a connection configuration service', () => {
            const engine = createTestEngine({ agents: [] });
            const connectionTypes = () => [];

            expect(engine.connectionConfigService).toBeUndefined();
            expect(() => createTestApp({ engine, connectionTypes })).toThrow(InvalidAgentDefinitionError);
            expect(() => createTestApp({ engine, connectionTypes })).toThrow('connectionTypes needs an engine with a connection configuration service');
            expect(() => createTestApp({ engine: withConnectionConfigs(engine, connectionTypes), connectionTypes })).not.toThrow();
            expect(() => createTestApp({ engine })).not.toThrow();
        });

        it('an engine without the service has no type and no configurable connection', async () => {
            const { app } = createTestApp();

            expect(await readJson(await call(app, 'GET', '/connection-types', { token: ADMIN_TOKEN }))).toEqual({ data: [] });
            expect(await readJson(await call(app, 'GET', '/connections', { token: ADMIN_TOKEN }))).toEqual({ data: [] });
            expect((await call(app, 'GET', '/connections/mail-work', { token: ADMIN_TOKEN })).status).toBe(404);
            expect((await call(app, 'GET', '/connections/mail-work/config', { token: ADMIN_TOKEN })).status).toBe(404);
            expect((await call(app, 'GET', '/connections/mail-work/config')).status).toBe(401);
            // the check runs first, as with the service
            expect((await call(app, 'GET', '/connections/mail-work/config', { token: tokenFor() })).status).toBe(403);
            expect((await call(app, 'DELETE', '/connections/mail-work', { token: tokenFor(Permission.CONNECTION_READ) })).status).toBe(403);
            expect((await call(app, 'POST', '/connection-types/mail/connections', { token: tokenFor(), body: { account: 'work' } })).status).toBe(403);
        });

        it('needs a principal for the types and the pages', async () => {
            const { app } = connectionWorld();

            expect((await call(app, 'GET', '/connection-types')).status).toBe(401);
            expect((await call(app, 'GET', '/ui-pages')).status).toBe(401);
        });
    });

    describe('the config view', () => {
        it('answers 404 for an unknown connection and 403 without read', async () => {
            const { app } = connectionWorld({ declared: (definition) => [declareMail(definition, 'mail-work')] });
            const reader = tokenFor(Permission.RUN_READ);

            expect((await call(app, 'GET', '/connections/nope/config', { token: ADMIN_TOKEN })).status).toBe(404);
            expect((await call(app, 'GET', '/connections/mail-work/config', { token: reader })).status).toBe(403);
            // the same answer whether or not it exists: a name is not probed
            expect((await call(app, 'GET', '/connections/nope/config', { token: reader })).status).toBe(403);
            expect((await call(app, 'GET', '/connections/NOT_VALID/config', { token: reader })).status).toBe(403);
        });

        it('answers 403 before any lookup on the write routes', async () => {
            const { app } = connectionWorld();
            const reader = tokenFor(restricted(Permission.CONNECTION_READ, { name: 'nope' }));

            expect((await putAsForm(app, '/connections/nope/config', { token: reader, body: {} })).status).toBe(403);
            expect((await call(app, 'DELETE', '/connections/nope', { token: reader })).status).toBe(403);
            expect((await call(app, 'POST', '/connections/nope/test', { token: reader })).status).toBe(403);
            expect((await putAsForm(app, '/connections/nope/config', { token: tokenFor(restricted(Permission.CONNECTION_WRITE, { name: 'nope' })), body: {} })).status).toBe(404);
        });
    });

    describe('saving', () => {
        function saveBody(overrides: Record<string, unknown> = {}) {
            return {
                settings: { host: 'imap.example', port: 993 },
                secrets: { set: { password: PASSWORD } },
                ...overrides,
            };
        }

        it('never returns a secret, on success and on a failed save', async () => {
            const { app, errors } = connectionWorld({ declared: (definition) => [declareMail(definition, 'mail-work')] });

            const saved = await putAsForm(app, '/connections/mail-work/config', { token: ADMIN_TOKEN, body: saveBody() });
            const savedBody = await saved.text();

            expect(saved.status).toBe(200);
            expect(savedBody).not.toContain(PASSWORD);

            const failures = await Promise.all([
                // a secret in the wrong place, of the wrong type and under an unknown field
                putAsForm(app, '/connections/mail-work/config', { token: ADMIN_TOKEN, body: saveBody({ settings: { host: 'h', password: PASSWORD } }) }),
                putAsForm(app, '/connections/mail-work/config', { token: ADMIN_TOKEN, body: saveBody({ secrets: { set: { password: [PASSWORD] } } }) }),
                putAsForm(app, '/connections/mail-work/config', { token: ADMIN_TOKEN, body: saveBody({ secrets: { set: { host: PASSWORD } } }) }),
                putAsForm(app, '/connections/mail-work/config', { token: ADMIN_TOKEN, body: saveBody({ secrets: PASSWORD }) }),
                putAsForm(app, '/connections/mail-work/config', { token: ADMIN_TOKEN, body: saveBody({ settings: { host: `${PASSWORD}\0` } }) }),
            ]);

            for (const failure of failures) {
                expect(failure.status).toBe(400);
                expect(await failure.text()).not.toContain(PASSWORD);
            }

            expect(JSON.stringify(errors.map(String))).not.toContain(PASSWORD);
        });

        it('keeps the secret out of a failed store write and onError', async () => {
            const { app, errors } = connectionWorld({
                declared: (definition) => [declareMail(definition, 'mail-work')],
                configs: (real) => ({
                    ...real,
                    create: async () => {
                        throw new Error('store down');
                    },
                }),
            });

            const response = await putAsForm(app, '/connections/mail-work/config', { token: ADMIN_TOKEN, body: saveBody() });

            expect(response.status).toBe(500);
            expect(await response.text()).not.toContain(PASSWORD);
            expect(JSON.stringify(errors.map(String))).not.toContain(PASSWORD);
            expect(errors).toHaveLength(1);
        });

        it('refuses a non-JSON or malformed media type on a save', async () => {
            const { app } = connectionWorld({ declared: (definition) => [declareMail(definition, 'mail-work')] });
            const text = await call(app, 'PUT', '/connections/mail-work/config', {
                token: ADMIN_TOKEN,
                body: saveBody(),
                headers: { 'content-type': 'text/plain' },
            });
            const malformed = await call(app, 'PUT', '/connections/mail-work/config', {
                token: ADMIN_TOKEN,
                body: saveBody(),
                headers: { 'content-type': 'application/json garbage' },
            });

            expect(text.status).toBe(415);
            expect(await readJson(text)).toMatchObject({ code: 'unsupported_media_type' });
            expect(malformed.status).toBe(400);
            expect(await readJson(malformed)).toMatchObject({ code: 'bad_request', message: 'The Content-Type header is malformed.' });
        });

        it('refuses a value of the wrong kind without echoing it', async () => {
            const { app } = connectionWorld({ declared: (definition) => [declareMail(definition, 'mail-work')] });

            const response = await putAsForm(app, '/connections/mail-work/config', {
                token: ADMIN_TOKEN,
                body: saveBody({ settings: { host: 'h', port: 'not-a-port-value' } }),
            });

            expect(response.status).toBe(400);
            expect(await response.text()).not.toContain('not-a-port-value');
        });

        it('a save with a stale revision is 409 connection_changed and stores nothing', async () => {
            const { app, real } = connectionWorld({ declared: (definition) => [declareMail(definition, 'mail-work')] });

            await real.create('mail-work', 'mail', { settings: { host: 'h' }, secrets: { set: { password: PASSWORD } } });

            // two tabs read the same view; the first saves
            const tab = await readJson(await call(app, 'GET', '/connections/mail-work/config', { token: ADMIN_TOKEN }));
            const version = { revision: tab.revision, generation: tab.generation };

            expect((await putAsForm(app, '/connections/mail-work/config', {
                token: ADMIN_TOKEN,
                body: { settings: { host: 'first' }, ...version },
            })).status).toBe(200);

            const stale = await putAsForm(app, '/connections/mail-work/config', {
                token: ADMIN_TOKEN,
                body: { settings: { host: 'second' }, ...version },
            });

            expect(stale.status).toBe(409);
            expect((await readJson(stale)).code).toBe('connection_changed');
            expect(await real.describe('mail-work')).toMatchObject({ settings: { host: 'first' }, revision: 2 });
        });
    });

    describe('secrets that no longer open', () => {
        const RESET = '/connections/mail-work/config/reset';

        /** `mail-work` stored with two secrets under a key the keyring dropped since. */
        async function unreadableWorld() {
            const base = mailDefinition();
            let keyring = createKeyring([{ id: 'k1', key: randomBytes(32) }]);
            const world = connectionWorld({
                definition: {
                    ...base,
                    fields: [...base.fields, {
                        key: 'token',
                        label: 'Token',
                        kind: 'secret',
                    }],
                },
                keyring: () => keyring,
            });

            await world.real.create('mail-work', 'mail', { settings: { host: 'h' }, secrets: { set: { password: 'old-password', token: 'old-token' } } });
            keyring = createKeyring([{ id: 'k2', key: randomBytes(32) }]);

            const { revision, generation } = (await world.real.describe('mail-work'))!;

            return { ...world, state: { revision, generation } };
        }

        it('POST /connections/:name/config/reset answers 200 with the view and private, no-store', async () => {
            const {
                app, 
                real, 
                state, 
            } = await unreadableWorld();
            const response = await call(app, 'POST', RESET, {
                token: tokenFor(restricted(Permission.CONNECTION_WRITE, { name: 'mail-work', type: 'mail' })),
                body: state,
            });

            expect(response.status).toBe(200);
            expect(response.headers.get('cache-control')).toBe('private, no-store');
            expect(await readJson(response)).toMatchObject({
                type: 'mail',
                state: 'incomplete',
                missing: ['Password'],
                settings: { host: 'h' },
                revision: 2,
                generation: state.generation,
            });
            expect(await real.describe('mail-work')).toMatchObject({ secretsSet: [], revision: 2 });
        });

        it('answers 403 before 404, 409 connection_changed for a stale revision and 409 connection_held while a session holds the lease', async () => {
            const {
                app,
                lockService,
                real,
                state,
            } = await unreadableWorld();
            const reader = tokenFor(Permission.CONNECTION_READ);
            const refusalOf = async (path: string, token: string | undefined, body: unknown) => {
                const response = await call(app, 'POST', path, { ...(token && { token }), body });

                expect(response.headers.get('cache-control')).toBe(response.status === 401 ? null : 'private, no-store');

                return [response.status, (await readJson(response)).code];
            };

            expect((await refusalOf(RESET, undefined, state))[0]).toBe(401);
            expect(await refusalOf(RESET, reader, state)).toEqual([403, 'forbidden']);
            expect(await refusalOf('/connections/nope/config/reset', reader, state)).toEqual([403, 'forbidden']);
            expect(await refusalOf('/connections/nope/config/reset', ADMIN_TOKEN, state)).toEqual([404, 'not_found']);
            expect(await refusalOf(RESET, ADMIN_TOKEN, { ...state, revision: 0 })).toEqual([409, 'connection_changed']);

            await lockService.acquire('connection:mail-work', 'session', 60_000);
            expect(await refusalOf(RESET, ADMIN_TOKEN, state)).toEqual([409, 'connection_held']);
            expect(await real.describe('mail-work')).toMatchObject({ secretsSet: ['password', 'token'], revision: 1 });
        });

        it.each([
            ['reset', 'POST', RESET, {}],
            ['repairing save', 'PUT', '/connections/mail-work/config', { secrets: { set: { password: PASSWORD, token: 'new-token' } } }],
        ])('a %s whose lease is lost answers 409 with a fixed sentence and changes nothing', async (_label, method, path, body) => {
            const {
                app,
                clock,
                connections,
                errors,
                lockService,
                real,
                state,
            } = await unreadableWorld();
            const replace = connections.replace.bind(connections);

            // stalled past the lease, which the next holder takes
            vi.spyOn(connections, 'replace').mockImplementationOnce(async (...args) => {
                clock.advance(60_000);
                expect(await lockService.acquire('connection:mail-work', 'next', 60_000)).toBeTypeOf('number');

                return replace(...args);
            });

            const response = await call(app, method, path, { token: ADMIN_TOKEN, body: { ...body, ...state } });

            expect(response.status).toBe(409);
            expect(await readJson(response)).toMatchObject({
                code: 'conflict',
                message: 'The change of the connection "mail-work" took too long and was not made: try again.',
            });
            expect(errors).toEqual([]);
            expect(await real.describe('mail-work')).toMatchObject({ secretsSet: ['password', 'token'], ...state });
        });

        it('a delete whose lease is lost answers 409 and deletes nothing', async () => {
            const {
                app, 
                clock, 
                connections, 
            } = await unreadableWorld();
            const remove = connections.delete.bind(connections);

            vi.spyOn(connections, 'delete').mockImplementationOnce(async (...args) => {
                clock.advance(60_000);

                return remove(...args);
            });

            const response = await call(app, 'DELETE', '/connections/mail-work', { token: ADMIN_TOKEN });

            expect(response.status).toBe(409);
            expect((await readJson(response)).message).toBe('The change of the connection "mail-work" took too long and was not made: try again.');
            expect(await connections.findOne('mail-work')).toBeDefined();
        });

        it('a PUT that sets only one of two unreadable secrets answers 409 naming the other field label', async () => {
            const {
                app, 
                errors, 
                real, 
            } = await unreadableWorld();
            const save = (set: Record<string, string>) => putAsForm(app, '/connections/mail-work/config', { token: ADMIN_TOKEN, body: { secrets: { set } } });
            const refused = await save({ password: PASSWORD });
            const text = await refused.text();

            expect(refused.status).toBe(409);
            expect(JSON.parse(text)).toMatchObject({
                code: 'conflict',
                message: 'The stored secrets of the connection "mail-work" cannot be read: set Token too, or reset the connection.',
            });
            expect(text).not.toContain(PASSWORD);
            expect(JSON.stringify(errors.map(String))).not.toContain(PASSWORD);

            const saved = await save({ password: PASSWORD, token: 'new-token' });

            expect(saved.status).toBe(200);
            expect(await saved.text()).not.toContain(PASSWORD);
            expect((await real.read('mail-work'))!.values).toEqual({
                host: 'h', 
                password: PASSWORD, 
                token: 'new-token', 
            });
        });

        it('the view of a failed connection says whether a reset would be taken', async () => {
            const definition = mailDefinition();
            const entry = declareMail(definition, 'mail-work', {}, { loadedRevision: 1 });
            let keyring: ReturnType<typeof createKeyring> | undefined = createKeyring([{ id: 'k1', key: randomBytes(32) }]);
            const { app, real } = connectionWorld({
                definition,
                declared: () => [entry],
                keyring: () => {
                    if (!keyring) {
                        throw new InvalidAgentDefinitionError('ENCRYPTION_KEYS is not set.');
                    }

                    return keyring;
                },
            });
            const viewOf = async () => readJson(await call(app, 'GET', '/connections/mail-work/config', { token: ADMIN_TOKEN }));

            await real.create('mail-work', 'mail', { settings: { host: 'h' }, secrets: { set: { password: PASSWORD } } });
            entry.resolved = { ...entry.resolved, state: 'failed' };
            keyring = createKeyring([{ id: 'k2', key: randomBytes(32) }]);
            expect(await viewOf()).toMatchObject({ state: 'failed', resettable: true });

            keyring = undefined;
            expect(await viewOf()).not.toHaveProperty('resettable');
        });

        it('refuses a body that is no JSON', async () => {
            const { app, state } = await unreadableWorld();
            const response = await call(app, 'POST', RESET, {
                token: ADMIN_TOKEN,
                body: state,
                headers: { 'content-type': 'text/plain' },
            });

            expect(response.status).toBe(415);
        });
    });

    describe('creating', () => {
        const body = {
            account: 'work',
            settings: { host: 'imap.example' },
            secrets: { password: PASSWORD },
        };

        function create(app: ReturnType<typeof connectionWorld>['app'], token: string, payload: unknown = body) {
            return call(app, 'POST', '/connection-types/mail/connections', { token, body: payload });
        }

        it('chamvi_connection_create can', async () => {
            const {
                app,
                connections,
                real,
            } = connectionWorld();

            const response = await create(app, tokenFor(CREATE));
            const text = await response.text();

            expect(response.status).toBe(201);
            expect(text).not.toContain(PASSWORD);
            expect(JSON.parse(text)).toMatchObject({
                type: 'mail',
                name: 'mail-work',
                state: 'configured',
                restartRequired: true,
                deletable: true,
            });
            expect(await connections.findOne('mail-work')).toMatchObject({ type: 'mail' });
            expect((await real.read('mail-work'))?.values).toEqual({ host: 'imap.example', password: PASSWORD });
        });

        it('never echoes a refused account', async () => {
            const { app } = connectionWorld();

            for (const account of [[PASSWORD], `${PASSWORD}\0`, PASSWORD.repeat(4)]) {
                const response = await create(app, tokenFor(CREATE), { ...body, account });

                expect(response.status).toBe(400);
                expect(await response.text()).not.toContain(PASSWORD);
            }
        });
    });

    describe('state in the listing and the view', () => {
        it('joins the reason of the last start into the listing and the detail', async () => {
            const definition = mailDefinition();
            const entry = declareMail(definition, 'mail-work', {}, { loadedRevision: 1 });

            entry.resolved = {
                ...entry.resolved,
                state: 'incomplete',
                reason: 'approvalUrl is required, or PUBLIC_URL.',
            };

            const { app, real } = connectionWorld({ definition, declared: () => [entry] });

            await real.create('mail-work', 'mail', { settings: { host: 'h' }, secrets: { set: { password: PASSWORD } } });

            const list = await readJson(await call(app, 'GET', '/connections', { token: ADMIN_TOKEN }));
            const detail = await readJson(await call(app, 'GET', '/connections/mail-work', { token: tokenFor(restricted(Permission.CONNECTION_READ, { name: 'mail-work' })) }));

            expect(list.data[0]).toMatchObject({ state: 'incomplete', reason: 'approvalUrl is required, or PUBLIC_URL.' });
            expect(detail).toMatchObject({ state: 'incomplete', reason: 'approvalUrl is required, or PUBLIC_URL.' });
        });

        it('joins a live handle with its configuration', async () => {
            const definition = mailDefinition();
            const clock = new ControllableClock(new Date(1_000_000));
            const connection = declareMail(definition, 'mail-work', { MAIL_HOST: 'h', MAIL_PASSWORD: 'p' });
            const connectionTypes = () => [{
                definition,
                creatable: () => false,
                connections: () => [connection],
            }];
            const { app } = createTestApp({
                engine: withConnectionConfigs(createTestEngine({ agents: [], clock }), connectionTypes),
                connections: () => [{
                    name: 'mail-work',
                    type: 'mail',
                    status: () => 'connected',
                    widgets: () => [],
                    subscribe: () => () => undefined,
                    actions: {},
                }],
                connectionTypes,
            });

            const list = await readJson(await call(app, 'GET', '/connections', { token: ADMIN_TOKEN }));

            expect(list.data[0].status).toBe('connected');
            expect(list.data[0].live).toBeUndefined();
            expect(await readJson(await call(app, 'GET', '/connections/mail-work', { token: ADMIN_TOKEN }))).toMatchObject({
                status: 'connected',
                state: 'configured',
                live: true,
            });
        });
    });

    describe('a live status beside a stored change', () => {
        const STORED = { settings: { host: 'h' }, secrets: { set: { password: PASSWORD } } };

        /** A bot this process runs with revision 1, `connected`; `load` applies revision 2, whose bot is `connecting`. */
        async function botWorld() {
            const clock = new ControllableClock(new Date(1_000_000));
            const engine = createTestEngine({ agents: [], clock });
            const definition = mailDefinition();
            const connection = declareMail(definition, 'mail-work', {}, { loadedRevision: 1 });
            const real = createConnectionConfigStore({
                connectionService: engine.connectionService!,
                lockService: engine.lockService,
                clock,
                keyring: (() => {
                    const keyring = createKeyring([{ id: 'k1', key: randomBytes(32) }]);

                    return () => keyring;
                })(),
            });
            const hooks: { onDescribe?: () => void } = {};
            let status: 'connected' | 'connecting' = 'connected';
            const connectionTypes = () => [{
                definition,
                creatable: () => false,
                connections: () => [connection],
            }];
            const configs = {
                ...real,
                describe: async (name: string) => {
                    const stored = await real.describe(name);

                    hooks.onDescribe?.();

                    return stored;
                },
            };
            const { app } = createTestApp({
                engine: withConnectionConfigs(engine, connectionTypes, configs),
                connections: () => [{
                    name: 'mail-work',
                    type: 'mail',
                    status: () => status,
                    widgets: () => [],
                    subscribe: () => () => undefined,
                    actions: {},
                }],
                connectionTypes,
            });

            await real.create('mail-work', 'mail', STORED);

            return {
                real,
                hooks,
                load: () => {
                    connection.loadedRevision = 2;
                    status = 'connecting';
                },
                read: async (token = ADMIN_TOKEN) => readJson(await call(app, 'GET', '/connections/mail-work', { token })),
            };
        }

        it('says that the status is of the configuration before it, to a reader too', async () => {
            const {
                real, 
                load, 
                read, 
            } = await botWorld();
            const reader = tokenFor(restricted(Permission.CONNECTION_READ, { name: 'mail-work' }));

            expect(await read()).not.toHaveProperty('pending');

            await real.update('mail-work', { settings: { host: 'h2' } });
            expect(await read()).toMatchObject({ status: 'connected', pending: true });
            expect(await read(reader)).toMatchObject({ status: 'connected', pending: true });

            load();
            expect(await read()).toMatchObject({ status: 'connecting' });
            expect(await read()).not.toHaveProperty('pending');
        });

        it('never pairs the status of the previous bot with a change loaded while the request runs', async () => {
            const {
                real,
                hooks,
                load,
                read,
            } = await botWorld();

            await real.update('mail-work', { settings: { host: 'h2' } });
            hooks.onDescribe = load;

            const view = await read();

            expect(view).not.toHaveProperty('pending');
            expect(view.status).toBe('connecting');
        });
    });

    describe('fields that decide where a secret goes', () => {
        function boundDefinition(overrides: Partial<ConnectionTypeDefinition> = {}): ConnectionTypeDefinition {
            return mailDefinition({
                uniqueId: undefined,
                fields: [
                    {
                        key: 'host',
                        label: 'Host',
                        kind: 'string',
                        required: true,
                        bindsSecrets: true,
                    },
                    {
                        key: 'port',
                        label: 'Port',
                        kind: 'number',
                    },
                    {
                        key: 'password',
                        label: 'Password',
                        kind: 'secret',
                        required: true,
                        env: () => 'MAIL_PASSWORD',
                    },
                    {
                        key: 'token',
                        label: 'Token',
                        kind: 'secret',
                    },
                ],
                ...overrides,
            });
        }

        it('carries bindsSecrets in GET /connection-types', async () => {
            const { app } = connectionWorld({ definition: boundDefinition() });
            const body = await readJson(await call(app, 'GET', '/connection-types', { token: ADMIN_TOKEN }));

            expect(body.data[0].fields[0].bindsSecrets).toBe(true);
        });
    });

    describe('testing', () => {
        it('reports a failed test without the secret', async () => {
            const {
                app,
                real,
                errors,
            } = connectionWorld({
                definition: mailDefinition({
                    test: async (values) => {
                        throw new InvalidAgentDefinitionError(`login failed at ${String(values.host)} for ${String(values.password)}`);
                    },
                }),
                declared: (definition) => [declareMail(definition, 'mail-work')],
            });

            await real.create('mail-work', 'mail', { settings: { host: 'h' }, secrets: { set: { password: PASSWORD } } });

            // the route reads no body: a test runs over the saved values
            const response = await call(app, 'POST', '/connections/mail-work/test', {
                token: ADMIN_TOKEN,
                body: { settings: { host: 'unsaved-host' } },
            });
            const text = await response.text();

            expect(response.status).toBe(200);
            expect(text).not.toContain(PASSWORD);
            expect(JSON.parse(text)).toEqual({ ok: false, message: 'login failed at h for [secret]' });
            expect(errors).toEqual([]);
        });
    });

    describe('deleting', () => {
        it('deletes as the principal', async () => {
            const deleted = vi.fn<(name: string, owner: string) => void>();
            const { app, real } = connectionWorld({
                configs: (store) => ({
                    ...store,
                    delete: async (name, owner) => {
                        deleted(name, owner);

                        return store.delete(name, owner);
                    },
                }),
            });

            await real.create('mail-work', 'mail', { settings: { host: 'h' } });

            const response = await call(app, 'DELETE', '/connections/mail-work', { token: tokenFor(Permission.CONNECTION_WRITE) });

            expect(response.status).toBe(200);
            expect(await readJson(response)).toEqual({ restartRequired: false });
            expect(deleted.mock.calls).toEqual([['mail-work', `http:p:${Permission.CONNECTION_WRITE}`]]);
        });

        it('a held connection answers 409', async () => {
            const {
                app,
                connections,
                lockService,
                real,
            } = connectionWorld();

            await real.create('mail-work', 'mail', { settings: { host: 'h' } });
            await lockService.acquire('connection:mail-work', 'someone', 60_000);

            const response = await call(app, 'DELETE', '/connections/mail-work', { token: ADMIN_TOKEN });

            expect(response.status).toBe(409);
            expect((await readJson(response)).code).toBe('connection_held');
            expect(await connections.findOne('mail-work')).toBeDefined();
        });
    });

    describe('ui pages', () => {
        const page = {
            slug: 'tool-mail',
            label: 'Mail',
            types: ['mail'],
            path: '/ui/ext/tool-mail',
        };

        it('lists the pages for any principal', async () => {
            const { app } = connectionWorld({ uiPages: () => [page] });

            const response = await call(app, 'GET', '/ui-pages', { token: tokenFor() });

            expect(await readJson(response)).toEqual({ data: [page] });
        });

        it('prefixes the path with the app basePath', async () => {
            const { app } = connectionWorld({ uiPages: () => [page], basePath: '/api' });

            const response = await call(app, 'GET', '/api/ui-pages', { token: tokenFor() });

            expect((await readJson(response)).data[0].path).toBe('/api/ui/ext/tool-mail');
        });

        it('lists no page by default', async () => {
            const { app } = connectionWorld();

            expect(await readJson(await call(app, 'GET', '/ui-pages', { token: tokenFor() }))).toEqual({ data: [] });
        });
    });

    describe('the no-store header', () => {
        const NO_STORE = 'private, no-store';

        it('is on every response of GET /connections/:name/config, errors included', async () => {
            const { app } = connectionWorld({ declared: (definition) => [declareMail(definition, 'mail-work')] });
            const nobody = tokenFor(Permission.RUN_READ);
            const responses = [
                await call(app, 'GET', '/connections/mail-work/config', { token: ADMIN_TOKEN }),
                await call(app, 'GET', '/connections/mail-work/config', { token: nobody }),
                await call(app, 'GET', '/connections/nope/config', { token: ADMIN_TOKEN }),
            ];

            expect(responses.map((response) => response.status)).toEqual([200, 403, 404]);
            expect(responses.map((response) => response.headers.get('cache-control'))).toEqual([NO_STORE, NO_STORE, NO_STORE]);
        });

        it('is on every response the PUT /connections/:name/config method produces, errors included, not on a body refusal', async () => {
            const { app } = connectionWorld({
                declared: (definition) => [
                    declareMail(definition, 'mail-work'),
                    declareMail(definition, 'mail-code', {}, { editable: false }),
                ],
            });
            const reader = tokenFor(Permission.CONNECTION_READ);
            const save = { settings: { host: 'imap.example' }, secrets: { set: { password: PASSWORD } } };
            const responses = [
                await putAsForm(app, '/connections/mail-work/config', { token: ADMIN_TOKEN, body: save }),
                await putAsForm(app, '/connections/mail-work/config', { token: reader, body: save }),
                await putAsForm(app, '/connections/mail-code/config', { token: ADMIN_TOKEN, body: save }),
                await putAsForm(app, '/connections/mail-work/config', { token: ADMIN_TOKEN, body: { settings: 'no object' } }),
            ];

            expect(responses.map((response) => response.status)).toEqual([200, 403, 409, 400]);
            expect(responses.map((response) => response.headers.get('cache-control'))).toEqual([NO_STORE, NO_STORE, NO_STORE, NO_STORE]);

            const empty = await putAsForm(app, '/connections/mail-work/config', { token: ADMIN_TOKEN });

            expect(empty.status).toBe(400);
            expect(empty.headers.get('cache-control')).toBeNull();
        });

        it('is not set on GET /connections and DELETE /connections/:name', async () => {
            const { app } = connectionWorld();

            await call(app, 'POST', '/connection-types/mail/connections', {
                token: ADMIN_TOKEN,
                body: {
                    account: 'work',
                    settings: { host: 'imap.example' },
                    secrets: { password: PASSWORD },
                },
            });

            const list = await call(app, 'GET', '/connections', { token: ADMIN_TOKEN });
            const deleted = await call(app, 'DELETE', '/connections/mail-work', { token: ADMIN_TOKEN });

            expect([list.status, deleted.status]).toEqual([200, 200]);
            expect(list.headers.get('cache-control')).toBeNull();
            expect(deleted.headers.get('cache-control')).toBeNull();
        });
    });
});
