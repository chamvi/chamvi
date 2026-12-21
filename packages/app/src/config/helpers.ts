/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { AppConfig, ApprovalRef } from './types.ts';

/**
 * The token-less UI approval link (`<publicUrl><basePath>/ui/approvals?run=&approval=`),
 * or undefined without PUBLIC_URL.
 */
export function approvalUrlOf(config: AppConfig): ((ref: ApprovalRef) => string) | undefined {
    const { publicUrl, basePath } = config.http;

    if (typeof publicUrl === 'undefined') {
        return undefined;
    }

    return ({ runId, approvalId }) => `${publicUrl}${basePath}/ui/approvals` +
        `?run=${encodeURIComponent(runId)}&approval=${encodeURIComponent(approvalId)}`;
}
