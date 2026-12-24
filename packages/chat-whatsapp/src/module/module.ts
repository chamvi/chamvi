/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    InvalidAgentDefinitionError,
    InvalidRunStateError,
    assertConnectionName,
    createConnectionVault,
    declareConnection,
} from '@chamvi/core';
import type {
    ChannelSubscription,
    ConversationRef,
    DeclaredConnection,
    IConnectionHandle,
    ILogger,
    ResolvedConnection,
} from '@chamvi/core';
import {
    AppToken,
    ModuleName,
    approvalUrlOf,
    readStoredConnections,
    resolveStoredConnection,
} from '@chamvi/app';
import type { IContainer, IModule } from '@chamvi/app';
import type {
    ChatApprovalRef,
    ChatChannel,
    ChatSubscriptionOptions,
    ChatTarget,
} from '@chamvi/chat';
import { isObject } from 'smob';
import { WHATSAPP_CONNECTION_TYPE } from '../auth/constants.ts';
import { createStoreWhatsAppAuth } from '../auth/module.ts';
import { createWhatsAppChat } from '../whatsapp/module.ts';
import type {
    IWhatsAppAuthProvider,
    WhatsAppChatSetup,
    WhatsAppConnectionStatus,
    WhatsAppConversationInput,
} from '../whatsapp/types.ts';
import { createWhatsAppHandle } from './helpers.ts';
import { whatsappConnectionDefinition, whatsappPolicyOf, whatsappPresetOf } from './type.ts';
import type { WhatsAppModuleOptions } from './types.ts';

/** The connection vault's limit (the longest timer). */
const LEASE_TTL_MAX_MS = 2_147_483_647;

/** The policy of a session nobody may write to. */
const NOBODY = { senders: [] } as const;

/** The WhatsApp modules set up per app, behind one connection type provider. */
const MODULES = new WeakMap<IContainer, WhatsAppModule[]>();

function invalid(message: string): InvalidAgentDefinitionError {
    return new InvalidAgentDefinitionError(`whatsappModule: ${message}`);
}

/**
 * WhatsApp as an app module, its session in the app store: the channel, its
 * Chat and the connection handle are built when the factory is called
 * (nothing is read, acquired or connected), so agents subscribe with
 * `module.on()`. `setup` (start mode, a check included) resolves the keyring
 * (`ENCRYPTION_KEYS`, failing setup naming it), builds the connection
 * vault over `AppToken.CONNECTION_SERVICE` and the app clock, and contributes the channel
 * to `AppToken.CHANNELS` and the handle to `AppToken.CONNECTIONS`; a job
 * contributes the channel only (its subscriptions validate, the engine never
 * starts it), migrate nothing. The lease is taken only when the engine
 * starts the channel, so a check, a job and a migration acquire and write
 * nothing. The handle shows the latest QR while pairing, to the
 * dashboard's `chamvi_connection_write` holders for this connection only;
 * nothing logs it. Without a `policy` option the policy is the one stored
 * with the connection, which the dashboard edits: a save replaces it for the
 * next message and never touches the session, its entries or its lease; no
 * stored policy, and one the channel refuses, admits nobody.
 */
export class WhatsAppModule implements IModule {
    readonly name: string;

    readonly dependencies = [ModuleName.CONFIG, ModuleName.STORE];

    /** The channel the module contributes. */
    readonly channel: ChatChannel;

    /** The connection handle the module contributes (the dashboard's view). */
    readonly handle: IConnectionHandle;

    protected options: WhatsAppModuleOptions;

    protected setupValue: WhatsAppChatSetup;

    protected auth?: IWhatsAppAuthProvider;

    protected approvalUrl?: (ref: ChatApprovalRef) => string;

    protected logger?: ILogger;

    /** The connection as the last load of its policy lists it. */
    protected declared?: DeclaredConnection;

    /** The missing policy was logged; a reload says it again only after a policy existed. */
    protected missingPolicyLogged = false;

    constructor(options: WhatsAppModuleOptions) {
        if (!isObject(options)) {
            throw invalid('options must be an object.');
        }

        try {
            assertConnectionName(options.connection);
        } catch (error) {
            throw invalid(`connection: ${(error as Error).message}`);
        }

        if (options.leaseTtlMs !== undefined && (
            !Number.isSafeInteger(options.leaseTtlMs) ||
            options.leaseTtlMs < 3 ||
            options.leaseTtlMs > LEASE_TTL_MAX_MS
        )) {
            throw invalid(`leaseTtlMs must be an integer of 3 to ${LEASE_TTL_MAX_MS}.`);
        }

        if (options.approvalUrl !== undefined && typeof options.approvalUrl !== 'function') {
            throw invalid('approvalUrl must be a function.');
        }

        this.options = options;

        const chatOptions: Partial<WhatsAppModuleOptions> = { ...options };

        delete chatOptions.connection;
        delete chatOptions.leaseTtlMs;
        delete chatOptions.approvalUrl;

        let handle: ReturnType<typeof createWhatsAppHandle> | undefined;

        this.setupValue = createWhatsAppChat({
            ...chatOptions as Omit<WhatsAppModuleOptions, 'connection' | 'leaseTtlMs' | 'approvalUrl' | 'policy'>,
            policy: options.policy === undefined ? NOBODY : options.policy,
            // the store provider exists once setup has the store and the keyring
            auth: {
                // delegates to createStoreWhatsAppAuth(), which honours a reset
                supportsReset: true,
                acquire: (signal, acquireOptions) => {
                    if (!this.auth) {
                        return Promise.reject(new InvalidRunStateError('whatsappModule: the channel started before the module was set up (or in a job).'));
                    }

                    return this.auth.acquire(signal, acquireOptions);
                },
            },
            approvalUrl: (ref) => this.approvalUrl!(ref),
            onPairing: (pairing) => handle?.onPairing(pairing),
            onStatus: (status: WhatsAppConnectionStatus) => handle?.onStatus(status),
            onError: options.onError ?? ((error: unknown) => this.report(error)),
        });
        handle = createWhatsAppHandle({
            name: options.connection,
            status: () => this.setupValue.status(),
            reset: () => this.setupValue.reset(),
            onError: (error) => this.report(error),
        });
        this.handle = handle.handle;
        this.channel = this.setupValue.channel;
        this.name = `chamvi:channel:${this.channel.name}`;
    }

    /** A subscription of this channel (as `chat.on()`). */
    on(options?: ChatSubscriptionOptions): ChannelSubscription {
        return this.channel.on(options);
    }

    /** The address of a chat of this channel. */
    to(target: ChatTarget): string {
        return this.channel.to(target);
    }

    /** See WhatsAppChatSetup.conversation(). */
    conversation(input: WhatsAppConversationInput): ConversationRef {
        return this.setupValue.conversation(input);
    }

    /** See WhatsAppChatSetup.status(). */
    status(): WhatsAppConnectionStatus {
        return this.setupValue.status();
    }

    /** See WhatsAppChatSetup.reset(). */
    reset(): Promise<void> {
        return this.setupValue.reset();
    }

    async setup(container: IContainer): Promise<void> {
        const context = container.resolve(AppToken.CONTEXT);

        if (context.mode === 'migrate') {
            return;
        }

        this.logger = container.resolve(AppToken.LOGGER);

        const approvalUrl = this.options.approvalUrl ?? approvalUrlOf(container.resolve(AppToken.CONFIG));

        if (!approvalUrl) {
            throw invalid('approvalUrl is required, or PUBLIC_URL for the dashboard\'s approvals page.');
        }

        this.approvalUrl = approvalUrl;
        await this.loadPolicy(container);

        if (context.mode === 'start') {
            if (!container.has(AppToken.CONNECTION_SERVICE)) {
                throw invalid('the app store must keep connections (AppToken.CONNECTION_SERVICE).');
            }

            const vault = createConnectionVault({
                connectionService: container.resolve(AppToken.CONNECTION_SERVICE),
                lockService: container.resolve(AppToken.LOCK_SERVICE),
                keyring: container.resolve(AppToken.KEYRING),
                clock: container.resolve(AppToken.CLOCK),
            });

            this.auth = createStoreWhatsAppAuth({
                vault,
                connection: this.options.connection,
                ...(this.options.leaseTtlMs !== undefined ? { leaseTtlMs: this.options.leaseTtlMs } : {}),
            });
            container.registerMany(AppToken.CONNECTIONS, { useValue: this.handle });
        }

        this.declare(container);
        container.registerMany(AppToken.CHANNELS, { useValue: this.channel });
    }

    /**
     * Reads the stored policy and applies it to the next message, at the
     * start and as the connection's reload hook. Only a failed read of the
     * store or the aborted `signal` rejects, changing nothing. The session is
     * never touched: its lease belongs to the running connection, and a
     * policy needs none of it.
     */
    protected async loadPolicy(container: IContainer, signal?: AbortSignal): Promise<void> {
        const { connection: name, policy } = this.options;
        const editable = policy === undefined && container.has(AppToken.CONNECTION_SERVICE);
        const [row] = editable ?
            await readStoredConnections(container, WHATSAPP_CONNECTION_TYPE, { name, ...(signal && { signal }) }) :
            [];

        signal?.throwIfAborted();

        const resolved = resolveStoredConnection({
            definition: whatsappConnectionDefinition(),
            name,
            // the policy comes from code or the store: no field has a variable
            readVariable: () => undefined,
            preset: whatsappPresetOf(policy),
        }, row);

        this.declared = {
            ...declareConnection(name, policy === undefined ? this.applyPolicy(resolved) : resolved, row, { editable, deletable: false }),
            ...(editable && { reload: (reloadSignal: AbortSignal) => this.loadPolicy(container, reloadSignal) }),
        };
    }

    /**
     * Applies the resolved policy; a refused one admits nobody (never the
     * previous one) and is `incomplete` with the reason. Without senders
     * nobody is admitted, whatever else is stored: `not_configured`.
     */
    protected applyPolicy(resolved: ResolvedConnection): ResolvedConnection {
        const { connection: name } = this.options;
        const policy = whatsappPolicyOf(resolved.values);

        try {
            this.setupValue.setPolicy(policy);
        } catch (error) {
            this.setupValue.setPolicy(NOBODY);

            // our message names the option and an index, never the value; any other could quote one
            const reason = error instanceof InvalidAgentDefinitionError ?
                error.message :
                `The connection could not be loaded: an unexpected error (${Error.isError(error) ? error.constructor.name : 'unknown'}).`;

            this.logger?.warn(`The policy of the WhatsApp connection "${name}" cannot be used (${reason}); nobody may write until it is repaired.`);

            return {
                ...resolved,
                state: 'incomplete',
                reason,
            };
        }

        if (policy.senders.length > 0) {
            this.missingPolicyLogged = false;

            return resolved;
        }

        if (!this.missingPolicyLogged) {
            this.missingPolicyLogged = true;
            this.logger?.warn(`The WhatsApp connection "${name}" has no policy: nobody may write until senders are saved.`);
        }

        return { ...resolved, state: 'not_configured' };
    }

    /** One provider for every module, whichever is set up first. */
    protected declare(container: IContainer): void {
        const known = MODULES.get(container);

        if (known) {
            known.push(this);

            return;
        }

        const modules: WhatsAppModule[] = [this];

        MODULES.set(container, modules);
        container.registerMany(AppToken.CONNECTION_TYPES, {
            useValue: {
                definition: whatsappConnectionDefinition(),
                creatable: () => false,
                connections: () => modules.flatMap((module) => module.declared ?? []),
            },
        });
    }

    protected report(error: unknown): void {
        if (this.logger) {
            this.logger.error('whatsapp error', error, { connection: this.options.connection });

            return;
        }

        // eslint-disable-next-line no-console
        console.error('[chamvi]', error);
    }
}

/** The WhatsApp channel module: `whatsappModule({ connection, account, ... })`; see `WhatsAppModule`. */
export function whatsappModule(options: WhatsAppModuleOptions): WhatsAppModule {
    return new WhatsAppModule(options);
}
