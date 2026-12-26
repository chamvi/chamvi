/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { FieldType } from '@rapiq/core';
import type { EntityColumn } from '../entity/types.ts';

/** The field type a column's values have, by the column type's name (PostgreSQL and SQLite spellings). */
const FIELD_TYPES = new Map<unknown, FieldType>([
    ...[String, 'varchar', 'character varying', 'nvarchar', 'char', 'character', 'nchar', 'text', 'citext']
        .map((type) => [type, 'string'] as const),
    // a filter value that is no uuid matches no row, so any string is one a uuid column takes
    ['uuid', 'string'],
    ...[Number, 'tinyint', 'smallint', 'mediumint', 'int', 'int2', 'int4', 'integer'].map((type) => [type, 'integer'] as const),
    ...['int8', 'bigint'].map((type) => [type, 'bigint'] as const),
    ...['float', 'float4', 'float8', 'double', 'double precision', 'real'].map((type) => [type, 'number'] as const),
    ...[Boolean, 'boolean', 'bool'].map((type) => [type, 'boolean'] as const),
    ...[
        Date,
        'datetime',
        'timestamp',
        'timestamptz',
        'timestamp with time zone',
        'timestamp without time zone',
    ].map((type) => [type, 'date'] as const),
    ['date', { type: 'string', format: 'date' }],
    ...['json', 'jsonb', 'simple-json'].map((type) => [type, 'json'] as const),
]);

/**
 * The rapiq field type of a column's values; undefined (not checked) for a
 * type no field type describes (exact decimals, arrays, enums, a spelling
 * not known here) and for a column with a transformer, whose values are not
 * what the column type says.
 */
export function columnFieldType(column: EntityColumn): FieldType | undefined {
    return column.isArray || column.transformer ? undefined : FIELD_TYPES.get(column.type);
}
