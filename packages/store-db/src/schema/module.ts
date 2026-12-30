/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { DataSource, QueryRunner } from 'typeorm';
import { planDatabaseMigrations, runDatabaseMigrations, withDatabaseLock } from 'typeorm-extension';
import { MIGRATION_LOCK_NAME } from './constants.ts';
import { outstandingMigrations } from './helpers.ts';
import { assertStoreNotLegacy } from './legacy.ts';

/**
 * `fn` with the session's `search_path` set to the schema of the data source,
 * and restored after it: the migrations name their tables without a schema.
 * Without a schema option the connection's own `search_path` stays.
 */
async function withStoreSchema<R>(dataSource: DataSource, queryRunner: QueryRunner, fn: () => Promise<R>): Promise<R> {
    const { schema } = dataSource.driver.options as { schema?: string };

    if (!schema) {
        return fn();
    }

    // a session setting: TypeORM has no API for it, and SET takes no parameters
    const [{ previous }] = await queryRunner.query('SELECT current_setting(\'search_path\') AS "previous"');

    // pg_temp last: left out, PostgreSQL searches a temporary table of the session first
    await queryRunner.query('SELECT set_config(\'search_path\', quote_ident($1) || \', pg_temp\', false)', [schema]);

    try {
        return await fn();
    } finally {
        await queryRunner.query('SELECT set_config(\'search_path\', $1, false)', [previous]);
    }
}

/**
 * Run the store's migrations, serialized across processes by an advisory lock.
 * The migrations run on the connection that holds the lock, so a call needs
 * one pooled connection.
 *
 * The data source must list STORE_ENTITIES and STORE_MIGRATIONS. Resolves
 * with the names of the migrations this call ran, in order, decided under
 * the lock: a call that waited for another one reports only its own. With a
 * `schema` option the tables go into that schema, which must exist.
 */
export async function migrateStore(dataSource: DataSource): Promise<string[]> {
    return withDatabaseLock(dataSource, MIGRATION_LOCK_NAME, (queryRunner) => withStoreSchema(dataSource, queryRunner, async () => {
        // Temporary: remove in the chamvi version after the uuid baseline.
        await assertStoreNotLegacy(dataSource, queryRunner);

        // the lock is held: a given query runner takes none
        const executed = await runDatabaseMigrations(dataSource, { queryRunner, transaction: 'each' });

        return executed.map((migration) => migration.name);
    }));
}

/**
 * The names of the store's migrations (`STORE_MIGRATIONS` of the data source)
 * not run yet, in order, as the runner plans them: with a `MigrationBaseline`
 * in the list also the legacy migrations it still needs and the baseline a
 * run would record. Read-only: a database without the migrations table has
 * all of them pending, and the table is never created. A state the runner
 * would refuse is its `MigrationPlanError`.
 */
export async function pendingMigrations(dataSource: DataSource): Promise<string[]> {
    return outstandingMigrations(await planDatabaseMigrations(dataSource));
}
