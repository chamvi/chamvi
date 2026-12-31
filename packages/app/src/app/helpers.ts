/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { ChamviError } from '@chamvi/errors';
import { InvalidAgentDefinitionError } from '@chamvi/core';
import type { ModelRef } from '@chamvi/core';
import type { IContainer } from 'eldin';
import { ApplicationErrorCode, isApplicationError } from 'orkos';
import type { IModule } from 'orkos';
import { isObject } from 'smob';
import { APP_ERROR_CODE, AppToken } from '../module/constants.ts';
import { flattenModules } from '../module/helpers/index.ts';
import { agentsModule } from '../modules/agents/module.ts';
import { componentsModule } from '../modules/components/module.ts';
import { connectionsModule } from '../modules/connections/module.ts';
import { configModule } from '../modules/config/module.ts';
import { engineModule } from '../modules/engine/module.ts';
import { httpModule } from '../modules/http/module.ts';
import { schedulerModule } from '../modules/scheduler/module.ts';
import { staticTokensModule } from '../modules/static-tokens/module.ts';
import { storeModule } from '../modules/repository/module.ts';
import type { AppOptions } from './types.ts';

/** A model createApp accepts: a non-empty string or an object (a LanguageModel). */
export function isModelRef(value: unknown): value is ModelRef {
    return (typeof value === 'string' && value.length > 0) || isObject(value);
}

/**
 * The modules of an app: the built-ins in their order, each replaced in place
 * by a user module of the same name, then the other user modules in their
 * order; a sub-module (`IModule.modules`) counts as a user module. Throws
 * InvalidAgentDefinitionError for a non-module or a name used twice among them.
 */
export function buildModules(modules: AppOptions['modules'] = []): IModule[] {
    const custom = flattenModules(modules);
    const byName = new Map(custom.map((module) => [module.name, module]));

    const builtins = [
        configModule(),
        storeModule(),
        staticTokensModule(),
        engineModule(),
        agentsModule(),
        schedulerModule(),
        connectionsModule(),
        componentsModule(),
        httpModule(),
    ];
    const builtinNames = new Set(builtins.map((module) => module.name));

    return [
        ...builtins.map((module) => byName.get(module.name) ?? module),
        ...custom.filter((module) => !builtinNames.has(module.name)),
    ];
}

/** orkos' errors about the module graph, found before any module set up. */
const GRAPH_ERROR_CODES: ReadonlySet<string> = new Set([
    ApplicationErrorCode.MODULE_NOT_FOUND,
    ApplicationErrorCode.CIRCULAR_DEPENDENCY,
    ApplicationErrorCode.VERSION_MISMATCH,
]);

/**
 * An orkos module graph error (a dependency the app does not register, a
 * cycle, a version mismatch) as the configuration error it is
 * (InvalidAgentDefinitionError, the CLI's exit 2), also of another installed
 * orkos copy; any other error as is.
 */
export function toSetupError(error: unknown): unknown {
    // the guard alone also takes the JSON form, which is no thrown error
    if (Error.isError(error) && isApplicationError(error) && GRAPH_ERROR_CODES.has(error.code)) {
        return new InvalidAgentDefinitionError(error.message);
    }

    return error;
}

/** Logs a reported error through the app logger once registered, else to stderr. */
export function logReported(container: IContainer, error: unknown, context?: Record<string, unknown>): void {
    if (container.has(AppToken.LOGGER)) {
        container.resolve(AppToken.LOGGER).error('app error', error, context);

        return;
    }

    // eslint-disable-next-line no-console
    console.error('[chamvi]', error, ...(context ? [context] : []));
}

export function createInUseError(): ChamviError {
    return new ChamviError({
        code: APP_ERROR_CODE.IN_USE,
        message: 'An App runs once; create another for a second lifecycle.',
    });
}

export function createStopFailedError(errors: unknown[]): ChamviError {
    return new ChamviError({
        code: APP_ERROR_CODE.STOP_FAILED,
        message: `${errors.length} error(s) while stopping; see the log.`,
        cause: new AggregateError(errors),
    });
}
