/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

/**
 * Catalog namespace names: the dotted root paths under each locale. The
 * general ones (entity nouns, fields, actions, common phrases, the app
 * chrome) are shared; an area namespace is added by the change that first
 * needs it. The `validup` namespace is registered by `@ilingo/validup-vue`'s
 * install and is not part of this enum.
 */
export enum TranslatorTranslationNamespace {
    ENTITY = 'chamviEntity',

    FIELD = 'chamviField',

    ACTION = 'chamviAction',

    COMMON = 'chamviCommon',

    APP = 'chamviApp',

    CONNECTION = 'chamviConnection',
}

export enum TranslatorTranslationEntityKey {}

export enum TranslatorTranslationFieldKey {}

export enum TranslatorTranslationActionKey {}

export enum TranslatorTranslationCommonKey {}

export enum TranslatorTranslationAppKey {}

export enum TranslatorTranslationConnectionKey {}
