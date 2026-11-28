/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { definePlural } from 'ilingo';
import { TranslatorTranslationAppKey } from '../../constants/index.ts';
import type { NamespaceTranslations } from '../../types.ts';

export const TranslatorTranslationAppEnglish : NamespaceTranslations<`${TranslatorTranslationAppKey}`> = {
    [TranslatorTranslationAppKey.AUTHUP_HINT]: 'Redirects to {{host}} and back (OIDC code flow).',
    [TranslatorTranslationAppKey.BACK_TO_SIGN_IN]: 'Back to sign-in',
    [TranslatorTranslationAppKey.BRAND]: 'chamvi',
    [TranslatorTranslationAppKey.COMPLETING_AUTHUP]: 'Completing the authup sign-in.',
    [TranslatorTranslationAppKey.CONTINUE_WITH_AUTHUP]: 'Continue with authup',
    [TranslatorTranslationAppKey.CRUMB_OPERATE]: 'operate',
    [TranslatorTranslationAppKey.DARK_MODE]: 'Dark mode',
    [TranslatorTranslationAppKey.DASHBOARD]: 'Dashboard',
    [TranslatorTranslationAppKey.FOOTER]: 'chamvi {{version}} · self-hosted at {{host}}',
    [TranslatorTranslationAppKey.LIGHT_MODE]: 'Light mode',
    [TranslatorTranslationAppKey.NAV_CONNECT]: 'Connect',
    [TranslatorTranslationAppKey.NAV_MAIN]: 'Main',
    [TranslatorTranslationAppKey.NAV_OPERATE]: 'Operate',
    [TranslatorTranslationAppKey.NAV_WAITING]: '{{count}} waiting',
    [TranslatorTranslationAppKey.OR_PASTE_TOKEN]: 'or paste a token',
    [TranslatorTranslationAppKey.PRINCIPAL_GRANTS]: definePlural({ one: '{{kind}} · {{count}} permission', other: '{{kind}} · {{count}} permissions' }),
    [TranslatorTranslationAppKey.SIGNING_IN]: 'Signing in',
    [TranslatorTranslationAppKey.SIGN_IN]: 'Sign in',
    [TranslatorTranslationAppKey.SIGN_IN_FAILED]: 'Sign-in failed',
    [TranslatorTranslationAppKey.SIGN_IN_FAILED_REASON]: 'Sign-in failed: {{message}}',
    [TranslatorTranslationAppKey.TOKEN_HINT]: 'A static token from {code}. Kept in sessionStorage for this tab only.',
    [TranslatorTranslationAppKey.TOKEN_LABEL]: 'Bearer token',
    [TranslatorTranslationAppKey.TOKEN_PLACEHOLDER]: 'paste a static token',
    [TranslatorTranslationAppKey.TOKEN_REFUSED]: 'The API refused this token.',
    [TranslatorTranslationAppKey.USE_TOKEN]: 'Use token',
};
