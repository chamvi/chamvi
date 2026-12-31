/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    AppToken,
    ModuleName,
    envUrl,
} from '@chamvi/app';
import type {
    Env,
    IContainer,
    ILifecycleHook,
    IModule,
} from '@chamvi/app';
import { provideModelGatewayContext } from '../context/module.ts';
import { ModelGateway } from '../gateway/module.ts';
import { MODEL_GATEWAY_MODULE_NAME } from './constants.ts';
import { isLoopbackUrl, isRemoteSandbox } from './helpers.ts';
import type { ModelGatewayModuleOptions } from './types.ts';

const HTTP_PROTOCOLS = ['http:', 'https:'];

/**
 * Serves the model gateway at `<basePath>/model-gateway` (start mode) and
 * provides it to the tools (`issueRunToken()`, a job too). Needs
 * `ENCRYPTION_KEYS`: without it the setup fails.
 */
export class ModelGatewayModule implements IModule {
    readonly name = MODEL_GATEWAY_MODULE_NAME;

    readonly dependencies = [ModuleName.CONFIG, ModuleName.STORE, ModuleName.ENGINE];

    protected env: Env;

    protected url: string | undefined;

    constructor(options: ModelGatewayModuleOptions = {}) {
        this.env = options.env ?? process.env;
        this.url = options.url === undefined ?
            envUrl(this.env, 'MODEL_GATEWAY_URL', { protocols: HTTP_PROTOCOLS }) :
            envUrl({ url: options.url }, 'url', { protocols: HTTP_PROTOCOLS });
    }

    async setup(container: IContainer): Promise<void> {
        const context = container.resolve(AppToken.CONTEXT);

        if (context.mode === 'migrate') {
            return;
        }

        const { http } = container.resolve(AppToken.CONFIG);
        const logger = container.resolve(AppToken.LOGGER);
        const url = this.url ?? (http.publicUrl === undefined ? undefined : `${http.publicUrl}${http.basePath}`);

        if (url !== undefined && isLoopbackUrl(url) && isRemoteSandbox(this.env)) {
            logger.warn('The model gateway URL names the machine itself, which a sandbox elsewhere cannot reach: set MODEL_GATEWAY_URL.');
        }

        const gateway = new ModelGateway({
            keyring: container.resolve(AppToken.KEYRING),
            upstream: container.resolve(AppToken.MODEL_UPSTREAM),
            limitService: container.resolve(AppToken.LIMIT_SERVICE),
            runService: container.resolve(AppToken.RUN_SERVICE),
            clock: container.resolve(AppToken.CLOCK),
            ...(url !== undefined && { url }),
            onError: (error) => logger.error('model gateway error', error),
        });

        if (context.mode === 'start') {
            container.registerMany(AppToken.HTTP_ROUTES, { useValue: gateway.route });
        }

        const hook: ILifecycleHook = {
            name: MODEL_GATEWAY_MODULE_NAME,
            engineCreated: (engine) => provideModelGatewayContext(engine, gateway),
        };

        container.registerMany(AppToken.LIFECYCLE_HOOKS, { useValue: hook });
    }
}

/** The model gateway module. Reads `MODEL_GATEWAY_URL` from `options.env ?? process.env` now; the option wins. */
export function modelGatewayModule(options?: ModelGatewayModuleOptions): IModule {
    return new ModelGatewayModule(options);
}
