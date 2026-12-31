/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { isObject } from 'smob';
import { MISSING_TABLE_SQLSTATE, SCHEMA_BEHIND_SQLSTATES } from '../constants.ts';

/**
 * The SQLSTATE of a repository's DatabaseUnavailableError, else of the driver's
 * error in TypeORM's QueryFailedError. Read by hand: typeorm-extension loads
 * TypeORM, which an app without a database never loads.
 */
function sqlStateOf(error: unknown): unknown {
    if (!isObject(error)) {
        return undefined;
    }

    return error.driverCode ?? (isObject(error.driverError) ? error.driverError.code : error.code);
}

/** Whether `error` is the database's "no such table": nothing was ever stored in it. */
export function isMissingTableError(error: unknown): boolean {
    return sqlStateOf(error) === MISSING_TABLE_SQLSTATE;
}

/**
 * Whether `error` is the database's "no such table or column": a store behind
 * its migrations, which a check meets because it never migrates.
 */
export function isSchemaBehindError(error: unknown): boolean {
    const code = sqlStateOf(error);

    return typeof code === 'string' && SCHEMA_BEHIND_SQLSTATES.includes(code);
}
