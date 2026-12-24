/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { ConnectionAccountInput, ConnectionAccountsSpec, Env } from '@chamvi/app';
import { DestinationRefusedError, InvalidAgentDefinitionError, storedConnectionAccount } from '@chamvi/core';
import type {
    ConnectionField,
    ConnectionTypeDefinition,
    ConnectionValue,
    ConnectionValues,
    IDestinationGuard,
} from '@chamvi/core';
import { verifyMailLogin } from '../client/login.ts';
import type { MailAccount } from '../client/types.ts';
import { normalizeAccount } from '../options/module.ts';
import { normalizeSmtp } from '../write-client/asserts.ts';
import { verifySmtpLogin } from '../write-client/smtp.ts';
import type { MailSmtpSettings, MailWriteAccount } from '../write-client/types.ts';
import { MAIL_ACCOUNTS_VARIABLE, MAIL_CONNECTION_TYPE } from './constants.ts';
import { variableOf } from './helpers.ts';
import type { MailEnvAccount } from './types.ts';

function credentialField(key: string, label: string, variable: string, extra: Partial<ConnectionField>): ConnectionField {
    return {
        key,
        label,
        kind: extra.kind ?? 'string',
        ...extra,
        env: (connection) => {
            const id = storedConnectionAccount(MAIL_CONNECTION_TYPE, connection);

            return id === undefined ? undefined : variableOf(id, variable);
        },
    };
}

/**
 * The mail connection type: one account per `mail-<id>`, one address once.
 * With `destinationGuard` its test refuses stored hosts the guard refuses and
 * a stored cleartext transport.
 */
export function mailConnectionDefinition(options: { destinationGuard?: IDestinationGuard } = {}): ConnectionTypeDefinition {
    const { destinationGuard } = options;

    return {
        type: MAIL_CONNECTION_TYPE,
        label: 'Mail',
        multiple: true,
        fields: [
            {
                key: 'address',
                label: 'Address',
                kind: 'string',
                required: true,
            },
            {
                key: 'host',
                label: 'IMAP host',
                kind: 'string',
                required: true,
                bindsSecrets: true,
            },
            {
                key: 'port',
                label: 'Port',
                kind: 'number',
                description: 'Default 993 with tls, else 143.',
                bindsSecrets: true,
            },
            {
                key: 'security',
                label: 'Security',
                kind: 'select',
                options: ['tls', 'starttls', 'plain'],
                description: 'Default tls.',
                bindsSecrets: true,
            },
            credentialField('user', 'User', 'USER', { description: 'Default the address.' }),
            credentialField('password', 'Password', 'PASSWORD', { kind: 'secret', required: true }),
            {
                key: 'smtpHost',
                label: 'SMTP host',
                kind: 'string',
                description: 'Set to send mail; the user and password log in to SMTP too.',
                bindsSecrets: true,
            },
            {
                key: 'smtpPort',
                label: 'SMTP port',
                kind: 'number',
                description: 'Default 465 with tls, 587 with starttls, else 25.',
                bindsSecrets: true,
            },
            {
                key: 'smtpSecurity',
                label: 'SMTP security',
                kind: 'select',
                options: ['tls', 'starttls', 'plain'],
                description: 'Default tls.',
                bindsSecrets: true,
            },
        ],
        uniqueId: (values) => String(values.address ?? '').toLowerCase(),
        // saved values only; the account id is not part of a login. SMTP after IMAP, when the account sends
        test: async (values, signal, context) => {
            // without a context nothing says where the values come from: all of them are checked
            const stored = context?.stored ?? Object.keys(values);

            if (destinationGuard && (isStoredCleartext(values, stored, 'security') || isStoredCleartext(values, stored, 'smtpSecurity'))) {
                throw new DestinationRefusedError('cleartext');
            }

            const account = withDestinationGuard(toAccount('test', values), stored, destinationGuard);
            const normalized = normalizeAccount(account, 'Mail account');

            await verifyMailLogin(normalized, signal);

            if (account.smtp !== undefined) {
                await verifySmtpLogin({ ...normalized, smtp: normalizeSmtp(account.smtp, 'Mail account.smtp') }, signal);
            }
        },
    };
}

/** What the factory took from code or the JSON variable, which wins over everything. */
export function mailPresetOf(account: MailEnvAccount, pinned: boolean): Record<string, ConnectionValue | undefined> {
    return {
        address: pinned ? account.address ?? account.user : account.address,
        host: account.host,
        port: account.port,
        security: account.security,
        smtpHost: account.smtp?.host,
        smtpPort: account.smtp?.port,
        smtpSecurity: account.smtp?.security,
        // the variables of an env account resolve per field; code sets these too
        ...(pinned && { user: account.user, password: account.password }),
    };
}

/** The SMTP settings of the flat `smtp*` values; any of them set gives an object `normalizeSmtp` checks. */
function smtpOf(values: ConnectionValues): MailSmtpSettings | undefined {
    if (values.smtpHost === undefined && values.smtpPort === undefined && values.smtpSecurity === undefined) {
        return undefined;
    }

    return {
        host: values.smtpHost as string,
        ...(values.smtpPort !== undefined && { port: values.smtpPort as number }),
        ...(values.smtpSecurity !== undefined && { security: values.smtpSecurity as MailSmtpSettings['security'] }),
    };
}

/** An account checked for reading and, with `smtp`, for sending (InvalidAgentDefinitionError naming the field). */
function assertWriteAccount(account: MailWriteAccount, label: string): void {
    normalizeAccount(account, label);

    if (account.smtp !== undefined) {
        normalizeSmtp(account.smtp, `${label}.smtp`);
    }
}

function toAccount(id: string, values: ConnectionValues, declared?: MailEnvAccount): MailWriteAccount {
    const address = values.address as string | undefined;
    const smtp = smtpOf(values);

    return {
        id,
        host: values.host as string,
        user: (values.user ?? address) as string,
        password: values.password as string,
        ...(address !== undefined && { address }),
        ...(values.port !== undefined && { port: values.port as number }),
        ...(values.security !== undefined && { security: values.security as MailAccount['security'] }),
        ...(declared?.folders !== undefined && { folders: declared.folders }),
        ...(declared?.gmail !== undefined && { gmail: declared.gmail }),
        ...(smtp !== undefined && { smtp }),
    };
}

function isStoredCleartext(values: ConnectionValues, stored: readonly string[], key: 'security' | 'smtpSecurity'): boolean {
    return stored.includes(key) && values[key] === 'plain';
}

/** `account` with `guard` on each host the store set; a host from env or code is the operator's choice (#239). */
function withDestinationGuard(account: MailWriteAccount, stored: readonly string[], guard: IDestinationGuard | undefined): MailWriteAccount {
    if (!guard) {
        return account;
    }

    return {
        ...account,
        ...(stored.includes('host') && { destinationGuard: guard }),
        ...(account.smtp && stored.includes('smtpHost') && { smtp: { ...account.smtp, destinationGuard: guard } }),
    };
}

/**
 * One account checked for reading and sending (InvalidAgentDefinitionError
 * naming the field, never a value); an account given in code is taken as is.
 * With `destinationGuard` its stored hosts carry the guard and a stored
 * `plain` security is refused.
 */
export function mailAccountOf(
    input: ConnectionAccountInput<MailEnvAccount>,
    pinned: boolean,
    destinationGuard?: IDestinationGuard,
): MailWriteAccount {
    const {
        id,
        values,
        stored,
        declared,
    } = input;
    const label = `Mail account "${id}"`;
    const account = pinned && declared ?
        declared as MailWriteAccount :
        withDestinationGuard(toAccount(id, values, declared), stored, destinationGuard);

    assertWriteAccount(account, label);

    for (const [key, field] of [['security', 'security'], ['smtpSecurity', 'smtp.security']] as const) {
        if (destinationGuard && isStoredCleartext(values, stored, key)) {
            throw new InvalidAgentDefinitionError(`${label}.${field}: ${new DestinationRefusedError('cleartext').message}`);
        }
    }

    return account;
}

/** How the mail accounts load: refused SMTP settings are dropped alone, since the account still reads. */
export function mailAccountsSpec(input: {
    /** The accounts of the `accounts` option (`pinned`) or of `MAIL_ACCOUNTS`. */
    declared: readonly MailEnvAccount[];
    pinned: boolean;
    env: Env;
    /** For the destinations the store set (`connectionDestinationGuard()`). */
    destinationGuard?: IDestinationGuard;
}): ConnectionAccountsSpec<MailEnvAccount, MailWriteAccount> {
    const {
        declared,
        pinned,
        env,
        destinationGuard,
    } = input;

    return {
        definition: mailConnectionDefinition({ destinationGuard }),
        variable: MAIL_ACCOUNTS_VARIABLE,
        declared,
        pinned,
        env,
        idOf: (account) => account.id,
        preset: (account) => mailPresetOf(account, pinned),
        account: (account) => mailAccountOf(account, pinned, destinationGuard),
        optional: [{
            keys: ['smtpHost', 'smtpPort', 'smtpSecurity'],
            label: 'SMTP settings',
            consequence: 'the account reads only',
        }],
    };
}
