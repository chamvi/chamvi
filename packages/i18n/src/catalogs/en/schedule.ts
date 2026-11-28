/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { definePlural } from 'ilingo';
import { TranslatorTranslationScheduleKey } from '../../constants/index.ts';
import type { NamespaceTranslations } from '../../types.ts';

export const TranslatorTranslationScheduleEnglish : NamespaceTranslations<`${TranslatorTranslationScheduleKey}`> = {
    [TranslatorTranslationScheduleKey.AGENT_EMPTY_TEXT]: '{{name}} has no cron.on() subscription, so nothing starts it on a schedule.',
    [TranslatorTranslationScheduleKey.AGENT_LEDE]: 'Cron subscriptions of {{name}}. Times are in each subscription\'s time zone.',
    [TranslatorTranslationScheduleKey.COUNT]: definePlural({ one: '{{count}} cron subscription', other: '{{count}} cron subscriptions' }),
    [TranslatorTranslationScheduleKey.CRON_DAILY]: 'daily',
    [TranslatorTranslationScheduleKey.CRON_DAYS_AT]: '{{days}} {{hour}}:{{minute}}',
    [TranslatorTranslationScheduleKey.CRON_EVERY_MINUTE]: 'every minute',
    [TranslatorTranslationScheduleKey.CRON_EVERY_MINUTES]: 'every {{count}} min',
    [TranslatorTranslationScheduleKey.CRON_FRIDAYS]: 'Fridays',
    [TranslatorTranslationScheduleKey.CRON_HOURLY]: 'hourly',
    [TranslatorTranslationScheduleKey.CRON_HOURLY_AT]: 'hourly at :{{minute}}',
    [TranslatorTranslationScheduleKey.CRON_MONDAYS]: 'Mondays',
    [TranslatorTranslationScheduleKey.CRON_SATURDAYS]: 'Saturdays',
    [TranslatorTranslationScheduleKey.CRON_SUNDAYS]: 'Sundays',
    [TranslatorTranslationScheduleKey.CRON_THURSDAYS]: 'Thursdays',
    [TranslatorTranslationScheduleKey.CRON_TUESDAYS]: 'Tuesdays',
    [TranslatorTranslationScheduleKey.CRON_WEDNESDAYS]: 'Wednesdays',
    [TranslatorTranslationScheduleKey.CRON_WEEKDAYS]: 'weekdays',
    [TranslatorTranslationScheduleKey.CRON_WEEKENDS]: 'weekends',
    [TranslatorTranslationScheduleKey.EMPTY_TEXT]: 'No agent has a cron.on() subscription, so nothing starts on a schedule.',
    [TranslatorTranslationScheduleKey.EMPTY_TITLE]: 'No cron subscriptions',
    [TranslatorTranslationScheduleKey.FORBIDDEN]: 'Listing schedules needs {permission}.',
    [TranslatorTranslationScheduleKey.LAST]: 'last {status} {time}',
    [TranslatorTranslationScheduleKey.LEDE]: 'Cron subscriptions per agent and when they fire next. Times are in each subscription\'s time zone.',
    [TranslatorTranslationScheduleKey.NEXT_FIRE]: 'Next fire in',
    [TranslatorTranslationScheduleKey.NO_RECENT_RUN]: 'no recent run',
    [TranslatorTranslationScheduleKey.OVERLAP]: 'overlap {mode}',
    [TranslatorTranslationScheduleKey.SERVER_TIME_ZONE]: 'server time zone',
};
