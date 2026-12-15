/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { MigrationPlan } from 'typeorm-extension';

/**
 * What a run still has to do, by migration name in its order: the legacy
 * migrations, the baseline it adopts (recorded, not run), the pending ones.
 * A plan without pending migrations can still have the baseline to record.
 */
export function outstandingMigrations(plan: MigrationPlan): string[] {
    return [
        ...plan.legacy,
        ...(plan.adopt && plan.source.baseline ? [plan.source.baseline] : []),
        ...plan.pending,
    ].map((migration) => migration.name);
}
