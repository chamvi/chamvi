/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { runCli } from '../../../src/run/module.ts';
import {
    createTestDatabase,
    describePostgres,
    dropTestDatabase,
    postgresUrl,
    withDatabase,
} from '../../utils/postgres.ts';
import { createFakeProcess } from '../../utils/process.ts';

const entry = fileURLToPath(new URL('../../fixtures/app/src/index.ts', import.meta.url));

type Key = { id: string; key: Uint8Array };

const newKey = (id: string): Key => ({ id, key: new Uint8Array(randomBytes(32)) });
const envOf = (...keys: Key[]) => keys.map(({ id, key }) => `${id}:${Buffer.from(key).toString('base64')}`).join(',');

async function run(env: Record<string, string>, ...args: string[]) {
    const fake = createFakeProcess();

    // an App runs once; the entry's app then also comes from another @chamvi/app copy than the CLI's
    vi.resetModules();
    await runCli(['connections', ...args, '--entry', entry], fake.context({ env }));

    return {
        exitCodes: fake.exitCodes, 
        stdout: fake.stdout.join(''), 
        stderr: fake.stderr.join(''), 
    };
}

describe('connections', () => {
    it('without DATABASE_URL exits 2 naming it', async () => {
        const { exitCodes, stderr } = await run({ ENCRYPTION_KEYS: envOf(newKey('k1')) }, 'rewrap');

        expect(exitCodes).toEqual([2]);
        expect(stderr).toContain('DATABASE_URL');
    });

    it('exits 2 for an app of another @chamvi/app copy without rewrapConnections()', async () => {
        const fake = createFakeProcess();

        await runCli(['connections', 'rewrap', '--entry', entry], {
            ...fake.context(),
            importModule: async () => ({ default: { [Symbol.for('chamvi.app')]: true } }),
        });

        expect(fake.exitCodes).toEqual([2]);
        expect(fake.stderr.join('')).toContain('without rewrapConnections()');
    });

    it('exits 2 for an unknown or a missing operation', async () => {
        expect((await run({}, 'rotate')).exitCodes).toEqual([2]);
        expect((await run({})).exitCodes).toEqual([2]);
    });
});

describePostgres('connections rewrap on PostgreSQL', () => {
    let database: string;

    beforeEach(async () => {
        database = await createTestDatabase();
    });

    afterEach(async () => {
        await dropTestDatabase(database);
    });

    /** Stores a connection as an app under `keys` does. */
    const store = async (name: string, ...keys: Key[]) => {
        const {
            ConnectionService,
            LockService,
            createConnectionConfigStore,
            createKeyring,
            systemClock: clock,
        } = await import('@chamvi/app');
        const {
            DatabaseConnectionRepository, 
            DatabaseLockRepository, 
            STORE_ENTITIES, 
        } = await import('@chamvi/store-db');
        const { DataSource } = await import('typeorm');
        const ds = new DataSource({
            type: 'postgres', 
            url: postgresUrl(database), 
            entities: STORE_ENTITIES, 
        });

        await ds.initialize();

        try {
            await createConnectionConfigStore({
                connectionService: new ConnectionService({ repository: new DatabaseConnectionRepository(ds), clock }),
                lockService: new LockService({ repository: new DatabaseLockRepository(ds), clock }),
                clock,
                keyring: () => createKeyring(keys),
            }).create(name, 'mail', { secrets: { set: { password: 'pw' } } });
        } finally {
            await ds.destroy();
        }
    };

    const keyIds = () => withDatabase(database, async (ds) => {
        const rows: Array<{ name: string; key_id: string }> = await ds.query('SELECT name, key_id FROM chamvi_connections ORDER BY name');

        return Object.fromEntries(rows.map((row) => [row.name, row.key_id]));
    });

    it('without ENCRYPTION_KEYS exits 2 naming it', async () => {
        const { exitCodes, stderr } = await run({ DATABASE_URL: postgresUrl(database) }, 'rewrap');

        expect(exitCodes).toEqual([2]);
        expect(stderr).toContain('ENCRYPTION_KEYS');
    });

    it('rewraps every row, exits 0 and changes nothing the second time', async () => {
        const k1 = newKey('k1');
        const k2 = newKey('k2');
        const env = { DATABASE_URL: postgresUrl(database), ENCRYPTION_KEYS: envOf(k2, k1) };

        // migrates the empty database
        expect((await run(env, 'rewrap')).exitCodes).toEqual([]);
        await store('mail-a', k1);
        await store('mail-b', k2);

        const first = await run(env, 'rewrap');

        expect(first.exitCodes).toEqual([]);
        expect(first.stdout).toContain('mail-a: rewrapped from key k1\n');
        expect(first.stdout).toContain('mail-b: already under the active key k2\n');
        expect(await keyIds()).toEqual({ 'mail-a': 'k2', 'mail-b': 'k2' });

        const second = await run({ ...env, ENCRYPTION_KEYS: envOf(k2) }, 'rewrap');

        expect(second.exitCodes).toEqual([]);
        expect(second.stdout).toContain('2 of 2');
    });

    it('names a row that does not open, rewraps the others, exits 1 and prints no key', async () => {
        const [k0, k1, k2] = [newKey('k0'), newKey('k1'), newKey('k2')];
        const env = { DATABASE_URL: postgresUrl(database), ENCRYPTION_KEYS: envOf(k2, k1) };

        await run(env, 'rewrap');
        await store('a-lost', k0);
        await store('b-fine', k1);

        const {
            exitCodes, 
            stdout, 
            stderr, 
        } = await run(env, 'rewrap');

        expect(exitCodes).toEqual([1]);
        expect(stderr).toContain('a-lost');
        expect(stderr).toContain('k0');
        expect(await keyIds()).toEqual({ 'a-lost': 'k0', 'b-fine': 'k2' });

        for (const { key } of [k0, k1, k2]) {
            expect(stdout + stderr).not.toContain(Buffer.from(key).toString('base64'));
        }
    });
});
