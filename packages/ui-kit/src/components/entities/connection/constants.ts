/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { ConnectionStatus } from '@chamvi/core-kit';
import { TranslatorTranslationConnectionKey, TranslatorTranslationNamespace } from '@chamvi/i18n';
import type { ConnectionBadgeDefinition } from './types.ts';

const label = (key: TranslatorTranslationConnectionKey) => ({ namespace: TranslatorTranslationNamespace.CONNECTION, key });

/** How often the list (and a reader's detail, which has no stream) refreshes. */
export const CONNECTIONS_POLL_MS = 15_000;

/** How long a form follows a bot that neither connects nor gives up after a change was applied. */
export const BOT_START_FOLLOW_MS = 120_000;

/** Every `ConnectionStatus` as a chip; an unknown one renders as is, muted. */
export const STATUS_BADGES: Record<ConnectionStatus, ConnectionBadgeDefinition> = {
    disconnected: { label: label(TranslatorTranslationConnectionKey.STATUS_DISCONNECTED), tone: 'cancelled' },
    pairing: { label: label(TranslatorTranslationConnectionKey.STATUS_PAIRING), tone: 'waiting' },
    connecting: { label: label(TranslatorTranslationConnectionKey.STATUS_CONNECTING), tone: 'running' },
    connected: { label: label(TranslatorTranslationConnectionKey.STATUS_CONNECTED), tone: 'completed' },
    logged_out: { label: label(TranslatorTranslationConnectionKey.STATUS_LOGGED_OUT), tone: 'failed' },
    held_elsewhere: { label: label(TranslatorTranslationConnectionKey.STATUS_HELD_ELSEWHERE), tone: 'waiting' },
    failed: { label: label(TranslatorTranslationConnectionKey.STATUS_FAILED), tone: 'failed' },
};
