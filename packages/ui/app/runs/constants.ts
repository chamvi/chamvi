/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { RUN_LIST_SORT_FIELDS } from '@chamvi/core-kit';
import type { RunListFields, RunStatusLiteral } from '@chamvi/core-kit';
import { TranslatorTranslationNamespace, TranslatorTranslationRunKey } from '@chamvi/i18n';
import type { TranslateInput } from '@chamvi/ui-kit';
import { defineSchema } from '@rapiq/core';
import type { Schema } from '@rapiq/core';

export const RUN_LIST_POLL_MS = 5000;

export const RUN_LIST_PAGE_SIZE = 25;

/**
 * What the runs page reads from its route query: the agent and status filters
 * and the creation order. A `createdAt` filter is allowed but not read: rapiq
 * refuses a whole filter expression that names a field outside the list.
 */
export const RUN_ROUTE_QUERY_SCHEMA: Schema<Pick<RunListFields, 'agent' | 'status' | 'createdAt'>> = defineSchema({
    filters: { allowed: ['agent', 'createdAt', 'status'] },
    sorts: { allowed: [...RUN_LIST_SORT_FIELDS] },
    types: { agent: 'string' },
});

/** The runs page's status counters refresh slower than the list: three requests per pass. */
export const RUN_COUNTS_POLL_MS = 15_000;

export const RUN_STATUSES: readonly RunStatusLiteral[] = ['queued', 'running', 'waiting', 'completed', 'failed', 'cancelled', 'interrupted'];

export const SETTLED_STATUSES: readonly RunStatusLiteral[] = ['completed', 'failed', 'cancelled'];

export const CANCELABLE_STATUSES: readonly RunStatusLiteral[] = ['queued', 'running', 'waiting', 'interrupted'];

const DISPATCHED_FROM: TranslateInput = { namespace: TranslatorTranslationNamespace.RUN, key: TranslatorTranslationRunKey.DISPATCHED_FROM };

/** How the run page names a run's parent, by `trigger.parent.kind`. */
export const PARENT_LABELS: Readonly<Record<string, TranslateInput>> = { dispatch: DISPATCHED_FROM };

/** The run page's static texts (`RUN` keys): the meters, the timeline. */
export const RUN_VIEW_TEXTS = [
    TranslatorTranslationRunKey.TRIGGER,
    TranslatorTranslationRunKey.STEPS,
    TranslatorTranslationRunKey.TOKENS,
    TranslatorTranslationRunKey.TIME,
    TranslatorTranslationRunKey.STEP_IN,
    TranslatorTranslationRunKey.ENVELOPE,
    TranslatorTranslationRunKey.MODEL_TURN,
    TranslatorTranslationRunKey.STREAMING,
    TranslatorTranslationRunKey.LABEL_OUTPUT,
] as const;

/** The most dispatched runs the run page lists (one page, newest first). */
export const RUN_CHILDREN_LIMIT = 100;

/** The labels of the run lists' day range shortcuts (`runDatePresets`), by preset key. */
export const RUN_DATE_PRESET_LABELS = {
    today: { namespace: TranslatorTranslationNamespace.RUN, key: TranslatorTranslationRunKey.PRESET_TODAY },
    last7Days: { namespace: TranslatorTranslationNamespace.RUN, key: TranslatorTranslationRunKey.PRESET_LAST_7_DAYS },
    thisMonth: { namespace: TranslatorTranslationNamespace.RUN, key: TranslatorTranslationRunKey.PRESET_THIS_MONTH },
    thisYear: { namespace: TranslatorTranslationNamespace.RUN, key: TranslatorTranslationRunKey.PRESET_THIS_YEAR },
} as const satisfies Record<string, TranslateInput>;
