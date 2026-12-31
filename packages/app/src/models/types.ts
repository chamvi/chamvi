/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { IModelResolver, ModelRef } from '@chamvi/core';
import type { ModelProviderBuilder } from './provider.ts';
import type { EmbeddingModel, TranscriptionModel, createProviderRegistry } from 'ai';

// #region public

/** createApp's `models`: providers by id, as `createProviderRegistry()` takes them. */
export type ModelProviders = Parameters<typeof createProviderRegistry>[0];

/** What a provider is built with: the AI SDK package and factory behind a provider name. */
export type ProviderType = 'anthropic' | 'openai' | 'openai-compatible' | 'google' | 'mistral' | 'xai' | 'gateway';

/** A secret: a literal, an env variable of the app's env, or a file (relative to the cwd, one trailing newline trimmed). */
export type SecretValue = string | { env: string } | { file: string };

/** A named provider, as createApp's `providers` and the config file declare it. */
export type ProviderConfig = {
    type: ProviderType;
    apiKey?: SecretValue;
    /** Absolute http(s) URL without credentials, query or fragment; default the type's public URL. */
    baseURL?: string;
    /** Header names match `^[a-z0-9]+(-[a-z0-9]+)*$` (lower-cased first). */
    headers?: Record<string, SecretValue>;
};

/** Where a setting came from: an env variable, the config file, createApp's options, or a bare provider variable. */
export type SettingSource = 'env' | 'file' | 'code' | 'implicit';

/** A provider after merging code, config file and env: secrets resolved, header names lower-cased. */
export type ProviderSettings = {
    name: string;
    type: ProviderType;
    apiKey?: string;
    baseURL?: string;
    headers: Record<string, string>;
    /** Where each field came from. */
    sources: {
        type: SettingSource;
        apiKey?: SettingSource;
        baseURL?: SettingSource;
        headers: Record<string, SettingSource>;
    };
};

/** The settings of one model, keyed by its model string (`modelSettings` of the config file). */
export type PerModelSettings = {
    /** The model's context window in tokens. */
    contextWindow?: number;
};

/** The app's model settings: the default model and the providers that were read without an issue. */
export type ModelSettings = {
    model?: { ref: ModelRef; source: SettingSource };
    providers: ReadonlyMap<string, ProviderSettings>;
    /** Per model string (`<provider>/<model id>`), when the config file has `modelSettings`. */
    perModel?: ReadonlyMap<string, PerModelSettings>;
    /** The config file read (absolute), when one was. */
    configFile?: string;
};

/** A problem found while reading the settings; never holds a secret value. */
export type ModelIssue = {
    provider?: string;
    message: string;
};

/** A built-in provider id, its package and the bare env variables it reads. */
export type BuiltinProvider = {
    /** The provider name, the part of a model string before the first `/`. */
    id: string;
    /** The npm package. */
    package: string;
    /** The factory the package exports. */
    factory: string;
    /** The env variable holding the API key. */
    apiKey: string;
    /** The env variable holding a base URL, when the provider reads one. */
    baseUrl?: string;
};

// #endregion public

/** An AI SDK provider. */
export type ModelProvider = ModelProviders[string];

/** What a provider is built from; a `fetch` replaces the global one of its requests. */
export type ModelProviderInput = Pick<ProviderSettings, 'name' | 'type' | 'apiKey' | 'baseURL'> & {
    headers?: ProviderSettings['headers'];
    fetch?: typeof fetch;
};

/** The providers operators stored, as they are now. */
export interface IStoredModelProviders {
    get(name: string): ModelProvider | undefined;
    /** What the provider `get()` answers was built from, its key included. */
    inputOf(name: string): ModelProviderInput | undefined;
    /** Why the stored provider `name` is not used (never a value); undefined for one that is, or an unknown one. */
    problemOf(name: string): string | undefined;
    /** Reads them again, begun after the call; never rejects. Calls share a read, at most one per MODEL_REFRESH_INTERVAL_MS. */
    refresh(): Promise<void>;
}

/** Loads a provider package; default `(s) => import(s)`. */
export type ModelPackageImporter = (specifier: string) => Promise<unknown>;

/** createModelResolver's options. */
export type ModelResolverOptions = {
    /** AI SDK providers by id; they win over the settings for their ids (no package imported). */
    models?: ModelProviders;
    /** Shared with the stored providers; default an own one. */
    builder?: ModelProviderBuilder;
    /** Whether an unknown provider passes `check`: on a database an operator can store it later, only the runs naming it fail. */
    unknownAllowed?: boolean;
    /** The providers behind the declared ones. */
    stored?: IStoredModelProviders;
};

/** The app's IModelResolver, with the providers that could not be built. */
export type ModelResolver = IModelResolver & {
    /** Per provider name: why it could not be built (a package that is not installed). */
    errors: ReadonlyMap<string, string>;
    /** Always present on the app's resolver: the provider's `embeddingModel(id)`. */
    embedding(ref: string): EmbeddingModel;
    /** Always present on the app's resolver: the provider's `transcriptionModel(id)`. */
    transcription(ref: string): TranscriptionModel;
    /** Always present on the app's resolver: `contextWindow` of the exact model string's settings. */
    contextWindow(ref: string): number | undefined;
};
