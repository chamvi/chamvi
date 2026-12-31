/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { IAgentSettingService, ModelRef } from '@chamvi/core';
import type { AgentSetting } from '@chamvi/core-kit';
import { BadRequestError, ConflictError, isChamviError } from '@chamvi/errors';
import type { ModelServiceContext } from './types.ts';

/** How a model is shown: the string, or `<provider>/<model id>` of an object, marked `object`. */
export function describeModel(ref: ModelRef): { label: string; object?: true } {
    return typeof ref === 'string' ? { label: ref } : { label: `${ref.provider}/${ref.modelId}`, object: true };
}

/** What a stored setting carries for its next change. */
export function settingRevisionOf({
    revision, 
    updatedAt, 
    updatedBy, 
}: AgentSetting): Pick<AgentSetting, 'revision' | 'updatedAt' | 'updatedBy'> {
    return {
        revision, 
        updatedAt, 
        ...(updatedBy !== undefined && { updatedBy }), 
    };
}

/** The setting service, for a write; a 409 on a store without one. */
export function requireAgentSettings({ engine }: Pick<ModelServiceContext, 'engine'>): IAgentSettingService {
    if (!engine.agentSettingService) {
        throw new ConflictError({ message: 'This app stores no agent settings: they come from code and the environment.' });
    }

    return engine.agentSettingService;
}

/** A 400 with the resolver's reason unless the model string resolves, also once the stored providers were read again. */
export async function assertModelResolves({ engine, models }: Pick<ModelServiceContext, 'engine' | 'models'>, ref: string): Promise<void> {
    try {
        engine.resolveModel(ref);

        return;
    } catch {
        await models.refresh?.(ref);
    }

    try {
        engine.resolveModel(ref);
    } catch (error) {
        throw new BadRequestError({ message: isChamviError(error) ? error.message : `The model "${ref}" could not be resolved.` });
    }
}
