/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { EntityQueryError } from '@chamvi/errors';
import type { IQuery } from '@rapiq/core';
import type { ObjectLiteral, SelectQueryBuilder } from 'typeorm';
import { loadTypeormAdapter } from '../entity/helpers/adapter.ts';
import { prepareQuery } from '../entity/helpers/query.ts';
import { isClientQueryError } from './asserts.ts';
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
 * A rapiq refusal of the client's input (a filter feature or operator the
 * SQL adapter cannot render, such as `size` or `mod`, or a traced malformed
 * value on a related column) is `EntityQueryError` too, without the rapiq
 * error as its cause (it names the key); a refusal of the query builder's
 * setup and any other error are rethrown as they are.
 * Fetch with the builder, then await the result's `complete(rows)`: field
 * conditions and internal fields are only enforced there, the builder
 * selects their columns for every row.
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

    let output: ReturnType<typeof adapter.execute>;

    try {
        output = adapter.execute(prepared, { caseSensitive: true });
    } catch (error) {
        if (isClientQueryError(error)) {
            throw new EntityQueryError({ entity });
        }

        throw error;
    }

    const { pagination } = output;
    const complete = async (rows: ObjectLiteral[]): Promise<void> => {
        try {
            await output.complete(rows);
        } catch (error) {
            throw isClientQueryError(error) ? new EntityQueryError({ entity }) : error;
        }
    };

    return {
        ...(pagination.limit !== undefined ? { limit: pagination.limit } : {}),
        ...(pagination.offset !== undefined ? { offset: pagination.offset } : {}),
        complete,
    };
}
