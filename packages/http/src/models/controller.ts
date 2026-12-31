/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    DBody,
    DContext,
    DController,
    DDelete,
    DGet,
    DPut,
    DSecurity,
    DTags,
} from '@routup/decorators';
import type { ModelDefaultBody, ModelDefaultView, ModelsView } from '@chamvi/core-kit';
import type { IAppEvent } from 'routup';
import { usePrincipal } from '../auth/helpers/index.ts';
import { DQuerySchema } from '../decorators/index.ts';
import { ForceLoggedInMiddleware, RequiredJsonBodyMiddleware } from '../middleware/index.ts';
import type { IModelService, ModelControllerContext } from './types.ts';

@DTags('model')
@DSecurity([], 'bearer')
@DController('/models')
export class ModelController {
    protected service: IModelService;

    constructor(ctx: ModelControllerContext) {
        this.service = ctx.service;
    }

    /** The providers, the default model and the agents with a stored one; needs `chamvi_agent_write` for every agent. */
    @DGet('', [ForceLoggedInMiddleware])
    async list(@DContext() event: IAppEvent): Promise<ModelsView> {
        return this.service.list(await usePrincipal(event));
    }

    /** Stores the default model, which wins over the configured one. */
    @DPut('/default', [ForceLoggedInMiddleware, RequiredJsonBodyMiddleware])
    async saveDefault(
        @DBody() data: ModelDefaultBody,
        @DContext() event: IAppEvent,
    ): Promise<ModelDefaultView> {
        return this.service.saveDefault(data, await usePrincipal(event));
    }

    /** Deletes the stored default model read at `revision`; the configured one applies again. */
    @DDelete('/default', [ForceLoggedInMiddleware])
    @DQuerySchema('modelDefault')
    async deleteDefault(@DContext() event: IAppEvent): Promise<ModelDefaultView> {
        return this.service.deleteDefault(event.searchParams.get('revision') ?? undefined, await usePrincipal(event));
    }
}
