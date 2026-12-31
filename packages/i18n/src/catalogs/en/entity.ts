/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { definePlural } from 'ilingo';
import { TranslatorTranslationEntityKey } from '../../constants/index.ts';
import type { NamespaceTranslations } from '../../types.ts';

export const TranslatorTranslationEntityEnglish : NamespaceTranslations<`${TranslatorTranslationEntityKey}`> = {
    [TranslatorTranslationEntityKey.ACCOUNT]: definePlural({ one: 'Account', other: 'Accounts' }),
    [TranslatorTranslationEntityKey.AGENT]: definePlural({ one: 'Agent', other: 'Agents' }),
    [TranslatorTranslationEntityKey.APPROVAL]: definePlural({ one: 'Approval', other: 'Approvals' }),
    [TranslatorTranslationEntityKey.COMPONENT]: definePlural({ one: 'Component', other: 'Components' }),
    [TranslatorTranslationEntityKey.CONNECTION]: definePlural({ one: 'Connection', other: 'Connections' }),
    [TranslatorTranslationEntityKey.MODEL]: definePlural({ one: 'Model', other: 'Models' }),
    [TranslatorTranslationEntityKey.RUN]: definePlural({ one: 'Run', other: 'Runs' }),
    [TranslatorTranslationEntityKey.SCHEDULE]: definePlural({ one: 'Schedule', other: 'Schedules' }),
};
