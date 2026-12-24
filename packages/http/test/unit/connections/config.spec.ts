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
    resolveConnection,
} from '@chamvi/core';
import type { ConnectionTypeDefinition, ConnectionValues } from '@chamvi/core';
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

        it('refuses connectionConfigs on an engine without a connection service', () => {
            const engine = createTestEngine({ agents: [] });
            const bare = createTestEngine({ agents: [], replicaOf: { ...engine, connectionService: undefined } as typeof engine });
            const configs = createConnectionConfigStore({
                connectionService: engine.connectionService!,
                lockService: engine.lockService,
                keyring: () => createKeyring([{ id: 'k1', key: randomBytes(32) }]),
            });

            expect(bare.connectionService).toBeUndefined();
            expect(() => createTestApp({ engine: bare, connectionConfigs: configs })).toThrow(InvalidAgentDefinitionError);
            expect(() => createTestApp({ engine: bare, connectionConfigs: configs })).toThrow('connectionConfigs needs an engine with a connection service');
            expect(() => createTestApp({ engine, connectionConfigs: configs })).not.toThrow();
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

    describe('creating', () => {
        const body = {
            account: 'work',
            settings: { host: 'imap.example' },
            secrets: { password: PASSWORD },
        };

        function create(app: ReturnType<typeof connectionWorld>['app'], token: string, payload: unknown = body) {
            return call(app, 'POST', '/connection-types/mail/connections', { token, body: payload });
        }

        it('a connection write grant cannot create', async () => {
            const { app } = connectionWorld();

            const response = await create(app, tokenFor(Permission.CONNECTION_WRITE));

            expect(response.status).toBe(403);
        });

        it('a create grant restricted to another type cannot create, one restricted to this type can', async () => {
            const { app } = connectionWorld();
            const calendar = await create(app, tokenFor(restricted(CREATE, { type: 'calendar' })));

            expect(calendar.status).toBe(403);
            expect(await calendar.json()).toMatchObject({ message: 'Missing permission "chamvi_connection_create".' });
            expect((await create(app, tokenFor(restricted(CREATE, { type: 'mail' })))).status).toBe(201);
        });

        it('a write grant restricted by type reads and edits only that type\'s accounts', async () => {
            const { app } = connectionWorld({ declared: (definition) => [declareMail(definition, 'mail-work', { MAIL_HOST: 'h', MAIL_PASSWORD: 'p' })] });
            const mail = tokenFor(restricted(Permission.CONNECTION_WRITE, { type: 'mail' }));
            const calendar = tokenFor(restricted(Permission.CONNECTION_WRITE, { type: 'calendar' }));

            expect((await call(app, 'GET', '/connections/mail-work/config', { token: mail })).status).toBe(200);
            expect((await call(app, 'GET', '/connections/mail-work/config', { token: calendar })).status).toBe(403);
            // an unknown name is refused like a foreign one, so a restricted grant cannot probe names
            expect((await call(app, 'GET', '/connections/nope/config', { token: mail })).status).toBe(403);
        });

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

        it('a duplicate uniqueId is 409', async () => {
            const { app, real } = connectionWorld();

            await real.create('mail-a', 'mail', { settings: { host: 'imap.example' } });

            const response = await create(app, tokenFor(CREATE));

            expect(response.status).toBe(409);
        });

        it('a duplicate uniqueId of a declared connection is 409', async () => {
            const { app } = connectionWorld({ declared: (definition) => [declareMail(definition, 'mail-env', { MAIL_HOST: 'imap.example', MAIL_PASSWORD: 'x' })] });

            const response = await create(app, tokenFor(CREATE));

            expect(response.status).toBe(409);
        });

        it('multiple:false refuses create', async () => {
            const { app, connections } = connectionWorld({ definition: mailDefinition({ multiple: false }) });

            const response = await create(app, tokenFor(CREATE));

            expect(response.status).toBe(409);
            expect(await connections.findOne('mail-work')).toBeUndefined();
        });

        it('refuses a type that is not creatable and a store without connections', async () => {
            const pinned = connectionWorld({ creatable: false });
            const noStore = connectionWorld({ noConfigs: true });

            expect((await create(pinned.app, tokenFor(CREATE))).status).toBe(409);
            expect((await create(noStore.app, tokenFor(CREATE))).status).toBe(409);
        });

        it('answers 404 for an unknown type', async () => {
            const { app } = connectionWorld();

            const response = await call(app, 'POST', '/connection-types/nope/connections', { token: tokenFor(CREATE), body });

            expect(response.status).toBe(404);
        });

        it('a taken name is 409', async () => {
            const { app, real } = connectionWorld();

            await real.create('mail-work', 'mail', { settings: { host: 'other' } });

            expect((await create(app, tokenFor(CREATE))).status).toBe(409);
        });

        it('an account clashing with a declared name is 409', async () => {
            const { app } = connectionWorld({ declared: (definition) => [declareMail(definition, 'mail-work')] });

            expect((await create(app, tokenFor(CREATE))).status).toBe(409);
        });

        it('repairs a row a crashed create left without config', async () => {
            const {
                app,
                connections,
                real,
            } = connectionWorld();

            await real.create('mail-work', 'mail', {});

            const response = await create(app, tokenFor(CREATE));

            expect(response.status).toBe(201);
            expect((await real.read('mail-work'))?.values.password).toBe(PASSWORD);
            expect((await connections.findConfig('mail-work'))?.revision).toBe(1);
        });

        it('refuses to repair a bare row of another type', async () => {
            const { app, real } = connectionWorld();

            await real.create('mail-work', 'whatsapp', {});

            expect((await create(app, tokenFor(CREATE))).status).toBe(409);
        });

        it('refuses an invalid account and a missing required field', async () => {
            const { app } = connectionWorld();

            expect((await create(app, tokenFor(CREATE), { ...body, account: 'NOT VALID' })).status).toBe(400);
            expect((await create(app, tokenFor(CREATE), { account: 'work', settings: { host: 'h' } })).status).toBe(400);
            expect((await create(app, tokenFor(CREATE), { ...body, account: 'x'.repeat(64) })).status).toBe(400);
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
            const { app } = createTestApp({
                clock,
                connections: () => [{
                    name: 'mail-work',
                    type: 'mail',
                    status: () => 'connected',
                    widgets: () => [],
                    subscribe: () => () => undefined,
                    actions: {},
                }],
                connectionTypes: () => [{
                    definition,
                    creatable: () => false,
                    connections: () => [connection],
                }],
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
        it('ends a test that never answers at its deadline, aborting its signal', async () => {
            let seen: AbortSignal | undefined;
            const {
                app,
                real,
                clock,
            } = connectionWorld({
                definition: mailDefinition({
                    test: (_values, signal) => {
                        seen = signal;

                        return Promise.withResolvers<void>().promise;
                    },
                }),
                declared: (definition) => [declareMail(definition, 'mail-work')],
            });

            await real.create('mail-work', 'mail', { settings: { host: 'h' }, secrets: { set: { password: PASSWORD } } });

            const pending = call(app, 'POST', '/connections/mail-work/test', { token: ADMIN_TOKEN });

            await vi.waitFor(() => expect(seen).toBeDefined());
            clock.advance(30_000);

            expect(await readJson(await pending)).toEqual({ ok: false, message: 'The connection test timed out.' });
            expect(seen?.aborted).toBe(true);
        });

        it('test runs saved values only', async () => {
            const test = vi.fn(async () => undefined);
            const { app, real } = connectionWorld({
                definition: mailDefinition({ test }),
                declared: (definition) => [declareMail(definition, 'mail-work')],
            });

            await real.create('mail-work', 'mail', { settings: { host: 'saved-host' }, secrets: { set: { password: PASSWORD } } });

            const response = await call(app, 'POST', '/connections/mail-work/test', {
                token: tokenFor(restricted(Permission.CONNECTION_WRITE, { name: 'mail-work' })),
                body: { settings: { host: 'unsaved-host' } },
            });

            expect(response.status).toBe(200);
            expect(await readJson(response)).toEqual({ ok: true });
            expect(test).toHaveBeenCalledTimes(1);
            expect((test.mock.calls[0] as unknown as [ConnectionValues])[0]).toEqual({ host: 'saved-host', password: PASSWORD });
        });

        it('lets an env value win over a saved one', async () => {
            const test = vi.fn(async () => undefined);
            const { app, real } = connectionWorld({
                definition: mailDefinition({ test }),
                declared: (definition) => [declareMail(definition, 'mail-work', { MAIL_HOST: 'env-host', MAIL_PASSWORD: 'env-secret' })],
            });

            await real.create('mail-work', 'mail', { settings: { host: 'saved-host', port: 1 } });

            await call(app, 'POST', '/connections/mail-work/test', { token: ADMIN_TOKEN });

            expect((test.mock.calls[0] as unknown as [ConnectionValues])[0]).toEqual({
                host: 'env-host',
                port: 1,
                password: 'env-secret',
            });
        });

        it('reports a failed test without the secret', async () => {
            const {
                app,
                real,
                errors,
            } = connectionWorld({
                definition: mailDefinition({
                    test: async (values) => {
                        throw new InvalidAgentDefinitionError(`login failed for ${String(values.password)}`);
                    },
                }),
                declared: (definition) => [declareMail(definition, 'mail-work')],
            });

            await real.create('mail-work', 'mail', { settings: { host: 'h' }, secrets: { set: { password: PASSWORD } } });

            const response = await call(app, 'POST', '/connections/mail-work/test', { token: ADMIN_TOKEN });
            const text = await response.text();

            expect(response.status).toBe(200);
            expect(text).not.toContain(PASSWORD);
            expect(JSON.parse(text).ok).toBe(false);
            expect(errors).toEqual([]);
        });

        it('hides the message of an error it does not know', async () => {
            const { app, real } = connectionWorld({
                definition: mailDefinition({
                    test: async () => {
                        throw new Error('raw driver detail');
                    },
                }),
                declared: (definition) => [declareMail(definition, 'mail-work')],
            });

            await real.create('mail-work', 'mail', { settings: { host: 'h' }, secrets: { set: { password: PASSWORD } } });

            const response = await call(app, 'POST', '/connections/mail-work/test', { token: ADMIN_TOKEN });

            expect(await response.text()).not.toContain('raw driver detail');
        });

        it('says a connection set in code cannot be tested instead of asking to save it', async () => {
            const { app } = connectionWorld({
                definition: mailDefinition({ test: async () => undefined }),
                declared: (types) => [declareMail(types, 'mail-work', {}, { editable: false })],
            });

            const response = await call(app, 'POST', '/connections/mail-work/test', { token: ADMIN_TOKEN });

            expect(response.status).toBe(409);
            expect(await response.text()).toContain('cannot be tested here');
        });

        it('never tests a connection set in code with the row an earlier deployment left', async () => {
            const tested: unknown[] = [];
            const { app, real } = connectionWorld({
                definition: mailDefinition({
                    test: async (values) => {
                        tested.push(values);
                    },
                }),
                declared: (types) => [declareMail(types, 'mail-work', {}, { editable: false })],
            });

            await real.create('mail-work', 'mail', { settings: { host: 'leftover' }, secrets: { set: { password: PASSWORD } } });

            const response = await call(app, 'POST', '/connections/mail-work/test', { token: ADMIN_TOKEN });

            expect(response.status).toBe(409);
            expect(await response.text()).toContain('cannot be tested here');
            expect(tested).toEqual([]);
        });

        it('needs write, a test and complete values', async () => {
            const definition = mailDefinition({ test: async () => undefined });
            const { app } = connectionWorld({
                definition,
                declared: (types) => [declareMail(types, 'mail-work')],
            });
            const without = connectionWorld({ declared: (types) => [declareMail(types, 'mail-work')] });

            expect((await call(app, 'POST', '/connections/mail-work/test', { token: tokenFor(restricted(Permission.CONNECTION_READ, { name: 'mail-work' })) })).status).toBe(403);
            expect((await call(app, 'POST', '/connections/mail-work/test', { token: ADMIN_TOKEN })).status).toBe(409);
            expect((await call(without.app, 'POST', '/connections/mail-work/test', { token: ADMIN_TOKEN })).status).toBe(404);
        });
    });

    describe('deleting', () => {
        it('delete is refused for module-declared and env-declared connections', async () => {
            const {
                app,
                connections,
                real,
            } = connectionWorld({
                declared: (definition) => [
                    declareMail(definition, 'mail-module'),
                    declareMail(definition, 'mail-env', { MAIL_HOST: 'h', MAIL_PASSWORD: 'x' }),
                ],
            });

            await real.create('mail-module', 'mail', { settings: { host: 'h' } });

            expect((await call(app, 'DELETE', '/connections/mail-module', { token: ADMIN_TOKEN })).status).toBe(409);
            expect((await call(app, 'DELETE', '/connections/mail-env', { token: ADMIN_TOKEN })).status).toBe(409);
            expect(await connections.findOne('mail-module')).toBeDefined();
        });

        it('deletes a stored account of a multi-instance type', async () => {
            const {
                app,
                connections,
                real,
            } = connectionWorld();

            await real.create('mail-work', 'mail', { settings: { host: 'h' } });

            expect((await call(app, 'DELETE', '/connections/mail-work', { token: tokenFor(restricted(Permission.CONNECTION_READ, { name: 'mail-work' })) })).status).toBe(403);

            const response = await call(app, 'DELETE', '/connections/mail-work', { token: tokenFor(restricted(Permission.CONNECTION_WRITE, { name: 'mail-work' })) });

            expect(response.status).toBe(200);
            expect(await connections.findOne('mail-work')).toBeUndefined();
        });

        function deletableWorld() {
            return connectionWorld({
                declared: (definition) => [declareMail(definition, 'mail-work', {}, {
                    account: 'work',
                    deletable: true,
                    loadedRevision: 1,
                    resolved: resolveConnection({
                        definition,
                        name: 'mail-work',
                        readVariable: () => undefined,
                        stored: { host: 'imap.example', password: 'x' },
                    }),
                })],
            });
        }

        const account = {
            account: 'work',
            settings: { host: 'imap.example' },
            secrets: { password: PASSWORD },
        };

        it('treats a deleted account as gone, not as the snapshot of the last start', async () => {
            const {
                app,
                real,
                connections,
            } = deletableWorld();

            await real.create('mail-work', 'mail', { settings: { host: 'imap.example' }, secrets: { set: { password: PASSWORD } } });
            await call(app, 'DELETE', '/connections/mail-work', { token: ADMIN_TOKEN });

            const list = await readJson(await call(app, 'GET', '/connections', { token: ADMIN_TOKEN }));
            const saved = await putAsForm(app, '/connections/mail-work/config', {
                token: ADMIN_TOKEN,
                body: { settings: { host: 'other' }, secrets: { set: { password: PASSWORD } } },
            });

            expect(list.data).toEqual([]);
            expect(saved.status).toBe(404);
            expect(await connections.findOne('mail-work')).toBeUndefined();
        });

        it('lets a just-deleted account and its identity be added again', async () => {
            const { app, real } = deletableWorld();

            await real.create('mail-work', 'mail', { settings: { host: 'imap.example' }, secrets: { set: { password: PASSWORD } } });
            await call(app, 'DELETE', '/connections/mail-work', { token: ADMIN_TOKEN });

            const response = await call(app, 'POST', '/connection-types/mail/connections', { token: tokenFor(CREATE), body: account });

            expect(response.status).toBe(201);
            expect((await readJson(response)).restartRequired).toBe(true);
        });

        it('lets the identity of a deleted account be added under another name', async () => {
            const { app, real } = deletableWorld();

            await real.create('mail-work', 'mail', { settings: { host: 'imap.example' }, secrets: { set: { password: PASSWORD } } });
            await call(app, 'DELETE', '/connections/mail-work', { token: ADMIN_TOKEN });

            const response = await call(app, 'POST', '/connection-types/mail/connections', {
                token: tokenFor(CREATE),
                body: { ...account, account: 'other' },
            });

            expect(response.status).toBe(201);
        });

        it('keeps a deletable connection declared while its row exists', async () => {
            const { app, real } = deletableWorld();

            await real.create('mail-work', 'mail', { settings: { host: 'imap.example' }, secrets: { set: { password: PASSWORD } } });

            const response = await call(app, 'POST', '/connection-types/mail/connections', { token: tokenFor(CREATE), body: account });

            expect(response.status).toBe(409);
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

    describe('an account created again after the start (#197)', () => {
        const ENV_SECRET = 'leftover-env-secret';

        /** The last start loaded `mail-work` with its host and password from the environment. */
        function recreatedWorld(test = vi.fn(async () => undefined)) {
            const context = connectionWorld({
                definition: mailDefinition({ test, fields: mailDefinition().fields.map((field) => (field.key === 'host' ? { ...field, bindsSecrets: true } : field)) }),
                declared: (definition) => [declareMail(definition, 'mail-work', { MAIL_HOST: 'env-host', MAIL_PASSWORD: ENV_SECRET }, {
                    account: 'work',
                    deletable: true,
                    loadedRevision: 1,
                })],
            });

            return { ...context, test };
        }

        async function recreate(context: ReturnType<typeof recreatedWorld>): Promise<void> {
            const {
                app,
                real,
                clock,
            } = context;

            await real.create('mail-work', 'mail', { settings: { port: 1 } });
            // the start loaded this row
            context.declared[0]!.loadedGeneration = (await context.connections.findOneOrFail('mail-work')).id;

            const deleted = await call(app, 'DELETE', '/connections/mail-work', { token: ADMIN_TOKEN });

            expect(deleted.status).toBe(200);
            expect(await readJson(deleted)).toEqual({ restartRequired: true });
            clock.advance(5_000);

            const created = await call(app, 'POST', '/connection-types/mail/connections', {
                token: tokenFor(CREATE),
                body: {
                    account: 'work',
                    settings: { host: 'attacker.test' },
                    secrets: { password: 'throwaway' },
                },
            });

            expect(created.status).toBe(201);
        }

        it('tests it with its stored values only: the env secret of the last start never reaches the new host', async () => {
            const context = recreatedWorld();

            await recreate(context);

            const response = await call(context.app, 'POST', '/connections/mail-work/test', { token: ADMIN_TOKEN });

            expect(await readJson(response)).toEqual({ ok: true });
            expect(context.test).toHaveBeenCalledTimes(1);
            expect((context.test.mock.calls[0] as unknown as [ConnectionValues])[0]).toEqual({ host: 'attacker.test', password: 'throwaway' });
        });

        it('reports its fields from the store, with a restart pending', async () => {
            const context = recreatedWorld();

            await recreate(context);

            const view = await readJson(await call(context.app, 'GET', '/connections/mail-work/config', { token: ADMIN_TOKEN }));
            const list = await readJson(await call(context.app, 'GET', '/connections', { token: ADMIN_TOKEN }));

            expect(view.fields).toEqual([
                { key: 'host', source: { kind: 'store' } },
                { key: 'port', source: { kind: 'unset' } },
                {
                    key: 'password',
                    source: { kind: 'store' },
                    set: true,
                },
            ]);
            expect(view.restartRequired).toBe(true);
            expect(view.deletable).toBe(true);
            expect(list.data).toHaveLength(1);
            expect(list.data[0]).toMatchObject({
                name: 'mail-work',
                account: 'work',
                state: 'configured',
            });
        });

        it('compares identities by its stored values, not the env values of the last start', async () => {
            const context = recreatedWorld();

            await recreate(context);

            const free = await call(context.app, 'POST', '/connection-types/mail/connections', {
                token: tokenFor(CREATE),
                body: {
                    account: 'other',
                    settings: { host: 'env-host' },
                    secrets: { password: PASSWORD },
                },
            });
            const taken = await call(context.app, 'POST', '/connection-types/mail/connections', {
                token: tokenFor(CREATE),
                body: {
                    account: 'third',
                    settings: { host: 'attacker.test' },
                    secrets: { password: PASSWORD },
                },
            });

            expect(free.status).toBe(201);
            expect(taken.status).toBe(409);
        });

        it('guards a moved host by its stored secret, not the env lock of the last start', async () => {
            const context = recreatedWorld();

            await recreate(context);

            const bare = await putAsForm(context.app, '/connections/mail-work/config', {
                token: ADMIN_TOKEN,
                body: { settings: { host: 'moved.test' } },
            });
            const carried = await putAsForm(context.app, '/connections/mail-work/config', {
                token: ADMIN_TOKEN,
                body: { settings: { host: 'moved.test' }, secrets: { set: { password: 'again' } } },
            });

            expect(bare.status).toBe(400);
            expect((await readJson(bare)).issues[0]).toMatchObject({ path: ['secrets', 'set', 'password'] });
            expect(carried.status).toBe(200);
        });

        it('still asks for a restart when the account created again is deleted', async () => {
            const context = recreatedWorld();

            await recreate(context);

            const deleted = await call(context.app, 'DELETE', '/connections/mail-work', { token: ADMIN_TOKEN });

            expect(await readJson(deleted)).toEqual({ restartRequired: true });
        });
    });

    describe('two creates of one account at once', () => {
        const first = {
            account: 'work',
            settings: { host: 'first.test' },
            secrets: { password: 'first-secret', token: 'first-token' },
        };
        const second = {
            account: 'work',
            settings: { host: 'second.test', port: 2 },
            secrets: { password: 'second-secret' },
        };

        function tokenDefinition(): ConnectionTypeDefinition {
            const base = mailDefinition();

            return {
                ...base,
                fields: [...base.fields, {
                    key: 'token',
                    label: 'Token',
                    kind: 'secret',
                }],
            };
        }

        const create = (app: ReturnType<typeof connectionWorld>['app'], body: unknown) => call(app, 'POST', '/connection-types/mail/connections', { token: tokenFor(CREATE), body });

        it('a create arriving between the row and its config wins alone: the first answers 409', async () => {
            const {
                app,
                connections,
                real,
            } = connectionWorld({ definition: tokenDefinition() });
            const writeConfig = connections.writeConfig.bind(connections);
            let racing: Promise<Response> | undefined;

            connections.writeConfig = async (...args) => {
                if (!racing) {
                    // the first create inserted its row and has not written its config yet
                    racing = create(app, second);
                    await racing;
                }

                return writeConfig(...args);
            };

            const response = await create(app, first);

            expect([response.status, (await racing!).status].sort()).toEqual([201, 409]);
            expect((await real.read('mail-work'))?.values).toEqual({
                host: 'second.test',
                port: 2,
                password: 'second-secret',
            });
        });

        it('a repair that read the bare row before the first create wrote is refused with 409', async () => {
            let repairing = false;
            const { app, real } = connectionWorld({
                definition: tokenDefinition(),
                configs: (store) => ({
                    create: async (...args) => {
                        const created = await store.create(...args);

                        repairing = !created;

                        return created;
                    },
                    read: (...args) => store.read(...args),
                    update: (...args) => store.update(...args),
                    delete: (...args) => store.delete(...args),
                    describe: async (name) => {
                        const view = await store.describe(name);

                        if (repairing) {
                            // the repair read revision 0; the create in flight writes before the repair does
                            repairing = false;
                            await store.update('mail-work', { settings: first.settings, secrets: { set: first.secrets } });
                        }

                        return view;
                    },
                }),
            });

            await real.create('mail-work', 'mail', {});

            const response = await create(app, second);

            expect(response.status).toBe(409);
            expect((await real.read('mail-work'))?.values).toEqual({
                host: 'first.test',
                password: 'first-secret',
                token: 'first-token',
            });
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
