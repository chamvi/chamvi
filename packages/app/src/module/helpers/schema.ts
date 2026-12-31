/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { isObject } from 'smob';
import { SCHEMA_BEHIND_SQLSTATES } from '../constants.ts';

/**
 * Whether `error` is the database's "no such table or column": a store behind
 * its migrations, which a check meets because it never migrates. Reads the
 * code by hand: typeorm-extension loads TypeORM, which an app without a
 * database never loads.
 */
export function isSchemaBehindError(error: unknown): boolean {
    if (!isObject(error)) {
        return false;
    }

    // the SQLSTATE: of a repository's DatabaseUnavailableError, else of the driver's error in TypeORM's QueryFailedError
    const code = error.driverCode ?? (isObject(error.driverError) ? error.driverError.code : error.code);

    return typeof code === 'string' && SCHEMA_BEHIND_SQLSTATES.includes(code);
}
