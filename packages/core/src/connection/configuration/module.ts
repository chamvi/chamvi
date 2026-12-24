/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { ConnectionSettingsView } from '@chamvi/core-kit';
import { buildConnectionSettingsView, listConnectionTargets } from './helpers/index.ts';
import type { ConnectionConfigServiceContext, ConnectionTarget, IConnectionConfigService } from './types.ts';

/** The configuration rules over the connection types, the config store and the stored rows. */
export class ConnectionConfigService implements IConnectionConfigService {
    protected ctx: ConnectionConfigServiceContext;

    constructor(ctx: ConnectionConfigServiceContext) {
        this.ctx = ctx;
    }

    getTargets(): Promise<ConnectionTarget[]> {
        return listConnectionTargets(this.ctx);
    }

    describe(target: ConnectionTarget): Promise<ConnectionSettingsView> {
        return buildConnectionSettingsView(this.ctx, target);
    }
}
