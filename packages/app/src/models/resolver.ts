/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { InvalidAgentDefinitionError } from '@chamvi/core';
import { NoSuchModelError } from 'ai';
import type { EmbeddingModel, LanguageModel, TranscriptionModel } from 'ai';
import { BUILTIN_PROVIDERS, MODEL_SEPARATOR } from './constants.ts';
import { providerEnvName } from './helpers/index.ts';
import { ModelProviderBuilder, missingPackageMessage } from './provider.ts';
import type {
    ModelProvider,
    ModelResolver,
    ModelResolverOptions,
    ModelSettings,
} from './types.ts';

function hasOwn(record: object, key: string): boolean {
    return Object.prototype.hasOwnProperty.call(record, key);
}

/**
 * The prefix of a message about `ref`: the agent's, the app's default model
 * (`check` without an agent), or a model a tool resolves (`resolve`, which
 * cannot tell an agent's model from one the tool named).
 */
type Subject = { kind: 'agent'; agent: string } | { kind: 'default' } | { kind: 'model' };

function subjectOf(ref: string, subject: Subject): string {
    if (subject.kind === 'agent') {
        return `Agent "${subject.agent}"`;
    }

    return subject.kind === 'default' ? `The default model "${ref}"` : `The model "${ref}"`;
}

function checkSubject(agent: string | undefined): Subject {
    return typeof agent === 'undefined' ? { kind: 'default' } : { kind: 'agent', agent };
}

function splitRef(ref: string, subject: Subject): { provider: string; modelId: string } {
    const index = ref.indexOf(MODEL_SEPARATOR);

    if (index <= 0 || index === ref.length - 1) {
        // the AI SDK registry's former default separator; name the string to write instead
        const colon = ref.indexOf(':');
        const hint = colon > 0 && colon < ref.length - 1 ?
            ` (${ref.slice(0, colon)}${MODEL_SEPARATOR}${ref.slice(colon + 1)})` :
            '';
        const prefix = subject.kind === 'agent' ? `${subjectOf(ref, subject)}: model "${ref}"` : subjectOf(ref, subject);
        throw new InvalidAgentDefinitionError(`${prefix} must be "<provider>/<model>"${hint}.`);
    }

    return { provider: ref.slice(0, index), modelId: ref.slice(index + 1) };
}

function notConfigured(ref: string, provider: string, subject: Subject): InvalidAgentDefinitionError {
    const envName = `PROVIDER_${providerEnvName(provider)}`;
    const builtin = BUILTIN_PROVIDERS.find((entry) => entry.id === provider);
    const set = builtin ?
        `Set ${builtin.apiKey}, or ${envName}_TYPE and ${envName}_API_KEY` :
        `Set ${envName}_TYPE and ${envName}_API_KEY`;

    return new InvalidAgentDefinitionError(
        `${subjectOf(ref, subject)} uses provider "${provider}", which is not configured. ${set}, or declare it in chamvi.json.`,
    );
}

/**
 * The resolver model strings go through: each provider of the settings is
 * built up front, then
 * `check`, `resolve`, `embedding` and `transcription` are synchronous.
 * `models` wins for its ids, the settings win over the `stored` providers,
 * which are read per call (`refresh` reads them again for a provider nobody
 * knows). A package that is not installed is recorded in
 * `errors` and thrown by each of them for that provider; a provider that
 * offers no embedding or transcription model of the id (the AI SDK's
 * NoSuchModelError, or no `transcriptionModel()` at all) is
 * InvalidAgentDefinitionError, any other provider error passes through. Nothing touches the AI SDK's global provider.
 */
export async function createModelResolver(
    settings: ModelSettings,
    options: ModelResolverOptions = {},
): Promise<ModelResolver> {
    const { stored } = options;
    const models = options.models ?? {};
    const builder = new ModelProviderBuilder(options.importer);
    const instances = new Map<string, ModelProvider>();
    const errors = new Map<string, string>();

    for (const [name, provider] of settings.providers) {
        if (hasOwn(models, name)) {
            continue;
        }

        const instance = await builder.build(provider);

        if (instance) {
            instances.set(name, instance);
        } else {
            errors.set(name, missingPackageMessage(provider.type));
        }
    }

    const isDeclared = (provider: string) => hasOwn(models, provider) || instances.has(provider) || errors.has(provider);

    const providerOf = (ref: string, subject: Subject): { instance: ModelProvider; modelId: string } => {
        const { provider, modelId } = splitRef(ref, subject);

        if (hasOwn(models, provider)) {
            return { instance: models[provider] as ModelProvider, modelId };
        }

        const error = errors.get(provider);

        if (typeof error !== 'undefined') {
            throw new InvalidAgentDefinitionError(error);
        }

        const instance = instances.get(provider) ?? stored?.get(provider);

        if (!instance) {
            const problem = stored?.problemOf(provider);

            throw problem === undefined ?
                notConfigured(ref, provider, subject) :
                new InvalidAgentDefinitionError(`${subjectOf(ref, subject)} uses the stored provider "${provider}", which cannot be used: ${problem}`);
        }

        return { instance, modelId };
    };

    return {
        errors,
        check(ref: string, agent?: string): void {
            const subject = checkSubject(agent);
            const { provider } = splitRef(ref, subject);

            // an agent on a broken stored provider registers, else the app whose dashboard repairs it would be
            // down after a restart; its runs fail with the problem
            if (isDeclared(provider) || stored?.problemOf(provider) === undefined) {
                providerOf(ref, subject);
            }
        },
        ...(stored && {
            async refresh(ref: string): Promise<void> {
                const { provider } = splitRef(ref, { kind: 'model' });

                if (!isDeclared(provider) && !stored.get(provider)) {
                    await stored.refresh();
                }
            },
        }),
        resolve(ref: string): LanguageModel {
            const { instance, modelId } = providerOf(ref, { kind: 'model' });

            return instance.languageModel(modelId) as LanguageModel;
        },
        embedding(ref: string): EmbeddingModel {
            const { instance, modelId } = providerOf(ref, { kind: 'model' });
            const { provider } = splitRef(ref, { kind: 'model' });

            try {
                return instance.embeddingModel(modelId) as EmbeddingModel;
            } catch (error) {
                // only a missing model is a configuration error; any other failure keeps its diagnostics
                if (NoSuchModelError.isInstance(error)) {
                    throw new InvalidAgentDefinitionError(`Provider "${provider}" offers no embedding model "${modelId}".`);
                }

                throw error;
            }
        },
        transcription(ref: string): TranscriptionModel {
            const { instance, modelId } = providerOf(ref, { kind: 'model' });
            const { provider } = splitRef(ref, { kind: 'model' });
            const missing = () => new InvalidAgentDefinitionError(
                `Provider "${provider}" offers no transcription model "${modelId}".`,
            );

            // optional on a provider: openai-compatible has none
            if (typeof instance.transcriptionModel !== 'function') {
                throw missing();
            }

            try {
                return instance.transcriptionModel(modelId) as TranscriptionModel;
            } catch (error) {
                if (NoSuchModelError.isInstance(error)) {
                    throw missing();
                }

                throw error;
            }
        },
        contextWindow(ref: string): number | undefined {
            return settings.perModel?.get(ref)?.contextWindow;
        },
    };
}
