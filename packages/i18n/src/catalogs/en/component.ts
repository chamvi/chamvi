/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { definePlural } from 'ilingo';
import { TranslatorTranslationComponentKey } from '../../constants/index.ts';
import type { NamespaceTranslations } from '../../types.ts';

export const TranslatorTranslationComponentEnglish : NamespaceTranslations<`${TranslatorTranslationComponentKey}`> = {
    [TranslatorTranslationComponentKey.CHANNELS]: definePlural({ one: '{{count}} channel', other: '{{count}} channels' }),
    [TranslatorTranslationComponentKey.EMPTY_TEXT]: 'This app runs no background job and holds no channel with a start, so there is nothing to watch.',
    [TranslatorTranslationComponentKey.EMPTY_TITLE]: 'No components',
    [TranslatorTranslationComponentKey.FORBIDDEN]: 'Listing components needs {permission}.',
    [TranslatorTranslationComponentKey.JOBS]: definePlural({ one: '{{count}} job', other: '{{count}} jobs' }),
    [TranslatorTranslationComponentKey.LAST_ERROR]: 'Last error',
    [TranslatorTranslationComponentKey.LAST_SUCCESS]: 'Last success',
    [TranslatorTranslationComponentKey.LEDE]: 'The background jobs and channels of the app replica that answered, and when each last worked. Times are local to this browser.',
    [TranslatorTranslationComponentKey.RUNNING_SINCE]: 'Running since',
    [TranslatorTranslationComponentKey.STATUS_FAILING]: 'failing',
    [TranslatorTranslationComponentKey.STATUS_HEALTHY]: 'healthy',
    [TranslatorTranslationComponentKey.STATUS_IDLE]: 'idle',
    [TranslatorTranslationComponentKey.STATUS_RUNNING]: 'running',
};
