/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { TranslatorTranslationModelKey, TranslatorTranslationNamespace } from '@chamvi/i18n';
import type { ModelSource } from '@chamvi/core-kit';
import type { TranslateInput } from '@chamvi/ui-kit';

export const MODELS_POLL_MS = 15_000;

/** The connection type of a stored model provider: its connection is `model-provider-<name>`. */
export const MODEL_PROVIDER_TYPE = 'model-provider';

/** Where a provider is set, for the providers table. */
export const MODEL_SOURCE_LABELS: Record<ModelSource, TranslateInput> = {
    code: { namespace: TranslatorTranslationNamespace.MODEL, key: TranslatorTranslationModelKey.SOURCE_CODE },
    env: { namespace: TranslatorTranslationNamespace.MODEL, key: TranslatorTranslationModelKey.SOURCE_ENV },
    file: { namespace: TranslatorTranslationNamespace.MODEL, key: TranslatorTranslationModelKey.SOURCE_FILE },
    implicit: { namespace: TranslatorTranslationNamespace.MODEL, key: TranslatorTranslationModelKey.SOURCE_ENV },
    store: { namespace: TranslatorTranslationNamespace.MODEL, key: TranslatorTranslationModelKey.SOURCE_STORE },
};
