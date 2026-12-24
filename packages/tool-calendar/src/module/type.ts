/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { ConnectionAccountInput } from '@chamvi/app';
import {
    DestinationRefusedError,
    InvalidAgentDefinitionError,
    storedConnectionAccount,
    storedConnectionName,
} from '@chamvi/core';
import type {
    ConnectionField,
    ConnectionTypeDefinition,
    ConnectionValue,
    ConnectionValues,
    IDestinationGuard,
} from '@chamvi/core';
import type { CalendarAccount } from '../client/types.ts';
import { verifyCalendarLogin } from '../client/login.ts';
import { normalizeAccounts } from '../options/module.ts';
import { CALENDAR_CONNECTION_TYPE } from './constants.ts';
import { variableOf } from './helpers.ts';
import type { CalendarEnvEntry } from './types.ts';

function credentialField(key: string, label: string, variable: string, extra: Partial<ConnectionField>): ConnectionField {
    return {
        key,
        label,
        kind: extra.kind ?? 'string',
        ...extra,
        env: (connection) => {
            const id = storedConnectionAccount(CALENDAR_CONNECTION_TYPE, connection);

            return id === undefined ? undefined : variableOf(id, variable);
        },
    };
}

/**
 * The calendar connection type: one account per `calendar-<id>`, one URL and
 * user once. Its test keeps the credentials of a stored URL on its site; with
 * `destinationGuard` it refuses a stored URL the guard refuses, on every
 * redirect hop, and a stored `http:` one.
 */
export function calendarConnectionDefinition(options: {
    fetch?: typeof fetch;
    destinationGuard?: IDestinationGuard;
} = {}): ConnectionTypeDefinition {
    const { destinationGuard, ...login } = options;

    return {
        type: CALENDAR_CONNECTION_TYPE,
        label: 'Calendar',
        multiple: true,
        fields: [
            {
                key: 'url',
                label: 'CalDAV URL',
                kind: 'string',
                required: true,
                bindsSecrets: true,
            },
            {
                key: 'address',
                label: 'Address',
                kind: 'string',
            },
            credentialField('user', 'User', 'USER', { description: 'Default the address.' }),
            credentialField('password', 'Password', 'PASSWORD', { kind: 'secret', required: true }),
        ],
        // one CalDAV URL can serve many users (iCloud)
        uniqueId: (values) => `${String(values.url ?? '').toLowerCase()}\n${String(values.user ?? values.address ?? '').toLowerCase()}`,
        // saved values only; the account id is not part of a login
        test: async (values, signal, context) => {
            const [account] = normalizeAccounts([toAccount('test', values)]);
            // without a context nothing says where the URL comes from: it is checked
            const isStored = context?.stored.includes('url') ?? true;

            if (isStored && destinationGuard && isCleartextUrl(account!.url)) {
                throw new DestinationRefusedError('cleartext');
            }

            await verifyCalendarLogin(isStored ? withStoredUrl(account!, destinationGuard) : account!, { signal, ...login });
        },
    };
}

/** What the factory took from code or the JSON variable, which wins over everything. */
export function calendarPresetOf(entry: CalendarEnvEntry, pinned: boolean): Record<string, ConnectionValue | undefined> {
    const { account, address } = entry;

    return {
        url: account.url,
        address,
        // the variables of an env account resolve per field; code sets these too
        ...(pinned && { user: account.user, password: account.password }),
    };
}

/** `account` with the checks of a URL the store set; one from env or code is the operator's choice (#239). */
function withStoredUrl(account: CalendarAccount, destinationGuard: IDestinationGuard | undefined): CalendarAccount {
    return {
        ...account, 
        sameSiteCredentials: true, 
        ...(destinationGuard && { destinationGuard }), 
    };
}

function isCleartextUrl(url: string): boolean {
    return URL.parse(url)?.protocol === 'http:';
}

function toAccount(id: string, values: ConnectionValues): CalendarAccount {
    return {
        id,
        url: values.url as string,
        user: (values.user ?? values.address) as string,
        password: values.password as string,
    };
}

/**
 * One account checked for the client (InvalidAgentDefinitionError naming the
 * field, never a value); an account given in code is taken as is. A declared
 * account without a user or address is refused naming its user variable. A
 * stored URL keeps the credentials on its site, and with `destinationGuard`
 * carries the guard and must be https.
 */
export function calendarAccountOf(
    input: ConnectionAccountInput<CalendarEnvEntry>,
    pinned: boolean,
    destinationGuard?: IDestinationGuard,
): CalendarAccount {
    const {
        id,
        values,
        stored,
        declared,
    } = input;
    const account = pinned && declared ? declared.account as CalendarAccount : toAccount(id, values);

    if (declared && account.user === undefined) {
        throw new InvalidAgentDefinitionError(`${variableOf(id, 'USER')} is required for the connection "${storedConnectionName(CALENDAR_CONNECTION_TYPE, id)}" (it has no address).`);
    }

    normalizeAccounts([account]);

    if (!stored.includes('url')) {
        return account;
    }

    if (destinationGuard && isCleartextUrl(account.url)) {
        throw new InvalidAgentDefinitionError(`Calendar account "${id}" url: ${new DestinationRefusedError('cleartext').message}`);
    }

    return withStoredUrl(account, destinationGuard);
}
