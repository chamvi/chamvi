/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { MigrationInterface } from 'typeorm';
import { DataSource } from 'typeorm';
import { 
    afterEach, 
    describe, 
    expect, 
    it, 
} from 'vitest';
import { migrateDatabase } from '../../../src/database/index.ts';

describe('migrateDatabase on SQLite', () => {
    let dataSource: DataSource | undefined;

    afterEach(async () => {
        await dataSource?.destroy();
        dataSource = undefined;
    });

    it('refuses a driver without an advisory lock before any migration runs', async () => {
        let ran = false;

        class Probe1700000000000 implements MigrationInterface {
            name = 'Probe1700000000000';

            async up(): Promise<void> {
                ran = true;
            }

            async down(): Promise<void> {
                // never run
            }
        }

        dataSource = new DataSource({
            type: 'better-sqlite3', 
            database: ':memory:', 
            migrations: [Probe1700000000000], 
        });
        await dataSource.initialize();

        await expect(migrateDatabase(dataSource, { lockName: 'app' })).rejects.toThrow();
        expect(ran).toBe(false);
        expect(await dataSource.query('PRAGMA foreign_keys')).toEqual([{ foreign_keys: 1 }]);
    });
});
