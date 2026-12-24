/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    AppToken,
    ModuleName,
    connectionDestinationGuard,
    connectionErrorFields,
    loadConnectionAccounts,
} from '@chamvi/app';
import type { Env, IContainer, IModule } from '@chamvi/app';
import { InvalidAgentDefinitionError, createSwappableClient } from '@chamvi/core';
import type { SwappableClient } from '@chamvi/core';
import { isObject } from 'smob';
import { createCalendarClient } from '../client/module.ts';
import type { CalendarAccount, ICalendarClient } from '../client/types.ts';
import { createUnconfiguredCalendarClient } from '../client/unconfigured.ts';
import { provideCalendarContext, provideCalendarWriteContext } from '../context/module.ts';
import { normalizeAccounts, normalizeClientOptions } from '../options/module.ts';
import { CALENDAR_DEFAULT_TIMEZONE } from '../options/constants.ts';
import { createCalendarWriteClient } from '../write-client/module.ts';
import type { ICalendarWriteClient } from '../write-client/types.ts';
import { createUnconfiguredCalendarWriteClient } from '../write-client/unconfigured.ts';
import { CALENDAR_ACCOUNTS_VARIABLE, CALENDAR_CONNECTION_TYPE, TOOL_CALENDAR_MODULE_NAME } from './constants.ts';
import { readCalendarEnvEntries, readCalendarTimezoneFromEnv } from './helpers.ts';
import { calendarAccountOf, calendarConnectionDefinition, calendarPresetOf } from './type.ts';
import type { CalendarEnvEntry, ToolCalendarModuleOptions } from './types.ts';

/**
 * One calendar client for the app, provided on the engine
 * (`calendarTools()` without accounts injects it). The accounts (the
 * `accounts` option, else `CALENDAR_ACCOUNTS` with its credential
 * variables) and the zone (`CALENDAR_TIMEZONE`, else `timezone`) are
 * read and checked when the factory is called (InvalidAgentDefinitionError,
 * never echoing a value). `setup` adds the accounts stored in the connection
 * store, the env winning per field of a declared account only (a stored-only
 * one reads no variable), and fails naming the variable for a
 * declared account whose user or password is in neither; the `accounts`
 * option pins the set, and a check that finds the store behind its migrations
 * warns and goes on with the env. The accounts are listed as connections of
 * the type `calendar`. Without any, tools report a not-configured tool error. A
 * stored account created, changed or deleted later applies without a restart:
 * the clients are swapped behind the provided ones, and a tool call in flight
 * finishes on the old one. The lifecycle hook provides both clients
 * (`engineCreated`) and closes them once the engine drained (`drained`),
 * `teardown` closes them too. Migrate mode does nothing.
 */
export class ToolCalendarModule implements IModule {
    readonly name: string = TOOL_CALENDAR_MODULE_NAME;

    readonly dependencies = [ModuleName.CONFIG, ModuleName.STORE, ModuleName.ENGINE];

    protected options: ToolCalendarModuleOptions;

    protected accounts: CalendarEnvEntry[] | undefined;

    /** The `accounts` option: the set is fixed, the store unread. */
    protected pinned: boolean;

    protected env: Env;

    protected timezone: string | undefined;

    protected read: SwappableClient<ICalendarClient> | undefined;

    protected write: SwappableClient<ICalendarWriteClient> | undefined;

    constructor(options: ToolCalendarModuleOptions = {}) {
        if (!isObject(options)) {
            throw new InvalidAgentDefinitionError('toolCalendarModule() options must be an object.');
        }

        if (options.env !== undefined && !isObject(options.env)) {
            throw new InvalidAgentDefinitionError('toolCalendarModule() env must be an object.');
        }

        this.env = options.env ?? process.env;
        this.pinned = options.accounts !== undefined;
        this.options = options;
        this.accounts = options.accounts !== undefined ?
            normalizeAccounts(options.accounts).map((account) => ({ account })) :
            readCalendarEnvEntries(this.env);
        this.timezone = readCalendarTimezoneFromEnv(this.env) ?? options.timezone;

        // the rest is checked now; the clock is the app's, known in setup
        normalizeClientOptions({
            ...(this.timezone !== undefined && { timezone: this.timezone }),
            ...(options.fetch !== undefined && { fetch: options.fetch }),
        });
    }

    async setup(container: IContainer): Promise<void> {
        const context = container.resolve(AppToken.CONTEXT);

        if (context.mode === 'migrate') {
            return;
        }

        const logger = container.resolve(AppToken.LOGGER);
        const onError = (error: unknown) => logger.error('calendar client close failed', undefined, connectionErrorFields(error));
        const read = createSwappableClient<ICalendarClient>(this.unconfiguredClient(), { onError });
        const write = createSwappableClient<ICalendarWriteClient>(this.unconfiguredWriteClient(), { onError });

        this.read = read;
        this.write = write;

        const destinationGuard = connectionDestinationGuard(container);
        const options = {
            clock: container.resolve(AppToken.CLOCK),
            ...(this.timezone !== undefined && { timezone: this.timezone }),
            ...(this.options.fetch !== undefined && { fetch: this.options.fetch }),
        };
        const apply = async (accounts: CalendarAccount[]): Promise<void> => {
            const configured = accounts.length > 0;
            // the same accounts and options: the write client has its own sessions and guarded fetch
            const client = configured ? createCalendarClient(accounts, options) : this.unconfiguredClient();
            const writeClient = configured ? createCalendarWriteClient(accounts, options) : this.unconfiguredWriteClient();

            // both are built first: a refusal leaves the pair as it was
            read.swap(client);
            write.swap(writeClient);
        };

        await apply(await loadConnectionAccounts(container, {
            definition: calendarConnectionDefinition({ ...(this.options.fetch && { fetch: this.options.fetch }), destinationGuard }),
            variable: CALENDAR_ACCOUNTS_VARIABLE,
            declared: this.accounts ?? [],
            pinned: this.pinned,
            env: this.env,
            idOf: (entry) => entry.account.id,
            preset: (entry) => calendarPresetOf(entry, this.pinned),
            account: (input) => calendarAccountOf(input, this.pinned, destinationGuard),
            apply,
        }));

        container.registerMany(AppToken.LIFECYCLE_HOOKS, {
            useValue: {
                name: this.name,
                engineCreated: (engine) => {
                    provideCalendarContext(engine, read.client);
                    provideCalendarWriteContext(engine, write.client);
                },
                drained: async () => {
                    await Promise.all([read.close(), write.close()]);
                },
            },
        });
    }

    async teardown(): Promise<void> {
        await Promise.all([this.read?.close(), this.write?.close()]);
    }

    protected unconfiguredClient(): ICalendarClient {
        return createUnconfiguredCalendarClient(CALENDAR_CONNECTION_TYPE);
    }

    protected unconfiguredWriteClient(): ICalendarWriteClient {
        return createUnconfiguredCalendarWriteClient(CALENDAR_CONNECTION_TYPE, this.timezone ?? CALENDAR_DEFAULT_TIMEZONE);
    }
}

/** The calendar module (`chamvi:tool-calendar`); see `ToolCalendarModule`. */
export function toolCalendarModule(options?: ToolCalendarModuleOptions): ToolCalendarModule {
    return new ToolCalendarModule(options);
}
