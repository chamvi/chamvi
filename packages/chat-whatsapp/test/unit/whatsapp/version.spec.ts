/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { Agent } from 'node:https';
import type { ClientRequest } from 'node:http';
import { DisconnectReason } from 'baileys';
import type { WAVersion } from 'baileys';
import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { InvalidRunStateError } from '@chamvi/core';
import type { IEngine } from '@chamvi/core';
import {
    WHATSAPP_CONNECTION_ERROR_CODE,
    WHATSAPP_RECONNECT,
    WHATSAPP_VERSION_LOOKUP_TIMEOUT_MS,
} from '@chamvi/chat-whatsapp';
import type { WhatsAppVersionLookup } from '@chamvi/chat-whatsapp';
import { ControllableClock } from '@chamvi/test-kit';
import { createWhatsAppConnection } from '../../../src/whatsapp/connection.ts';
import { createRecordingAuth } from '../../utils/auth.ts';
import {
    WA_VERSION,
    createFakeSockets,
    createWhatsAppFixture,
    elapse,
    settle,
} from '../../utils/whatsapp.ts';
import type { WhatsAppFixture, WhatsAppFixtureInput } from '../../utils/whatsapp.ts';

const engines: IEngine[] = [];
const noop = () => {};

afterEach(async () => {
    vi.restoreAllMocks();
    await Promise.all(engines.map((engine) => engine.stop()));
    engines.length = 0;
});

function fixture(lookupVersion?: WhatsAppVersionLookup, patch: WhatsAppFixtureInput['patch'] = {}): WhatsAppFixture {
    const value = createWhatsAppFixture({ patch: { ...(lookupVersion ? { lookupVersion } : {}), ...patch } });

    engines.push(value.engine);

    return value;
}

function codesOf(errors: unknown[]): unknown[] {
    return errors.map((error) => (error as { code?: unknown }).code);
}

/** a lookup that settles only when the test says so, recording the signal of every call */
function hangingLookup() {
    const signals: AbortSignal[] = [];
    const lookup: WhatsAppVersionLookup = (signal) => {
        signals.push(signal);

        // never settles
        return new Promise<WAVersion | undefined>(noop);
    };

    return { lookup, signals };
}

/** A Node agent that keeps every request and never connects. */
class RecordingAgent extends Agent {
    readonly seen: ClientRequest[] = [];

    addRequest(request: ClientRequest): void {
        this.seen.push(request);
    }
}

/** the longest a reconnect may wait before attempt `n` (0-based) */
function upperDelay(n: number): number {
    const base = Math.min(WHATSAPP_RECONNECT.maxMs, WHATSAPP_RECONNECT.initialMs * WHATSAPP_RECONNECT.factor ** n);

    return Math.ceil(Math.min(WHATSAPP_RECONNECT.maxMs, base * (1 + WHATSAPP_RECONNECT.jitter)));
}

describe('WhatsApp Web version', () => {
    it('pins the lookup deadline', () => {
        expect(WHATSAPP_VERSION_LOOKUP_TIMEOUT_MS).toBe(5000);
    });

    it('builds the socket with the looked-up version', async () => {
        const signals: AbortSignal[] = [];
        const {
            engine, 
            sockets, 
            errors, 
        } = fixture(async (signal) => {
            signals.push(signal);

            return WA_VERSION;
        });

        await engine.start();

        expect(sockets.sockets).toHaveLength(1);
        expect(sockets.last().config.version).toEqual(WA_VERSION);
        expect(signals).toHaveLength(1);
        expect(signals[0]).toBeInstanceOf(AbortSignal);
        expect(errors).toEqual([]);
    });

    it('looks up again before every reconnect, so a later cutoff heals on the next attempt', async () => {
        const versions: WAVersion[] = [[2, 3000, 1], [2, 3000, 2], [2, 3000, 3]];
        let calls = 0;
        const {
            engine,
            sockets,
            clock,
            errors,
        } = fixture(async () => versions[calls++]);

        await engine.start();
        sockets.last().open();
        sockets.last().close(405);
        await elapse(clock, upperDelay(0));

        expect(sockets.sockets).toHaveLength(2);
        expect(sockets.last().config.version).toEqual([2, 3000, 2]);

        sockets.last().close(DisconnectReason.connectionLost);
        await elapse(clock, upperDelay(1));

        expect(calls).toBe(3);
        expect(sockets.sockets.map((socket) => socket.config.version)).toEqual(versions);
        expect(errors).toEqual([]);
    });

    it('uses an explicit socketOptions.version as is and looks nothing up', async () => {
        const lookup = vi.fn<WhatsAppVersionLookup>(async () => WA_VERSION);
        const version: WAVersion = [2, 3000, 7];
        const {
            engine,
            sockets,
            clock,
        } = fixture(lookup, { socketOptions: { version } });

        await engine.start();
        sockets.last().close(DisconnectReason.connectionLost);
        await elapse(clock, upperDelay(0));

        expect(sockets.sockets.map((socket) => socket.config.version)).toEqual([version, version]);
        expect(lookup).not.toHaveBeenCalled();
    });

    it.each([
        ['throws', async () => {
            throw new Error('lookup failed: SECRET-DETAIL');
        }],
        ['names no version', async () => undefined],
        ['names an invalid version', async () => [2, 3000] as unknown as WAVersion],
    ])('falls back to the built-in version when the lookup %s, reporting once until one succeeds', async (_, failing) => {
        let fail = true;
        const {
            engine,
            sockets,
            clock,
            errors,
        } = fixture(() => (fail ? failing() : Promise.resolve(WA_VERSION)));

        await engine.start();

        expect(sockets.sockets).toHaveLength(1);
        expect('version' in sockets.last().config).toBe(false);
        expect(codesOf(errors)).toEqual([WHATSAPP_CONNECTION_ERROR_CODE]);
        expect(String(errors[0])).not.toContain('SECRET-DETAIL');
        expect((errors[0] as { cause?: unknown }).cause).toBeUndefined();

        // a second failure in a row is not reported again
        sockets.last().close(DisconnectReason.connectionLost);
        await elapse(clock, upperDelay(0));
        expect(sockets.sockets).toHaveLength(2);
        expect('version' in sockets.last().config).toBe(false);
        expect(errors).toHaveLength(1);

        // a success re-arms the report
        fail = false;
        sockets.last().close(DisconnectReason.connectionLost);
        await elapse(clock, upperDelay(1));
        expect(sockets.last().config.version).toEqual(WA_VERSION);

        fail = true;
        sockets.last().close(DisconnectReason.connectionLost);
        await elapse(clock, upperDelay(2));
        expect('version' in sockets.last().config).toBe(false);
        expect(codesOf(errors)).toEqual([WHATSAPP_CONNECTION_ERROR_CODE, WHATSAPP_CONNECTION_ERROR_CODE]);
    });

    it('falls back to the built-in version once a hanging lookup reaches the deadline, aborting it', async () => {
        const { lookup, signals } = hangingLookup();
        const {
            engine,
            sockets,
            clock,
            errors,
        } = fixture(lookup);

        const starting = engine.start();

        await settle();
        expect(signals).toHaveLength(1);
        expect(sockets.sockets).toHaveLength(0);

        clock.advance(WHATSAPP_VERSION_LOOKUP_TIMEOUT_MS - 1);
        await settle();
        expect(sockets.sockets).toHaveLength(0);
        expect(signals[0]!.aborted).toBe(false);

        clock.advance(1);
        await starting;

        expect(sockets.sockets).toHaveLength(1);
        expect('version' in sockets.last().config).toBe(false);
        expect(signals[0]!.aborted).toBe(true);
        expect(codesOf(errors)).toEqual([WHATSAPP_CONNECTION_ERROR_CODE]);
    });

    it('builds no socket when the connect aborts during the lookup', async () => {
        const trace: string[] = [];
        const auth = createRecordingAuth(trace);
        const sockets = createFakeSockets(trace);
        const { lookup, signals } = hangingLookup();
        const errors: unknown[] = [];
        const connection = createWhatsAppConnection({
            auth: auth.provider,
            socketFactory: sockets.factory,
            lookupVersion: lookup,
            onPairing: () => undefined,
            onError: (error) => {
                errors.push(error);
            },
            onMessages: () => undefined,
        });
        const controller = new AbortController();
        const reason = new InvalidRunStateError('stopped');
        const connecting = connection.connect({ signal: controller.signal, clock: new ControllableClock() });

        await settle();
        expect(signals).toHaveLength(1);

        controller.abort(reason);

        await expect(connecting).rejects.toBe(reason);
        expect(signals[0]!.aborted).toBe(true);
        expect(sockets.sockets).toEqual([]);
        expect(connection.status()).toBe('stopped');

        await connection.close();
        expect(trace).toEqual(['acquire', 'load', 'flush', 'release']);
        expect(errors).toEqual([]);
    });

    it('a stop during a reconnect lookup ends it at once and builds no socket', async () => {
        const { lookup, signals } = hangingLookup();
        let hang = false;
        const {
            engine,
            sockets,
            clock,
            errors,
            auth,
        } = fixture((signal) => (hang ? lookup(signal) : Promise.resolve(WA_VERSION)));

        await engine.start();
        sockets.last().open();
        hang = true;
        sockets.last().close(DisconnectReason.connectionLost);
        clock.advance(upperDelay(0));
        await settle();
        expect(signals).toHaveLength(1);

        // no clock advance: the stop does not wait for the lookup's deadline
        await engine.stop();

        expect(signals[0]!.aborted).toBe(true);
        expect(sockets.sockets).toHaveLength(1);
        expect(auth.trace.at(-1)).toBe('release');
        expect(errors).toEqual([]);
    });

    it('defaults to Baileys\' fetchLatestWaWebVersion, with the abort signal', async () => {
        const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('self.x={"client_revision":1234567890}'));
        const {
            engine, 
            sockets, 
            errors, 
        } = fixture(undefined, { lookupVersion: undefined });

        await engine.start();

        expect(fetch).toHaveBeenCalledTimes(1);

        const [url, init] = fetch.mock.calls[0]!;

        expect(String(url)).toBe('https://web.whatsapp.com/sw.js');
        expect(init?.signal).toBeInstanceOf(AbortSignal);
        expect(sockets.last().config.version).toEqual([2, 3000, 1234567890]);
        expect(errors).toEqual([]);
    });

    it('sends the default lookup through the dispatcher of socketOptions.options, and nothing else of them', async () => {
        const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('self.x={"client_revision":1234567890}'));
        const dispatcher = { dispatch: () => true };
        const { engine, sockets } = fixture(undefined, {
            lookupVersion: undefined,
            socketOptions: { options: { dispatcher, headers: { 'x-private': 'SECRET-DETAIL' } } },
        });

        await engine.start();

        const init = fetch.mock.calls[0]?.[1] as (RequestInit & { dispatcher?: unknown }) | undefined;

        expect(init?.dispatcher).toBe(dispatcher);
        expect(new Headers(init?.headers).has('x-private')).toBe(false);
        expect(sockets.last().config.version).toEqual([2, 3000, 1234567890]);
    });

    it.each([
        ['options.agent', (agent: Agent) => ({ options: { agent } })],
        ['fetchAgent, which wins over options.agent', (agent: Agent) => ({ fetchAgent: agent, options: { agent: new RecordingAgent() } })],
    ])('sends the default lookup through %s and aborts it at the deadline', async (_, socketOptions) => {
        const fetch = vi.spyOn(globalThis, 'fetch');
        const agent = new RecordingAgent();
        const {
            engine, 
            sockets, 
            clock, 
        } = fixture(undefined, { lookupVersion: undefined, socketOptions: socketOptions(agent) });
        const starting = engine.start();

        await vi.waitFor(() => expect(agent.seen).toHaveLength(1));

        expect(agent.seen[0]!.getHeader('host')).toBe('web.whatsapp.com');
        expect(agent.seen[0]!.destroyed).toBe(false);

        clock.advance(WHATSAPP_VERSION_LOOKUP_TIMEOUT_MS);
        await starting;

        expect(agent.seen[0]!.destroyed).toBe(true);
        expect(fetch).not.toHaveBeenCalled();
        expect('version' in sockets.last().config).toBe(false);
    });

    it('falls back to the built-in version when the default lookup fails', async () => {
        vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('unavailable', { status: 503 }));

        const {
            engine, 
            sockets, 
            errors, 
        } = fixture(undefined, { lookupVersion: undefined });

        await engine.start();

        expect('version' in sockets.last().config).toBe(false);
        expect(codesOf(errors)).toEqual([WHATSAPP_CONNECTION_ERROR_CODE]);
    });
});
