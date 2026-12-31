/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { InvalidAgentDefinitionError } from '../errors/index.ts';
import type {
    ConnectionField,
    ConnectionTypeDefinition,
    ConnectionValue,
    ConnectionValues,
    ResolveConnectionInput,
    ResolvedConnection,
} from './types.ts';
import { isConnectionFieldRequired } from '@chamvi/core-kit';
import type { ConnectionFieldSource, ConnectionState } from '@chamvi/core-kit';

/** The fields of a connection with `values` that need a value: the `required` ones and those whose `requiredWhen` holds. */
export function requiredConnectionFields(definition: ConnectionTypeDefinition, values: ConnectionValues): ConnectionField[] {
    return definition.fields.filter((field) => isConnectionFieldRequired(field, values));
}

type ResolvedField = { value: ConnectionValue; source: ConnectionFieldSource };

/** Defines an own property: an assignment of `__proto__` would set the prototype instead. */
function define<T>(target: Record<string, T>, key: string, value: T): void {
    Object.defineProperty(target, key, {
        value,
        enumerable: true,
        writable: true,
        configurable: true,
    });
}

/**
 * Types a raw variable by the field's kind; an invalid value is refused
 * naming the variable, never echoing it. Undefined for a list without items,
 * which counts as unset.
 */
function coerceVariable(field: ConnectionField, variable: string, value: string): ConnectionValue | undefined {
    const { kind, options } = field;

    if (kind === 'number') {
        if (!/^\d+$/.test(value)) {
            throw new InvalidAgentDefinitionError(`The variable ${variable} must be a whole number.`);
        }

        const number = Number(value);

        if (!Number.isSafeInteger(number)) {
            throw new InvalidAgentDefinitionError(`The variable ${variable} must be at most ${Number.MAX_SAFE_INTEGER}.`);
        }

        return number;
    }

    if (kind === 'boolean') {
        if (value !== 'true' && value !== 'false' && value !== '1' && value !== '0') {
            throw new InvalidAgentDefinitionError(`The variable ${variable} must be true, false, 1 or 0.`);
        }

        return value === 'true' || value === '1';
    }

    if (kind === 'list') {
        const items = value.split(',').map((item) => item.trim()).filter((item) => item.length > 0);

        return items.length > 0 ? items : undefined;
    }

    if (kind === 'select' && options && !options.includes(value)) {
        throw new InvalidAgentDefinitionError(`The variable ${variable} must be one of ${options.join(', ')}.`);
    }

    return value;
}

function resolveField(field: ConnectionField, input: ResolveConnectionInput): ResolvedField | undefined {
    if (input.preset && Object.hasOwn(input.preset, field.key)) {
        return input.preset[field.key];
    }

    const variable = field.env?.(input.name);

    if (variable !== undefined) {
        const raw = input.readVariable(variable);
        const value = raw === undefined || raw === '' ? undefined : coerceVariable(field, variable, raw);

        if (value !== undefined) {
            return { value, source: { kind: 'env', variable } };
        }
    }

    if (input.stored && Object.hasOwn(input.stored, field.key)) {
        return { value: input.stored[field.key] as ConnectionValue, source: { kind: 'store' } };
    }

    return undefined;
}

/**
 * Resolves each field of a connection: a preset first, then its variable (an
 * empty one or a list without items is unset, the rest typed by the field's kind), then the stored
 * value, recording the source that won.
 * A required field missing while any field came from the environment is a
 * deployment error and throws InvalidAgentDefinitionError naming the variable,
 * never a value; a store-only gap stays `incomplete`, so the dashboard can
 * repair it.
 */
export function resolveConnection(input: ResolveConnectionInput): ResolvedConnection {
    const values: ConnectionValues = {};
    const sources: Record<string, ConnectionFieldSource> = {};

    for (const field of input.definition.fields) {
        const resolved = resolveField(field, input);

        if (resolved) {
            define(values, field.key, resolved.value);
            define(sources, field.key, resolved.source);
        } else {
            define(sources, field.key, { kind: 'unset' });
        }
    }

    const missing = requiredConnectionFields(input.definition, values).filter((field) => !Object.hasOwn(values, field.key));

    const envTouched = Object.values(sources).some((source) => source.kind === 'env');

    if (missing.length > 0 && envTouched) {
        const names = missing.map((field) => field.env?.(input.name) ?? `field "${field.key}"`);
        throw new InvalidAgentDefinitionError(
            `The connection "${input.name}" is partly set from the environment but is missing ${names.join(', ')}.`,
        );
    }

    let state: ConnectionState = 'configured';

    if (missing.length > 0) {
        state = 'incomplete';
    }

    if (Object.keys(values).length === 0) {
        state = 'not_configured';
    }

    return {
        name: input.name,
        values,
        sources,
        missing: missing.map((field) => field.key),
        state,
    };
}

/** The field keys of `keys` whose resolved source is the store. */
export function storedConnectionFields(resolved: Pick<ResolvedConnection, 'sources'>, keys: readonly string[]): string[] {
    return keys.filter((key) => Object.hasOwn(resolved.sources, key) && resolved.sources[key]?.kind === 'store');
}

/** The stored name of an account of a multi-instance type (`mail-work`). */
export function storedConnectionName(type: string, account: string): string {
    return `${type}-${account}`;
}

/** The account of a stored name, the inverse of `storedConnectionName()`; undefined for a name without the type's prefix. */
export function storedConnectionAccount(type: string, name: string): string | undefined {
    const prefix = `${type}-`;

    return name.startsWith(prefix) ? name.slice(prefix.length) : undefined;
}
