/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { Run } from '@chamvi/core-kit';

export interface IEnginePeerReceiver {
    /**
     * The receiver's signals to the peer that started a run, for `run`
     * (settled, or an approval pending in it): detached, best effort, never
     * throws (a failure reaches onError).
     */
    onRunEvent(run: Run): void;
    /**
     * The approvals pending in the `waiting` runs `listed` (one tick) and not
     * past their expiry: each notification to a calling peer's `approvals`
     * destination that has no recorded effect is sent again, one after another
     * in one detached pass. A call while a pass runs does nothing: the next
     * tick lists what is left.
     */
    retryNotifications(listed: readonly Run[], now: number): void;
}
