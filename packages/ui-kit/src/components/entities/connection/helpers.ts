/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { TranslateSyncFn } from '@ilingo/vue';
import type { ConnectionStatus } from '@chamvi/core-kit';
import { TranslatorTranslationConnectionKey, TranslatorTranslationNamespace } from '@chamvi/i18n';
import { STATUS_BADGES } from './constants.ts';
import type { ConnectionWire } from '@chamvi/http-kit';
import type { ConnectionBadge } from './types.ts';

function connectionText(translate: TranslateSyncFn, key: TranslatorTranslationConnectionKey, data?: Record<string, unknown>): string {
    return translate({
        namespace: TranslatorTranslationNamespace.CONNECTION,
        key,
        ...(data ? { data } : {}),
    });
}

export function statusBadge(status: ConnectionStatus, translate: TranslateSyncFn): ConnectionBadge {
    if (!Object.hasOwn(STATUS_BADGES, status)) {
        // a status the kit does not know is wire data: shown as it came
        return { label: String(status), tone: 'queued' };
    }

    const badge = STATUS_BADGES[status];

    return { label: translate(badge.label), tone: badge.tone };
}

/**
 * The chip of a connection: what its configuration lacks first, then a
 * connection with nothing running in this process (no failure: mail and
 * calendar never hold one) as `configured`, else its live status.
 */
export function connectionBadge(connection: Pick<ConnectionWire, 'status' | 'state' | 'live'>, translate: TranslateSyncFn): ConnectionBadge {
    if (connection.state === 'not_configured') {
        return { label: connectionText(translate, TranslatorTranslationConnectionKey.STATE_NOT_CONFIGURED), tone: 'cancelled' };
    }

    if (connection.state === 'incomplete') {
        return { label: connectionText(translate, TranslatorTranslationConnectionKey.STATE_INCOMPLETE), tone: 'waiting' };
    }

    if (connection.state === 'failed') {
        return { label: connectionText(translate, TranslatorTranslationConnectionKey.STATE_FAILED), tone: 'failed' };
    }

    if (connection.state === 'configured' && connection.live === false) {
        return { label: connectionText(translate, TranslatorTranslationConnectionKey.STATE_CONFIGURED), tone: 'completed' };
    }

    return statusBadge(connection.status, translate);
}

/** What keeps a connection from working, in words, when its configuration does; `undefined` when nothing does. */
export function connectionProblem(connection: Pick<ConnectionWire, 'state' | 'missing' | 'reason'>, translate: TranslateSyncFn): string | undefined {
    if (connection.state === 'not_configured') {
        return connectionText(translate, TranslatorTranslationConnectionKey.PROBLEM_NOT_CONFIGURED);
    }

    if (connection.state === 'failed') {
        return connection.reason ?
            connectionText(translate, TranslatorTranslationConnectionKey.PROBLEM_FAILED_REASON, { reason: connection.reason }) :
            connectionText(translate, TranslatorTranslationConnectionKey.PROBLEM_FAILED);
    }

    if (connection.state !== 'incomplete') {
        return undefined;
    }

    if (connection.reason) {
        return connectionText(translate, TranslatorTranslationConnectionKey.PROBLEM_INCOMPLETE_REASON, { reason: connection.reason });
    }

    return connection.missing?.length ?
        connectionText(translate, TranslatorTranslationConnectionKey.PROBLEM_INCOMPLETE_MISSING, { missing: connection.missing.join(', ') }) :
        connectionText(translate, TranslatorTranslationConnectionKey.PROBLEM_INCOMPLETE);
}
