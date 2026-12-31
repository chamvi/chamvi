/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { randomBytes } from 'node:crypto';
import type { IContainer } from 'eldin';
import type { IModule } from 'orkos';
import { describe, expect, it } from 'vitest';
import {
    AppToken,
    ModuleName,
    configModule,
    createApp,
    createKeyring,
    parseKeyring,
    storeModule,
} from '@chamvi/app';
import type { ConnectionRewrap } from '@chamvi/app';
import { ControllableClock } from '@chamvi/test-kit';
import { createModuleHarness, createTestConnectionConfigStore } from '@chamvi/app/testing';
import { rejectionOf } from '../../utils/app.ts';
import { createTestDatabaseUrl, describePostgres } from '../../utils/database.ts';
import { createRecordingLogger } from '../../utils/logger.ts';

const entry = (id: string) => `${id}:${randomBytes(32).toString('base64')}`;

function build(...modules: IModule[]) {
    const clock = new ControllableClock();

    return createApp({ modules: [configModule({ clock, logger: createRecordingLogger(clock) }), ...modules] });
}

describe('App.rewrapConnections', () => {
    it('refuses a store in memory, naming DATABASE_URL', async () => {
        const error = await rejectionOf(build().rewrapConnections(() => undefined, { env: { ENCRYPTION_KEYS: entry('k1') } }));

        expect(error).toMatchObject({ code: 'invalid_agent_definition', message: expect.stringContaining('DATABASE_URL') });
    });
});

describePostgres('App.rewrapConnections on Postgres', () => {
    /** A migrated database holding the connection `mail` under `key`. */
    const seed = async (key: string) => {
        const url = await createTestDatabaseUrl();
        const harness = await createModuleHarness({
            env: { DATABASE_URL: url, ENCRYPTION_KEYS: key },
            mode: 'migrate',
            modules: [configModule(), storeModule()],
        });

        await createTestConnectionConfigStore(harness.container).create('mail', 'mail', { secrets: { set: { password: 'pw' } } });
        await harness.stop();

        return url;
    };

    it('takes a store configured in code and the keyring a module registers', async () => {
        const [k1, k2] = [entry('k1'), entry('k2')];
        const url = await seed(k1);
        const results: ConnectionRewrap[] = [];
        const app = build(storeModule({ url }), {
            name: 'own-keyring',
            dependencies: [ModuleName.CONFIG],
            setup: async (container: IContainer) => {
                container.register(AppToken.KEYRING, { useValue: createKeyring(parseKeyring(`${k2},${k1}`)) });
            },
        });

        await app.rewrapConnections((result) => {
            results.push(result); 
        }, { env: {} });
        expect(results).toEqual([{
            name: 'mail', 
            keyId: 'k1', 
            status: 'rewrapped', 
        }]);
    });

    it('with MIGRATE=false migrates nothing', async () => {
        const error = await rejectionOf(build().rewrapConnections(() => undefined, {
            env: {
                DATABASE_URL: await createTestDatabaseUrl(),
                ENCRYPTION_KEYS: entry('k1'),
                MIGRATE: 'false',
            },
        }));

        expect(error).toMatchObject({ code: 'store_not_migrated' });
    });

    it('hands out the results before a failing teardown rejects', async () => {
        const k1 = entry('k1');
        const url = await seed(k1);
        const results: ConnectionRewrap[] = [];
        const app = build({
            name: 'broken',
            setup: async () => undefined,
            teardown: async () => {
                throw new Error('teardown failed');
            },
        });
        const error = await rejectionOf(app.rewrapConnections(
            (result) => {
                results.push(result); 
            },
            { env: { DATABASE_URL: url, ENCRYPTION_KEYS: k1 } },
        ));

        expect(error).toMatchObject({ code: 'app_stop_failed' });
        expect(results).toEqual([{
            name: 'mail', 
            keyId: 'k1', 
            status: 'active', 
        }]);
    });
});
