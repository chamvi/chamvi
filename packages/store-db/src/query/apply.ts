/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { EntityQueryError } from '@chamvi/errors';
import { ErrorCode, isBaseError } from '@rapiq/core';
import type { IQuery } from '@rapiq/core';
import type { ObjectLiteral, SelectQueryBuilder } from 'typeorm';
import { loadTypeormAdapter } from '../entity/helpers/adapter.ts';
import { prepareQuery } from '../entity/helpers/query.ts';
import type { ApplyQueryOptions, ApplyQueryResult } from './types.ts';

/**
 * Applies a rapiq query to a TypeORM select query builder, the one way a
 * query reaches a database (the repository base's `findMany` runs it
 * too): fields, filters and sorts renamed through `options.fields`, a
 * filter value that is no uuid on a uuid column dropped before the driver
 * sees it (it matches no row), a value on a date-time column that names
 * no instant refused (`EntityQueryError`), string matching case-sensitive, relations
 * joined, the page set. It allows what the query holds: decode a client's
 * query against a list schema first (`decodeQuery` of `@chamvi/http`).
 * A rapiq error of the adapter (a feature the SQL adapter cannot render,
 * such as `size` or `mod`, or a malformed value on a related column) is
 * `EntityQueryError` too, without the rapiq error as its cause (it names
 * the key); a rapiq error without a client code (`none`, a server fault)
 * and any other error are rethrown as they are.
 * Loads `@rapiq/adapter-typeorm` on the first call.
 */
export async function applyQuery<E extends ObjectLiteral>(
    queryBuilder: SelectQueryBuilder<E>,
    query: IQuery,
    options: ApplyQueryOptions = {},
): Promise<ApplyQueryResult> {
    const { TypeormAdapter } = await loadTypeormAdapter();
    const { metadata } = queryBuilder.expressionMap.mainAlias!;
    const entity = options.entity ?? metadata.name;
    const adapter = new TypeormAdapter({ queryBuilder });
    const prepared = prepareQuery(query, metadata, options.fields ?? {}, entity);

    let pagination: { limit?: number, offset?: number };

    try {
        ({ pagination } = adapter.execute(prepared, { caseSensitive: true }));
    } catch (error) {
        if (isBaseError(error) && error.code !== ErrorCode.NONE) {
            throw new EntityQueryError({ entity });
        }

        throw error;
    }

    return {
        ...(pagination.limit !== undefined ? { limit: pagination.limit } : {}),
        ...(pagination.offset !== undefined ? { offset: pagination.offset } : {}),
    };
}
