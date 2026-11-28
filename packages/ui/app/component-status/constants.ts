/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { TranslatorTranslationCommonKey, TranslatorTranslationComponentKey, TranslatorTranslationNamespace } from '@chamvi/i18n';
import type { TranslateInput } from '@chamvi/ui-kit';
import type { ComponentState, ComponentTimeKey } from './types.ts';

/** Refresh so the pass times and the running state stay current. */
export const COMPONENTS_POLL_MS = 15_000;

/** The time columns of the components table, in order. */
export const COMPONENT_TIME_COLUMNS: ReadonlyArray<{ key: ComponentTimeKey; label: TranslateInput }> = [
    { key: 'lastSuccessAt', label: { namespace: TranslatorTranslationNamespace.COMPONENT, key: TranslatorTranslationComponentKey.LAST_SUCCESS } },
    { key: 'lastErrorAt', label: { namespace: TranslatorTranslationNamespace.COMPONENT, key: TranslatorTranslationComponentKey.LAST_ERROR } },
    { key: 'lastRunAt', label: { namespace: TranslatorTranslationNamespace.COMMON, key: TranslatorTranslationCommonKey.LAST_RUN } },
    { key: 'runningSince', label: { namespace: TranslatorTranslationNamespace.COMPONENT, key: TranslatorTranslationComponentKey.RUNNING_SINCE } },
];

/** The status column's text per state. */
export const COMPONENT_STATE_LABELS: Record<ComponentState['label'], TranslateInput> = {
    running: { namespace: TranslatorTranslationNamespace.COMPONENT, key: TranslatorTranslationComponentKey.STATUS_RUNNING },
    failing: { namespace: TranslatorTranslationNamespace.COMPONENT, key: TranslatorTranslationComponentKey.STATUS_FAILING },
    healthy: { namespace: TranslatorTranslationNamespace.COMPONENT, key: TranslatorTranslationComponentKey.STATUS_HEALTHY },
    idle: { namespace: TranslatorTranslationNamespace.COMPONENT, key: TranslatorTranslationComponentKey.STATUS_IDLE },
};
