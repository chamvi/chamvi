/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { createServer } from 'node:net';
import { randomBytes } from 'node:crypto';
import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';
import { createKeyring, defineModelAgent } from '@chamvi/core';
import { mockModel } from '@chamvi/test-kit';
import {
    configModule,
    createLogger,
    engineModule,
    httpModule,
    staticTokensModule,
    storeModule,
} from '@chamvi/app';
import { createModuleHarness } from '@chamvi/app/testing';
import type { ModuleHarness } from '@chamvi/app/testing';
import { toolMailModule } from '@chamvi/tool-mail/module';
import { verifyMailLogin } from '../../../src/client/login.ts';
import { mailConnectionDefinition } from '../../../src/module/type.ts';
import type { MailAccountNormalized } from '../../../src/options/types.ts';
import { createFakeImap } from '../../utils/imap.ts';
import type { FakeImap, FakeImapOptions } from '../../utils/imap.ts';
import { PASSWORD, fakeOptions } from '../../utils/mail.ts';
import { ALLOW_PRIVATE_ENV, createRecordingGuard } from '../../utils/setup.ts';
import { SMTP_SERVER_TEXT, createFakeSmtp } from '../../utils/smtp.ts';
import type { FakeSmtp, FakeSmtpOptions } from '../../utils/smtp.ts';

const TOKEN = 'a-static-token-of-length';
const keyring = createKeyring([{ id: 'k1', key: randomBytes(32) }]);
const harnesses: ModuleHarness[] = [];
const servers: (FakeImap | FakeSmtp)[] = [];
const logLines: string[] = [];

afterEach(async () => {
    logLines.length = 0;

    for (const harness of harnesses.splice(0)) {
        await harness.stop();
    }

    for (const server of servers.splice(0)) {
        await server.close();
    }
});

function freePort(): Promise<number> {
    return new Promise((resolve, reject) => {
        const server = createServer();

        server.once('error', reject);
        server.listen(0, '127.0.0.1', () => {
            const address = server.address();
            const port = typeof address === 'object' && address ? address.port : 0;

            server.close(() => resolve(port));
        });
    });
}

async function fake(options: Partial<FakeImapOptions> = {}): Promise<FakeImap> {
    const server = await createFakeImap(fakeOptions(false, options));

    servers.push(server);

    return server;
}

async function fakeSmtp(options: FakeSmtpOptions = {}): Promise<FakeSmtp> {
    const server = await createFakeSmtp(options);

    servers.push(server);

    return server;
}

async function serve(): Promise<(method: string, path: string, body?: unknown) => Promise<Response>> {
    const port = await freePort();
    const harness = await createModuleHarness({
        env: {
            TOKENS: JSON.stringify([{
                value: TOKEN,
                id: 'ops',
                permissions: '*',
            }]),
            HOST: '127.0.0.1',
            PORT: String(port),
            ...ALLOW_PRIVATE_ENV,
        },
        keyring,
        agents: [defineModelAgent({
            name: 'assistant',
            model: mockModel([]),
            instructions: 'Answer.',
        })],
        modules: [
            configModule({
                logger: createLogger({
                    level: 'debug',
                    write: (line) => {
                        logLines.push(line);
                    },
                }),
            }),
            storeModule(),
            staticTokensModule(),
            engineModule(),
            httpModule({
                metrics: false,
                rateLimit: false,
                openapi: false,
            }),
            toolMailModule({ env: {} }),
        ],
    });

    harnesses.push(harness);

    return (method, path, body) => fetch(`http://127.0.0.1:${port}${path}`, {
        method,
        headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
        ...(body !== undefined && { body: JSON.stringify(body) }),
    });
}

function account(port: number, overrides: Partial<MailAccountNormalized> = {}): MailAccountNormalized {
    return {
        id: 'test',
        host: '127.0.0.1',
        port,
        security: 'plain',
        user: 'bob@y.test',
        password: PASSWORD,
        ...overrides,
    } as MailAccountNormalized;
}

async function createAccount(call: Awaited<ReturnType<typeof serve>>, port: number, smtpPort?: number): Promise<void> {
    const response = await call('POST', '/connection-types/mail/connections', {
        account: 'work',
        settings: {
            address: 'bob@y.test',
            host: '127.0.0.1',
            port,
            security: 'plain',
            ...(smtpPort !== undefined && {
                smtpHost: '127.0.0.1', 
                smtpPort, 
                smtpSecurity: 'plain', 
            }),
        },
        secrets: { password: PASSWORD },
    });

    expect(response.status).toBe(201);
}

describe('the mail connection test', () => {
    it('offers the test', async () => {
        const call = await serve();
        const body = await (await call('GET', '/connection-types')).json() as { data: { type: string; testable: boolean }[] };

        expect(body.data.find((type) => type.type === 'mail')?.testable).toBe(true);
    });

    it('logs in over IMAP with the saved values and logs out, opening no mailbox', async () => {
        const imap = await fake();
        const call = await serve();

        await createAccount(call, imap.port);

        const response = await call('POST', '/connections/mail-work/test', { settings: { host: 'unsaved.test' } });

        expect(await response.json()).toEqual({ ok: true });
        expect(imap.commands.some((line) => / LOGIN /.test(line))).toBe(true);
        expect(imap.commands.some((line) => / LOGOUT/.test(line))).toBe(true);
        expect(imap.commands.some((line) => / (SELECT|EXAMINE|STORE|APPEND|EXPUNGE|DELETE|CREATE|RENAME|COPY|MOVE) /.test(line))).toBe(false);
        await expect.poll(() => imap.closed()).toBeGreaterThan(0);
    });

    it('reports a refused login without a value', async () => {
        const imap = await fake({ loginFails: true });
        const call = await serve();

        await createAccount(call, imap.port);

        const response = await call('POST', '/connections/mail-work/test');
        const text = await response.text();

        expect(JSON.parse(text)).toEqual({ ok: false, message: 'The IMAP server refused the user or password.' });
        expect(text).not.toContain(PASSWORD);
        expect(logLines.join('\n')).not.toContain(PASSWORD);
    });

    it('reports an unreachable server without its address', async () => {
        const port = await freePort();
        const call = await serve();

        await createAccount(call, port);

        const text = await (await call('POST', '/connections/mail-work/test')).text();

        expect(JSON.parse(text)).toEqual({ ok: false, message: 'The IMAP server cannot be reached.' });
        expect(text).not.toContain(String(port));
    });

    it('logs in over SMTP after IMAP when an SMTP host is set, sending nothing', async () => {
        const imap = await fake();
        const smtp = await fakeSmtp();
        const call = await serve();

        await createAccount(call, imap.port, smtp.port);

        expect(await (await call('POST', '/connections/mail-work/test')).json()).toEqual({ ok: true });
        expect(smtp.commands).toContain('AUTH PLAIN');
        expect(smtp.commands).not.toContain('MAIL FROM');
        expect(smtp.messages).toEqual([]);
    });

    it('reports a refused SMTP login without a value or the server text', async () => {
        const imap = await fake();
        const smtp = await fakeSmtp({ authFails: true });
        const call = await serve();

        await createAccount(call, imap.port, smtp.port);

        const text = await (await call('POST', '/connections/mail-work/test')).text();

        expect(JSON.parse(text)).toEqual({ ok: false, message: 'The SMTP server refused the user or password.' });
        expect(text).not.toContain(PASSWORD);
        expect(text).not.toContain(SMTP_SERVER_TEXT);
        expect(logLines.join('\n')).not.toContain(PASSWORD);
    });

    it('reports an unreachable SMTP server without its address', async () => {
        const imap = await fake();
        const port = await freePort();
        const call = await serve();

        await createAccount(call, imap.port, port);

        const text = await (await call('POST', '/connections/mail-work/test')).text();

        expect(JSON.parse(text)).toEqual({ ok: false, message: 'The SMTP server cannot be reached.' });
        expect(text).not.toContain(String(port));
    });

    it('reports the IMAP failure first and does not reach SMTP', async () => {
        const imap = await fake({ loginFails: true });
        const smtp = await fakeSmtp();
        const call = await serve();

        await createAccount(call, imap.port, smtp.port);

        expect(await (await call('POST', '/connections/mail-work/test')).json())
            .toEqual({ ok: false, message: 'The IMAP server refused the user or password.' });
        expect(smtp.commands).toEqual([]);
    });

    it('is bounded by its signal: an abort during a login that never answers closes the socket', async () => {
        const imap = await fake({ hold: /LOGIN/ });
        const controller = new AbortController();
        const reason = new Error('stop');
        const pending = verifyMailLogin(account(imap.port), controller.signal);

        await expect.poll(() => imap.commands.some((line) => line.includes('LOGIN'))).toBe(true);
        controller.abort(reason);

        await expect(pending).rejects.toBe(reason);
        await expect.poll(() => imap.closed()).toBeGreaterThan(0);
    });

    it('does not connect when the signal aborts while the connection is prepared', async () => {
        const imap = await fake({ hold: /LOGIN/ });
        const controller = new AbortController();
        const reason = new Error('stop');
        const pending = verifyMailLogin(account(imap.port), controller.signal);

        queueMicrotask(() => controller.abort(reason));

        await expect(pending).rejects.toBe(reason);
        expect(imap.commands).toEqual([]);
    }, 2000);

    it('answers from the login: a logout the server never answers does not hold the result', async () => {
        const imap = await fake({ hold: /LOGOUT/ });
        const controller = new AbortController();
        const settled = verifyMailLogin(account(imap.port), controller.signal).then(() => 'ok', () => 'failed');
        const late = new Promise((resolve) => {
            setTimeout(() => resolve('held'), 2000);
        });

        expect(await Promise.race([settled, late])).toBe('ok');
        controller.abort();
        await expect.poll(() => imap.closed()).toBeGreaterThan(0);
    });

    it('does not start on an aborted signal', async () => {
        const imap = await fake();

        await expect(verifyMailLogin(account(imap.port), AbortSignal.abort())).rejects.toBeDefined();
        expect(imap.commands).toEqual([]);
    });
});

describe('the destination check of the mail connection test', () => {
    const { signal } = new AbortController();

    /** The values of an account whose names only the guard resolves (to 127.0.0.1). */
    function valuesOf(port: number, extra: Record<string, string | number> = {}) {
        return {
            address: 'bob@y.test',
            host: 'imap.example.test',
            port,
            security: 'plain',
            password: PASSWORD,
            ...extra,
        };
    }

    it('refuses a stored host the guard refuses before any socket opens', async () => {
        const imap = await fake();
        const destinationGuard = createRecordingGuard(['127.0.0.1']);
        const { test } = mailConnectionDefinition({ destinationGuard });

        await expect(test!(valuesOf(imap.port, { host: '127.0.0.1' }), signal, { stored: ['host', 'password'] }))
            .rejects.toMatchObject({ code: 'destination_refused', reason: 'private' });
        expect(destinationGuard.hosts).toEqual(['127.0.0.1']);
        expect(imap.commands).toEqual([]);
        expect(imap.closed()).toBe(0);
    });

    it('connects to the address the guard checked, never resolving the name again', async () => {
        const imap = await fake();
        const smtp = await fakeSmtp();
        const destinationGuard = createRecordingGuard();
        const { test } = mailConnectionDefinition({ destinationGuard });

        await test!(valuesOf(imap.port, {
            smtpHost: 'smtp.example.test',
            smtpPort: smtp.port,
            smtpSecurity: 'plain',
        }), signal, { stored: ['host', 'smtpHost', 'password'] });

        expect(destinationGuard.hosts).toEqual(['imap.example.test', 'smtp.example.test']);
        expect(smtp.commands).toContain('AUTH PLAIN');
    });

    it('falls back to the next checked address of the IMAP and the SMTP host', async () => {
        const imap = await fake();
        const smtp = await fakeSmtp();
        const { test } = mailConnectionDefinition({ destinationGuard: createRecordingGuard([], ['::1', '127.0.0.1']) });

        await test!(valuesOf(imap.port, {
            smtpHost: 'smtp.example.test',
            smtpPort: smtp.port,
            smtpSecurity: 'plain',
        }), signal, { stored: ['host', 'smtpHost'] });

        expect(smtp.commands).toContain('AUTH PLAIN');
        await expect.poll(() => smtp.connections()).toBe(0);
    });

    it('answers with the fixed sentence when no checked address of the SMTP host accepts a connection', async () => {
        const imap = await fake();
        const { test } = mailConnectionDefinition({ destinationGuard: createRecordingGuard([], ['::1', '127.0.0.1']) });

        await expect(test!(valuesOf(imap.port, {
            smtpHost: 'smtp.example.test',
            smtpPort: await freePort(),
            smtpSecurity: 'plain',
        }), signal, { stored: ['host', 'smtpHost'] })).rejects.toMatchObject({
            code: 'mail_request',
            message: 'The SMTP server cannot be reached.',
        });
    });

    it.each(['security', 'smtpSecurity'])('refuses a stored %s plain as cleartext before any socket opens', async (field) => {
        const imap = await fake();
        const smtp = await fakeSmtp();
        const destinationGuard = createRecordingGuard();
        const { test } = mailConnectionDefinition({ destinationGuard });

        await expect(test!(valuesOf(imap.port, {
            smtpHost: 'smtp.example.test',
            smtpPort: smtp.port,
            smtpSecurity: 'plain',
        }), signal, { stored: [field] })).rejects.toMatchObject({ code: 'destination_refused', reason: 'cleartext' });
        expect(imap.commands).toEqual([]);
        expect(smtp.commands).toEqual([]);
    });

    it('checks the stored SMTP host too', async () => {
        const imap = await fake();
        const smtp = await fakeSmtp();
        const destinationGuard = createRecordingGuard(['smtp.example.test']);
        const { test } = mailConnectionDefinition({ destinationGuard });

        await expect(test!(valuesOf(imap.port, {
            host: '127.0.0.1',
            smtpHost: 'smtp.example.test',
            smtpPort: smtp.port,
            smtpSecurity: 'plain',
        }), signal, { stored: ['smtpHost'] })).rejects.toMatchObject({ reason: 'private' });
        expect(destinationGuard.hosts).toEqual(['smtp.example.test']);
        expect(imap.commands.some((line) => / LOGIN /.test(line))).toBe(true);
        expect(smtp.commands).toEqual([]);
        expect(smtp.connections()).toBe(0);
    });

    it('tests an env host on a private address as before', async () => {
        const imap = await fake();
        const destinationGuard = createRecordingGuard(['127.0.0.1']);
        const { test } = mailConnectionDefinition({ destinationGuard });

        await test!(valuesOf(imap.port, { host: '127.0.0.1' }), signal, { stored: ['password'] });

        expect(destinationGuard.hosts).toEqual([]);
    });

    it('tests a private stored host without a guard (CONNECTIONS_ALLOW_PRIVATE)', async () => {
        const imap = await fake();

        await expect(mailConnectionDefinition().test!(valuesOf(imap.port, { host: '127.0.0.1' }), signal, { stored: ['host', 'security', 'password'] }))
            .resolves.toBeUndefined();
    });

    it('takes every field as stored when no context says which are', async () => {
        const imap = await fake();
        const destinationGuard = createRecordingGuard(['127.0.0.1']);
        const { test } = mailConnectionDefinition({ destinationGuard });

        await expect(test!(valuesOf(imap.port), signal)).rejects.toMatchObject({ reason: 'cleartext' });
        await expect(test!(valuesOf(imap.port, { host: '127.0.0.1', security: 'tls' }), signal)).rejects.toMatchObject({ reason: 'private' });
        expect(imap.commands).toEqual([]);
    });
});
