/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { describe, expect, it } from 'vitest';
import { createSwappableClient, wrapToolsForRun } from '@chamvi/core';
import type { ToolContext } from '@chamvi/core';
import { mockModel } from '@chamvi/test-kit';
import { createMailWriteClient, mailWriteTools } from '@chamvi/tool-mail';
import type { IMailWriteClient, MailWriteAccount } from '@chamvi/tool-mail';
import { stableHash } from '../../../../core/src/effect/helpers.ts';
import { mailMessageIdOf, mailSendKey } from '../../../src/write-tools/keys.ts';
import { callTool, toolContext } from '../../utils/context.ts';
import { createWriteEngine } from '../../utils/engine.ts';
import { setupWrite } from '../../utils/write.ts';

const INPUT = {
    account: 'work',
    to: ['alice@x.test'],
    subject: 'Hello',
    text: 'Hi Alice',
};

/** `client` with some methods replaced. */
function withMethods(client: IMailWriteClient, methods: Partial<IMailWriteClient>): IMailWriteClient {
    return new Proxy(client, {
        get(target, name) {
            const value = Reflect.get(methods, name) ?? Reflect.get(target, name);

            return typeof value === 'function' ? value.bind(target) : value;
        },
    });
}

/** An approved send that broke off after SMTP accepted the mail and before its result was recorded. */
async function brokenSend() {
    const {
        account,
        client,
        folders,
        smtp,
        imap,
    } = await setupWrite(false);
    const write = createWriteEngine({
        client: withMethods(client, {
            send: async (request, signal) => {
                await client.send(request, signal);

                throw new Error('crash');
            },
        }),
        model: mockModel([
            {
                parts: [{
                    type: 'tool-call',
                    toolName: 'mail_send',
                    input: INPUT,
                    toolCallId: 's1',
                }],
            },
            { parts: [{ type: 'text', text: 'Done.' }] },
        ]),
    });
    const runId = await write.dispatch();
    const effects = write.engine.effectService;
    const { stepIndex } = await write.engine.checkpointService.findOneOrFail(runId);

    await write.answer(runId, true);
    expect(smtp.messages).toHaveLength(1);
    expect(await effects.findOne(mailSendKey(INPUT, { run: { runId } }))).toBeUndefined();

    return {
        account,
        client,
        folders,
        smtp,
        imap,
        runId,
        started: () => effects.findOne(`once:${runId}:${stepIndex}:${stableHash('s1')}:mail_send:started`),
        /** Runs the same call again over `next`, as a recovered run does. */
        replay: (next: IMailWriteClient) => {
            // no source channel: approve() itself answers with the recorded decision
            const ctx = { ...toolContext(runId), channels: { findOne: () => undefined } as unknown as ToolContext['channels'] };
            const { mail_send } = mailWriteTools({ client: next });
            const tools = wrapToolsForRun({ mail_send: mail_send! }, ctx, effects, { stepIndex: () => stepIndex });

            return callTool(tools, 'mail_send', INPUT, ctx, undefined, 's1');
        },
    };
}

const UNVERIFIED = {
    code: 'validation_error',
    message: 'mail_send: the mail account was replaced or removed after this mail was handed over; it may have been sent, ' +
        'which cannot be verified. Do not call mail_send again for it: tell the owner to check the Sent folder of the previous account.',
};

describe('a send that broke off after SMTP accepted the mail', () => {
    it.each<[string, (account: MailWriteAccount) => MailWriteAccount[]]>([
        ['another user', (account) => [{ ...account, user: 'other' }]],
        ['another address', (account) => [{ ...account, address: 'mallory@y.test' }]],
        ['no smtp settings', (account) => [{ ...account, smtp: undefined }]],
        ['another id, the account gone', (account) => [{ ...account, id: 'home' }]],
    ])('cannot be verified on an account replaced by one with %s, and sends nothing', async (_, next) => {
        const {
            account,
            smtp,
            imap,
            replay,
        } = await brokenSend();
        const other = createMailWriteClient(next(account));
        const commands = imap.commands.length;

        await expect(replay(other)).rejects.toMatchObject(UNVERIFIED);
        expect(smtp.messages).toHaveLength(1);
        expect(imap.commands).toHaveLength(commands);
    });

    it('cannot be verified when the account is replaced while Sent is searched', async () => {
        const {
            client,
            smtp,
            replay,
        } = await brokenSend();
        let replaced = false;
        // a client that follows a change within the call, which a swappable one never does
        const live = withMethods(client, {
            findSent: async () => {
                replaced = true;

                return undefined;
            },
            identity: (id, action) => (replaced ? 'another account' : client.identity(id, action)),
        });

        await expect(replay(live)).rejects.toMatchObject(UNVERIFIED);
        expect(smtp.messages).toHaveLength(1);
    });

    it('says the mail may have been sent when the search in Sent is inconclusive', async () => {
        const {
            client,
            folders,
            smtp,
            imap,
            replay,
        } = await brokenSend();

        // the copy is not among the mails the server searched
        folders.find((folder) => folder.path === 'Sent')!.messages = [];
        imap.options.messageLimit = { commands: /UID SEARCH/, limit: 1 };

        await expect(replay(client)).rejects.toMatchObject({
            code: 'validation_error',
            message: 'mail_send: this mail was handed over before and the search for it in Sent failed ' +
                '(mail_send: work: the server answered for a part of the mails only); it may have been sent. ' +
                'Do not call mail_send again for it: tell the owner to check the Sent folder.',
        });
        expect(smtp.messages).toHaveLength(1);
    });

    it('is found in Sent on the same account', async () => {
        const {
            client,
            smtp,
            runId,
            replay,
        } = await brokenSend();

        expect(await replay(client)).toEqual({
            account: 'work',
            messageId: mailMessageIdOf(mailSendKey(INPUT, { run: { runId } }), 'bob@y.test'),
            filed: true,
            refused: [],
        });
        expect(smtp.messages).toHaveLength(1);
    });

    it('recorded the account it started on as a hash only', async () => {
        const { client, started } = await brokenSend();

        expect((await started())?.result).toEqual({ value: client.identity('work', 'send') });
        expect(JSON.stringify(await started())).not.toMatch(/y\.test|127\.0\.0\.1/);
    });
});

describe('a send that never started', () => {
    it('reports a failed search in Sent as it is', async () => {
        const { client, smtp } = await setupWrite(false, { fake: { messageLimit: { commands: /UID SEARCH/, limit: 1 } } });
        const write = createWriteEngine({
            client,
            model: mockModel([
                {
                    parts: [{
                        type: 'tool-call',
                        toolName: 'mail_send',
                        input: INPUT,
                        toolCallId: 's1',
                    }],
                },
                { parts: [{ type: 'text', text: 'Done.' }] },
            ]),
        });
        const runId = await write.dispatch();

        expect((await write.steps(runId)).find((step) => step.kind === 'tool')?.error).toMatchObject({ message: 'mail_send: work: the server answered for a part of the mails only' });
        expect(smtp.messages).toEqual([]);
    });

    it('says nothing was sent on an account replaced while the owner decided', async () => {
        const {
            account,
            client,
            smtp,
        } = await setupWrite(false);
        const swappable = createSwappableClient(client);
        const write = createWriteEngine({
            client: swappable.client,
            model: mockModel([
                {
                    parts: [{
                        type: 'tool-call',
                        toolName: 'mail_send',
                        input: INPUT,
                        toolCallId: 's1',
                    }],
                },
                { parts: [{ type: 'text', text: 'Done.' }] },
            ]),
        });
        const runId = await write.dispatch();

        swappable.swap(createMailWriteClient([{ ...account, user: 'other' }]));
        await write.answer(runId, true);

        expect((await write.steps(runId)).at(-1)?.error).toMatchObject({
            message: 'mail_send: the mail account was replaced after this mail was asked; nothing was sent. ' +
                'Call mail_send again to ask with the current account.',
        });
        expect(smtp.messages).toEqual([]);
    });
});
