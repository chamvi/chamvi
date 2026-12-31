/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

/**
 * Where a provider or the default model is set: an env variable (`implicit`:
 * a provider's own, e.g. `ANTHROPIC_API_KEY`), the config `file`, `code`, or
 * by an operator (`store`).
 */
export type ModelSource = 'env' | 'file' | 'code' | 'implicit' | 'store';

/** A provider as `GET /models` lists it; never with its key, headers or URL. */
export type ModelProviderView = {
    /** The part of a model string before the first `/`. A stored one is the connection `model-provider-<name>`. */
    name: string;
    /** Absent for one given as an object, or when the stored type is unreadable. */
    type?: string;
    source: ModelSource;
    /** Why its models cannot be used. */
    problem?: string;
};

/** The model of agents whose code and settings name none. */
export type ModelDefaultView = {
    /** Absent when nothing sets one; a label with `object`, as in `AgentSettingView`. */
    model?: string;
    object?: true;
    source?: ModelSource;
    /** What applies once the stored one is deleted. */
    overridden?: string;
    /** Of the stored one: what a change sends back. */
    revision?: string;
    updatedAt?: Date;
    updatedBy?: string;
};

/** An agent with a stored model, or one that is not registered and still has stored settings. */
export type ModelAgentView = {
    agent: string;
    registered: boolean;
    /** The stored model. */
    model?: string;
    revision?: string;
    updatedAt?: Date;
    updatedBy?: string;
};

/** `GET /models`. */
export type ModelsView = {
    providers: ModelProviderView[];
    default: ModelDefaultView;
    agents: ModelAgentView[];
};

/** `PUT /models/default`. */
export type ModelDefaultBody = {
    /**
     * `<provider>/<model id>`.
     *
     * @maxLength 255
     */
    model: string;
    /**
     * The `revision` read; left out when no default was stored.
     *
     * @minLength 1
     * @maxLength 64
     */
    revision?: string;
};
