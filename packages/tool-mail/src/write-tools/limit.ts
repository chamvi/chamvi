/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { InvalidAgentDefinitionError, once, toolPrepared } from '@chamvi/core';
import type { ToolContext, ToolLimit } from '@chamvi/core';
import { ValidationError, isChamviError } from '@chamvi/errors';
import { isObject } from 'smob';
import { parseMailId } from '../client/ids.ts';
import { deleteListingOf, lineOf } from './approval.ts';
import {
    MAIL_ACCOUNT_ONCE,
    MAIL_DELETE_LIMIT_BUCKET,
    MAIL_DELETE_LIMIT_MAX,
    MAIL_DELETE_LIMIT_WINDOW_MS,
    MAIL_DELETE_LISTING_ONCE,
    MAIL_SEND_STARTED_ONCE,
} from './constants.ts';
import type {
    MailAccountRecord,
    MailDeleteInput,
    MailDeleteLimitSettings,
    MailDeleteShown,
    MailWriteClientSource,
} from './types.ts';

/** The distinct string ids of an input; none for a malformed one (the tool refuses it). */
function idsOf(input: unknown): string[] {
    const ids = isObject(input) && Array.isArray(input.ids) ? input.ids : [];

    return [...new Set(ids.filter((id): id is string => typeof id === 'string'))];
}

/**
 * The identity of `account` now, null for an unknown one. A client without the method (one provided on the engine is not
 * checked before) fails the call: without it an approval would be bound to no account.
 */
function identityOf(source: MailWriteClientSource, ctx: ToolContext, account: string, action: 'send' | 'delete'): string | null {
    const client = source(ctx);

    if (typeof client.identity !== 'function') {
        throw new InvalidAgentDefinitionError('The mail write client has no identity(account) method, so an approval cannot be bound ' +
            'to its account; nothing was sent or moved.');
    }

    return client.identity(account, action) || null;
}

/**
 * What the `prepare` of a write tool records: `account` and its identity when the call is first made, before the
 * agent's `beforeToolExecution` hook or the outbound gate asks anyone. No request.
 */
export function mailAccountRecordOf(
    source: MailWriteClientSource,
    ctx: ToolContext,
    account: string,
    action: 'send' | 'delete',
): MailAccountRecord {
    return { account, identity: identityOf(source, ctx, account, action) };
}

/**
 * Whether `account` is another server, user or address (for a `send` also another SMTP server) than when this call was
 * first made: a stored account can be replaced while the owner decides. Compared with what `prepare` recorded. For
 * an account a hook rewrote the input to, the first use in the call records it, so `alreadyApplied` calls this before
 * any approval of `execute` or of a limit, the agent's own included. A call that waited since before `prepare` existed
 * holds that record already, and it wins.
 */
export async function isMailAccountReplaced(
    source: MailWriteClientSource,
    ctx: ToolContext,
    account: string,
    action: 'send' | 'delete',
): Promise<boolean> {
    const prepared = toolPrepared<MailAccountRecord>(ctx);
    const recorded = await once(ctx, MAIL_ACCOUNT_ONCE, async () => (prepared?.account === account ?
        prepared.identity :
        identityOf(source, ctx, account, action)));

    // read after the wait: the account as late as possible before what follows
    return recorded !== identityOf(source, ctx, account, action);
}

/**
 * Refuses (ValidationError) a call on an account the client knows but does not identify: two empty identities compare
 * equal, so an approval would be bound to nothing. An unknown account and a client without accounts refuse by themselves.
 */
export function assertMailAccountIdentified(
    source: MailWriteClientSource,
    ctx: ToolContext,
    account: string,
    action: 'send' | 'delete',
): void {
    const client = source(ctx);

    if (client.configured !== false && client.account(account) && identityOf(source, ctx, account, action) === null) {
        throw new ValidationError(`mail_${action}: the mail client did not identify the account; nothing was ${action === 'send' ? 'sent' : 'moved'}.`);
    }
}

/** Records, right before the mail is handed to SMTP, the identity of the account this call starts to send on. */
export async function recordSendStarted(source: MailWriteClientSource, ctx: ToolContext, account: string): Promise<void> {
    await once(ctx, MAIL_SEND_STARTED_ONCE, async () => identityOf(source, ctx, account, 'send'));
}

/** The identity this call started to send on before (`recordSendStarted()`); undefined when it never did. */
async function findSendStarted(ctx: ToolContext): Promise<{ identity: string | null } | undefined> {
    let missing = false;

    try {
        const identity = await once<string | null>(ctx, MAIL_SEND_STARTED_ONCE, async () => {
            missing = true;

            // a throw records nothing: looking must not take the place of the record of a later start
            throw new ValidationError('mail_send: not started.');
        });

        return { identity };
    } catch (error) {
        if (missing) {
            return undefined;
        }

        throw error;
    }
}

/** The failure of the search in Sent: for a send this call started before, one that says the mail may be out. */
export async function sentLookupError(ctx: ToolContext, error: unknown): Promise<unknown> {
    // an aborted run looks again when it resumes
    if (ctx.run.signal.aborted || !await findSendStarted(ctx)) {
        return error;
    }

    const reason = isChamviError(error) ? ` (${error.message})` : '';

    return new ValidationError(`mail_send: this mail was handed over before and the search for it in Sent failed${reason}; it may have been sent. ` +
        'Do not call mail_send again for it: tell the owner to check the Sent folder.');
}

/**
 * Refuses (ValidationError) a send this call started before on an account that was replaced or removed since: the mail
 * may be out, and the Sent folder that would tell is out of reach.
 */
export async function assertSendVerifiable(source: MailWriteClientSource, ctx: ToolContext, account: string): Promise<void> {
    const started = await findSendStarted(ctx);

    if (started && started.identity !== identityOf(source, ctx, account, 'send')) {
        throw new ValidationError('mail_send: the mail account was replaced or removed after this mail was handed over; it may have been sent, ' +
            'which cannot be verified. Do not call mail_send again for it: tell the owner to check the Sent folder of the previous account.');
    }
}

/** The account the first of `ids` names (the client refuses ids of two accounts); '' for a malformed one. */
export function deleteAccountOf(input: unknown): string {
    try {
        return parseMailId(idsOf(input)[0]).account;
    } catch {
        return '';
    }
}

/**
 * Refuses (ValidationError) a delete whose account was replaced since the call was first made or is not identified. A client without
 * accounts refuses by itself.
 */
export async function assertDeleteAccount(source: MailWriteClientSource, ctx: ToolContext, ids: string[]): Promise<void> {
    const replaced = await isMailAccountReplaced(source, ctx, deleteAccountOf({ ids }), 'delete');

    if (replaced && source(ctx).configured !== false) {
        throw new ValidationError('mail_delete: the mail account was replaced after this delete was asked; nothing was moved in the current account. ' +
            'Find the mails again with mail_search before you call mail_delete again.');
    }

    assertMailAccountIdentified(source, ctx, deleteAccountOf({ ids }), 'delete');
}

/** `<folder> uid <uid>` per id, from the id alone. */
function fallbackListingOf(ids: string[]): string {
    return ids.map((id) => {
        try {
            const parts = parseMailId(id);

            return `${lineOf(parts.folder)} uid ${parts.uid}`;
        } catch {
            return lineOf(id);
        }
    }).join('\n');
}

/**
 * The limit `mail_delete` carries (internal): at most `max` mails (default 20) moved per `windowMs` (default one
 * hour) in `bucket` (default `deletes`), a call weighing its distinct ids, over it an approval with the listing of
 * its mails through the tools' own client. What the owner was shown is recorded per call (`once()`): the ids of a
 * real listing, or null when only the fallback could be shown, so `execute` skips its own checks only after an
 * approval that showed every mail.
 */
export function mailDeleteLimitOf(source: MailWriteClientSource, settings: MailDeleteLimitSettings = {}): ToolLimit<MailDeleteInput> {
    return {
        max: settings.max ?? MAIL_DELETE_LIMIT_MAX,
        windowMs: settings.windowMs ?? MAIL_DELETE_LIMIT_WINDOW_MS,
        bucket: settings.bucket ?? MAIL_DELETE_LIMIT_BUCKET,
        onExceed: 'approve',
        weight: (input) => Math.max(1, idsOf(input).length),
        // the approval's body: the listing, else what the ids alone tell; never a throw
        detail: async (input, ctx: ToolContext) => {
            const ids = idsOf(input);
            const shown = await once<MailDeleteShown | null>(ctx, MAIL_DELETE_LISTING_ONCE, async () => {
                try {
                    const listing = await source(ctx).describe(ids, ctx.run.signal);

                    return {
                        ids: [...listing.mails.map((mail) => mail.id), ...listing.missing],
                        text: deleteListingOf(listing.mails),
                    };
                } catch {
                    return null;
                }
            });

            // asked again in the same call: the recorded listing, so what covers the call is what is shown;
            // a changed input gets what its ids alone tell
            const listed = new Set(shown?.ids ?? []);
            const covered = shown !== null && ids.every((id) => listed.has(id));

            // a record of an earlier version holds the ids only
            return covered && typeof shown?.text === 'string' ? shown.text : fallbackListingOf(ids);
        },
    };
}

/** Whether the limit approval of this call showed every mail of `ids` (read in `execute`, null when it never ran). */
export async function limitListingCovers(ctx: ToolContext, ids: string[]): Promise<boolean> {
    const shown = await once<MailDeleteShown | null>(ctx, MAIL_DELETE_LISTING_ONCE, async () => null);

    if (!shown) {
        return false;
    }

    const listed = new Set(shown.ids);

    return ids.every((id) => listed.has(id));
}
