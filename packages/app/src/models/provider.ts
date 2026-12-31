/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { InvalidAgentDefinitionError } from '@chamvi/core';
import { isObject } from 'smob';
import { PROVIDER_TYPES } from './constants.ts';
import { defaultImporter, isPackageNotFound } from './helpers/index.ts';
import type {
    ModelProvider,
    ModelProviderInput,
    ModelResolverOptions,
    ProviderType,
} from './types.ts';

type Factory = (input: Record<string, unknown>) => ModelProvider;

/** The package's exports, or undefined when the package is not installed. */
type Loaded = { exports?: unknown };

/** Why a provider of `type` cannot be built without its package. */
export function missingPackageMessage(type: ProviderType): string {
    return `Provider type "${type}" needs package ${PROVIDER_TYPES[type].package}.`;
}

/** What a provider's factory gets: always an explicit base URL, so no factory reads process.env. */
function factoryInput(provider: ModelProviderInput): Record<string, unknown> {
    return {
        ...(provider.type === 'openai-compatible' && { name: provider.name }),
        ...(provider.apiKey !== undefined && { apiKey: provider.apiKey }),
        ...(provider.fetch && { fetch: provider.fetch }),
        baseURL: provider.baseURL ?? PROVIDER_TYPES[provider.type].defaultBaseURL,
        headers: { ...provider.headers },
    };
}

/** Builds AI SDK providers; each provider package is imported once. */
export class ModelProviderBuilder {
    protected importer: NonNullable<ModelResolverOptions['importer']>;

    /** By package name: at most one entry per provider type. */
    protected packages = new Map<string, Loaded>();

    constructor(importer: ModelResolverOptions['importer'] = defaultImporter) {
        this.importer = importer;
    }

    /** The provider with explicit settings; undefined when its package is not installed (`missingPackageMessage()`). */
    async build(provider: ModelProviderInput): Promise<ModelProvider | undefined> {
        const type = PROVIDER_TYPES[provider.type];
        const loaded = await this.load(type.package);

        if (!('exports' in loaded)) {
            return undefined;
        }

        const factory = isObject(loaded.exports) ? loaded.exports[type.factory] : undefined;

        if (typeof factory !== 'function') {
            throw new InvalidAgentDefinitionError(`${type.package} does not export ${type.factory}().`);
        }

        return (factory as Factory)(factoryInput(provider));
    }

    protected async load(specifier: string): Promise<Loaded> {
        const known = this.packages.get(specifier);

        if (known) {
            return known;
        }

        let loaded: Loaded;

        try {
            loaded = { exports: await this.importer(specifier) };
        } catch (error) {
            if (!isPackageNotFound(error, specifier)) {
                throw error;
            }

            loaded = {};
        }

        this.packages.set(specifier, loaded);

        return loaded;
    }
}
