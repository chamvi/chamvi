/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { InvalidAgentDefinitionError, rewrapConnectionKeys } from '@chamvi/core';
import type { ConnectionRewrap } from '@chamvi/core';
import { Container } from 'eldin';
import { Application } from 'orkos';
import type { IModule } from 'orkos';
import { APP_MODULES } from '../app/constants.ts';
import { App } from '../app/module.ts';
import { logReported, toSetupError } from '../app/helpers.ts';
import type { IApp } from '../app/types.ts';
import { DATABASE_URL_PROTOCOLS } from '../config/constants.ts';
import { envUrl } from '../env/index.ts';
import type { Env } from '../env/types.ts';
import { AppToken } from '../module/constants.ts';
import { withServices } from '../modules/service/module.ts';
import { selectStoreModules } from './helpers.ts';
import type { RewrapAppConnectionsOptions } from './types.ts';

/**
 * Wraps the data key of every connection stored in the app's database under
 * the first key of `ENCRYPTION_KEYS` (core's `rewrapConnectionKeys()`), what
 * `chamvi connections rewrap` runs. Only the app's config and store modules
 * are set up, as for a job (the store migrates unless `MIGRATE=false`), and
 * torn down again: no agent, channel, provider or server starts, and `app`
 * stays unused. InvalidAgentDefinitionError without `DATABASE_URL` or
 * `ENCRYPTION_KEYS`.
 */
export async function rewrapAppConnections(app: IApp, options: RewrapAppConnectionsOptions = {}): Promise<ConnectionRewrap[]> {
    // the modules of another copy resolve their own tokens, which this container does not hold
    if (!(app instanceof App)) {
        throw new InvalidAgentDefinitionError('The app comes from another @chamvi/app copy; install one @chamvi/app version.');
    }

    const env: Env = options.env ?? process.env;

    if (envUrl(env, 'DATABASE_URL', { protocols: DATABASE_URL_PROTOCOLS }) === undefined) {
        throw new InvalidAgentDefinitionError('DATABASE_URL is not set: the in-memory store keeps no connections to rewrap.');
    }

    const modules = Reflect.get(app, APP_MODULES) as readonly IModule[];

    const container = new Container();

    container.register(AppToken.CONTEXT, {
        useValue: {
            mode: 'job',
            dev: false,
            env,
            signal: new AbortController().signal,
            report: (error, context) => logReported(container, error, context),
            agents: [],
        },
    });

    const application = new Application({
        container,
        modules: selectStoreModules(modules).map((module) => withServices(module)),
    });

    try {
        await application.setup();

        if (!container.has(AppToken.CONNECTION_SERVICE)) {
            throw new InvalidAgentDefinitionError('The app\'s store keeps no connections.');
        }

        return await rewrapConnectionKeys({
            connectionService: container.resolve(AppToken.CONNECTION_SERVICE),
            keyring: container.resolve(AppToken.KEYRING),
        });
    } catch (error) {
        throw toSetupError(error);
    } finally {
        await application.teardown();
    }
}
