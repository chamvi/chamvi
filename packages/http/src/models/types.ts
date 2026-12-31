/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { ModelRef } from '@chamvi/core';
import type {
    ModelDefaultBody,
    ModelDefaultView,
    ModelProviderView,
    ModelSource,
    ModelsView,
} from '@chamvi/core-kit';
import type { HttpContext } from '../app/types.ts';
import type { Principal } from '../auth/types.ts';

/** What `/models` shows of the app's model configuration (`HttpAppOptions.models`). */
export type HttpModels = {
    /** The providers a model string can name, read per request. */
    providers: () => readonly ModelProviderView[];
    /** The configured default model: what applies without a stored one. */
    default?: { ref: ModelRef; source: ModelSource };
    /** Reads the stored providers again before a model string is refused (the resolver's `refresh`). */
    refresh?: (ref: string) => Promise<void>;
};

/** What `ModelService` needs of the http context. */
export type ModelServiceContext = Pick<HttpContext, 'agents' | 'clock' | 'engine' | 'models'>;

/** Each method needs `chamvi_agent_write` for every agent: a restricted grant is a 403. */
export interface IModelService {
    list(principal: Principal): Promise<ModelsView>;
    /** `data` is untrusted, validated here. */
    saveDefault(data: ModelDefaultBody, principal: Principal): Promise<ModelDefaultView>;
    /** Deletes the stored default read at `revision`; none stored and none read is no error. */
    deleteDefault(revision: string | undefined, principal: Principal): Promise<ModelDefaultView>;
}

export type ModelControllerContext = {
    service: IModelService;
};
