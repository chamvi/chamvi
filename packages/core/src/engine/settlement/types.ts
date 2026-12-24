/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { Run } from '@chamvi/core-kit';
import type { EngineContext } from '../context/types.ts';
import type { DispatchEngineContext } from '../dispatch/types.ts';
import type { IEngineRemote } from '../remote/caller/types.ts';
import type { IEnginePeerReceiver } from '../remote/receiver/types.ts';

/** What follows a write that settled a run or ended its execution (internal). */
export interface IEngineSettlement {
    /**
     * After a write that settled a run or ended its execution: the local
     * `run.updated` event, then every reaction, in order.
     */
    publish(run: Run): Promise<void>;
}

/** What EngineSettlement needs from the engine (internal). */
export type EngineSettlementContext = Pick<EngineContext, 'emit'> & {
    /** Reconciles a settled run's conversation. */
    reconcileConversation(run: Run): Promise<void>;
    remote?: Pick<IEngineRemote, 'cancelSettled'>;
    peerReceiver?: Pick<IEnginePeerReceiver, 'onRunEvent'>;
    dispatch: DispatchEngineContext;
};
