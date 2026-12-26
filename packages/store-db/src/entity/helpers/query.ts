/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    Field,
    Fields,
    Filter,
    Filters,
    Query,
    Sort,
    Sorts,
    isFilter,
    isFilters,
} from '@rapiq/core';
import type {
    ICondition,
    IField,
    IFilter,
    IFilters,
    IQuery,
} from '@rapiq/core';
import type { EntityMetadata } from 'typeorm';
import { isUuidColumn, isUuidValue } from './uuid.ts';

/**
 * A filter on a uuid column with only the values that are uuids (`null`
 * kept): a PostgreSQL uuid column fails on anything else, which matches no
 * row. So an `eq` or a comparison of such a value becomes an empty `in`, an
 * `ne` holds for every row with a value.
 */
function withUuidValues(filter: Filter): ICondition {
    const {
        field,
        operator,
        value,
    } = filter;
    const isKept = (item: unknown) => item === null || isUuidValue(item);

    switch (operator) {
        case 'eq':
        case 'lt':
        case 'lte':
        case 'gt':
        case 'gte':
            return isKept(value) ? filter : new Filter('in', field, []);
        case 'ne':
            // `<column> <> <value>` holds for every row with a value
            return isKept(value) ? filter : new Filter('ne', field, null);
        case 'in':
            return Array.isArray(value) ? new Filter('in', field, value.filter(isKept)) : filter;
        case 'nin': {
            if (!Array.isArray(value)) {
                return filter;
            }

            const kept = value.filter(isKept);

            return kept.length > 0 ? new Filter('nin', field, kept) : new Filter('ne', field, null);
        }
        default:
            return filter;
    }
}

/** The condition tree with each filter replaced by what `map` answers; a custom condition stays as it is. */
function mapFilters(condition: ICondition, map: (filter: IFilter) => ICondition): ICondition {
    if (isFilters(condition)) {
        const { preserved } = condition as IFilters & { preserved?: boolean };

        return new Filters(
            condition.operator,
            condition.value.map((child) => mapFilters(child, map)),
            preserved ? { preserved } : undefined,
        );
    }

    return isFilter(condition) ? map(condition) : condition;
}

/**
 * A selected field on its entity property. Its condition is renamed only:
 * it is evaluated on the fetched rows, never by the driver, so its values
 * stay as they are.
 */
function rewriteField(field: IField, fields: Record<string, string>): Field {
    return new Field(
        fields[field.name] ?? field.name,
        field.operator,
        field.condition && mapFilters(field.condition, (filter) => new Filter(filter.operator, fields[filter.field] ?? filter.field, filter.value)),
        field.nameSuffixCondition,
        field.internal,
    );
}

/**
 * The public query as one on the entity: field, filter and sort paths
 * renamed through the field map (a field keeps its conditions and its
 * internal mark), non-uuid values on uuid columns dropped. A value on a
 * date-time column stays as it is: the adapter writes it as the driver
 * stores it (sub-millisecond digits kept) and refuses one that names no
 * instant.
 */
export function prepareQuery(query: IQuery, metadata: EntityMetadata, fields: Record<string, string>): IQuery {
    const filters = mapFilters(query.filters, (condition) => {
        const field = fields[condition.field] ?? condition.field;
        const filter = new Filter(condition.operator, field, condition.value);

        return isUuidColumn(metadata.findColumnWithPropertyPath(field)) ? withUuidValues(filter) : filter;
    });

    return new Query({
        fields: new Fields(query.fields.value.map((field) => rewriteField(field, fields))),
        relations: query.relations,
        pagination: query.pagination,
        filters: filters as IFilters,
        sorts: new Sorts(query.sorts.value.map((sort) => new Sort(fields[sort.name] ?? sort.name, sort.operator))),
        ...(query.groups ? { groups: query.groups } : {}),
        ...(query.aggregates ? { aggregates: query.aggregates } : {}),
    });
}
