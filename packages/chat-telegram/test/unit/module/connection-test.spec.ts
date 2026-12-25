/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { randomBytes } from 'node:crypto';
import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';
import { ConnectionConfigService, createKeyring } from '@chamvi/core';
import type { ConnectionConfigUpdate } from '@chamvi/core';
import {
    AppToken,
    HolderPermissionEvaluator,
    Permission,
    configModule,
    createLogger,
    engineModule,
} from '@chamvi/app';
import { createModuleHarness, memoryStoreModule } from '@chamvi/app/testing';
import type { ModuleHarness } from '@chamvi/app/testing';
import { TELEGRAM_CONNECTION_TYPE, telegramModule } from '@chamvi/chat-telegram/module';
import type { TelegramModuleOptions } from '@chamvi/chat-telegram/module';
import { ControllableClock } from '@chamvi/test-kit';
import {
    SENTINEL_TOKEN,
    USER,
    createFakeBots,
    createMemoryState,
    settle,
} from '../../utils/telegram.ts';

const EU_TOKEN = '654321:eu-token';
const ENV = {
    TELEGRAM_TOKEN: SENTINEL_TOKEN, 
    TELEGRAM_USERS: String(USER), 
    TELEGRAM_EU_TOKEN: EU_TOKEN, 
};
const keyring = createKeyring([{ id: 'k1', key: randomBytes(32) }]);
const harnesses: ModuleHarness[] = [];

afterEach(async () => {
    await Promise.all(harnesses.splice(0).map((harness) => harness.stop()));
});

/** An app whose Telegram modules never start, so every call is the test's. */
async function serve(input: { env?: Record<string, string>; modules?: Partial<TelegramModuleOptions>[] } = {}) {
    const clock = new ControllableClock(new Date('2026-12-24T09:00:00Z'));
    const lines: string[] = [];
    const harness = await createModuleHarness({
        keyring,
        check: true,
        modules: [
            configModule({
                clock,
                logger: createLogger({
                    level: 'debug',
                    clock,
                    write: (line) => {
                        lines.push(line);
                    },
                }),
            }),
            memoryStoreModule(),
            engineModule(),
            ...(input.modules ?? [{}]).map((patch) => telegramModule({
                env: input.env ?? ENV,
                resolveInvoker: () => undefined,
                state: createMemoryState(),
                approvalUrl: () => 'https://chamvi.example',
                ...patch,
            })),
        ],
    });

    harnesses.push(harness);

    const { container } = harness;
    const configs = container.resolve(AppToken.CONNECTION_CONFIGS);
    const service = new ConnectionConfigService({
        types: () => container.resolveAll(AppToken.CONNECTION_TYPES),
        configs,
        connectionService: container.resolve(AppToken.CONNECTION_SERVICE),
        clock,
    });

    return {
        lines,
        create: (update: ConnectionConfigUpdate) => configs.create('telegram', TELEGRAM_CONNECTION_TYPE, update),
        test: (name = 'telegram', signal = new AbortController().signal) => service.test(name, signal, {
            permissionEvaluator: new HolderPermissionEvaluator(
                { bindings: [{ permission: { name: Permission.CONNECTION_WRITE } }] },
                { now: () => new Date(clock.now()) },
            ),
        }),
    };
}

/** The fakes behind a fetch that records each URL. */
function recordedBots() {
    const bots = createFakeBots();
    const urls: string[] = [];

    return {
        bots,
        urls,
        fetch: ((target: string, init?: RequestInit) => {
            urls.push(target);

            return bots.fetch(target, init);
        }) as typeof fetch,
    };
}

describe('the Telegram connection test', () => {
    it('calls getMe with the token; each module tests against its own apiUrl and fetch', async () => {
        const first = recordedBots();
        const other = recordedBots();
        const app = await serve({
            modules: [
                { fetch: first.fetch, apiUrl: 'https://telegram.test' },
                {
                    name: 'eu', 
                    fetch: other.fetch, 
                    apiUrl: 'https://telegram.eu.test', 
                },
            ],
        });

        expect(await app.test('eu')).toEqual({ ok: true });
        expect([first.urls, other.urls]).toEqual([[], [`https://telegram.eu.test/bot${EU_TOKEN}/getMe`]]);

        expect(await app.test()).toEqual({ ok: true });
        expect(first.urls).toEqual([`https://telegram.test/bot${SENTINEL_TOKEN}/getMe`]);
        expect(other.urls).toHaveLength(1);
    });

    it('takes the token as it was saved, without its surrounding whitespace', async () => {
        const { bots, fetch } = recordedBots();
        const app = await serve({ env: {}, modules: [{ fetch }] });

        await app.create({ settings: {}, secrets: { set: { token: ` ${SENTINEL_TOKEN}\n` } } });

        expect(await app.test()).toEqual({ ok: true });
        expect(bots.trace).toEqual([`getMe:${SENTINEL_TOKEN}`]);
    });

    it.each([
        ['a refused token', 'fail', 401, 'Telegram refused the bot token.'],
        ['an error of the API', 'fail', 500, 'Telegram answered with status 500.'],
        ['an unreachable API', 'drop', 0, 'Telegram cannot be reached.'],
    ] as const)('reports %s without a value or Telegram\'s text', async (_title, kind, status, message) => {
        const { bots, fetch } = recordedBots();
        const app = await serve({ modules: [{ fetch }] });
        const api = bots.of(SENTINEL_TOKEN);

        if (kind === 'fail') {
            api.fail('getMe', status, { description: `token ${SENTINEL_TOKEN} is bad` });
        } else {
            api.drop('getMe');
        }

        expect(await app.test()).toEqual({ ok: false, message });
        expect(app.lines.join('\n')).not.toContain(SENTINEL_TOKEN);
    });

    it('is bounded by its signal', async () => {
        const { bots, fetch } = recordedBots();
        const app = await serve({ modules: [{ fetch }] });
        const controller = new AbortController();

        bots.of(SENTINEL_TOKEN).hang('getMe');

        const testing = app.test('telegram', controller.signal).then((view) => view.ok, () => false);

        await settle();
        expect(bots.trace).toHaveLength(1);
        controller.abort(new Error('stop'));

        expect(await testing).toBe(false);
    });
});
