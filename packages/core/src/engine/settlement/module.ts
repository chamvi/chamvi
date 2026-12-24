/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { Run } from '@chamvi/core-kit';
import { onRunSettled } from '../dispatch/module.ts';
import type { EngineSettlementContext, IEngineSettlement } from './types.ts';

export class EngineSettlement implements IEngineSettlement {
    protected readonly ctx: EngineSettlementContext;

    constructor(ctx: EngineSettlementContext) {
        this.ctx = ctx;
    }

    /** Every reaction filters by status itself: an `interrupted` run is published too. */
    async publish(run: Run): Promise<void> {
        this.ctx.emit({ type: 'run.updated', run });
        await this.ctx.reconcileConversation(run);
        this.ctx.remote?.cancelSettled(run);
        this.ctx.peerReceiver?.onRunEvent(run);
        await onRunSettled(this.ctx.dispatch, run);
    }
}
