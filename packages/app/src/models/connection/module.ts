/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { InvalidAgentDefinitionError, TimeoutError } from '@chamvi/core';
import type { IConnectionTypeProvider } from '@chamvi/core';
import type { ModelProviderView } from '@chamvi/core-kit';
import { isChamviError } from '@chamvi/errors';
import type { IContainer } from 'eldin';
import { AppToken } from '../../module/constants.ts';
import {
    connectionDestinationGuard,
    connectionErrorClass,
    connectionErrorFields,
    loadConnectionAccounts,
} from '../../module/helpers/index.ts';
import { PROVIDER_TYPES } from '../constants.ts';
import { missingPackageMessage } from '../provider.ts';
import type { ModelProviderBuilder } from '../provider.ts';
import type {
    IStoredModelProviders,
    ModelProvider,
    ModelProviderInput,
    ModelSettings,
} from '../types.ts';
import { MODEL_REFRESH_INTERVAL_MS, MODEL_REFRESH_TIMEOUT_MS } from './constants.ts';
import { modelProviderDefinition, toModelProviderInput } from './type.ts';

type StoredProvider = {
    name: string;
    provider: ModelProvider;
    /** What it was built from, for requests sent past the AI SDK. */
    input: ModelProviderInput;
};

/**
 * The model providers stored as connections of the type `model-provider`. A
 * reload replaces the whole map at once: a model handed out before keeps its
 * provider until its call ends.
 */
export class StoredModelProviders implements IStoredModelProviders {
    protected container: IContainer;

    protected builder: ModelProviderBuilder;

    protected providers: ReadonlyMap<string, StoredProvider> = new Map();

    /** The connection type with the stored providers; set by `load()`. */
    protected type: IConnectionTypeProvider | undefined;

    protected refreshedAt = -Infinity;

    /** The refresh that reads; settles, never rejects. */
    protected running: Promise<void> = Promise.resolve();

    /** The refresh that waits for its turn: everybody asking meanwhile shares it. */
    protected waiting: Promise<void> | undefined;

    constructor(container: IContainer, builder: ModelProviderBuilder) {
        this.container = container;
        this.builder = builder;
    }

    /**
     * Reads the stored providers and registers the connection type. One whose
     * name `settings` or createApp's `models` declare is listed with that
     * problem and not used.
     */
    async load(settings: ModelSettings): Promise<void> {
        const { env, models = {} } = this.container.resolve(AppToken.CONTEXT);
        const guardOf = () => connectionDestinationGuard(this.container);
        const definition = modelProviderDefinition(guardOf);
        const isDeclared = (name: string) => Object.hasOwn(models, name) || settings.providers.has(name);
        const apply = async (accounts: StoredProvider[]) => {
            this.providers = new Map(accounts.map((account) => [account.name, account]));
        };

        await apply(await loadConnectionAccounts<never, StoredProvider>(this.container, {
            definition,
            variable: 'PROVIDER_*',
            declared: [],
            pinned: false,
            env,
            idOf: (declared) => declared,
            preset: () => ({}),
            account: async ({ id, values }) => {
                if (isDeclared(id)) {
                    throw new InvalidAgentDefinitionError(`The deployment declares a provider "${id}", so the stored one is ignored.`);
                }

                const input = toModelProviderInput(id, values, guardOf);

                return {
                    name: id,
                    provider: await this.build(input),
                    input,
                };
            },
            apply,
        }));

        this.type = this.container.resolveAll(AppToken.CONNECTION_TYPES).find((type) => type.definition === definition);
    }

    get(name: string): ModelProvider | undefined {
        return this.providers.get(name)?.provider;
    }

    inputOf(name: string): ModelProviderInput | undefined {
        return this.providers.get(name)?.input;
    }

    problemOf(name: string): string | undefined {
        const connection = this.type?.connections().find(({ account }) => account === name);

        if (!connection || connection.resolved.state === 'configured') {
            return undefined;
        }

        const { missing, reason } = connection.resolved;
        const labels = this.type?.definition.fields.filter(({ key }) => missing.includes(key)).map(({ label }) => label) ?? [];

        return reason ?? `missing ${labels.join(', ')}.`;
    }

    /** The stored providers for a list, an ignored one with its problem. */
    describe(): ModelProviderView[] {
        return (this.type?.connections() ?? []).map(({ account = '', resolved }) => {
            const problem = this.problemOf(account);

            return {
                name: account,
                ...(typeof resolved.values.type === 'string' && { type: resolved.values.type }),
                source: 'store',
                ...(problem !== undefined && { problem }),
            };
        });
    }

    refresh(): Promise<void> {
        if (!this.type?.reload) {
            return Promise.resolve();
        }

        this.waiting ??= this.refreshNext();

        return this.waiting;
    }

    protected async refreshNext(): Promise<void> {
        const clock = this.container.resolve(AppToken.CLOCK);

        await this.running;
        await this.pause(this.refreshedAt + MODEL_REFRESH_INTERVAL_MS - clock.now());

        this.refreshedAt = clock.now();
        this.waiting = undefined;
        this.running = this.read();

        await this.running;
    }

    /** Waits `ms` on the app clock, or until the app stops. */
    protected async pause(ms: number): Promise<void> {
        const { signal } = this.container.resolve(AppToken.CONTEXT);

        if (ms <= 0 || signal.aborted) {
            return;
        }

        const { promise, resolve } = Promise.withResolvers<void>();
        const timer = this.container.resolve(AppToken.CLOCK).setTimeout(resolve, ms);
        const stop = () => resolve();

        timer.unref?.();
        signal.addEventListener('abort', stop, { once: true });
        await promise;
        timer.clear();
        signal.removeEventListener('abort', stop);
    }

    /** One reload of the type; a failure is logged, the providers stay as they are. */
    protected async read(): Promise<void> {
        const { signal } = this.container.resolve(AppToken.CONTEXT);
        const controller = new AbortController();
        const timedOut = Promise.withResolvers<never>();
        const timer = this.container.resolve(AppToken.CLOCK).setTimeout(() => {
            const error = new TimeoutError(MODEL_REFRESH_TIMEOUT_MS, `The stored providers were not read within ${MODEL_REFRESH_TIMEOUT_MS}ms.`);

            controller.abort(error);
            timedOut.reject(error);
        }, MODEL_REFRESH_TIMEOUT_MS);

        timer.unref?.();

        try {
            await Promise.race([this.type?.reload?.(AbortSignal.any([signal, controller.signal])), timedOut.promise]);
        } catch (error) {
            if (!signal.aborted) {
                this.container.resolve(AppToken.LOGGER).warn('model provider refresh failed', connectionErrorFields(error));
            }
        } finally {
            timer.clear();
        }
    }

    /** The provider; an InvalidAgentDefinitionError degrades only its connection, whatever its package threw. */
    protected async build(input: ModelProviderInput): Promise<ModelProvider> {
        let provider: ModelProvider | undefined;

        try {
            provider = await this.builder.build(input);
        } catch (error) {
            if (isChamviError(error)) {
                throw error;
            }

            throw new InvalidAgentDefinitionError(`${PROVIDER_TYPES[input.type].package} cannot be loaded (${connectionErrorClass(error)}).`);
        }

        if (!provider) {
            throw new InvalidAgentDefinitionError(missingPackageMessage(input.type));
        }

        return provider;
    }
}
