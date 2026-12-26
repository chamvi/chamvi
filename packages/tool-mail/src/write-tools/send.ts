/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { Tool } from 'ai';
import { isObject } from 'smob';
import { ValidationError } from '@chamvi/errors';
import { 
    ToolDeniedError, 
    answeredApproval, 
    defineEffectTool, 
    effectMarker, 
    once, 
} from '@chamvi/core';
import type { ApprovalDecision, ApprovalRequestInput, ToolContext } from '@chamvi/core';
import { objectSchema, signalOf } from '../tools/asserts/index.ts';
import type { IMailWriteClient, MailSendResult, MailWriteAccountView } from '../write-client/types.ts';
import { askMailApproval, sendApprovalOf } from './approval.ts';
import { parseMailSendInput } from './asserts.ts';
import {
    MAIL_SEND_MAX_RECIPIENTS,
    MAIL_SEND_REQUEST_ONCE,
    MAIL_SEND_SUBJECT_MAX_CHARS,
    MAIL_SEND_TEXT_MAX_CHARS,
} from './constants.ts';
import { mailMessageIdOf, mailSendKey } from './keys.ts';
import {
    assertMailAccountIdentified,
    assertSendVerifiable,
    isMailAccountReplaced,
    mailAccountRecordOf,
    recordSendStarted,
    sentLookupError,
} from './limit.ts';
import type { MailSendInput, MailWriteClientSource } from './types.ts';

const ADDRESSES = {
    type: 'array',
    items: { type: 'string', minLength: 3 },
} as const;

/** The owner's decision; a request the source chat cannot show is the model's to shorten. */
async function decisionOf(ctx: ToolContext, request: ReturnType<typeof sendApprovalOf>): Promise<ApprovalDecision> {
    try {
        return await askMailApproval(ctx, request);
    } catch (error) {
        if (error instanceof ValidationError) {
            throw new ValidationError(`${error.message} The approval does not fit this chat: shorten the mail and call mail_send again; nothing was sent.`);
        }

        throw error;
    }
}

/** The account a send input names; '' for a malformed one (the tool refuses it). */
function sendAccountOf(input: unknown): string {
    return isObject(input) && typeof input.account === 'string' ? input.account : '';
}

/** The account `id`; a ValidationError for an unknown one and one that cannot send. */
function sendingAccountOf(client: IMailWriteClient, id: string): MailWriteAccountView {
    const view = client.account(id);

    if (!view) {
        throw new ValidationError(`mail_send: account "${id}" is unknown: see mail_accounts.`);
    }

    if (!view.smtp) {
        throw new ValidationError(`mail_send: account "${view.id}" has no smtp settings and cannot send.`);
    }

    return view;
}

/**
 * Refuses a send whose account was replaced since the call was first made, or is not identified: the same address on
 * another server or user is another account, whose Sent folder was not searched either.
 */
async function assertSendAccount(source: MailWriteClientSource, ctx: ToolContext, account: string): Promise<void> {
    if (await isMailAccountReplaced(source, ctx, account, 'send')) {
        await assertSendVerifiable(source, ctx, account);

        throw new ValidationError('mail_send: the mail account was replaced after this mail was asked; nothing was sent. ' +
            'Call mail_send again to ask with the current account.');
    }

    assertMailAccountIdentified(source, ctx, account, 'send');
}

/** The sender an approval request shows: the first line of its body (`sendApprovalOf()`). */
function senderLineOf(request: Pick<ApprovalRequestInput, 'body'>): string | undefined {
    return request.body?.split('\n', 1)[0];
}

export function mailSendTool(source: MailWriteClientSource): Tool<MailSendInput, MailSendResult> {
    return defineEffectTool<MailSendInput, MailSendResult>({
        // it always asks the owner itself, with the whole mail
        trust: { guardWhenTainted: false },
        description: 'Send one plain-text mail from a mail account that can send. The owner always approves the exact ' +
            'mail first (sender, every recipient, subject and the whole text); nothing is sent before that, and a ' +
            'denial is final for this mail. When the approval is too long for the chat, shorten the mail and call ' +
            'mail_send again. Addresses are bare (alice@example.com): no display names, no lists. With inReplyTo (a ' +
            'mail id from mail_search, mail_get or mail_thread) the mail answers that mail in its thread; write the ' +
            'subject yourself (Re: ...). The result lists in refused the recipients the server did not take: tell ' +
            'the owner they did not get the mail. When it fails saying the mail may have been sent, never call ' +
            'mail_send again for it: tell the owner to check the Sent folder.',
        inputSchema: objectSchema<MailSendInput>({
            account: {
                type: 'string',
                minLength: 1,
                description: 'The account to send from, from mail_accounts.',
            },
            to: {
                ...ADDRESSES,
                minItems: 1,
                description: `Recipients (to, cc and bcc together at most ${MAIL_SEND_MAX_RECIPIENTS}).`,
            },
            cc: { ...ADDRESSES, description: 'Copy recipients.' },
            bcc: { ...ADDRESSES, description: 'Blind copy recipients: not shown to the others.' },
            subject: {
                type: 'string',
                minLength: 1,
                maxLength: MAIL_SEND_SUBJECT_MAX_CHARS,
                description: 'One line.',
            },
            text: {
                type: 'string',
                minLength: 1,
                maxLength: MAIL_SEND_TEXT_MAX_CHARS,
                description: 'The plain-text body.',
            },
            inReplyTo: {
                type: 'string',
                minLength: 1,
                description: 'The id of the mail this one answers.',
            },
        }, ['account', 'to', 'subject', 'text']),
        // before a hook or the outbound gate asks: an approval holds for this account only
        prepare: (input, ctx) => mailAccountRecordOf(source, ctx, sendAccountOf(input), 'send'),
        effectKey: (input, ctx) => mailSendKey(input, ctx),
        // a send whose record never landed: its copy in Sent (fail closed: a failed search throws)
        alreadyApplied: async (key, input, ctx) => {
            const mail = parseMailSendInput(input);
            const client = source(ctx);
            const view = client.account(mail.account);

            // replaced while the owner decided: execute reads the answer first, and refuses an approved send
            if (await isMailAccountReplaced(source, ctx, mail.account, 'send')) {
                await assertSendVerifiable(source, ctx, mail.account);

                return undefined;
            }

            // execute refuses these; the unconfigured client's lookup refuses with its connection error
            if (client.configured !== false && !view?.smtp) {
                return undefined;
            }

            try {
                return await client.findSent(mail.account, {
                    key,
                    messageId: mailMessageIdOf(key, view?.address ?? ''),
                }, ctx.run.signal);
            } catch (error) {
                throw await sentLookupError(ctx, error);
            }
        },
        execute: async (input, { abortSignal, context }) => {
            const mail = parseMailSendInput(input);
            const client = source(context);
            const signal = signalOf(abortSignal, context);
            const replyOf = async () => (mail.inReplyTo !== undefined ? client.replyHeaders(mail.inReplyTo, signal) : undefined);
            // recorded: a resumed call reads the answer before it looks at the account
            const request = await once(context, MAIL_SEND_REQUEST_ONCE, async () => {
                const sender = sendingAccountOf(client, mail.account);

                // replaced while a hook's or the gate's approval waited: the owner is not asked again for nothing
                await assertSendAccount(source, context, mail.account);

                return sendApprovalOf(sender, mail, await replyOf());
            });
            const decision = await decisionOf(context, request);

            if (!decision.approved) {
                const reason = decision.reason ? ` Reason: ${decision.reason}` : '';

                throw new ToolDeniedError(`mail_send: not approved; nothing was sent.${reason}`);
            }

            // replaced during the lookup in Sent: none of the refusals below may say that nothing was sent
            await assertSendVerifiable(source, context, mail.account);

            const shown = await answeredApproval(context);

            // a crash while the answer was recorded lost what the owner was shown
            if (!shown) {
                throw new ValidationError('mail_send: the approval cannot be verified; nothing was sent. Call mail_send again to ask for a new approval.');
            }

            const view = sendingAccountOf(client, mail.account);

            // the account may have been changed while the owner decided: they approved the sender they saw
            if (senderLineOf(shown) !== senderLineOf(sendApprovalOf(view, mail))) {
                throw new ValidationError('mail_send: the sender address of the account changed after the approval was asked; nothing was sent. ' +
                    'Call mail_send again to ask with the new sender.');
            }

            // before the answered mail is read from the account, and again right before the send
            await assertSendAccount(source, context, mail.account);

            const reply = await replyOf();

            await assertSendAccount(source, context, mail.account);
            await recordSendStarted(source, context, mail.account);
            // again: the account may have been replaced while the record was written
            await assertSendAccount(source, context, mail.account);

            const key = mailSendKey(input, context);

            return client.send({
                account: view.id,
                to: mail.to,
                ...(mail.cc && { cc: mail.cc }),
                ...(mail.bcc && { bcc: mail.bcc }),
                subject: mail.subject,
                text: mail.text,
                ...(reply && { reply }),
                messageId: mailMessageIdOf(key, view.address),
                marker: effectMarker(key),
            }, signal);
        },
    });
}
