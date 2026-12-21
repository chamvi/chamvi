/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    InvalidValueError,
    toArray,
    toBool,
    toInt,
} from 'envix';

const INTEGER_PATTERN = /^\d+$/;
const BOOLEAN_PATTERN = /^(?:true|false|1|0)$/;

// Every message names the variable and the rule, never the value (it may be a secret).
function failEnvValue(name: string, rule: string): never {
    throw new InvalidValueError({ message: `${name} ${rule}.`, keys: [name] });
}

/**
 * A confinity `readEnv` over `parse`: an empty variable is unset (the key
 * keeps its default), a whitespace-only one is an error.
 */
function createEnvReader<T>(parse: (raw: string, name: string) => T | undefined) {
    return (raw: string, name: string): T | undefined => {
        if (raw.length === 0) {
            return undefined;
        }

        if (raw.trim().length === 0) {
            return failEnvValue(name, 'must not be blank');
        }

        return parse(raw, name);
    };
}

export const readEnvString = createEnvReader((raw) => raw);

export const readEnvInteger = createEnvReader((raw, name) => {
    const parsed = INTEGER_PATTERN.test(raw) ? toInt(raw, { strict: true }) : undefined;

    return parsed ?? failEnvValue(name, 'must be a non-negative integer');
});

export const readEnvBoolean = createEnvReader((raw, name) => {
    const parsed = BOOLEAN_PATTERN.test(raw) ? toBool(raw) : undefined;

    return parsed ?? failEnvValue(name, 'must be one of true, false, 1, 0');
});

/** A comma-separated list; one without an entry is unset. */
export const readEnvList = createEnvReader((raw) => {
    const items = toArray(raw, { separator: ',' }) ?? [];

    return items.length > 0 ? items : undefined;
});

export const readEnvJson = createEnvReader((raw, name): unknown => {
    try {
        return JSON.parse(raw);
    } catch {
        // never the parser's message: V8 quotes the input in it
        return failEnvValue(name, 'must be valid JSON');
    }
});
