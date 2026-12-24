/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    ChamviError,
    ErrorCode,
    isChamviError,
    isStorageError,
} from '@chamvi/errors';
import type { ClockTimer, IClock } from '../../../clock/types.ts';
import type { ConnectionTestContext, ConnectionTypeDefinition, ConnectionValues } from '../../types.ts';
import { CONNECTION_TEST_MESSAGE_MAX_LENGTH, CONNECTION_TEST_TIMEOUT_MS } from '../constants.ts';

/**
 * Runs a test within CONNECTION_TEST_TIMEOUT_MS on the clock: the test's signal aborts,
 * and a test that ignores it still ends here.
 */
export async function runConnectionTest(
    clock: IClock,
    test: NonNullable<ConnectionTypeDefinition['test']>,
    values: ConnectionValues,
    outer: AbortSignal,
    context: ConnectionTestContext,
): Promise<void> {
    const controller = new AbortController();
    let timer: ClockTimer | undefined;
    const deadline = new Promise<never>((_resolve, reject) => {
        timer = clock.setTimeout(() => {
            const error = new ChamviError({ message: 'The connection test timed out.', code: ErrorCode.TIMEOUT });

            controller.abort(error);
            reject(error);
        }, CONNECTION_TEST_TIMEOUT_MS);
        timer.unref?.();
    });

    try {
        await Promise.race([test(values, AbortSignal.any([outer, controller.signal]), context), deadline]);
    } finally {
        timer?.clear();
    }
}

/** Every failure's message is shown to an operator: only ours (no storage error), with the saved secrets removed. */
export function connectionTestFailureMessage(error: unknown, secrets: readonly string[]): string {
    if (!isChamviError(error) || isStorageError(error)) {
        return 'The connection test failed.';
    }

    // one pass over the original message, the longest secret first: a secret that is part of
    // another one must not cut it and leave the rest readable
    const pattern = secrets
        .filter((secret) => secret.length > 0)
        .toSorted((a, b) => b.length - a.length)
        .map((secret) => RegExp.escape(secret))
        .join('|');

    if (pattern.length === 0) {
        return error.message.slice(0, CONNECTION_TEST_MESSAGE_MAX_LENGTH);
    }

    return error.message
        .replaceAll(new RegExp(pattern, 'g'), '[secret]')
        .slice(0, CONNECTION_TEST_MESSAGE_MAX_LENGTH);
}
