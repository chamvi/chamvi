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

/** Entity nouns, plural nodes: a heading or a nav item reads `other` (no count). */
export enum TranslatorTranslationEntityKey {
    ACCOUNT = 'account',
    AGENT = 'agent',
    APPROVAL = 'approval',
    COMPONENT = 'component',
    CONNECTION = 'connection',
    RUN = 'run',
    SCHEDULE = 'schedule',
}

export enum TranslatorTranslationFieldKey {
    ACCOUNT_ID = 'accountId',
    TYPE = 'type',
}

export enum TranslatorTranslationActionKey {
    CLEAR = 'clear',
    CLEAR_SECRET = 'clearSecret',
    DELETE = 'delete',
    DELETE_ACCOUNT = 'deleteAccount',
    KEEP_ACCOUNT = 'keepAccount',
    KEEP_CURRENT = 'keepCurrent',
    KEEP_SECRET = 'keepSecret',
    KEEP_SESSION = 'keepSession',
    RELOAD_VALUES = 'reloadValues',
    REPLACE = 'replace',
    RESET = 'reset',
    RESET_SESSION = 'resetSession',
    SAVE = 'save',
    SIGN_OUT = 'signOut',
    TEST = 'test',
}

export enum TranslatorTranslationCommonKey {
    NO = 'no',
    RESTART_TO_APPLY = 'restartToApply',
    YES = 'yes',
}

export enum TranslatorTranslationAppKey {
    BRAND = 'brand',
    DARK_MODE = 'darkMode',
    LIGHT_MODE = 'lightMode',
    NAV_CONNECT = 'navConnect',
    NAV_MAIN = 'navMain',
    NAV_OPERATE = 'navOperate',
    NAV_WAITING = 'navWaiting',
    PRINCIPAL_GRANTS = 'principalGrants',
}

export enum TranslatorTranslationConnectionKey {
    ACCOUNT_ADD = 'accountAdd',
    ACCOUNT_ID_HINT = 'accountIdHint',
    ACCOUNTS_EMPTY = 'accountsEmpty',
    CLEAR_SECRET_CONFIRM = 'clearSecretConfirm',
    CLEAR_SECRET_QUESTION = 'clearSecretQuestion',
    CLEAR_STOPS_NEXT_START = 'clearStopsNextStart',
    CREATED = 'created',
    CREATED_UNREADABLE = 'createdUnreadable',
    DELETE_CONFIRM = 'deleteConfirm',
    DELETE_QUESTION = 'deleteQuestion',
    DELETED = 'deleted',
    FORM_HEADING = 'formHeading',
    FORM_HEADING_ACCOUNT = 'formHeadingAccount',
    FORM_HEADING_ADD = 'formHeadingAdd',
    LIST_HINT = 'listHint',
    LIVE_STOPPED = 'liveStopped',
    NO_CONFIGURATION = 'noConfiguration',
    NOT_FOUND = 'notFound',
    PAIRING_QR_ALT = 'pairingQrAlt',
    PAIRING_QR_HINT = 'pairingQrHint',
    PROBLEM_FAILED = 'problemFailed',
    PROBLEM_FAILED_REASON = 'problemFailedReason',
    PROBLEM_INCOMPLETE = 'problemIncomplete',
    PROBLEM_INCOMPLETE_MISSING = 'problemIncompleteMissing',
    PROBLEM_INCOMPLETE_REASON = 'problemIncompleteReason',
    PROBLEM_NOT_CONFIGURED = 'problemNotConfigured',
    READ_FORBIDDEN = 'readForbidden',
    REBIND_LOCKED = 'rebindLocked',
    REBIND_REENTER = 'rebindReenter',
    RESET_CONFIRM = 'resetConfirm',
    RESET_HELD = 'resetHeld',
    RESET_HINT = 'resetHint',
    RESET_WRITE_FORBIDDEN = 'resetWriteForbidden',
    SAVED = 'saved',
    STALE = 'stale',
    STATE_CONFIGURED = 'stateConfigured',
    STATE_FAILED = 'stateFailed',
    STATE_INCOMPLETE = 'stateIncomplete',
    STATE_NOT_CONFIGURED = 'stateNotConfigured',
    STATUS_CONNECTED = 'statusConnected',
    STATUS_CONNECTING = 'statusConnecting',
    STATUS_DISCONNECTED = 'statusDisconnected',
    STATUS_FAILED = 'statusFailed',
    STATUS_HELD_ELSEWHERE = 'statusHeldElsewhere',
    STATUS_LOGGED_OUT = 'statusLoggedOut',
    STATUS_PAIRING = 'statusPairing',
    STATUS_STALE = 'statusStale',
    TEST_FAILED = 'testFailed',
    TEST_OK = 'testOk',
    TEST_TITLE = 'testTitle',
    TYPE_UNAVAILABLE = 'typeUnavailable',
    VALUE_LOCKED = 'valueLocked',
    VALUE_NOT_SET = 'valueNotSet',
    VALUE_SET = 'valueSet',
    VALUE_SET_FROM = 'valueSetFrom',
    VALUE_SET_IN_CODE = 'valueSetInCode',
    WHATSAPP_EMPTY = 'whatsappEmpty',
    WRITE_FORBIDDEN = 'writeForbidden',
}
