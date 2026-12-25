/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { inspect } from 'node:util';
import { TelegramAdapter } from '@chat-adapter/telegram';
import type { TelegramMessage, TelegramUpdate } from '@chat-adapter/telegram';
import { defineModelAgent } from '@chamvi/core';
import type { IEngine } from '@chamvi/core';
import type { Run } from '@chamvi/core-kit';
import { ErrorCode } from '@chamvi/errors';
import type { ChatPayload } from '@chamvi/chat';
import { textModel } from '@chamvi/test-kit';
import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import type { MockInstance } from 'vitest';
import { TELEGRAM_ACCEPT_TIMEOUT_MS, TELEGRAM_HAND_OVER_TIMEOUT_MS, TELEGRAM_REQUEST_TIMEOUT_MS } from '../../../src/telegram/constants.ts';
import {
    ACCOUNT,
    BOT,
    GROUP,
    OFFSET_KEY,
    OTHER_USER,
    SENTINEL_TOKEN,
    USER,
    createFakeBotApi,
    createMemoryState,
    createTelegramFixture,
    groupMessage,
    mediaMessage,
    mentionEntity,
    settle,
    telegramMessage,
    telegramUpdate,
} from '../../utils/telegram.ts';
import type { TelegramFixture, TelegramFixtureInput } from '../../utils/telegram.ts';

const engines: IEngine[] = [];
let parse: MockInstance;

beforeEach(() => {
    parse = vi.spyOn(TelegramAdapter.prototype, 'parseMessage');
});

afterEach(async () => {
    await Promise.all(engines.map((engine) => engine.stop()));
    engines.length = 0;
    vi.restoreAllMocks();
});

async function started(input: TelegramFixtureInput = {}): Promise<TelegramFixture> {
    const value = createTelegramFixture(input);

    engines.push(value.engine);
    await value.start();

    return value;
}

const payloadOf = (run: Run | undefined) => run!.trigger.payload as ChatPayload;

const textsOf = (runs: Run[]) => runs.map((run) => payloadOf(run).message.text).sort();

const user = (id: number, extra: object = {}) => ({
    id,
    is_bot: false,
    first_name: 'Someone',
    ...extra,
});

const file = { file_id: 'f', file_unique_id: 'f' };

describe('Telegram intake', () => {
    it('a private message of a listed user starts one run', async () => {
        const value = await started();

        await value.deliver(telegramMessage());

        const runs = await value.runs();

        expect(runs).toHaveLength(1);
        expect(runs[0]).toMatchObject({ agent: 'assistant', status: 'completed' });
        expect(payloadOf(runs[0])).toMatchObject({
            adapter: 'telegram',
            event: 'direct',
            threadId: `telegram:${USER}`,
            message: { text: 'hello', author: { id: String(USER) } },
        });
        expect(value.errors).toEqual([]);
    });

    it('a group message starts a run with event mention only when it addresses the bot', async () => {
        const value = await started();

        await value.deliver(groupMessage({ message_id: 1 }));
        expect(await value.runs()).toEqual([]);

        await value.deliver(groupMessage({
            message_id: 2,
            text: `@${BOT.username} hi`,
            entities: mentionEntity(),
        }), groupMessage({
            message_id: 3,
            text: 'and this',
            reply_to_message: groupMessage({ message_id: 1, from: BOT }),
        }));

        const runs = await value.runs();

        expect(textsOf(runs)).toEqual([`@${BOT.username} hi`, 'and this']);
        expect(runs.map((run) => payloadOf(run).event)).toEqual(['mention', 'mention']);
    });

    it('a message of an unlisted user or chat starts no run and causes no parse, no state access and no call', async () => {
        const value = await started();
        const get = vi.spyOn(value.state, 'get');

        await value.deliver(
            telegramMessage({
                chat: { id: OTHER_USER, type: 'private' },
                from: user(OTHER_USER),
            }),
            groupMessage({ from: user(OTHER_USER) }),
            groupMessage({ chat: { id: -999, type: 'group' } }),
        );

        expect(await value.runs()).toEqual([]);
        expect(parse).not.toHaveBeenCalled();
        expect(get).not.toHaveBeenCalled();
        expect(value.errors).toEqual([]);
        expect(new Set(value.fake.calls.map((call) => call.method))).toEqual(new Set(['getMe', 'getUpdates']));
    });

    it('other kinds of updates and messages start no run, cause no parse and no call, and the offset passes them', async () => {
        const value = await started();
        const message = telegramMessage();
        const others: Partial<TelegramUpdate>[] = [
            {
                message: mediaMessage({
                    photo: [{
                        ...file,
                        width: 1,
                        height: 1,
                    }],
                    caption: 'look',
                }),
            },
            { message: mediaMessage({ sticker: { ...file, emoji: '👍' } }) },
            { message: mediaMessage({ document: file }) },
            { message: mediaMessage({ location: { latitude: 1, longitude: 2 } }) },
            { message: mediaMessage({ new_chat_members: [user(5)] }) },
            // without `voice` no voice note is taken
            { message: mediaMessage({ voice: { ...file, duration: 3 } }) },
            { edited_message: message },
            { channel_post: message },
            { business_message: message } as Partial<TelegramUpdate>,
            { message: telegramMessage({ business_connection_id: 'b' }) },
            { message: telegramMessage({ from: { ...user(OTHER_USER), is_bot: true } }) },
            { message: { ...groupMessage(), sender_chat: { id: GROUP, type: 'supergroup' } } as TelegramMessage },
            { message: null as never },
            {},
        ];

        value.fake.deliver(...others.map((update, index) => ({ update_id: 900 + index, ...update })));
        await value.flush();

        expect(await value.runs()).toEqual([]);
        expect(parse).not.toHaveBeenCalled();
        expect(value.errors).toEqual([]);
        expect(await value.state.get(OFFSET_KEY)).toBe(900 + others.length);
        expect(value.fake.callsOf('getUpdates').at(-1)?.payload.offset).toBe(900 + others.length);
        expect(new Set(value.fake.calls.map((call) => call.method))).toEqual(new Set(['getMe', 'getUpdates']));
    });

    it('a resolveInvoker that answers undefined refuses the message', async () => {
        const seen: unknown[] = [];
        const value = await started({
            patch: {
                resolveInvoker: (identity) => {
                    seen.push(identity);

                    return undefined;
                },
            },
        });

        await value.deliver(telegramMessage());
        expect(await value.runs()).toEqual([]);
        expect(value.errors).toEqual([]);
        expect(seen).toEqual([{
            account: ACCOUNT,
            chat: `telegram:${USER}`,
            chatId: String(USER),
            author: String(USER),
            direct: true,
            mentioned: false,
        }]);
    });

    it('messages of one chat are accepted in order; a slow chat does not hold another', async () => {
        const order: string[] = [];
        const gate = Promise.withResolvers<void>();
        const value = await started({
            patch: {
                policy: { users: [String(USER), String(OTHER_USER)] },
                resolveInvoker: async (identity) => {
                    order.push(identity.author);

                    if (identity.author === String(USER)) {
                        await gate.promise;
                    }

                    return {
                        id: identity.author,
                        kind: 'telegram',
                        bindings: [],
                    };
                },
            },
        });

        await value.deliver(
            telegramMessage({ message_id: 1, text: 'first' }),
            telegramMessage({ message_id: 2, text: 'second' }),
            telegramMessage({
                chat: { id: OTHER_USER, type: 'private' },
                from: user(OTHER_USER),
                text: 'other',
            }),
        );
        expect(textsOf(await value.runs())).toEqual(['other']);
        expect(order).toEqual([String(USER), String(OTHER_USER)]);

        gate.resolve();
        await value.flush();

        const runs = (await value.runs()).filter((run) => run.trigger.invoker?.id === String(USER));

        expect(runs.sort((a, b) => (a.id < b.id ? -1 : 1)).map((run) => payloadOf(run).message.text)).toEqual(['first', 'second']);
    });

    it('an update delivered again is recognised before anything is parsed', async () => {
        const first = await started();

        first.fake.deliver(telegramUpdate(700, telegramMessage()));
        await first.flush();
        expect(await first.runs()).toHaveLength(1);
        await first.engine.stop();

        // a crash before the offset was saved
        await first.state.set(OFFSET_KEY, 0);
        parse.mockClear();

        const second = await started({ state: first.state, replicaOf: first.engine });

        second.fake.deliver(telegramUpdate(700, telegramMessage()), telegramUpdate(701, telegramMessage({ message_id: 2, text: 'new' })));
        await second.flush();
        expect(parse).toHaveBeenCalledTimes(1);
        expect(textsOf(await second.runs())).toEqual(['hello', 'new']);
    });

    it('an update delivered again without any state left has the same idempotency key: one run', async () => {
        const first = await started();

        first.fake.deliver(telegramUpdate(700, telegramMessage()));
        await first.flush();
        await first.engine.stop();
        parse.mockClear();

        const second = await started({ replicaOf: first.engine });

        second.fake.deliver(telegramUpdate(700, telegramMessage()));
        await second.flush();
        expect(parse).toHaveBeenCalledTimes(1);
        expect(await second.runs()).toHaveLength(1);
        expect(second.errors).toEqual([]);
    });

    it('a message of another bot with the same ids starts its own run; the same supergroup message does not', async () => {
        const first = await started();
        const group = groupMessage({
            message_id: 5,
            text: `@${BOT.username} hi`,
            entities: mentionEntity(),
        });

        await first.deliver(telegramMessage(), group);
        expect(await first.runs()).toHaveLength(2);
        await first.engine.stop();

        const token = '654321:other-bot';
        const state = createMemoryState();

        await state.set('chamvi:telegram:offset:654321', 0);

        const second = await started({
            fake: createFakeBotApi({ token, me: { ...BOT, id: 654321 } }),
            state,
            replicaOf: first.engine,
            patch: { token },
        });

        await second.deliver(telegramMessage({ text: 'to the new bot' }), group);
        expect(textsOf(await second.runs())).toEqual([`@${BOT.username} hi`, 'hello', 'to the new bot']);
        expect(second.errors).toEqual([]);
    });

    it('a hand-over that fails is reported once, the offset passes it and its neighbours start runs', async () => {
        const value = await started();
        const create = vi.spyOn(value.engine.runService, 'create');

        for (let i = 0; i < 3; i++) {
            create.mockRejectedValueOnce(new Error('store down'));
        }

        value.fake.deliver(telegramUpdate(800, telegramMessage({ text: 'lost' })), telegramUpdate(801, telegramMessage({ message_id: 2, text: 'kept' })));
        await settle();
        await value.advance(4000);
        await value.flush();

        expect(value.errors).toMatchObject([{ code: 'chat_intake_failed' }]);
        expect(textsOf(await value.runs())).toEqual(['kept']);
        expect(await value.state.get(OFFSET_KEY)).toBe(802);
    });

    it('a message the adapter cannot parse is reported without its text and passed', async () => {
        const value = await started();

        parse.mockImplementationOnce(() => {
            throw Object.assign(new TypeError('hello'), { name: 'hello' });
        });
        await value.deliver(telegramMessage(), telegramMessage({ message_id: 2, text: 'next' }));

        expect(value.errors).toMatchObject([{ code: 'telegram_connection', message: 'A Telegram message could not be read (TypeError); it is passed.' }]);
        expect(textsOf(await value.runs())).toEqual(['next']);
    });

    it('a throwing onError does not take the messages behind a failed one along', async () => {
        const reported: string[] = [];
        const value = await started({
            patch: {
                onError: (error) => {
                    reported.push((error as Error).message);

                    throw new Error('logger down');
                },
            },
        });

        parse.mockImplementationOnce(() => {
            throw new TypeError('broken');
        });
        await value.deliver(telegramMessage(), telegramMessage({ message_id: 2, text: 'next' }));
        expect(reported).toHaveLength(1);
        expect(textsOf(await value.runs())).toEqual(['next']);
    });

    it('an accept that does not settle is passed at its bound, so the messages behind it get through', async () => {
        const stuck = Promise.withResolvers<undefined>();
        const value = await started({
            patch: {
                resolveInvoker: (identity) => (hangs.shift() ?
                    stuck.promise :
                    {
                        id: identity.author,
                        kind: 'telegram',
                        bindings: [],
                    }),
            },
        });
        const hangs = [true];

        value.fake.deliver(telegramUpdate(800, telegramMessage({ text: 'stuck' })), telegramUpdate(801, telegramMessage({ message_id: 2, text: 'next' })));
        await settle();
        await value.advance(TELEGRAM_ACCEPT_TIMEOUT_MS - 1000);
        expect(await value.runs()).toEqual([]);
        await value.advance(1000);
        await value.flush();

        expect(textsOf(await value.runs())).toEqual(['next']);
        expect(value.errors).toMatchObject([{
            code: 'telegram_connection',
            message: `Accepting a Telegram message did not end within ${TELEGRAM_ACCEPT_TIMEOUT_MS}ms; it is given up and not delivered again.`,
        }]);
        expect(await value.state.get(OFFSET_KEY)).toBe(802);
        // a stop waits for it
        stuck.resolve(undefined);
        // one update always ends within one hand-over: with the reads and writes of its mark
        expect(TELEGRAM_ACCEPT_TIMEOUT_MS + 2 * TELEGRAM_REQUEST_TIMEOUT_MS).toBeLessThan(TELEGRAM_HAND_OVER_TIMEOUT_MS);
    });

    it('an accept given up at its bound starts no run when it ends later, and does not come again', async () => {
        const slow = Promise.withResolvers<{
            id: string;
            kind: string;
            bindings: []
        }>();
        const first = await started({ patch: { resolveInvoker: () => slow.promise } });

        first.fake.deliver(telegramUpdate(800, telegramMessage({ text: 'stuck' })));
        await settle();
        await first.advance(TELEGRAM_ACCEPT_TIMEOUT_MS);
        slow.resolve({
            id: String(USER),
            kind: 'telegram',
            bindings: [],
        });
        await first.flush();
        expect(await first.runs()).toEqual([]);
        // one report, by the intake: not a second one by the channel
        expect(first.errors).toMatchObject([{ code: 'telegram_connection' }]);

        await first.engine.stop();
        await first.state.set(OFFSET_KEY, 0);

        const second = await started({ state: first.state, replicaOf: first.engine });

        second.fake.deliver(telegramUpdate(800, telegramMessage({ text: 'stuck' })));
        await second.flush();
        expect(await second.runs()).toEqual([]);
        expect(await second.state.get(OFFSET_KEY)).toBe(801);
    });

    it('an accept that resolves during a stop is not marked and is processed after the restart', async () => {
        const gate = Promise.withResolvers<undefined>();
        const first = await started({ patch: { resolveInvoker: () => gate.promise } });

        first.fake.deliver(telegramUpdate(800, telegramMessage()));
        await settle();

        const stopping = first.engine.stop();

        await settle();
        // denied: it resolves, without a run
        gate.resolve(undefined);
        await stopping;
        expect(await first.runs()).toEqual([]);

        const second = await started({
            fake: first.fake,
            state: first.state,
            replicaOf: first.engine,
        });

        await second.flush();
        expect(textsOf(await second.runs())).toEqual(['hello']);
    });

    it('a stop ends an invoker lookup that hangs, and a restart of the same channel accepts its message', async () => {
        const invoker = {
            id: String(USER),
            kind: 'telegram',
            bindings: [],
        };
        const resolveInvoker = vi.fn()
            .mockReturnValueOnce(new Promise(() => {}))
            .mockReturnValue(invoker);
        const value = await started({ patch: { resolveInvoker } });

        value.fake.deliver(telegramUpdate(800, telegramMessage()));
        await settle();
        // no clock moves: it waits for no bound
        await value.engine.stop();
        expect(await value.runs()).toEqual([]);

        await value.start();
        await value.flush();
        expect(textsOf(await value.runs())).toEqual(['hello']);
    });

    it('a stop ends the hand-over between two updates; the one it interrupted and the rest come again', async () => {
        const gate = Promise.withResolvers<undefined>();
        const first = await started({ patch: { resolveInvoker: () => gate.promise } });

        first.fake.deliver(telegramUpdate(800, telegramMessage({ text: 'one' })), telegramUpdate(801, telegramMessage({ message_id: 2, text: 'two' })));
        await settle();
        expect(parse).toHaveBeenCalledTimes(1);

        const stopping = first.engine.stop();

        await settle();
        gate.reject(new Error('aborted'));
        await stopping;
        expect(parse).toHaveBeenCalledTimes(1);
        expect(await first.state.get(OFFSET_KEY)).toBe(0);

        const second = await started({
            fake: first.fake,
            state: first.state,
            replicaOf: first.engine,
        });

        await second.flush();
        expect(textsOf(await second.runs())).toEqual(['one', 'two']);
    });

    it('a state that cannot keep the marks is reported once and loses no message', async () => {
        const value = await started();
        const { set } = value.state;

        vi.spyOn(value.state, 'set').mockImplementation(async (key, ...rest) => {
            if (key !== OFFSET_KEY) {
                throw new Error('state down');
            }

            await set(key, ...rest);
        });
        await value.deliver(telegramMessage(), telegramMessage({ message_id: 2, text: 'next' }));

        expect(textsOf(await value.runs())).toEqual(['hello', 'next']);
        expect(value.errors).toMatchObject([{ code: 'telegram_connection' }]);
    });

    it('an agent with conversation gets direct:<user id> in a private chat, also in its topics, and group:<chat id> in a group', async () => {
        const value = await started({
            agents: (channel) => [defineModelAgent({
                name: 'assistant',
                model: textModel(),
                instructions: 'Answer.',
                conversation: true,
                channels: [channel.on({ events: ['direct', 'mention'] })],
            })],
        });

        await value.deliver(
            telegramMessage({ message_id: 1 }),
            telegramMessage({
                message_id: 2,
                is_topic_message: true,
                message_thread_id: 7,
            }),
            groupMessage({
                message_id: 3,
                text: `@${BOT.username} hi`,
                entities: mentionEntity(),
            }),
        );

        expect(value.errors).toEqual([]);
        expect(value.access.map(({ identity }) => identity)).toEqual(expect.arrayContaining([
            expect.objectContaining({
                account: ACCOUNT,
                chat: `telegram:${USER}`,
                audience: `direct:${USER}`,
            }),
            expect.objectContaining({
                account: ACCOUNT,
                chat: `telegram:${USER}:7`,
                audience: `direct:${USER}`,
            }),
            expect.objectContaining({
                account: ACCOUNT,
                chat: `telegram:${GROUP}`,
                audience: `group:${GROUP}`,
            }),
        ]));
        expect(await value.runs()).toHaveLength(3);
    });

    it('runs are tainted channel:<name> unless untrusted is false', async () => {
        const value = await started({ patch: { name: 'telegram' } });
        const trusted = await started({ patch: { untrusted: false } });

        await value.deliver(telegramMessage());
        await trusted.deliver(telegramMessage());
        expect((await value.runs())[0]?.taint).toMatchObject({ source: 'channel:telegram' });
        expect((await trusted.runs())[0]?.taint).toBeUndefined();
    });

    it('nothing of the token reaches a run, a payload or onError', async () => {
        const value = await started();

        value.fake.drop('getUpdates');
        await value.advance(5000);
        await value.deliver(telegramMessage());
        vi.spyOn(value.engine.runService, 'create').mockRejectedValue(Object.assign(new Error('refused'), { code: ErrorCode.VALIDATION }));
        await value.deliver(telegramMessage({ message_id: 2 }));

        expect(await value.runs()).toHaveLength(1);
        expect(value.errors.length).toBeGreaterThan(1);
        expect(inspect([await value.runs(), value.errors], { depth: 12 })).not.toContain(SENTINEL_TOKEN);
    });
});
