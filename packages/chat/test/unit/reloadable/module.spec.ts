/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { Chat } from 'chat';
import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';
import { NotFoundError } from '@chamvi/errors';
import {
    ConnectionNotConfiguredError,
    InvalidAgentDefinitionError,
    InvalidRunStateError,
    TimeoutError,
    defineModelAgent,
} from '@chamvi/core';
import type {
    ChannelContext,
    ChannelMessage,
    ChannelSendOptions,
    Engine,
} from '@chamvi/core';
import {
    CHAT_REQUEST_ERROR_CODE,
    CHAT_START_BLOCKED_MESSAGE,
    CHAT_START_TIMEOUT_MS,
    CHAT_STOP_TIMEOUT_ERROR_CODE,
    CHAT_STOP_TIMEOUT_MS,
    chatChannel,
    createChatIngressAdapter,
    createReloadableChatChannel,
} from '@chamvi/chat';
import type { ChatChannel, ChatChannelOptions, IReloadableChatChannel } from '@chamvi/chat';
import { chatModule } from '@chamvi/chat/module';
import { ControllableClock, createTestEngine, textModel } from '@chamvi/test-kit';
import { createFakeAdapter, createTextMessage } from '../../utils/adapter.ts';
import type { FakeAdapter } from '../../utils/adapter.ts';
import { createMemoryState, createRecordingLogger } from '../../utils/chat.ts';
import { flush } from '../../utils/intake.ts';

const engines: Engine[] = [];

afterEach(async () => {
    await Promise.all(engines.splice(0).map((engine) => engine.stop()));
});

type Member = {
    channel: ChatChannel;
    adapter: FakeAdapter;
    errors: unknown[]
};

type MemberInput = {
    connect?: ChatChannelOptions['connect'];
    /** Runs inside the disconnect, after it was traced. */
    disconnect?: () => Promise<void>;
    /** The Chat's state adapter; default one of its own. */
    state?: ReturnType<typeof createMemoryState>;
    patch?: Partial<ChatChannelOptions>;
};

/** A real chatChannel() over a fake adapter, tracing its connect and disconnect as `<verb>:<label>`. */
function member(label: string, trace: string[], input: MemberInput = {}): Member {
    const adapter = createFakeAdapter();
    const ingress = createChatIngressAdapter(adapter);
    const errors: unknown[] = [];
    const channel = chatChannel({
        name: 'bot',
        chat: new Chat({
            userName: 'chamvi',
            adapters: { [ingress.name]: ingress },
            state: input.state ?? createMemoryState(),
            logger: createRecordingLogger(),
            concurrency: 'concurrent',
        }),
        adapters: [ingress],
        allowMessage: () => true,
        connect: async (ctx) => {
            trace.push(`connect:${label}`);
            await input.connect?.(ctx);
        },
        disconnect: async () => {
            trace.push(`disconnect:${label}`);
            await input.disconnect?.();
        },
        onError: (error) => {
            errors.push(error);
        },
        ...input.patch,
    });

    return {
        channel,
        adapter,
        errors,
    };
}

type World = {
    wrapper: IReloadableChatChannel;
    clock: ControllableClock;
    engine: Engine;
    context: ChannelContext;
    trace: string[];
    errors: unknown[];
};

function world(): World {
    const clock = new ControllableClock(new Date('2026-12-24T09:00:00Z'));
    const errors: unknown[] = [];
    const wrapper = createReloadableChatChannel({
        name: 'bot',
        adapters: ['fake'],
        connection: 'support-bot',
        onError: (error) => {
            errors.push(error);
        },
    });
    const engine = createTestEngine({
        agents: [defineModelAgent({
            name: 'assistant',
            model: textModel(),
            instructions: 'Answer.',
            channels: [wrapper.on()],
        })],
        channels: [wrapper],
        clock,
        onError: (error) => {
            errors.push(error);
        },
    });

    engines.push(engine);

    return {
        wrapper,
        clock,
        engine,
        context: engine.channelContext(wrapper),
        trace: [],
        errors,
    };
}

const MESSAGE = {
    kind: 'message',
    key: 'k1',
    body: 'Hello',
    agent: 'assistant',
    runId: 'r1',
} as ChannelMessage;

const TARGET = { adapter: 'fake', threadId: 'fake:chat-1' };

function send(channel: ChatChannel): Promise<unknown> {
    return channel.out!(MESSAGE, channel.to(TARGET), { signal: new AbortController().signal } as ChannelSendOptions);
}

function request(subpath = '/fake') {
    return { request: new Request(`http://localhost/channels/bot${subpath}`, { method: 'POST', body: '{}' }), subpath };
}

describe('createReloadableChatChannel while idle', () => {
    it('out rejects with ConnectionNotConfiguredError naming the connection, in throws NotFoundError, fits accepts, direct is false', async () => {
        const { wrapper, context } = world();

        expect(wrapper.current()).toBeUndefined();

        const failure = await send(wrapper).catch((error: unknown) => error);

        expect(failure).toBeInstanceOf(ConnectionNotConfiguredError);
        expect(failure).toMatchObject({ connection: 'support-bot' });
        await expect(wrapper.in!(request(), context)).rejects.toBeInstanceOf(NotFoundError);
        expect(await wrapper.fits!(MESSAGE, 'anything')).toBeUndefined();
        expect(await wrapper.direct!(wrapper.to(TARGET))).toBe(false);

        const unnamed = createReloadableChatChannel({ name: 'bot', adapters: ['fake'] });

        await expect(send(unnamed)).rejects.toMatchObject({ connection: 'bot' });
    });

    it('has no status and no defaultAddress, and untrusted is the option (default true)', () => {
        const { wrapper } = world();

        expect(wrapper).not.toHaveProperty('status');
        expect(wrapper).not.toHaveProperty('defaultAddress');
        expect(wrapper.untrusted).toBe(true);
        expect(createReloadableChatChannel({
            name: 'bot',
            adapters: ['fake'],
            untrusted: false,
        }).untrusted).toBe(false);
    });

    it('on() and to() answer as a chatChannel() of that name and adapters, before anything is installed', () => {
        const { wrapper } = world();
        const { channel } = member('a', []);

        expect(JSON.stringify(wrapper.on({ adapter: 'fake' }))).toBe(JSON.stringify(channel.on({ adapter: 'fake' })));
        expect(wrapper.to(TARGET)).toBe(channel.to(TARGET));
        expect(() => wrapper.on({ adapter: 'other' })).toThrow(InvalidAgentDefinitionError);
        expect(() => wrapper.to({ adapter: 'other', threadId: 'x' })).toThrow(/no adapter/);
    });

    it('chatModule() accepts the wrapper', () => {
        expect(chatModule({ channel: world().wrapper }).name).toBe('chamvi:channel:bot');
    });

    it.each([
        [undefined, /options/],
        [{ name: 'Not Valid', adapters: ['fake'] }, /name/],
        [{ name: 'bot', adapters: [] }, /adapters/],
        [{ name: 'bot', adapters: [''] }, /adapters/],
        [{
            name: 'bot',
            adapters: ['fake'],
            untrusted: 'no',
        }, /untrusted/],
        [{
            name: 'bot',
            adapters: ['fake'],
            onError: true,
        }, /onError/],
    ])('refuses the options %j', (options, message) => {
        const create = () => createReloadableChatChannel(options as never);

        expect(create).toThrow(InvalidAgentDefinitionError);
        expect(create).toThrow(message);
    });
});

describe('createReloadableChatChannel lifecycle', () => {
    it('start() starts the installed channel with the engine context and rejects with its start error', async () => {
        const w = world();
        const failure = new Error('socket refused');
        let fail = true;
        const a = member('a', w.trace, {
            connect: async ({ clock }) => {
                expect(clock).toBe(w.clock);

                if (fail) {
                    throw failure;
                }
            },
        });

        await w.wrapper.replace(a.channel);
        await expect(w.wrapper.start!(w.context)).rejects.toBe(failure);

        // as a chatChannel(): a failed start may be tried again
        fail = false;
        await w.wrapper.start!(w.context);
        expect(w.wrapper.current()).toBe(a.channel);
        await send(w.wrapper);
        expect(a.adapter.posts).toHaveLength(1);
        await expect(w.wrapper.start!(w.context)).rejects.toBeInstanceOf(InvalidRunStateError);
    });

    it('replace() before start() starts nothing; the later start() starts the installed channel', async () => {
        const w = world();

        await w.wrapper.replace(member('a', w.trace).channel);
        await w.wrapper.replace(member('b', w.trace).channel);
        expect(w.trace).toEqual([]);

        await w.wrapper.start!(w.context);
        expect(w.trace).toEqual(['connect:b']);
    });

    it('replace() returns at once: current() is the next channel while the previous one is still stopping', async () => {
        const w = world();
        const held = Promise.withResolvers<void>();
        const a = member('a', w.trace, { disconnect: () => held.promise });
        const b = member('b', w.trace);

        await w.wrapper.replace(a.channel);
        await w.wrapper.start!(w.context);

        const transition = w.wrapper.replace(b.channel);

        expect(w.wrapper.current()).toBe(b.channel);
        await flush();
        expect(w.trace).toEqual(['connect:a', 'disconnect:a']);

        held.resolve();
        await transition;
        expect(w.trace).toEqual(['connect:a', 'disconnect:a', 'connect:b']);
    });

    it('stops the previous channel before the next one starts', async () => {
        const w = world();

        await w.wrapper.replace(member('a', w.trace).channel);
        await w.wrapper.start!(w.context);
        await w.wrapper.replace(member('b', w.trace).channel);

        expect(w.trace).toEqual(['connect:a', 'disconnect:a', 'connect:b']);
    });

    it('a replace() superseded before its start began starts nothing', async () => {
        const w = world();
        const held = Promise.withResolvers<void>();

        await w.wrapper.replace(member('a', w.trace, { disconnect: () => held.promise }).channel);
        await w.wrapper.start!(w.context);

        const toB = w.wrapper.replace(member('b', w.trace).channel);

        await flush();

        const toC = w.wrapper.replace(member('c', w.trace).channel);

        held.resolve();
        await Promise.all([toB, toC]);

        expect(w.trace).toEqual(['connect:a', 'disconnect:a', 'connect:c']);
    });

    it('a start still in flight is cancelled by the next replace(), whose channel starts after it ended', async () => {
        const w = world();
        const b = member('b', w.trace, {
            connect: ({ signal }) => new Promise((_resolve, reject) => {
                signal.addEventListener('abort', () => reject(signal.reason), { once: true });
            }),
        });

        await w.wrapper.start!(w.context);

        const toB = w.wrapper.replace(b.channel);

        await flush();
        expect(w.trace).toEqual(['connect:b']);

        const toC = w.wrapper.replace(member('c', w.trace).channel);

        // cancelled, not failed
        await expect(toB).resolves.toBeUndefined();
        await toC;
        expect(w.trace).toEqual(['connect:b', 'disconnect:b', 'connect:c']);
    });

    it('a channel installed again while another change waits keeps running', async () => {
        const w = world();
        const a = member('a', w.trace);

        await w.wrapper.replace(a.channel);
        await w.wrapper.start!(w.context);
        await Promise.all([w.wrapper.replace(undefined), w.wrapper.replace(a.channel)]);

        expect(w.trace).toEqual(['connect:a']);
        await send(w.wrapper);
        expect(a.adapter.posts).toHaveLength(1);
    });

    it('a next channel whose start rejects leaves the wrapper idle and rejects replace(); a later replace() works', async () => {
        const w = world();
        const failure = new Error('state refused');
        const b = member('b', w.trace, { connect: () => Promise.reject(failure) });

        await w.wrapper.start!(w.context);
        await expect(w.wrapper.replace(b.channel)).rejects.toBe(failure);
        expect(w.wrapper.current()).toBeUndefined();
        await expect(send(w.wrapper)).rejects.toBeInstanceOf(ConnectionNotConfiguredError);

        const c = member('c', w.trace);

        await w.wrapper.replace(c.channel);
        await send(w.wrapper);
        expect(c.adapter.posts).toHaveLength(1);
    });

    it('a failed start does not undo a later replace() with the same channel, which starts it again', async () => {
        const w = world();
        const failure = new Error('state refused');
        const started = Promise.withResolvers<void>();
        const held = Promise.withResolvers<void>();
        let attempts = 0;
        const b = member('b', w.trace, {
            connect: async () => {
                attempts += 1;

                if (attempts > 1) {
                    return;
                }

                started.resolve();
                await held.promise;
            },
        });

        await w.wrapper.start!(w.context);

        const first = expect(w.wrapper.replace(b.channel)).rejects.toBe(failure);

        await started.promise;

        const second = w.wrapper.replace(b.channel);

        held.reject(failure);
        await first;
        await second;
        expect(attempts).toBe(2);
        expect(w.wrapper.current()).toBe(b.channel);
        await send(w.wrapper);
        expect(b.adapter.posts).toHaveLength(1);
    });

    it('a start of a replaced-in channel that never settles is given up after CHAT_START_TIMEOUT_MS; the next starts once it shut down', async () => {
        const w = world();
        const held = Promise.withResolvers<void>();
        let signal: AbortSignal | undefined;
        const b = member('b', w.trace, {
            connect: (ctx) => {
                signal = ctx.signal;

                // ignores the abort, as a state adapter whose backend is down does
                return held.promise;
            },
        });

        await w.wrapper.start!(w.context);

        const failed = expect(w.wrapper.replace(b.channel)).rejects.toBeInstanceOf(TimeoutError);

        await flush();
        w.clock.advance(CHAT_START_TIMEOUT_MS - 1);
        await flush();
        expect(w.wrapper.current()).toBe(b.channel);
        expect(signal?.aborted).toBe(false);

        w.clock.advance(1);
        await failed;
        expect(signal?.aborted).toBe(true);
        expect(w.wrapper.current()).toBeUndefined();

        const c = member('c', w.trace);
        const refused = await w.wrapper.replace(c.channel).catch((error: unknown) => error);

        expect(refused).toBeInstanceOf(TimeoutError);
        expect(refused).toMatchObject({ message: CHAT_START_BLOCKED_MESSAGE });
        expect(w.trace).toEqual(['connect:b']);
        expect(w.wrapper.current()).toBeUndefined();
        await expect(send(w.wrapper)).rejects.toBeInstanceOf(ConnectionNotConfiguredError);
        // going idle needs no start
        await w.wrapper.replace(undefined);

        held.resolve();
        await flush();
        expect(w.trace).toEqual(['connect:b', 'disconnect:b']);

        await w.wrapper.replace(c.channel);
        await send(w.wrapper);
        expect(c.adapter.posts).toHaveLength(1);
        await w.wrapper.stop!();
        expect(w.trace).toEqual(['connect:b', 'disconnect:b', 'connect:c', 'disconnect:c']);
    });

    it('a start given up never disconnects the state adapter under the running channel', async () => {
        const w = world();
        const held = Promise.withResolvers<void>();
        const state = createMemoryState();
        let connects = 0;

        state.connect = async () => {
            connects += 1;
            w.trace.push('state:connect');

            if (connects === 1) {
                await held.promise;
            }
        };
        state.disconnect = async () => {
            w.trace.push('state:disconnect');
        };
        await w.wrapper.start!(w.context);

        const failed = expect(w.wrapper.replace(member('b', w.trace, { state }).channel)).rejects.toBeInstanceOf(TimeoutError);

        await flush();
        w.clock.advance(CHAT_START_TIMEOUT_MS);
        await failed;
        await expect(w.wrapper.replace(member('c', w.trace, { state }).channel)).rejects.toBeInstanceOf(TimeoutError);

        // the backend is back
        held.resolve();
        await flush();
        await w.wrapper.replace(member('d', w.trace, { state }).channel);
        await flush();
        expect(w.trace.filter((entry) => entry.startsWith('state:'))).toEqual(['state:connect', 'state:disconnect', 'state:connect']);
        expect(w.trace.at(-1)).toBe('connect:d');
    });

    it('a cancelled start that ignores its abort keeps the next channel from starting until it shut down', async () => {
        const w = world();
        const held = Promise.withResolvers<void>();

        await w.wrapper.start!(w.context);

        const toB = w.wrapper.replace(member('b', w.trace, { connect: () => held.promise }).channel);

        await flush();

        const toC = expect(w.wrapper.replace(member('c', w.trace).channel)).rejects.toMatchObject({ message: CHAT_START_BLOCKED_MESSAGE });

        await flush();
        expect(w.trace).toEqual(['connect:b']);
        w.clock.advance(CHAT_START_TIMEOUT_MS);
        await Promise.all([toB, toC]);
        expect(w.trace).toEqual(['connect:b']);
        expect(w.wrapper.current()).toBeUndefined();

        held.resolve();
        await flush();
        await w.wrapper.replace(member('d', w.trace).channel);
        expect(w.trace).toEqual(['connect:b', 'disconnect:b', 'connect:d']);
    });

    it('stop() during a start that ignores its abort stays bounded; start() is refused until that one shut down', async () => {
        const w = world();
        const held = Promise.withResolvers<void>();
        const b = member('b', w.trace, { connect: () => held.promise });

        await w.wrapper.start!(w.context);

        const transition = w.wrapper.replace(b.channel);

        await flush();

        const stopping = w.wrapper.stop!();

        await flush();
        w.clock.advance(Math.max(CHAT_START_TIMEOUT_MS, CHAT_STOP_TIMEOUT_MS));
        await Promise.all([stopping, transition]);
        await expect(w.wrapper.start!(w.context)).rejects.toMatchObject({ message: CHAT_START_BLOCKED_MESSAGE });
        expect(w.trace).toEqual(['connect:b']);

        held.resolve();
        await flush();
        await w.wrapper.start!(w.context);
        expect(w.trace).toEqual(['connect:b', 'disconnect:b', 'connect:b']);
    });

    it('a failed stop of the previous channel goes to onError and the next still starts', async () => {
        const w = world();
        const failure = new Error('stop failed');
        const a = member('a', w.trace);

        await w.wrapper.replace(a.channel);
        await w.wrapper.start!(w.context);
        a.channel.stop = () => Promise.reject(failure);
        await w.wrapper.replace(member('b', w.trace).channel);

        expect(w.errors).toEqual([failure]);
        expect(w.trace).toEqual(['connect:a', 'connect:b']);
    });

    it('stop() waits for the transition in flight and stops the installed channel; replace() after stop() installs without starting', async () => {
        const w = world();
        const held = Promise.withResolvers<void>();

        await w.wrapper.replace(member('a', w.trace, { disconnect: () => held.promise }).channel);
        await w.wrapper.start!(w.context);

        const transition = w.wrapper.replace(member('b', w.trace).channel);

        await flush();

        let stopped = false;
        const stopping = w.wrapper.stop!().then(() => {
            stopped = true;
        });

        await flush();
        expect(stopped).toBe(false);
        held.resolve();
        await Promise.all([stopping, transition]);
        // b never connects only to be stopped
        expect(w.trace).toEqual(['connect:a', 'disconnect:a']);

        const c = member('c', w.trace);

        await w.wrapper.replace(c.channel);
        expect(w.wrapper.current()).toBe(c.channel);
        expect(w.trace).toEqual(['connect:a', 'disconnect:a']);
        await expect(w.wrapper.stop!()).resolves.toBeUndefined();
    });

    it('stop() stops the running channel, once', async () => {
        const w = world();

        await w.wrapper.replace(member('a', w.trace).channel);
        await w.wrapper.start!(w.context);
        await Promise.all([w.wrapper.stop!(), w.wrapper.stop!()]);

        expect(w.trace).toEqual(['connect:a', 'disconnect:a']);
    });

    it('stop() cancels a start in flight, which is no failure of replace()', async () => {
        const w = world();
        const b = member('b', w.trace, {
            connect: ({ signal }) => new Promise((_resolve, reject) => {
                signal.addEventListener('abort', () => reject(signal.reason), { once: true });
            }),
        });

        await w.wrapper.start!(w.context);

        const transition = w.wrapper.replace(b.channel);

        await flush();
        await w.wrapper.stop!();
        await expect(transition).resolves.toBeUndefined();
        expect(w.trace).toEqual(['connect:b', 'disconnect:b']);
    });

    it('stop() waits for a transition at most CHAT_STOP_TIMEOUT_MS on the engine clock and reports it', async () => {
        const w = world();
        const held = Promise.withResolvers<void>();

        await w.wrapper.replace(member('a', w.trace, { disconnect: () => held.promise }).channel);
        await w.wrapper.start!(w.context);

        const transition = w.wrapper.replace(member('b', w.trace).channel);

        await flush();

        const stopping = w.wrapper.stop!();

        await flush();
        w.clock.advance(CHAT_STOP_TIMEOUT_MS);
        await stopping;
        expect(w.errors).toMatchObject([{ code: CHAT_STOP_TIMEOUT_ERROR_CODE }]);

        held.resolve();
        await transition;
        expect(w.trace).toEqual(['connect:a', 'disconnect:a']);
    });

    it('start() after stop() starts the installed channel again', async () => {
        const w = world();

        await w.wrapper.replace(member('a', w.trace).channel);
        await w.wrapper.start!(w.context);
        await w.wrapper.stop!();
        await w.wrapper.start!(w.context);

        expect(w.trace).toEqual(['connect:a', 'disconnect:a', 'connect:a']);
    });

    it('replace() throws InvalidAgentDefinitionError for another name and for a value chatChannel() did not make', () => {
        const { wrapper } = world();
        const other = member('x', [], { patch: { name: 'other' } });

        for (const value of [other.channel, { name: 'bot' }, null, wrapper, { ...member('y', []).channel }]) {
            expect(() => wrapper.replace(value as never)).toThrow(InvalidAgentDefinitionError);
        }

        expect(wrapper.current()).toBeUndefined();
    });

    it('settled() resolves when no transition is in flight and never rejects', async () => {
        const w = world();
        const held = Promise.withResolvers<void>();

        await w.wrapper.settled();
        await w.wrapper.replace(member('a', w.trace, { disconnect: () => held.promise }).channel);
        await w.wrapper.start!(w.context);

        const failing = w.wrapper.replace(member('b', w.trace, { connect: () => Promise.reject(new Error('refused')) }).channel);
        const failed = expect(failing).rejects.toThrow('refused');
        let settled = false;
        const waiting = w.wrapper.settled().then(() => {
            settled = true;
        });

        await flush();
        expect(settled).toBe(false);
        held.resolve();
        await expect(waiting).resolves.toBeUndefined();
        await failed;
    });
});

describe('createReloadableChatChannel messages', () => {
    it('delegates in, fits and direct to the installed channel; a channel without in answers NotFoundError', async () => {
        const w = world();
        const a = member('a', w.trace, { patch: { webhooks: ['fake'], maxTextChars: 2 } });

        a.adapter.onWebhook = async () => new Response('taken', { status: 202 });
        await w.wrapper.replace(a.channel);
        await w.wrapper.start!(w.context);

        expect((await w.wrapper.in!(request(), w.context)).status).toBe(202);
        await expect((async () => w.wrapper.fits!(MESSAGE, w.wrapper.to(TARGET)))()).rejects.toThrow();
        expect(await w.wrapper.direct!(w.wrapper.to(TARGET))).toBe(true);
        a.adapter.isDirect = () => false;
        expect(await w.wrapper.direct!(w.wrapper.to(TARGET))).toBe(false);

        await w.wrapper.replace(member('b', w.trace).channel);
        await expect(w.wrapper.in!(request(), w.context)).rejects.toBeInstanceOf(NotFoundError);
    });

    it('out on an installed channel that is not started yet rejects with chat_request, not connection_not_configured', async () => {
        const w = world();
        const held = Promise.withResolvers<void>();
        const a = member('a', w.trace, { disconnect: () => held.promise });
        const b = member('b', w.trace);

        await w.wrapper.replace(a.channel);
        await w.wrapper.start!(w.context);

        const transition = w.wrapper.replace(b.channel);

        await expect(send(w.wrapper)).rejects.toMatchObject({ code: CHAT_REQUEST_ERROR_CODE });
        expect([a.adapter.posts, b.adapter.posts]).toEqual([[], []]);

        held.resolve();
        await transition;
        // the retry goes out once, on the new channel
        await send(w.wrapper);
        expect(a.adapter.posts).toHaveLength(0);
        expect(b.adapter.posts).toHaveLength(1);
    });

    it('a send in flight when the channel is replaced finishes on the channel it started with', async () => {
        const w = world();
        const held = Promise.withResolvers<void>();
        let posts = 0;
        const a = member('a', w.trace, {
            patch: {
                platform: {
                    prepare: () => async () => {
                        posts += 1;
                        await held.promise;
                    },
                },
            },
        });
        const b = member('b', w.trace);

        await w.wrapper.replace(a.channel);
        await w.wrapper.start!(w.context);

        const sending = send(w.wrapper);

        await flush();
        await w.wrapper.replace(b.channel);
        held.resolve();
        await expect(sending).resolves.toBeUndefined();
        expect(posts).toBe(1);
        expect(b.adapter.posts).toEqual([]);
    });

    it('a message being accepted when the channel is replaced starts its run once; the next channel starts after it', async () => {
        const w = world();
        const held = Promise.withResolvers<boolean>();
        const a = member('a', w.trace, { patch: { allowMessage: () => held.promise } });
        const b = member('b', w.trace);
        const message = createTextMessage({ id: 'm1' });

        await w.wrapper.replace(a.channel);
        await w.engine.start();

        const accepting = a.adapter.deliver(message);

        await flush();

        const transition = w.wrapper.replace(b.channel);

        await flush();
        expect(w.trace).toEqual(['connect:a', 'disconnect:a']);
        // the old channel admits nothing new: refused and reported, not dropped silently
        await expect(a.adapter.deliver(createTextMessage({ id: 'late' }))).rejects.toBeInstanceOf(InvalidRunStateError);
        expect(a.errors).toHaveLength(1);

        held.resolve(true);
        await accepting;
        await transition;
        expect(w.trace).toEqual(['connect:a', 'disconnect:a', 'connect:b']);

        // a platform that delivers it again to the new channel starts no second run
        await b.adapter.deliver(createTextMessage({ id: 'm1' }));
        await w.engine.idle();
        expect((await w.engine.runService.find({})).data).toHaveLength(1);

        await b.adapter.deliver(createTextMessage({ id: 'm2' }));
        await w.engine.idle();
        expect((await w.engine.runService.find({})).data).toHaveLength(2);
    });
});
