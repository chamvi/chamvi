/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { InvalidAgentDefinitionError, assertConnectionName } from '@chamvi/core';
import type { ChannelSubscription } from '@chamvi/core';
import { AppToken, ModuleName } from '@chamvi/app';
import type { Env, IContainer, IModule } from '@chamvi/app';
import { chatAddress, createChatSubscription, createReloadableChatChannel } from '@chamvi/chat';
import type { ChatSubscriptionOptions, ChatTarget } from '@chamvi/chat';
import { isObject } from 'smob';
import { isTelegramToken } from '../telegram/api.ts';
import { TELEGRAM_ADAPTER_NAME } from '../telegram/constants.ts';
import { resolvePolicy } from '../telegram/policy.ts';
import type { TelegramConnectionStatus } from '../telegram/types.ts';
import {
    TELEGRAM_ADAPTER_VARIABLES,
    TELEGRAM_CONNECTION_TYPE,
    TELEGRAM_MODULE_NAME,
    TELEGRAM_TOKEN_FORM,
} from './constants.ts';
import {
    assertEnvFormat,
    createTelegramHandle,
    presetOf,
    snapshotTelegramEnv,
    variableOf,
} from './helpers.ts';
import {
    applyTelegramConnection,
    createTelegramInstance,
    loadTelegramInstance,
    readTelegramRow,
    telegramDefinitionOf,
    telegramErrorHandlerOf,
} from './reload.ts';
import { telegramConnectionDefinition } from './type.ts';
import type {
    TelegramInstance,
    TelegramInstanceInput,
    TelegramInstances,
    TelegramModuleOptions,
} from './types.ts';

/** The modules' connections per app and connection type, each type behind its own provider. */
const INSTANCES = new WeakMap<IContainer, Map<string, TelegramInstances>>();

function invalid(message: string): InvalidAgentDefinitionError {
    return new InvalidAgentDefinitionError(`telegramModule: ${message}`);
}

/**
 * A Telegram bot as an app module, configured from `options`, env or the
 * connection store. `setup` resolves the connection and contributes one
 * permanent channel, named after the module; agents subscribe before that
 * with `module.on()`. A stored change swaps the chat behind that channel
 * without a restart (`reloadTelegramInstance()`). A not configured module
 * contributes the channel idle, so subscribed agents can start: it never
 * polls and its `out` rejects with ConnectionNotConfiguredError. A stored value
 * the channel refuses leaves it idle too (`incomplete`), for the dashboard to
 * repair; a refused code or env value fails the start (see
 * `loadTelegramInstance()`). Only the engine's start polls, so a check
 * calls nothing and takes no lock. Migrate mode does nothing.
 */
export class TelegramModule implements IModule {
    readonly name: string;

    readonly dependencies = [ModuleName.CONFIG, ModuleName.STORE];

    /** The instance name: connection, channel, account and env prefix. */
    protected connection: string;

    protected env: Env;

    protected options: TelegramModuleOptions;

    protected instance: TelegramInstance | undefined;

    constructor(options: TelegramModuleOptions) {
        if (!isObject(options)) {
            throw invalid('options must be an object.');
        }

        const name = options.name ?? TELEGRAM_CONNECTION_TYPE;

        try {
            assertConnectionName(name);
        } catch (error) {
            throw invalid(`name: ${(error as Error).message}`);
        }

        const taken = (['token', 'users', 'chats', 'requireMention'] as const)
            .map((key) => variableOf(name, key))
            .find((variable) => TELEGRAM_ADAPTER_VARIABLES.includes(variable));

        if (taken !== undefined) {
            throw invalid(`name must not be \`${name}\`: its variable would be ${taken}, which the Telegram adapter reads as its own.`);
        }

        if (options.env !== undefined && !isObject(options.env)) {
            throw invalid('env must be an object.');
        }

        if (options.token !== undefined && (typeof options.token !== 'string' || !isTelegramToken(options.token.trim()))) {
            throw invalid(`token must be ${TELEGRAM_TOKEN_FORM}.`);
        }

        if (typeof options.resolveInvoker !== 'function') {
            throw invalid('resolveInvoker must be a function.');
        }

        if (!isObject(options.state)) {
            throw invalid('state must be a Chat SDK StateAdapter.');
        }

        if (options.approvalUrl !== undefined && typeof options.approvalUrl !== 'function') {
            throw invalid('approvalUrl must be a function.');
        }

        if (options.policy !== undefined) {
            resolvePolicy(options.policy);
        }

        this.connection = name;
        this.name = `${TELEGRAM_MODULE_NAME}:${name}`;
        this.env = options.env ?? process.env;
        this.options = options;

        assertEnvFormat(telegramConnectionDefinition(), name, this.env, presetOf(options));
    }

    /** A subscription of this channel (as `chat.on()`). */
    on(options?: ChatSubscriptionOptions): ChannelSubscription {
        return createChatSubscription(this.connection, options, [TELEGRAM_ADAPTER_NAME]);
    }

    /** The address of a chat of this channel. */
    to(target: ChatTarget): string {
        return chatAddress(target);
    }

    /** The state of the bot's poll; `stopped` while idle. */
    status(): TelegramConnectionStatus {
        return this.instance?.chat?.status() ?? 'stopped';
    }

    async setup(container: IContainer): Promise<void> {
        const context = container.resolve(AppToken.CONTEXT);

        if (context.mode === 'migrate') {
            return;
        }

        const name = this.connection;
        const { options } = this;
        const pinned = this.isPinned();
        const editable = !pinned && container.has(AppToken.CONNECTION_SERVICE);
        const instance = createTelegramInstance(name, editable);
        const logger = container.resolve(AppToken.LOGGER);

        this.instance = instance;

        const handle = createTelegramHandle({
            name,
            status: () => this.status(),
            onError: (error) => logger.error('telegram error', error, { connection: name }),
        });
        const channel = createReloadableChatChannel({
            name,
            adapters: [TELEGRAM_ADAPTER_NAME],
            ...(options.untrusted !== undefined && { untrusted: options.untrusted }),
            onError: telegramErrorHandlerOf(options, name, logger),
        });
        const input: TelegramInstanceInput = {
            container,
            env: snapshotTelegramEnv(this.env, name, options),
            options,
            editable,
            channel,
            instance,
            notify: () => handle.notify(),
        };
        const row = pinned ? undefined : await readTelegramRow(container, name);

        applyTelegramConnection(input, row, loadTelegramInstance(input, row));
        this.declare(container, instance);
        container.registerMany(AppToken.CHANNELS, { useValue: channel });

        // a job serves no dashboard
        if (context.mode === 'start') {
            container.registerMany(AppToken.CONNECTIONS, { useValue: handle });
        }
    }

    /** Every field comes from code: nothing is left for env or the store to set. */
    protected isPinned(): boolean {
        return this.options.token !== undefined && this.options.policy !== undefined;
    }

    /** One provider for the modules of a connection type, whichever is set up first. */
    protected declare(container: IContainer, instance: TelegramInstance): void {
        const types = INSTANCES.get(container) ?? new Map<string, TelegramInstances>();
        const known = types.get(TELEGRAM_CONNECTION_TYPE);
        const { instances } = known ?? { instances: [] };

        instances.push(instance);

        if (known) {
            return;
        }

        types.set(TELEGRAM_CONNECTION_TYPE, { instances });
        INSTANCES.set(container, types);
        container.registerMany(AppToken.CONNECTION_TYPES, {
            useValue: {
                definition: telegramDefinitionOf(this.options),
                creatable: () => false,
                connections: () => instances.map((entry) => entry.connection),
            },
        });
    }
}

/**
 * The channel module of a Telegram bot: `name` (default `telegram`) names its
 * connection, channel, account and env prefix. See `TelegramModule`.
 */
export function telegramModule(options: TelegramModuleOptions): TelegramModule {
    return new TelegramModule(options);
}
