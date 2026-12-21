/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { defineConfig } from 'confinity';
import type { Config } from 'confinity';
import { TIMER_MAX_MS } from '../env/index.ts';
import {
    DATABASE_URL_PROTOCOLS,
    DEFAULT_AGENTS_POLL_MS,
    DEFAULT_CLOSE_TIMEOUT_MS,
    DEFAULT_CONNECTIONS_POLL_MS,
    DEFAULT_DRAIN_TIMEOUT_MS,
    DEFAULT_HOST,
    DEFAULT_MAX_CONCURRENT_RUNS,
    DEFAULT_PORT,
    DEFAULT_PURGE_INTERVAL_MS,
    DEFAULT_READINESS_DELAY_MS,
    DEV_DRAIN_TIMEOUT_MS,
    LOG_LEVELS,
    PUBLIC_URL_PROTOCOLS,
} from './constants.ts';
import {
    readEnvBoolean,
    readEnvInteger,
    readEnvJson,
    readEnvList,
    readEnvString,
} from './readers.ts';
import type { AppConfig, ReadConfigOptions } from './types.ts';
import {
    createIntegerValidator,
    createOneOfValidator,
    createUrlValidator,
    validateAgentPackages,
    validateBasePath,
    validateConfigBoolean,
    validateConfigString,
    validateStaticTokens,
} from './validators.ts';

/** The part of the app config read from env. */
type AppEnvConfig = Omit<AppConfig, 'dev'>;

const timerValidator = createIntegerValidator(0, TIMER_MAX_MS);

/**
 * The confinity config `readConfig` loads. Built per call: the drain default
 * depends on `dev`, the DATABASE_URL requirement on `mode`. Every entry reads
 * through a reader of `readers.ts` (empty is unset, whitespace-only an error),
 * not confinity's `rejectEmpty`, which also refuses an empty variable.
 */
export function createAppEnvConfig(options: ReadConfigOptions): Config<AppEnvConfig> {
    const dev = options.dev ?? false;

    return defineConfig<AppEnvConfig, 'tokens'>({
        schema: {
            logLevel: {
                validator: createOneOfValidator(LOG_LEVELS),
                description: 'The log level.',
                default: 'info',
                env: 'LOG_LEVEL',
                readEnv: readEnvString,
            },
            http: {
                port: {
                    validator: createIntegerValidator(1, 65535),
                    description: 'The HTTP port.',
                    default: DEFAULT_PORT,
                    env: 'PORT',
                    readEnv: readEnvInteger,
                },
                host: {
                    validator: validateConfigString,
                    description: 'The address the HTTP server binds.',
                    default: DEFAULT_HOST,
                    env: 'HOST',
                    readEnv: readEnvString,
                },
                basePath: {
                    validator: validateBasePath,
                    description: 'The path prefix of every route: empty, or such as /api.',
                    default: '',
                    env: 'BASE_PATH',
                    readEnv: readEnvString,
                },
                publicUrl: {
                    validator: createUrlValidator(PUBLIC_URL_PROTOCOLS),
                    description: 'The absolute http(s) URL the app is reached at.',
                    default: undefined,
                    env: 'PUBLIC_URL',
                    readEnv: readEnvString,
                },
                readinessDelayMs: {
                    validator: timerValidator,
                    description: 'How long the app reports not ready before it drains.',
                    default: DEFAULT_READINESS_DELAY_MS,
                    env: 'READINESS_DELAY_MS',
                    readEnv: readEnvInteger,
                },
                drainTimeoutMs: {
                    validator: timerValidator,
                    description: 'How long open requests may drain on shutdown.',
                    default: dev ? DEV_DRAIN_TIMEOUT_MS : DEFAULT_DRAIN_TIMEOUT_MS,
                    env: 'DRAIN_TIMEOUT_MS',
                    readEnv: readEnvInteger,
                },
                closeTimeoutMs: {
                    validator: timerValidator,
                    description: 'How long the server may take to close on shutdown.',
                    default: DEFAULT_CLOSE_TIMEOUT_MS,
                    env: 'CLOSE_TIMEOUT_MS',
                    readEnv: readEnvInteger,
                },
            },
            store: {
                url: {
                    validator: createUrlValidator(DATABASE_URL_PROTOCOLS),
                    description: 'The Postgres URL; unset selects the in-memory store.',
                    default: undefined,
                    env: 'DATABASE_URL',
                    readEnv: readEnvString,
                    required: { condition: () => options.mode === 'migrate' },
                },
                migrate: {
                    validator: validateConfigBoolean,
                    description: 'Whether the store is migrated at start.',
                    default: true,
                    env: 'MIGRATE',
                    readEnv: readEnvBoolean,
                },
                purgeIntervalMs: {
                    validator: timerValidator,
                    description: 'How often expired rows are purged; 0 disables.',
                    default: DEFAULT_PURGE_INTERVAL_MS,
                    env: 'PURGE_INTERVAL_MS',
                    readEnv: readEnvInteger,
                },
            },
            engine: {
                concurrencyMaxRuns: {
                    validator: createIntegerValidator(1),
                    description: 'How many runs execute at once.',
                    default: DEFAULT_MAX_CONCURRENT_RUNS,
                    env: 'MAX_CONCURRENT_RUNS',
                    readEnv: readEnvInteger,
                },
            },
            scheduler: {
                enabled: {
                    validator: validateConfigBoolean,
                    description: 'Whether the in-process cron scheduler runs.',
                    default: true,
                    env: 'SCHEDULER',
                    readEnv: readEnvBoolean,
                },
            },
            agents: {
                dir: {
                    validator: validateConfigString,
                    description: 'The agents folder, relative to the working directory.',
                    default: undefined,
                    env: 'AGENTS_DIR',
                    readEnv: readEnvString,
                },
                packages: {
                    validator: validateAgentPackages,
                    description: 'Agent package specifiers, comma-separated.',
                    default: undefined,
                    env: 'AGENTS',
                    readEnv: readEnvList,
                },
                pollMs: {
                    validator: createIntegerValidator(1, TIMER_MAX_MS),
                    description: 'How often the agents folder is checked for changes.',
                    default: DEFAULT_AGENTS_POLL_MS,
                    env: 'AGENTS_POLL_MS',
                    readEnv: readEnvInteger,
                },
            },
            connections: {
                allowPrivate: {
                    validator: validateConfigBoolean,
                    description: 'Whether a stored connection may point at a private address.',
                    default: false,
                    env: 'CONNECTIONS_ALLOW_PRIVATE',
                    readEnv: readEnvBoolean,
                },
                pollMs: {
                    validator: createIntegerValidator(1, TIMER_MAX_MS),
                    description: 'How often the stored connections are checked for changes.',
                    default: DEFAULT_CONNECTIONS_POLL_MS,
                    env: 'CONNECTIONS_POLL_MS',
                    readEnv: readEnvInteger,
                },
            },
            tokens: {
                validator: validateStaticTokens,
                description: 'Static tokens: a JSON array of { value, id, permissions }.',
                env: 'TOKENS',
                readEnv: readEnvJson,
            },
        },
    });
}
