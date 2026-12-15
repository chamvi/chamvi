/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { TranslatorTranslationApprovalKey } from '../../constants/index.ts';
import type { NamespaceTranslations } from '../../types.ts';

/** `{name}` (single braces) is an `<ITranslateT>` slot for inline markup, `{{name}}` plain data. */
export const TranslatorTranslationApprovalEnglish : NamespaceTranslations<`${TranslatorTranslationApprovalKey}`> = {
    [TranslatorTranslationApprovalKey.ALREADY_ANSWERED]: 'Already answered, expired or moved on',
    [TranslatorTranslationApprovalKey.ANSWERED]: '{{message}} · run {{id}}',
    [TranslatorTranslationApprovalKey.ANSWER_FAILED]: 'The answer failed',
    [TranslatorTranslationApprovalKey.ANSWER_FORBIDDEN]: 'Answering needs {permission} for {{agent}}.',
    [TranslatorTranslationApprovalKey.ANSWER_HINT]: 'Approving or denying queues the run again.',
    [TranslatorTranslationApprovalKey.ANSWER_REFUSED]: 'Answering this approval needs {{permission}} for {{agent}}',
    [TranslatorTranslationApprovalKey.APPROVED]: 'Approved',
    [TranslatorTranslationApprovalKey.APPROVED_BY]: 'Approved {by}',
    [TranslatorTranslationApprovalKey.APPROVED_BY_REASON]: 'Approved {by} {reason}',
    [TranslatorTranslationApprovalKey.APPROVED_REASON]: 'Approved {reason}',
    [TranslatorTranslationApprovalKey.CHOOSE_MANY]: 'Choose one or more',
    [TranslatorTranslationApprovalKey.CHOOSE_ONE]: 'Choose one',
    [TranslatorTranslationApprovalKey.DECIDED_BY]: '{message} {by}',
    [TranslatorTranslationApprovalKey.DECIDED_BY_REASON]: '{message} {by}{reason}',
    [TranslatorTranslationApprovalKey.DECIDED_REASON]: '{message}{reason}',
    [TranslatorTranslationApprovalKey.DENIED]: 'Denied',
    [TranslatorTranslationApprovalKey.DENIED_BY]: 'Denied {by}',
    [TranslatorTranslationApprovalKey.DENIED_BY_REASON]: 'Denied {by} {reason}',
    [TranslatorTranslationApprovalKey.DENIED_REASON]: 'Denied {reason}',
    [TranslatorTranslationApprovalKey.DETAILS]: 'Details',
    [TranslatorTranslationApprovalKey.EMPTY_TEXT]: 'Every paused tool call has an answer. New ones appear here and in the channel that asked.',
    [TranslatorTranslationApprovalKey.EMPTY_TITLE]: 'Nothing waiting for you',
    [TranslatorTranslationApprovalKey.EXPIRES_IN]: 'Expires in',
    [TranslatorTranslationApprovalKey.INBOX_FORBIDDEN]: 'Listing waiting runs needs {runRead}. An approval link still opens a run of an agent you may run ({agentRun}).',
    [TranslatorTranslationApprovalKey.INBOX_ONLY]: 'inbox only',
    [TranslatorTranslationApprovalKey.LEDE]: 'Tool calls waiting for a person. Approving or denying queues the run again; the model sees your reason.',
    [TranslatorTranslationApprovalKey.LINKED_LABEL]: 'Linked approval: {{title}}, run {{id}}',
    [TranslatorTranslationApprovalKey.LINK_EXPIRED]: 'This approval expired; the engine denies it on its next poll.',
    [TranslatorTranslationApprovalKey.LINK_FAILED]: 'Run {{id}} could not be loaded: {{message}}',
    [TranslatorTranslationApprovalKey.LINK_FORBIDDEN]: 'Answering this approval needs {{permission}} for {{agent}}, which you do not hold.',
    [TranslatorTranslationApprovalKey.LINK_NOT_FOUND]: 'Run {{id}} was not found.',
    [TranslatorTranslationApprovalKey.LINK_NOT_WAITING]: 'This run no longer waits on this approval: it is {{status}} now.',
    [TranslatorTranslationApprovalKey.LINK_OTHER_APPROVAL]: 'This run now waits on another approval ({{tool}}); it is listed below.',
    [TranslatorTranslationApprovalKey.LINK_UNREADABLE]: 'Run {{id}} is not readable with your permissions ({{runRead}} or {{agentRun}} for its agent).',
    [TranslatorTranslationApprovalKey.META_NOTIFIED]: 'notified',
    [TranslatorTranslationApprovalKey.META_REQUESTED]: 'requested',
    [TranslatorTranslationApprovalKey.NOT_SENT]: 'not sent (retrying)',
    [TranslatorTranslationApprovalKey.NO_DETAILS]: 'No details given.',
    [TranslatorTranslationApprovalKey.OPEN_RUN]: 'Open run {{id}}',
    [TranslatorTranslationApprovalKey.REASON]: ': “{{reason}}”',
    [TranslatorTranslationApprovalKey.REASON_LABEL]: 'Reason (optional, sent to the model)',
    [TranslatorTranslationApprovalKey.REASON_PLACEHOLDER]: 'Why, in one line',
    [TranslatorTranslationApprovalKey.RUN_LINE]: '{agent} · run {id}',
    [TranslatorTranslationApprovalKey.SELECT_ALL]: 'Select all',
    [TranslatorTranslationApprovalKey.TAINT_WARNING]: 'This run consumed untrusted content. Review this request carefully before approving.',
    [TranslatorTranslationApprovalKey.THEN_DENIED]: 'then denied',
};
