/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { RunStatusLiteral } from '@chamvi/core-kit';
import { TranslatorTranslationNamespace, TranslatorTranslationRunKey } from '@chamvi/i18n';
import type { TranslateInput } from '@chamvi/ui-kit';

export const RUN_LIST_POLL_MS = 5000;

export const RUN_LIST_PAGE_SIZE = 25;

/** The runs page's status counters refresh slower than the list: three requests per pass. */
export const RUN_COUNTS_POLL_MS = 15_000;

export const RUN_STATUSES: readonly RunStatusLiteral[] = ['queued', 'running', 'waiting', 'completed', 'failed', 'cancelled', 'interrupted'];

export const SETTLED_STATUSES: readonly RunStatusLiteral[] = ['completed', 'failed', 'cancelled'];

export const CANCELABLE_STATUSES: readonly RunStatusLiteral[] = ['queued', 'running', 'waiting', 'interrupted'];

/** The agent filter's "all agents" option (a select option may not be empty). */
export const ALL_AGENTS = '*';

const DISPATCHED_FROM: TranslateInput = { namespace: TranslatorTranslationNamespace.RUN, key: TranslatorTranslationRunKey.DISPATCHED_FROM };

/** How the run page names a run's parent, by `trigger.parent.kind`. */
export const PARENT_LABELS: Readonly<Record<string, TranslateInput>> = { dispatch: DISPATCHED_FROM };

/** The run page's static texts (`RUN` keys): the facts, the meters, the timeline. */
export const RUN_VIEW_TEXTS = [
    TranslatorTranslationRunKey.FACT_AGENT,
    TranslatorTranslationRunKey.TRIGGER,
    TranslatorTranslationRunKey.FACT_SUBTREE,
    TranslatorTranslationRunKey.FACT_KEY,
    TranslatorTranslationRunKey.FACT_INVOKER,
    TranslatorTranslationRunKey.FACT_STARTED,
    TranslatorTranslationRunKey.FACT_FINISHED,
    TranslatorTranslationRunKey.FACT_LIVE,
    TranslatorTranslationRunKey.LIVE_ON,
    TranslatorTranslationRunKey.LIVE_OFF,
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
