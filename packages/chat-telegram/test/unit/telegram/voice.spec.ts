/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { inspect } from 'node:util';
import type { TelegramMessage } from '@chat-adapter/telegram';
import { MockTranscriptionModelV4 } from 'ai/test';
import type { IClock, IEngine } from '@chamvi/core';
import type { Run } from '@chamvi/core-kit';
import { CHAT_VOICE_MAX_BYTES } from '@chamvi/chat';
import type { ChatPayload, ChatVoiceOptions } from '@chamvi/chat';
import { TELEGRAM_FILE_MAX_BYTES } from '@chamvi/chat-telegram';
import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';
import {
    TELEGRAM_ACCEPT_TIMEOUT_MS,
    TELEGRAM_HAND_OVER_TIMEOUT_MS,
    TELEGRAM_VOICE_TIMEOUT_MAX_MS,
} from '../../../src/telegram/constants.ts';
import {
    BOT,
    OFFSET_KEY,
    OTHER_USER,
    SENTINEL_TOKEN,
    createTelegramFixture,
    groupMessage,
    mediaMessage,
    settle,
    telegramUpdate,
} from '../../utils/telegram.ts';
import type { TelegramFixture, TelegramFixtureInput } from '../../utils/telegram.ts';

const AUDIO = new Uint8Array([1, 2, 3, 4]);

const engines: IEngine[] = [];

afterEach(async () => {
    await Promise.all(engines.map((engine) => engine.stop()));
    engines.length = 0;
});

/** A transcription model that counts its calls; with `clock` each takes `ms` on it. */
function createTranscriber(delay?: { clock: () => IClock; ms: number }) {
    const aborts: unknown[] = [];
    const heard: Uint8Array[] = [];
    let active = 0;
    const seen = {
        heard,
        aborts,
        most: 0,
    };
    const model = new MockTranscriptionModelV4({
        doGenerate: async ({ audio, abortSignal }) => {
            heard.push(audio as Uint8Array);
            active += 1;
            seen.most = Math.max(seen.most, active);

            if (delay) {
                await new Promise<void>((resolve, reject) => {
                    const timer = delay.clock().setTimeout(resolve, delay.ms);

                    abortSignal?.addEventListener('abort', () => {
                        timer.clear();
                        active -= 1;
                        aborts.push(abortSignal.reason);
                        reject(abortSignal.reason);
                    }, { once: true });
                });
            }

            active -= 1;

            return {
                text: ' Was steht heute an? ',
                segments: [],
                language: undefined,
                durationInSeconds: undefined,
                warnings: [],
                response: { timestamp: new Date(0), modelId: 'mock-model-id' },
            };
        },
    });

    return Object.assign(seen, { model });
}

function voiceNote(input: Partial<TelegramMessage> = {}, voice: object = {}): TelegramMessage {
    return mediaMessage({
        voice: {
            file_id: 'v1',
            file_unique_id: 'u1',
            duration: 4,
            mime_type: 'audio/ogg',
            file_size: 4,
            ...voice,
        },
        ...input,
    });
}

async function started(voice: ChatVoiceOptions | undefined, input: TelegramFixtureInput = {}): Promise<TelegramFixture> {
    const value = createTelegramFixture({ ...input, patch: { ...(voice ? { voice } : {}), ...input.patch } });

    engines.push(value.engine);
    value.fake.files.set('v1', {
        path: 'voice/file_1.oga',
        size: 4,
        bytes: AUDIO,
    });
    await value.start();

    return value;
}

const payloadOf = (run: Run | undefined) => run!.trigger.payload as ChatPayload;

describe('Telegram voice notes', () => {
    it('a voice note of a listed user is downloaded, transcribed and starts one run', async () => {
        const { model, heard } = createTranscriber();
        const value = await started({ model });

        await value.deliver(voiceNote());

        const runs = await value.runs();

        expect(runs).toHaveLength(1);
        expect(payloadOf(runs[0])).toMatchObject({
            event: 'direct',
            message: { text: '[Voice message] Was steht heute an?' },
            voice: {
                mediaType: 'audio/ogg',
                bytes: 4,
                seconds: 4,
            },
        });
        expect(heard.map((audio) => new Uint8Array(audio))).toEqual([AUDIO]);
        expect(value.errors).toEqual([]);
        expect(value.fake.sent).toEqual([]);
        expect(inspect(runs, { depth: 12 })).not.toMatch(new RegExp(`${SENTINEL_TOKEN}|file_1`));
    });

    it('a note without a MIME type counts as audio/ogg', async () => {
        const value = await started({ model: createTranscriber().model });

        await value.deliver(voiceNote({}, { mime_type: undefined }));
        expect(payloadOf((await value.runs())[0]).voice?.mediaType).toBe('audio/ogg');
    });

    it.each([
        ['longer than voice.maxSeconds', { maxSeconds: 10 }, { duration: 11 }],
        ['larger than voice.maxBytes', { maxBytes: 100 }, { file_size: 101 }],
    ])('a voice note %s gets the notice and no download', async (_name, limits, voice) => {
        const { model, heard } = createTranscriber();
        const value = await started({ model, ...limits });

        await value.deliver(voiceNote({}, voice));
        expect(await value.runs()).toEqual([]);
        expect(value.fake.callsOf('getFile')).toEqual([]);
        expect(heard).toEqual([]);
        expect(value.fake.sent).toHaveLength(1);
        expect(value.errors).toMatchObject([{ code: 'validation_error' }]);
    });

    it('a voice note of an unlisted user causes no getFile and no notice', async () => {
        const value = await started({ model: createTranscriber().model });

        await value.deliver(voiceNote({
            chat: { id: OTHER_USER, type: 'private' },
            from: {
                id: OTHER_USER,
                is_bot: false,
                first_name: 'Eve',
            },
        }));
        expect(await value.runs()).toEqual([]);
        expect(value.fake.callsOf('getFile')).toEqual([]);
        expect(value.fake.sent).toEqual([]);
    });

    it('in a group a voice note passes only as a reply to the bot', async () => {
        const { chat } = groupMessage();
        const value = await started({ model: createTranscriber().model });

        await value.deliver(voiceNote({ message_id: 1, chat }));
        expect(value.fake.callsOf('getFile')).toEqual([]);

        await value.deliver(voiceNote({
            message_id: 2,
            chat,
            reply_to_message: groupMessage({ message_id: 1, from: BOT }),
        }));
        expect((await value.runs()).map((run) => payloadOf(run).event)).toEqual(['mention']);
    });

    it('without voice a voice note is refused and nothing is downloaded', async () => {
        const value = await started(undefined);

        await value.deliver(voiceNote());
        expect(await value.runs()).toEqual([]);
        expect(value.fake.callsOf('getFile')).toEqual([]);
        expect(value.fake.sent).toEqual([]);
    });

    it('a music file stays refused also with voice', async () => {
        const value = await started({ model: createTranscriber().model });

        await value.deliver(mediaMessage({
            audio: {
                file_id: 'v1',
                file_unique_id: 'u1',
                duration: 4,
            },
        }));
        expect(await value.runs()).toEqual([]);
        expect(value.fake.callsOf('getFile')).toEqual([]);
    });

    it.each([
        ['20 MiB when voice.maxBytes is larger', 50 * 1024 * 1024, TELEGRAM_FILE_MAX_BYTES],
        ['CHAT_VOICE_MAX_BYTES by default', undefined, CHAT_VOICE_MAX_BYTES],
    ])('caps the download at %s', async (_name, maxBytes, cap) => {
        const value = await started({ model: createTranscriber().model, ...(maxBytes ? { maxBytes } : {}) });

        // the message does not name the size, getFile does
        value.fake.files.set('v1', {
            path: 'voice/file_1.oga',
            size: cap + 1,
            bytes: AUDIO,
        });
        await value.deliver(voiceNote({}, { file_size: undefined }));
        expect(value.fake.callsOf('file')).toEqual([]);
        expect(value.errors).toMatchObject([{ message: expect.stringContaining(`larger than ${cap} bytes`) }]);
        expect(value.fake.sent).toHaveLength(1);
    });

    it('a failed download is reported without the token or the path', async () => {
        const value = await started({ model: createTranscriber().model });

        value.fake.drop('file');
        await value.deliver(voiceNote());
        expect(await value.runs()).toEqual([]);
        expect(value.errors).toMatchObject([{ code: 'chat_request' }]);
        expect(inspect(value.errors, { depth: 12 })).not.toMatch(new RegExp(`${SENTINEL_TOKEN}|file_1|https?:`));
    });

    it('refuses a voice.timeoutMs one accept could not contain', async () => {
        const create = (timeoutMs: number) => createTelegramFixture({ patch: { voice: { model: createTranscriber().model, timeoutMs } } });

        expect(() => create(TELEGRAM_VOICE_TIMEOUT_MAX_MS + 1)).toThrow(`createTelegramChat: voice.timeoutMs must be at most ${TELEGRAM_VOICE_TIMEOUT_MAX_MS}`);
        expect(() => create(TELEGRAM_VOICE_TIMEOUT_MAX_MS)).not.toThrow();
        expect(TELEGRAM_VOICE_TIMEOUT_MAX_MS).toBeLessThan(TELEGRAM_ACCEPT_TIMEOUT_MS);
    });

    it('a redelivered batch downloads and transcribes only the notes that were not accepted', async () => {
        const { model, heard } = createTranscriber();
        const batch = [1, 2, 3].map((id) => telegramUpdate(700 + id, voiceNote({ message_id: id })));
        const first = await started({ model });

        first.fake.deliver(batch[0]!, batch[1]!);
        await first.flush();
        expect(heard).toHaveLength(2);
        await first.engine.stop();
        // the process died before the offset was saved
        await first.state.set(OFFSET_KEY, 0);

        const second = await started({ model }, { state: first.state, replicaOf: first.engine });

        second.fake.deliver(...batch);
        await second.flush();
        expect(second.fake.callsOf('getFile')).toHaveLength(1);
        expect(heard).toHaveLength(3);
        expect(await second.runs()).toHaveLength(3);
        expect(await second.state.get(OFFSET_KEY)).toBe(704);
    });

    it('a crash after the run was stored and before the mark transcribes again and starts no second run', async () => {
        const { model, heard } = createTranscriber();
        const first = await started({ model });

        await first.deliver(voiceNote());
        await first.engine.stop();

        // neither the mark nor the offset was written
        const second = await started({ model }, { replicaOf: first.engine });

        await second.deliver(voiceNote());
        expect(heard).toHaveLength(2);
        expect(await second.runs()).toHaveLength(1);
        expect(second.errors).toEqual([]);
    });

    it('a failed transcription whose notice the stop interrupts is not marked: the note comes again', async () => {
        const first = await started({ model: new MockTranscriptionModelV4({ doGenerate: () => Promise.reject(new Error('model down')) }) });

        first.fake.hang('sendMessage');
        first.fake.deliver(telegramUpdate(700, voiceNote()));
        await settle();
        expect(first.fake.callsOf('sendMessage')).toHaveLength(1);
        await first.engine.stop();

        const second = await started({ model: createTranscriber().model }, {
            fake: first.fake,
            state: first.state,
            replicaOf: first.engine,
        });

        await second.flush();
        expect(await second.runs()).toHaveLength(1);
    });

    it('slow notes that outlast a hand-over get through, each transcribed once', async () => {
        const transcriber = createTranscriber({ clock: () => value.clock, ms: 55_000 });
        const value = await started({ model: transcriber.model });

        value.fake.deliver(...Array.from({ length: 15 }, (_, index) => telegramUpdate(700 + index, voiceNote({ message_id: 1 + index }))));
        await settle();
        await value.advance(TELEGRAM_HAND_OVER_TIMEOUT_MS + 1000);
        expect(value.setup.status()).toBe('disconnected');
        expect(await value.state.get(OFFSET_KEY)).toBe(0);
        expect((await value.runs()).length).toBeGreaterThan(5);

        for (let i = 0; i < 20; i++) {
            await value.advance(30_000);
            value.fake.idle();
        }

        await value.flush();
        expect(await value.runs()).toHaveLength(15);
        expect(transcriber.heard).toHaveLength(15);
        expect(await value.state.get(OFFSET_KEY)).toBe(715);
        // the one given up at the bound
        expect(value.errors).toHaveLength(1);
    });

    it('notes of several chats wait for a slot before their accept is timed, and texts pass them', async () => {
        const users = [1, 2, 3, 4, 5, 6, 7];
        const transcriber = createTranscriber({ clock: () => value.clock, ms: 170_000 });
        const value = await started(
            { model: transcriber.model, timeoutMs: TELEGRAM_VOICE_TIMEOUT_MAX_MS },
            { patch: { policy: { users: users.map(String) } } },
        );
        const from = (id: number) => ({
            chat: { id, type: 'private' as const },
            from: {
                id,
                is_bot: false,
                first_name: 'Ada',
            },
        });

        value.fake.deliver(
            ...users.slice(0, 6).map((id) => telegramUpdate(700 + id, voiceNote(from(id)))),
            telegramUpdate(710, mediaMessage({ ...from(7), text: 'typed' })),
        );
        await value.flush();
        expect(value.fake.callsOf('getFile')).toHaveLength(2);
        expect((await value.runs()).map((run) => payloadOf(run).message.text)).toEqual(['typed']);
        // the last two begin past TELEGRAM_ACCEPT_TIMEOUT_MS
        await value.advance(3 * 170_000 + 3000);
        await value.flush();
        expect(transcriber.most).toBe(2);
        expect(await value.runs()).toHaveLength(7);
        expect(value.errors).toEqual([]);
    });

    it('an accept past its bound aborts the transcription or the download, sends no notice and frees its slot', async () => {
        const users = [1, 2, 3, 4];
        const transcriber = createTranscriber({ clock: () => value.clock, ms: 170_000 });
        let calls = 0;
        const value = await started({ model: transcriber.model, timeoutMs: TELEGRAM_VOICE_TIMEOUT_MAX_MS }, {
            patch: {
                policy: { users: users.map(String) },
                resolveInvoker: async (identity) => {
                    calls += 1;

                    // the first note reaches the model late, the second the download
                    const wait = [200_000, 290_000][calls - 1];

                    if (wait) {
                        await new Promise<void>((resolve) => {
                            value.clock.setTimeout(resolve, wait);
                        });
                    }

                    return {
                        id: identity.author,
                        kind: 'telegram',
                        bindings: [],
                    };
                },
            },
        });

        value.fake.deliver(...users.map((id) => telegramUpdate(700 + id, voiceNote({
            chat: { id, type: 'private' },
            from: {
                id,
                is_bot: false,
                first_name: 'Ada',
            },
        }))));
        await settle();
        await value.advance(250_000);
        value.fake.hang('file');
        await value.advance(TELEGRAM_ACCEPT_TIMEOUT_MS - 251_000);
        expect(calls).toBe(2);
        expect(value.fake.callsOf('file')[1]?.signal?.aborted).toBe(false);
        await value.advance(1000);
        await value.flush();
        expect(calls).toBe(4);
        expect(transcriber.aborts).toHaveLength(1);
        expect(value.fake.callsOf('file')[1]?.signal?.aborted).toBe(true);
        expect(value.fake.sent).toEqual([]);
        await value.advance(180_000);
        await value.flush();

        expect(transcriber.most).toBe(2);
        expect((await value.runs()).map((run) => run.trigger.invoker?.id).sort()).toEqual(['3', '4']);
        expect(value.errors).toMatchObject([{ code: 'telegram_connection' }, { code: 'telegram_connection' }]);
    });

    it('a stop during a transcription leaves the note to be delivered again', async () => {
        const slow = createTranscriber({ clock: () => first.clock, ms: 30_000 });
        const first = await started({ model: slow.model });

        first.fake.deliver(telegramUpdate(700, voiceNote()));
        await settle();
        expect(slow.heard).toHaveLength(1);
        await first.engine.stop();
        expect(await first.runs()).toEqual([]);

        const second = await started({ model: createTranscriber().model }, {
            fake: first.fake,
            state: first.state,
            replicaOf: first.engine,
        });

        await second.flush();
        expect(await second.runs()).toHaveLength(1);
        // no notice: a stop is no failure of the note
        expect(second.fake.sent).toEqual([]);
    });
});
