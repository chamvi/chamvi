/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { Env, IContainer } from '@chamvi/app';
import type { IReloadableChatChannel } from '@chamvi/chat';
import type { DeclaredConnection, ResolvedConnection } from '@chamvi/core';
import type { DiscordChatOptions, DiscordChatSetup, DiscordPolicy } from '../discord/types.ts';

export type DiscordModuleOptions = Omit<DiscordChatOptions, 'account' | 'token' | 'applicationId' | 'policy' | 'approvalUrl'> & {
    /**
     * The instance's name (agent-name rule), default `discord`: its stored
     * connection, the channel name, the account and the env prefix
     * (`DISCORD_<NAME>_*`; the default instance `DISCORD_*`).
     */
    name?: string;
    /** Default `process.env`; format errors throw at the factory, a missing value in `setup`, which reads them for the app's life. */
    env?: Env;
    /** The bot token; wins over env and the store. */
    token?: string;
    /** The bot's application id; wins over env and the store. */
    applicationId?: string;
    /** Who may start runs; given here it is fixed as a whole, env and the store add nothing. */
    policy?: DiscordPolicy;
    /** The approval link; default the dashboard's approvals page under `PUBLIC_URL`. */
    approvalUrl?: DiscordChatOptions['approvalUrl'];
};

/** The connection fields, one variable and form field each. */
export type DiscordField = 'token' | 'applicationId' | 'guilds' | 'channels' | 'users' | 'roles' | 'dmUsers' | 'requireMention';

/** One module's part in the shared provider. */
export type DiscordInstance = {
    name: string;
    connection: DeclaredConnection;
    /** The chat behind the instance's channel; none while idle. */
    chat?: DiscordChatSetup;
};

/** The Discord modules of one app, sharing one connection type provider. */
export type DiscordInstances = {
    instances: DiscordInstance[];
};

/** What a load of an instance's connection needs, at the start and per reload. */
export type DiscordInstanceInput = {
    container: IContainer;
    /** The variables as the start read them (`snapshotDiscordEnv()`), so an env field never changes live. */
    env: Env;
    options: DiscordModuleOptions;
    /** Whether the dashboard may change the connection, which then offers a reload. */
    editable: boolean;
    /** The permanent channel the engine holds. */
    channel: IReloadableChatChannel;
    instance: DiscordInstance;
    /** Tells the handle's subscribers; also the chat's onStatusChange. */
    notify: () => void;
};

/** A resolved connection with its chat, built but not connected; none for one that cannot be used. */
export type LoadedDiscordConnection = {
    resolved: ResolvedConnection;
    chat?: DiscordChatSetup;
};
