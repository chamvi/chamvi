/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { TranslateSyncFn } from '@ilingo/vue';
import { createDateRangePresets, toDateInput } from '@vuecs/forms';
import type { DateRangePreset } from '@vuecs/forms';
import { RUN_DATE_PRESET_LABELS } from '../constants.ts';

/** The day range shortcuts of the run lists: today, then vuecs' last 7 days, this month and this year. */
export function runDatePresets(translate: TranslateSyncFn): DateRangePreset[] {
    return [
        {
            key: 'today',
            label: translate(RUN_DATE_PRESET_LABELS.today),
            resolve: (now) => ({ from: toDateInput(now), to: toDateInput(now) }),
        },
        ...createDateRangePresets({
            last7Days: translate(RUN_DATE_PRESET_LABELS.last7Days),
            thisMonth: translate(RUN_DATE_PRESET_LABELS.thisMonth),
            thisYear: translate(RUN_DATE_PRESET_LABELS.thisYear),
        }),
    ];
}
