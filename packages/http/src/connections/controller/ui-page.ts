/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    DContext,
    DController,
    DGet,
    DSecurity,
    DTags,
} from '@routup/decorators';
import type { IAppEvent } from 'routup';
import { usePrincipal } from '../../auth/helpers/index.ts';
import { ForceLoggedInMiddleware } from '../../middleware/index.ts';
import type { UiPage } from '@chamvi/core-kit';
import type { ConnectionConfigControllerContext, IConnectionConfigHttpService } from '../types.ts';

@DTags('ui-page')
@DSecurity([], 'bearer')
@DController('/ui-pages')
export class UiPageController {
    protected config: IConnectionConfigHttpService;

    constructor(ctx: ConnectionConfigControllerContext) {
        this.config = ctx.config;
    }

    /** The dashboard pages, their paths under `basePath`. */
    @DGet('', [ForceLoggedInMiddleware])
    async list(@DContext() event: IAppEvent): Promise<{ data: UiPage[] }> {
        return this.config.uiPages(await usePrincipal(event));
    }
}
