/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { NotFoundError } from '@chamvi/errors';
import { decorators } from '@routup/decorators';
import { App, defineCoreHandler } from 'routup';
import { AgentController, ScheduleController } from '../agents/controller/index.ts';
import { AgentService, AgentSettingsService, AgentStateService } from '../agents/service/index.ts';
import { AuthorizationController } from '../authorization/controller.ts';
import { AuthorizationService } from '../authorization/service.ts';
import { registerChannelRoutes } from '../channels/module.ts';
import { ComponentController } from '../components/controller.ts';
import { ComponentService } from '../components/service.ts';
import { ConnectionController, ConnectionTypeController, UiPageController } from '../connections/controller/index.ts';
import { ConnectionConfigHttpService, ConnectionHttpService } from '../connections/service/index.ts';
import { registerControllers } from '../controllers/module.ts';
import { HealthController } from '../health/controller.ts';
import { HealthService } from '../health/service.ts';
import { registerMcpRoutes } from '../mcp/module.ts';
import { MeController } from '../me/controller.ts';
import { ModelController } from '../models/controller.ts';
import { ModelService } from '../models/service.ts';
import { registerOpenApiRoutes } from '../openapi/module.ts';
import { installPlugins } from '../plugins/module.ts';
import { assertNoNul } from '../request/helpers/index.ts';
import { registerRoutes } from '../routes/module.ts';
import { RunController } from '../runs/controller.ts';
import { RunHttpService } from '../runs/service.ts';
import { HTTP_CONTEXT } from './constants.ts';
import { buildContext, createErrorHandler } from './helpers/index.ts';
import type { HttpAppOptions } from './types.ts';

/**
 * Builds the routup App of a chamvi app: health, REST, the listed channels
 * (`/channels/<name>`), the connection handles (`/connections`), the
 * OpenAPI document and its UI (`/openapi.json`, `/docs`) and MCP, one JSON error body for every route under `basePath`.
 */
export function createHttpApp(options: HttpAppOptions): App {
    const ctx = buildContext(options);
    const app = new App({
        path: ctx.basePath || undefined,
        ...(options.trustProxy !== undefined ? { options: { trustProxy: options.trustProxy } } : {}),
    });

    installPlugins(app, { ...options, basePath: ctx.basePath });
    app.use(defineCoreHandler((event) => {
        assertNoNul(event);
        // the middleware classes of the controllers are built without arguments
        event.store[HTTP_CONTEXT] = ctx;

        return event.next();
    }));

    const agentService = new AgentService(ctx);
    const runService = new RunHttpService(ctx);
    const connectionConfigService = new ConnectionConfigHttpService(ctx);

    app.use(decorators({
        controllers: [
            new HealthController({ service: new HealthService(ctx) }),
            new MeController(),
            new AuthorizationController({ service: new AuthorizationService({ clock: ctx.clock }) }),
            new AgentController({
                service: agentService,
                settings: new AgentSettingsService(ctx),
                state: new AgentStateService(ctx),
            }),
            new ScheduleController({ service: agentService }),
            new ModelController({ service: new ModelService(ctx) }),
            new RunController({ service: runService }),
            new ConnectionController({ service: new ConnectionHttpService(ctx), config: connectionConfigService }),
            new ConnectionTypeController({ config: connectionConfigService }),
            new UiPageController({ config: connectionConfigService }),
            new ComponentController({ service: new ComponentService(ctx) }),
        ],
    }));
    registerControllers(app, ctx);

    if (options.openapi !== false) {
        registerOpenApiRoutes(app, ctx, options.openapi ?? {});
    }

    registerChannelRoutes(app, ctx);
    registerRoutes(app, ctx);

    if (options.mcp !== false) {
        registerMcpRoutes(app, ctx, { runs: runService }, options.mcp);
    }

    app.use(defineCoreHandler(() => {
        throw new NotFoundError({ message: 'The requested route does not exist.' });
    }));
    app.use(createErrorHandler(ctx));

    options.shutdown?.onShutdown(async () => {
        ctx.closed = true;
        await Promise.all([...ctx.closers].map(async (close) => {
            try {
                await close();
            } catch (error) {
                ctx.onError(error);
            }
        }));
    });

    return app;
}
