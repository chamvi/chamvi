/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { InvalidAgentDefinitionError } from '@chamvi/core';
import { ConfigError } from 'confinity';
import type { Env } from '../env/index.ts';
import { createAppEnvConfig } from './schema.ts';
import type { AppConfig, ReadConfigOptions } from './types.ts';

/**
 * The app config from env (C4). Pure: reads only the given env. Every
 * problem is reported at once, as one InvalidAgentDefinitionError listing
 * each variable (confinity's ConfigError message, which never holds a value).
 */
export function readConfig(env: Env, options: ReadConfigOptions): AppConfig {
    let data: Omit<AppConfig, 'dev'>;

    try {
        ({ data } = createAppEnvConfig(options).loadSync({ env }));
    } catch (error) {
        if (error instanceof ConfigError) {
            throw new InvalidAgentDefinitionError(error.message);
        }

        throw error;
    }

    const {
        http: { publicUrl, ...http },
        store: { url, ...store },
        agents: {
            dir, 
            packages, 
            ...agents 
        },
        tokens,
    } = data;

    return {
        dev: options.dev ?? false,
        logLevel: data.logLevel,
        http: { ...http, ...(typeof publicUrl === 'string' ? { publicUrl } : {}) },
        store: { ...(typeof url === 'string' ? { url } : {}), ...store },
        engine: data.engine,
        scheduler: data.scheduler,
        agents: {
            ...(typeof dir === 'string' ? { dir } : {}),
            ...(packages !== undefined && { packages }),
            ...agents,
        },
        connections: data.connections,
        ...(typeof tokens !== 'undefined' ? { tokens } : {}),
    };
}
