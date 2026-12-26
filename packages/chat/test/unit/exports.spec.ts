/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */


import {
    describe,
    expect,
    expectTypeOf,
    it,
} from 'vitest';
import * as pkg from '@chamvi/chat';
import type { ModelRef, TranscriptionModelRef } from '@chamvi/core';
import type { Attachment } from 'chat';
import type {
    ChatAnswerOptions,
    ChatAudioAttachment,
    ChatChannel,
    ChatChannelOptions,
    ChatIncoming,
    ChatPayload,
    ChatPlatformPost,
    ChatPlatformSend,
    ChatVoiceOptions,
    ChatVoicePayload,
    IChatPlatform,
    IReloadableChatChannel,
    ReloadableChatChannelOptions,
} from '@chamvi/chat';

describe('public api', () => {
    it('exports exactly the public surface', () => {
        expect(Object.keys(pkg).sort()).toEqual([
            'CHAT_ADDRESS_PREFIX',
            'CHAT_ANSWER_HINT',
            'CHAT_ANSWER_HINT_PLAIN',
            'CHAT_ANSWER_NOTICE_CLOSED',
            'CHAT_ANSWER_NOTICE_ELSEWHERE',
            'CHAT_ANSWER_NOTICE_SEVERAL',
            'CHAT_ANSWER_NOTICE_SEVERAL_PLAIN',
            'CHAT_ANSWER_TIMEOUT_MS',
            'CHAT_BODY_LIMIT_BYTES',
            'CHAT_CHANNEL_NAME',
            'CHAT_EVENTS',
            'CHAT_INTAKE_FAILED_ERROR_CODE',
            'CHAT_REQUEST_ERROR_CODE',
            'CHAT_START_BLOCKED_MESSAGE',
            'CHAT_START_TIMEOUT_MS',
            'CHAT_STOP_TIMEOUT_ERROR_CODE',
            'CHAT_STOP_TIMEOUT_MS',
            'CHAT_TEXT_MAX_CHARS',
            'CHAT_TIMEOUT_MS',
            'CHAT_VOICE_LABEL',
            'CHAT_VOICE_MAX_BYTES',
            'CHAT_VOICE_MAX_SECONDS',
            'CHAT_VOICE_TIMEOUT_MS',
            'CHAT_WEBHOOK_TIMEOUT_MS',
            'DEFAULT_CHAT_EVENTS',
            'chat',
            'chatAddress',
            'chatChannel',
            'createChatIngressAdapter',
            'createChatSubscription',
            'createReloadableChatChannel',
        ]);
    });

    it('exports the factories and the default subscriber', () => {
        expect(pkg.createChatIngressAdapter).toBeTypeOf('function');
        expect(pkg.chatChannel).toBeTypeOf('function');
        expect(pkg.chat.on).toBeTypeOf('function');
        expect(pkg.chat.to).toBeTypeOf('function');
        expect(pkg.CHAT_CHANNEL_NAME).toBe('chat');
        expect(pkg.CHAT_START_TIMEOUT_MS).toBe(30_000);
        expect(pkg.CHAT_STOP_TIMEOUT_MS).toBe(30_000);
        expect(pkg.CHAT_INTAKE_FAILED_ERROR_CODE).toBe('chat_intake_failed');
        expect(pkg.CHAT_REQUEST_ERROR_CODE).toBe('chat_request');
        expect(pkg.CHAT_TEXT_MAX_CHARS).toBe(4096);
        expect(pkg.CHAT_TIMEOUT_MS).toBe(30_000);
        expect(pkg.CHAT_BODY_LIMIT_BYTES).toBe(1_048_576);
        expect(pkg.CHAT_WEBHOOK_TIMEOUT_MS).toBe(30_000);
        expect(pkg.CHAT_ANSWER_TIMEOUT_MS).toBe(15_000);
        expect(pkg.CHAT_ANSWER_HINT).toBe('Reply to this message to approve or deny.');
        expect(pkg.CHAT_ANSWER_NOTICE_SEVERAL).toBe('Several approvals are open here. Reply to the approval message you mean.');
        expect(pkg.CHAT_ANSWER_HINT_PLAIN).toBe('Send a new message here (not a reply) to approve or deny.');
        expect(pkg.CHAT_ANSWER_NOTICE_SEVERAL_PLAIN).toBe('Several approvals are open here. Answer them in the chamvi dashboard.');
        expect(pkg.CHAT_ANSWER_NOTICE_CLOSED).toBe('This approval is no longer open.');
        expect(pkg.CHAT_ANSWER_NOTICE_ELSEWHERE).toBe('This approval cannot be answered here. Answer it in the chamvi dashboard.');
        expect(pkg.CHAT_VOICE_MAX_BYTES).toBe(10 * 1024 * 1024);
        expect(pkg.CHAT_VOICE_MAX_SECONDS).toBe(300);
        expect(pkg.CHAT_VOICE_TIMEOUT_MS).toBe(60_000);
        expect(pkg.CHAT_VOICE_LABEL).toBe('[Voice message] ');
    });

    it('exports the platform seam types', () => {
        expectTypeOf<NonNullable<IChatPlatform['prepare']>>().parameters.toEqualTypeOf<[ChatPlatformSend]>();
        expectTypeOf<NonNullable<IChatPlatform['prepare']>>().returns.toEqualTypeOf<ChatPlatformPost>();
        expectTypeOf<ChatPlatformPost>().parameters.toEqualTypeOf<[AbortSignal]>();
        expectTypeOf<NonNullable<IChatPlatform['sentMessageId']>>().parameters.toEqualTypeOf<[{ key: string }]>();
        expectTypeOf<NonNullable<IChatPlatform['sentMessageId']>>().returns.toEqualTypeOf<string | undefined>();
        expectTypeOf<NonNullable<IChatPlatform['sentAccount']>>().toEqualTypeOf<(posted: unknown) => string | undefined>();
        expectTypeOf<NonNullable<IChatPlatform['receivedAccount']>>().toEqualTypeOf<(incoming: ChatIncoming) => string | undefined>();
    });

    it('exports the answer options', () => {
        expectTypeOf<ChatAnswerOptions>().toEqualTypeOf<{ model?: ModelRef; timeoutMs?: number }>();
        expectTypeOf<ChatChannelOptions['answers']>().toEqualTypeOf<ChatAnswerOptions | undefined>();
    });

    it('exports the voice options and payload', () => {
        expectTypeOf<ChatVoiceOptions>().toEqualTypeOf<{
            model: TranscriptionModelRef;
            maxBytes?: number;
            maxSeconds?: number;
            timeoutMs?: number;
            label?: string;
        }>();
        expectTypeOf<ChatChannelOptions['voice']>().toEqualTypeOf<ChatVoiceOptions | undefined>();
        expectTypeOf<ChatAudioAttachment>().toEqualTypeOf<Attachment & { durationSeconds?: number }>();
        expectTypeOf<ChatVoicePayload>().toEqualTypeOf<{
            mediaType: string;
            bytes: number;
            seconds?: number
        }>();
        expectTypeOf<ChatPayload['voice']>().toEqualTypeOf<ChatVoicePayload | undefined>();
    });

    it('exports the reloadable channel', () => {
        expectTypeOf(pkg.createReloadableChatChannel).toEqualTypeOf<(options: ReloadableChatChannelOptions) => IReloadableChatChannel>();
        expectTypeOf<IReloadableChatChannel>().toExtend<ChatChannel>();
        expectTypeOf<IReloadableChatChannel['replace']>().toEqualTypeOf<(next: ChatChannel | undefined) => Promise<void>>();
    });

    it.each([
        'PLATFORM_HOOKS',
        'bindIngress',
        'isChatIngress',
        'createChatChannel',
        'resolveOptions',
        'encodeChatAddress',
        'decodeChatAddress',
        'hashKey',
        'matchesChatSubscription',
        'createChatIntake',
        'chatIdempotencyKey',
        'chatConcurrencyKey',
        'CHANNEL_NAME_PATTERN',
        'TIMER_MAX_MS',
        'createChatSender',
        'renderChatMessage',
        'receiveWebhook',
        'trackIngress',
        'isChatChannel',
        'markChatChannel',
        'CHAT_VOICE_CONCURRENCY',
        'CHAT_VOICE_NOTICE_UNCLEAR',
        'createChatVoiceLimiter',
        'isChatVoiceMessage',
        'transcribeChatVoice',
    ])('has no %s', (name) => {
        expect(pkg).not.toHaveProperty(name);
    });
});
