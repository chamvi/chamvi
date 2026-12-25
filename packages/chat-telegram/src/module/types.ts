/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { Env, IContainer } from '@chamvi/app';
import type { IReloadableChatChannel } from '@chamvi/chat';
import type { DeclaredConnection, ResolvedConnection } from '@chamvi/core';
import type { TelegramChatOptions, TelegramChatSetup, TelegramPolicy } from '../telegram/types.ts';

export type TelegramModuleOptions = Omit<TelegramChatOptions, 'account' | 'token' | 'policy' | 'approvalUrl' | 'lock'> & {
    /**
     * The instance's name (agent-name rule), default `telegram`: its stored
     * connection, the channel name, the account and the env prefix
     * (`TELEGRAM_<NAME>_*`; the default instance `TELEGRAM_*`).
     */
    name?: string;
    /** Default `process.env`; format errors throw at the factory, a missing value in `setup`, which reads them for the app's life. */
    env?: Env;
    /** The bot token; wins over env and the store. */
    token?: string;
    /** Who may start runs; given here it is fixed as a whole, env and the store add nothing. */
    policy?: TelegramPolicy;
    /** The approval link; default the dashboard's approvals page under `PUBLIC_URL`. */
    approvalUrl?: TelegramChatOptions['approvalUrl'];
};

/** The connection fields, one variable and form field each. */
export type TelegramField = 'token' | 'users' | 'chats' | 'requireMention';

/** One module's part in the shared provider. */
export type TelegramInstance = {
    name: string;
    connection: DeclaredConnection;
    /** The chat behind the instance's channel; none while idle. */
    chat?: TelegramChatSetup;
};

/** The modules of one app and connection type, sharing one provider. */
export type TelegramInstances = {
    instances: TelegramInstance[];
};

/** What a load of an instance's connection needs, at the start and per reload. */
export type TelegramInstanceInput = {
    container: IContainer;
    /** The variables as the start read them (`snapshotTelegramEnv()`), so an env field never changes live. */
    env: Env;
    options: TelegramModuleOptions;
    /** Whether the dashboard may change the connection, which then offers a reload. */
    editable: boolean;
    /** The permanent channel the engine holds. */
    channel: IReloadableChatChannel;
    instance: TelegramInstance;
    /** Tells the handle's subscribers; also the chat's onStatusChange. */
    notify: () => void;
};

/** A resolved connection with its chat, built but not connected; none for one that cannot be used. */
export type LoadedTelegramConnection = {
    resolved: ResolvedConnection;
    chat?: TelegramChatSetup;
};
