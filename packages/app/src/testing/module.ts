/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { createConnectionConfigStore } from '@chamvi/core';
import type { IConnectionConfigStore } from '@chamvi/core';
import { MemoryRegistry } from '@chamvi/store-memory';
import { Container } from 'eldin';
import type { IContainer } from 'eldin';
import type { IModule } from 'orkos';
import { Application } from 'orkos';
import { AppToken, ModuleName } from '../module/constants.ts';
import {
    createStoppedError,
    flattenModules,
    reportingModule,
    resolveConnectionConfigReader,
    teardownApplication,
} from '../module/helpers/index.ts';
import { runStartSteps } from '../module/start.ts';
import type { AppContext } from '../module/types.ts';
import { registerMemoryRepositories } from '../modules/repository/register.ts';
import { withServices } from '../modules/service/module.ts';
import type {
    MemoryStoreModuleOptions,
    ModuleHarness,
    ModuleHarnessOptions,
    ModuleHarnessReport,
} from './types.ts';

/**
 * An orkos Application over a fresh eldin Container with `AppToken.CONTEXT`
 * pre-registered, the modules wrapped like the app wraps them (a throwing
 * lifecycle hook is reported, not thrown). Not set up yet; see
 * `createModuleHarness()`.
 */
export function buildModuleHarness(options: ModuleHarnessOptions = {}): ModuleHarness {
    const reported: ModuleHarnessReport[] = [];
    const controller = new AbortController();
    const report: AppContext['report'] = (error, context) => {
        reported.push({ error, context });
    };
    const context: AppContext = {
        mode: options.mode ?? 'start',
        dev: options.dev ?? false,
        env: options.env ?? {},
        signal: controller.signal,
        report,
        models: options.models,
        ...(options.model !== undefined && { model: options.model }),
        ...(options.providers !== undefined && { providers: options.providers }),
        agents: options.agents ?? [],
        packages: options.packages ?? [],
        ...(options.check !== undefined && { check: options.check }),
        ...(options.job !== undefined && { job: options.job }),
    };

    const container = new Container();

    container.register(AppToken.CONTEXT, { useValue: context });

    if (options.clock) {
        container.register(AppToken.CLOCK, { useValue: options.clock });
    }

    if (options.keyring) {
        container.register(AppToken.KEYRING, { useValue: options.keyring });
    }

    const application = new Application({
        container,
        modules: flattenModules(options.modules ?? []).map((module) => reportingModule(withServices(module), report)),
    });

    return {
        application,
        container,
        context,
        controller,
        reported,
        async setup() {
            try {
                await application.setup();

                // a check stops before the start steps, like IApp.check()
                if (!context.check) {
                    await runStartSteps(container);
                }
            } catch (error) {
                await teardownApplication(application);

                throw error;
            }
        },
        async stop() {
            if (!controller.signal.aborted) {
                controller.abort(createStoppedError());
            }

            await teardownApplication(application);
        },
    };
}

/** `buildModuleHarness()` and `setup()` in one step. */
export async function createModuleHarness(options: ModuleHarnessOptions = {}): Promise<ModuleHarness> {
    const harness = buildModuleHarness(options);

    await harness.setup();

    return harness;
}

/**
 * The built-in memory store on `registry` (default a new one), for specs: a
 * second app on the same registry sees the rows of the first, as a restart
 * on one database would. It registers each repository token and
 * `STORE_KIND` `memory`; the connection and conversation repositories
 * unless `connections` or `conversations` is `false`. A spec reaches a
 * repository or a service through its token on the harness's container.
 */
export function memoryStoreModule(options: MemoryStoreModuleOptions = {}): IModule {
    const registry = options.registry ?? new MemoryRegistry();

    return {
        name: ModuleName.STORE,
        dependencies: [ModuleName.CONFIG],
        setup(container) {
            registerMemoryRepositories(container, registry, options);

            return Promise.resolve();
        },
    };
}

/**
 * A config store over the harness's connection and lock service, clock and
 * keyring, for specs: it seeds stored connections past the rules of
 * `engine.connectionConfigService`, the only writer an app has. Call it once
 * the store module ran.
 */
export function createTestConnectionConfigStore(container: IContainer): IConnectionConfigStore {
    return createConnectionConfigStore({
        connectionService: container.resolve(AppToken.CONNECTION_SERVICE),
        lockService: container.resolve(AppToken.LOCK_SERVICE),
        keyring: () => container.resolve(AppToken.KEYRING),
        clock: container.resolve(AppToken.CLOCK),
    });
}

/** The app's own reads of its stored connections (the account loader's and the watcher's), for specs that make one fail. */
export function resolveTestConnectionConfigReader(container: IContainer): Pick<IConnectionConfigStore, 'describe' | 'read'> {
    return resolveConnectionConfigReader(container);
}
