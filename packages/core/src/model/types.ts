/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { EmbeddingModel, LanguageModel, TranscriptionModel } from 'ai';

// #region public

/**
 * A model: `'<provider>/<model id>'` (split at the first `/`, resolved
 * through the engine's IModelResolver) or an AI SDK LanguageModel object,
 * used as is.
 */
export type ModelRef = string | LanguageModel;

/**
 * A transcription (speech to text) model: `'<provider>/<model id>'`
 * (resolved through IModelResolver.transcription()) or an AI SDK
 * TranscriptionModel object, used as is.
 */
export type TranscriptionModelRef = string | TranscriptionModel;

/** Turns `'<provider>/<model id>'` strings into LanguageModel (and, optionally, EmbeddingModel) objects. */
export interface IModelResolver {
    /**
     * Refuses a ref that cannot resolve (unknown provider, missing setting)
     * with InvalidAgentDefinitionError; `agent` is undefined for the app's
     * default model.
     */
    check(ref: string, agent?: string): void;
    /**
     * Called once by an execution before it gives up on a `ref` resolve()
     * refuses: a chance to read a provider added since. Resolves also when
     * there is none. Optional: a resolver with fixed providers needs none.
     */
    refresh?(ref: string): Promise<void>;
    /** The LanguageModel for `ref`; InvalidAgentDefinitionError when it cannot resolve. */
    resolve(ref: string): LanguageModel;
    /**
     * The EmbeddingModel for `ref` (`'<provider>/<model id>'`), for packages
     * that embed text; InvalidAgentDefinitionError when it cannot resolve.
     * Optional: a resolver without it hands out no embedding models.
     */
    embedding?(ref: string): EmbeddingModel;
    /**
     * The TranscriptionModel for `ref` (`'<provider>/<model id>'`), for
     * packages that transcribe audio; InvalidAgentDefinitionError when it
     * cannot resolve. Optional: a resolver without it hands out no
     * transcription models.
     */
    transcription?(ref: string): TranscriptionModel;
    /**
     * The context window of `ref` (`'<provider>/<model id>'`) in tokens;
     * undefined when unknown. Optional: a resolver without it knows no window.
     */
    contextWindow?(ref: string): number | undefined;
}

/**
 * A configured provider that takes requests in its own API, for a caller
 * that must never see its key or base URL.
 */
export type ModelUpstream = {
    /** The provider type (e.g. `anthropic`): which API it speaks. */
    readonly type: string;
    /**
     * Sends `init` to `path` below the provider's base URL, with the
     * provider's key and headers added. Follows no redirect; the key and the
     * base URL are removed from the text of a refused answer.
     */
    send(path: string, init: RequestInit): Promise<Response>;
};

/**
 * The upstream of the provider with this name (the part of a model string
 * before the first `/`) as it is configured now; InvalidAgentDefinitionError
 * for an unknown one and for one given as an AI SDK object.
 */
export type ModelUpstreamResolver = (provider: string) => Promise<ModelUpstream>;

/** What checkAgentModel() reads besides the agent: the engine's default and resolver. */
export type ModelCheckOptions = {
    model?: ModelRef;
    models?: IModelResolver;
    /** `false`: an agent without any model passes (EngineOptions.modelRequired). Default true. */
    required?: boolean;
};
// #endregion public

/** What the engine provides under MODEL_CONTEXT (internal). */
export type ModelContext = {
    model?: ModelRef;
    models?: IModelResolver;
    /** The model `runId` executes on here, else that of the agent registered under `name` now (the live registry). */
    agentModel(name: string, runId?: string): ModelRef | undefined;
};
