/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { InvalidAgentDefinitionError, assertConnectionName } from '@chamvi/core';
import type { ChannelSubscription, ConversationRef } from '@chamvi/core';
import { AppToken, ModuleName } from '@chamvi/app';
import type { Env, IContainer, IModule } from '@chamvi/app';
import { chatAddress, createChatSubscription, createReloadableChatChannel } from '@chamvi/chat';
import type { ChatSubscriptionOptions, ChatTarget } from '@chamvi/chat';
import { isObject } from 'smob';
import { DISCORD_ADAPTER_NAME } from '../discord/constants.ts';
import { resolvePolicy, toConversationRef } from '../discord/policy.ts';
import type { DiscordConnectionStatus, DiscordConversationInput } from '../discord/types.ts';
import { DISCORD_CONNECTION_TYPE, DISCORD_MODULE_NAME } from './constants.ts';
import {
    assertEnvFormat,
    createDiscordHandle,
    presetOf,
    snapshotDiscordEnv,
} from './helpers.ts';
import {
    applyDiscordConnection,
    createDiscordInstance,
    discordDefinitionOf,
    discordErrorHandlerOf,
    loadDiscordInstance,
    readDiscordRow,
} from './reload.ts';
import { discordConnectionDefinition } from './type.ts';
import type {
    DiscordInstance,
    DiscordInstanceInput,
    DiscordInstances,
    DiscordModuleOptions,
} from './types.ts';

/** One list of the Discord modules' connections per app, behind one provider. */
const INSTANCES = new WeakMap<IContainer, DiscordInstances>();

function invalid(message: string): InvalidAgentDefinitionError {
    return new InvalidAgentDefinitionError(`discordModule: ${message}`);
}

/**
 * A Discord bot as an app module, configured from `options`, env or the
 * connection store. `setup` resolves the connection and contributes one
 * permanent channel, named after the module; agents subscribe before that
 * with `module.on()`. A stored change swaps the chat behind that channel
 * without a restart (`reloadDiscordInstance()`). A not configured module
 * contributes the channel idle, so subscribed agents can start: it never logs
 * in and its `out` rejects with ConnectionNotConfiguredError. A stored value
 * the channel refuses leaves it idle too (`incomplete`), for the dashboard to
 * repair; a refused code or env value fails the start (see
 * `loadDiscordInstance()`). Only the engine's start logs in, so a check
 * connects to nothing. Migrate mode does nothing.
 */
export class DiscordModule implements IModule {
    readonly name: string;

    readonly dependencies = [ModuleName.CONFIG, ModuleName.STORE];

    /** The instance name: connection, channel, account and env prefix. */
    protected connection: string;

    protected env: Env;

    protected options: DiscordModuleOptions;

    protected instance: DiscordInstance | undefined;

    constructor(options: DiscordModuleOptions) {
        if (!isObject(options)) {
            throw invalid('options must be an object.');
        }

        const name = options.name ?? DISCORD_CONNECTION_TYPE;

        try {
            assertConnectionName(name);
        } catch (error) {
            throw invalid(`name: ${(error as Error).message}`);
        }

        // `<x>-dm` + USERS is the variable of `<x>` + DM_USERS (`dm`: the default instance's)
        if (name === 'dm' || name.endsWith('-dm')) {
            throw invalid('name must not be `dm` or end in `-dm`: its USERS variable would be another instance\'s DM allowlist.');
        }

        if (options.env !== undefined && !isObject(options.env)) {
            throw invalid('env must be an object.');
        }

        for (const key of ['token', 'applicationId'] as const) {
            if (options[key] !== undefined && (typeof options[key] !== 'string' || options[key].length === 0)) {
                throw invalid(`${key} must be a non-empty string.`);
            }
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
        this.name = `${DISCORD_MODULE_NAME}:${name}`;
        this.env = options.env ?? process.env;
        this.options = options;

        assertEnvFormat(discordConnectionDefinition(), name, this.env, presetOf(options));
    }

    /** A subscription of this channel (as `chat.on()`). */
    on(options?: ChatSubscriptionOptions): ChannelSubscription {
        return createChatSubscription(this.connection, options, [DISCORD_ADAPTER_NAME]);
    }

    /** The address of a chat of this channel. */
    to(target: ChatTarget): string {
        return chatAddress(target);
    }

    /** See DiscordChatSetup.conversation(). */
    conversation(input: DiscordConversationInput): ConversationRef {
        return toConversationRef(input, {
            account: this.connection,
            channel: this.connection,
            address: (threadId) => this.to({ adapter: DISCORD_ADAPTER_NAME, threadId }),
        });
    }

    /** The Gateway connection's state; `stopped` while idle. */
    status(): DiscordConnectionStatus {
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
        const instance = createDiscordInstance(name, editable);
        const logger = container.resolve(AppToken.LOGGER);

        this.instance = instance;

        const handle = createDiscordHandle({
            name,
            status: () => this.status(),
            onError: (error) => logger.error('discord error', error, { connection: name }),
        });
        const channel = createReloadableChatChannel({
            name,
            adapters: [DISCORD_ADAPTER_NAME],
            ...(options.untrusted !== undefined && { untrusted: options.untrusted }),
            onError: discordErrorHandlerOf(options, name, logger),
        });
        const input: DiscordInstanceInput = {
            container,
            env: snapshotDiscordEnv(this.env, name, options),
            options,
            editable,
            channel,
            instance,
            notify: () => handle.notify(),
        };
        const row = pinned ? undefined : await readDiscordRow(container, name);

        applyDiscordConnection(input, row, loadDiscordInstance(input, row));
        this.declare(container, instance);
        container.registerMany(AppToken.CHANNELS, { useValue: channel });

        // a job serves no dashboard
        if (context.mode === 'start') {
            container.registerMany(AppToken.CONNECTIONS, { useValue: handle });
        }
    }

    /** Every field comes from code: nothing is left for env or the store to set. */
    protected isPinned(): boolean {
        const {
            token,
            applicationId,
            policy,
        } = this.options;

        return token !== undefined && applicationId !== undefined && policy !== undefined;
    }

    /** One provider for every module, whichever is set up first. */
    protected declare(container: IContainer, instance: DiscordInstance): void {
        let instances = INSTANCES.get(container);

        if (!instances) {
            const created: DiscordInstances = { instances: [] };

            instances = created;
            INSTANCES.set(container, created);
            container.registerMany(AppToken.CONNECTION_TYPES, {
                useValue: {
                    definition: discordDefinitionOf(this.options),
                    creatable: () => false,
                    connections: () => created.instances.map((entry) => entry.connection),
                },
            });
        }

        instances.instances.push(instance);
    }
}

/**
 * The Discord channel module: `name` (default `discord`) names its connection,
 * channel, account and env prefix. See `DiscordModule`.
 */
export function discordModule(options: DiscordModuleOptions): DiscordModule {
    return new DiscordModule(options);
}
