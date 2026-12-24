/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { LanguageModel } from 'ai';
import { isObject } from 'smob';
import { InvalidAgentDefinitionError } from '../errors/index.ts';
import type { IModelResolver, ModelRef } from './types.ts';

/** Whether a value can be a model: a non-empty string or an object. */
export function isModelRef(value: unknown): value is ModelRef {
    return (typeof value === 'string' && value.length > 0) || isObject(value);
}

/**
 * The refusal for an agent without a model when the engine has no default.
 */
export function noModelMessage(agent: string): string {
    return `Agent "${agent}" has no model and the engine sets no default (EngineOptions.model; MODEL in @chamvi/app).`;
}

/**
 * The model an execution runs: an object as is, a string through the
 * resolver (any refusal an InvalidAgentDefinitionError naming the ref).
 * Without a resolver a string is refused, a guard behind the registration
 * check (checkAgentModel).
 */
export function toLanguageModel(
    ref: ModelRef | undefined,
    models: IModelResolver | undefined,
    agent: string,
): LanguageModel {
    if (ref === undefined) {
        throw new InvalidAgentDefinitionError(noModelMessage(agent));
    }

    if (typeof ref !== 'string') {
        return ref;
    }

    if (!models) {
        throw new InvalidAgentDefinitionError(
            `Agent "${agent}" uses the model string "${ref}", but the engine has no model resolver (EngineOptions.models); pass a LanguageModel object.`,
        );
    }

    try {
        return models.resolve(ref);
    } catch (error) {
        const message = Error.isError(error) ? error.message : String(error);
        throw new InvalidAgentDefinitionError(`Model "${ref}" could not be resolved: ${message}`);
    }
}
