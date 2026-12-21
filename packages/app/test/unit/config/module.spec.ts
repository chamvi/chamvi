/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { InvalidAgentDefinitionError } from '@chamvi/core';
import { describe, expect, it } from 'vitest';
import { TIMER_MAX_MS, readConfig } from '@chamvi/app';


function errorOf(fn: () => unknown): Error {
    try {
        fn();
    } catch (error) {
        return error as Error;
    }

    throw new Error('expected a throw');
}

/** One line of confinity's ConfigError message, which the thrown error carries. */
function issue(env: string, path: string, message = 'is invalid (value_invalid).'): string {
    return `- ${env} / "${path}": ${message}`;
}

function start(env: Record<string, string | undefined>) {
    return readConfig({ ...env }, { mode: 'start' });
}

describe('readConfig', () => {
    it('defaults', () => {
        expect(readConfig({}, { mode: 'start' })).toEqual({
            dev: false,
            logLevel: 'info',
            http: {
                port: 3000,
                host: '0.0.0.0',
                basePath: '',
                readinessDelayMs: 0,
                drainTimeoutMs: 30_000,
                closeTimeoutMs: 5_000,
            },
            store: {
                migrate: true,
                purgeIntervalMs: 3_600_000,
            },
            engine: { concurrencyMaxRuns: 4 },
            scheduler: { enabled: true },
            agents: { pollMs: 5_000 },
            connections: { allowPrivate: false, pollMs: 5_000 },
        });
    });

    it('reads every variable', () => {
        const config = readConfig({
            PORT: '8080',
            HOST: '127.0.0.1',
            BASE_PATH: '/api',
            PUBLIC_URL: 'https://a.example/',
            LOG_LEVEL: 'debug',
            DATABASE_URL: 'postgres://u:p@db:5432/chamvi',
            MIGRATE: 'false',
            PURGE_INTERVAL_MS: '60000',
            MAX_CONCURRENT_RUNS: '8',
            SCHEDULER: '0',
            READINESS_DELAY_MS: '1000',
            DRAIN_TIMEOUT_MS: '20000',
            CLOSE_TIMEOUT_MS: '2000',
            AGENTS_DIR: './agents',
            AGENTS_POLL_MS: '2000',
            CONNECTIONS_ALLOW_PRIVATE: '1',
            CONNECTIONS_POLL_MS: '3000',
        }, { mode: 'start' });

        expect(config).toEqual({
            dev: false,
            logLevel: 'debug',
            http: {
                port: 8080,
                host: '127.0.0.1',
                basePath: '/api',
                publicUrl: 'https://a.example',
                readinessDelayMs: 1000,
                drainTimeoutMs: 20_000,
                closeTimeoutMs: 2000,
            },
            store: {
                url: 'postgres://u:p@db:5432/chamvi',
                migrate: false,
                purgeIntervalMs: 60_000,
            },
            engine: { concurrencyMaxRuns: 8 },
            scheduler: { enabled: false },
            agents: { dir: './agents', pollMs: 2000 },
            connections: { allowPrivate: true, pollMs: 3000 },
        });
    });

    it('dev drain default is 5000, an explicit DRAIN_TIMEOUT_MS wins', () => {
        expect(readConfig({}, { mode: 'start', dev: true }).http.drainTimeoutMs).toBe(5000);
        expect(readConfig({ DRAIN_TIMEOUT_MS: '7000' }, { mode: 'start', dev: true }).http.drainTimeoutMs)
            .toBe(7000);
    });

    it('PORT 0 and 65536 throw', () => {
        expect(() => start({ PORT: '0' })).toThrow(InvalidAgentDefinitionError);
        expect(() => start({ PORT: '65536' })).toThrow(InvalidAgentDefinitionError);
        expect(start({ PORT: '65535' }).http.port).toBe(65535);
    });

    it('MAX_CONCURRENT_RUNS 0 throws', () => {
        expect(() => start({ MAX_CONCURRENT_RUNS: '0' })).toThrow(/MAX_CONCURRENT_RUNS/);
    });

    it.each([
        'READINESS_DELAY_MS',
        'DRAIN_TIMEOUT_MS',
        'CLOSE_TIMEOUT_MS',
        'PURGE_INTERVAL_MS',
    ])('%s above the timer limit throws (Node would fire it after 1 ms)', (name) => {
        const error = errorOf(() => start({ [name]: String(TIMER_MAX_MS + 1) }));

        expect(error).toBeInstanceOf(InvalidAgentDefinitionError);
        expect(error.message).toContain(`- ${name} / "`);
        expect(error.message).toContain('": is invalid (value_invalid).');
        expect(() => start({ [name]: String(TIMER_MAX_MS) })).not.toThrow();
    });

    it('reads CONNECTIONS_ALLOW_PRIVATE (default false) and refuses a value that is no boolean, naming the variable', () => {
        expect(start({}).connections.allowPrivate).toBe(false);
        expect(start({ CONNECTIONS_ALLOW_PRIVATE: '' }).connections.allowPrivate).toBe(false);
        expect(start({ CONNECTIONS_ALLOW_PRIVATE: 'true' }).connections.allowPrivate).toBe(true);

        const error = errorOf(() => start({ CONNECTIONS_ALLOW_PRIVATE: 'sometimes' }));

        expect(error).toBeInstanceOf(InvalidAgentDefinitionError);
        expect(error.message).toContain('CONNECTIONS_ALLOW_PRIVATE');
        expect(error.message).not.toContain('sometimes');
    });

    it('reads CONNECTIONS_POLL_MS (default 5000) and refuses 0 and a value above TIMER_MAX_MS, naming the variable', () => {
        expect(start({}).connections.pollMs).toBe(5_000);
        expect(start({ CONNECTIONS_POLL_MS: '1' }).connections.pollMs).toBe(1);
        expect(start({ CONNECTIONS_POLL_MS: String(TIMER_MAX_MS) }).connections.pollMs).toBe(TIMER_MAX_MS);
        expect(() => start({ CONNECTIONS_POLL_MS: '0' })).toThrow(issue('CONNECTIONS_POLL_MS', 'connections.pollMs'));
        expect(() => start({ CONNECTIONS_POLL_MS: String(TIMER_MAX_MS + 1) }))
            .toThrow(issue('CONNECTIONS_POLL_MS', 'connections.pollMs'));
    });

    it('AGENTS_DIR empty is unset', () => {
        expect(start({ AGENTS_DIR: '' }).agents).toEqual({ pollMs: 5_000 });
    });

    it('AGENTS lists agent packages', () => {
        expect(start({ AGENTS: '@acme/triage, greeter' }).agents.packages).toEqual(['@acme/triage', 'greeter']);
        expect(start({ AGENTS: '' }).agents.packages).toBeUndefined();
    });

    it('AGENTS refuses a path, naming the entry and never the value', () => {
        const path = errorOf(() => start({ AGENTS: 'ok,./secret-path' }));

        expect(path).toBeInstanceOf(InvalidAgentDefinitionError);
        expect(path.message).toContain(issue('AGENTS', 'agents.packages'));
        expect(path.message).not.toContain('secret-path');
        expect(() => start({ AGENTS: 'a,a' })).toThrow(issue('AGENTS', 'agents.packages'));
    });

    it('AGENTS_POLL_MS must be 1 to the timer limit', () => {
        expect(() => start({ AGENTS_POLL_MS: '0' })).toThrow(issue('AGENTS_POLL_MS', 'agents.pollMs'));
        expect(() => start({ AGENTS_POLL_MS: String(TIMER_MAX_MS + 1) }))
            .toThrow(issue('AGENTS_POLL_MS', 'agents.pollMs'));
        expect(start({ AGENTS_POLL_MS: '1' }).agents.pollMs).toBe(1);
        expect(start({ AGENTS_POLL_MS: String(TIMER_MAX_MS) }).agents.pollMs).toBe(TIMER_MAX_MS);
    });

    it('reports every problem at once, naming each variable and never a value', () => {
        const error = errorOf(() => readConfig({
            PORT: '0',
            LOG_LEVEL: 'verbose',
            MIGRATE: 'yes',
            DATABASE_URL: 'mysql://u:hunter2@db/chamvi',
        }, { mode: 'migrate' }));

        expect(error).toBeInstanceOf(InvalidAgentDefinitionError);
        expect(error.message).toContain(issue('PORT', 'http.port'));
        expect(error.message).toContain(issue('LOG_LEVEL', 'logLevel'));
        expect(error.message).toContain(issue('MIGRATE', 'store.migrate', 'MIGRATE must be one of true, false, 1, 0.'));
        expect(error.message).toContain(issue('DATABASE_URL', 'store.url'));
        expect(error.message).not.toContain('hunter2');
        expect(error.message).not.toContain('verbose');
    });

    it('an empty variable is unset, a whitespace-only one is an error', () => {
        expect(start({
            HOST: '', 
            PORT: '', 
            MIGRATE: '', 
        }).http).toMatchObject({ host: '0.0.0.0', port: 3000 });
        expect(() => start({ HOST: '  ' })).toThrow(issue('HOST', 'http.host', 'HOST must not be blank.'));
        expect(() => start({ PORT: ' ' })).toThrow(issue('PORT', 'http.port', 'PORT must not be blank.'));
        expect(() => start({ AGENTS: ' ' })).toThrow(issue('AGENTS', 'agents.packages', 'AGENTS must not be blank.'));
    });

    it('integers are plain non-negative decimals, booleans exactly true, false, 1, 0', () => {
        for (const value of ['-1', '1e3', '0x10', '8080 ']) {
            expect(() => start({ PORT: value })).toThrow(issue('PORT', 'http.port', 'PORT must be a non-negative integer.'));
        }

        for (const value of ['yes', 'TRUE', 'on']) {
            expect(() => start({ SCHEDULER: value })).toThrow(issue('SCHEDULER', 'scheduler.enabled', 'SCHEDULER must be one of true, false, 1, 0.'));
        }
    });

    it('PURGE_INTERVAL_MS 0 disables', () => {
        expect(start({ PURGE_INTERVAL_MS: '0' }).store.purgeIntervalMs).toBe(0);
    });

    it('BASE_PATH accepts /api, rejects api, /api/, /API', () => {
        expect(start({ BASE_PATH: '/api' }).http.basePath).toBe('/api');
        expect(start({ BASE_PATH: '/api/v1' }).http.basePath).toBe('/api/v1');

        for (const value of ['api', '/api/', '/API', '/', '//api']) {
            const error = errorOf(() => start({ BASE_PATH: value }));

            expect(error).toBeInstanceOf(InvalidAgentDefinitionError);
            expect(error.message).toContain('BASE_PATH');
        }
    });

    it('LOG_LEVEL accepts the four levels and rejects verbose listing them', () => {
        for (const level of ['error', 'warn', 'info', 'debug']) {
            expect(start({ LOG_LEVEL: level }).logLevel).toBe(level);
        }

        expect(() => start({ LOG_LEVEL: 'verbose' })).toThrow(issue('LOG_LEVEL', 'logLevel'));
    });

    it('PUBLIC_URL must be absolute http(s)', () => {
        expect(() => start({ PUBLIC_URL: 'a.example' })).toThrow(/PUBLIC_URL/);
        expect(() => start({ PUBLIC_URL: 'ftp://a.example' })).toThrow(/PUBLIC_URL/);
        expect(start({ PUBLIC_URL: 'http://a.example/x/' }).http.publicUrl).toBe('http://a.example/x');
    });

    it('migrate mode requires DATABASE_URL', () => {
        const error = errorOf(() => readConfig({}, { mode: 'migrate' }));

        expect(error).toBeInstanceOf(InvalidAgentDefinitionError);
        expect(error.message).toContain(issue('DATABASE_URL', 'store.url', 'is required but not set.'));
    });

    it('DATABASE_URL must be postgres:// or postgresql://', () => {
        expect(start({ DATABASE_URL: 'postgres://db/chamvi' }).store.url).toBe('postgres://db/chamvi');
        expect(start({ DATABASE_URL: 'postgresql://db/chamvi' }).store.url).toBe('postgresql://db/chamvi');
        expect(() => start({ DATABASE_URL: 'mysql://u:hunter2@db/chamvi' })).toThrow(/DATABASE_URL/);
        expect(errorOf(() => start({ DATABASE_URL: 'mysql://u:hunter2@db/chamvi' })).message).not.toContain('hunter2');
    });

    describe('TOKENS', () => {
        const valid = {
            value: 'a'.repeat(16),
            id: 'ops',
            permissions: '*',
        };
        const restricted = {
            permission: { name: 'chamvi_agent_run' },
            policies: [{ type: 'attributes', query: { name: 'triage' } }],
        };

        it('parses a valid JSON array', () => {
            const config = start({
                TOKENS: JSON.stringify([valid, {
                    value: 'b'.repeat(20),
                    id: 'ci',
                    permissions: [],
                    extra: 1,
                }]),
            });

            expect(config.tokens).toEqual([
                valid,
                {
                    value: 'b'.repeat(20),
                    id: 'ci',
                    permissions: [],
                },
            ]);
        });

        it.each([
            ['a non-array', { a: 1 }],
            ['an empty array', []],
            ['a non-object item', [valid, 'x']],
            ['a short value', [valid, {
                value: 'short',
                id: 'x',
                permissions: [],
            }]],
            ['a duplicate value', [valid, { ...valid, id: 'other' }]],
            ['an empty id', [{ ...valid, id: '' }]],
            ['a missing id', [{ value: valid.value, permissions: [] }]],
            ['non-binding permissions', [{ ...valid, permissions: [1] }]],
            ['missing permissions', [{ value: valid.value, id: 'x' }]],
        ])('rejects %s', (_, value) => {
            const error = errorOf(() => start({ TOKENS: JSON.stringify(value) }));

            expect(error).toBeInstanceOf(InvalidAgentDefinitionError);
            expect(error.message).toContain('TOKENS');
        });

        it('parses a binding with an attributes policy as a copy', () => {
            const config = start({ TOKENS: JSON.stringify([{ ...valid, permissions: [restricted] }]) });

            expect(config.tokens).toEqual([{ ...valid, permissions: [restricted] }]);
        });

        it.each([
            ['an old permission string', ['agent:triage:run']],
            ['"*" inside the list', ['*']],
            ['a string beside a binding', [restricted, 'agent:triage:run']],
            ['another string', 'all'],
            ['a binding without a name', [{ permission: {} }]],
        ])('rejects %s with the binding shape', (_, permissions) => {
            const error = errorOf(() => start({ TOKENS: JSON.stringify([{ ...valid, permissions }]) }));

            expect(error).toBeInstanceOf(InvalidAgentDefinitionError);
            expect(error.message).toContain(issue('TOKENS', 'tokens'));
        });

        it('rejects malformed JSON', () => {
            expect(() => start({ TOKENS: '[{' })).toThrow(issue('TOKENS', 'tokens', 'TOKENS must be valid JSON.'));
        });

        it('TOKENS error names no token', () => {
            const secret = 'sekr3t-tok';
            const short = errorOf(() => start({
                TOKENS: JSON.stringify([valid, {
                    value: secret,
                    id: 'x',
                    permissions: [],
                }]),
            }));

            expect(short.message).toContain(issue('TOKENS', 'tokens'));
            expect(short.message).not.toContain(secret);

            const duplicate = errorOf(() => start({ TOKENS: JSON.stringify([valid, { ...valid, id: 'y' }]) }));

            expect(duplicate.message).toContain(issue('TOKENS', 'tokens'));
            expect(duplicate.message).not.toContain(valid.value);
        });
    });
});
