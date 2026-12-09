/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { ErrorCode, isBaseError } from '@rapiq/core';

/**
 * Whether a rapiq adapter error is the client's to fix: a malformed value
 * (e.g. on a related uuid column), an operator the SQL adapter cannot
 * render, or a filter feature it cannot render (`filters:size`,
 * `filters:mod`, `regexp`). A refusal of how the query builder was set up
 * (`groups:builder`, `aggregates:fan-out`, `key-value:*`, a key resolver,
 * which carries an issue too) is a server fault and stays one.
 */
export function isClientQueryError(error: unknown): boolean {
    if (!isBaseError(error)) {
        return false;
    }

    if (error.code === ErrorCode.KEY_VALUE_INVALID || error.code === ErrorCode.OPERATOR_UNSUPPORTED) {
        return true;
    }

    if (error.code !== ErrorCode.FEATURE_UNSUPPORTED || !('feature' in error)) {
        return false;
    }

    const { feature } = error;

    // the regex operator on a backend without one is tagged `regexp`
    return typeof feature === 'string' &&
        (feature === 'regexp' || (feature.startsWith('filters:') && !feature.startsWith('filters:key-resolver')));
}
