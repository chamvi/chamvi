/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { isPermissionBinding } from '@chamvi/access';
import type { PermissionBinding } from '@chamvi/access';
import type { StaticToken } from '@chamvi/http';
import { isObject } from 'smob';
import { isPackageSpecifier } from '../package/helpers/index.ts';
import { BASE_PATH_PATTERN, TOKEN_VALUE_MIN_LENGTH } from './constants.ts';

/*
 * validup validators of the config schema. confinity reports a refusal as
 * `is invalid (<code>).` and drops the thrown message, so a message here is
 * for debugging only; it still never quotes the value.
 */

type ValidatorInput = { value: unknown };

function refuseConfigValue(rule: string): never {
    throw new Error(rule);
}

export function createIntegerValidator(min: number, max?: number) {
    return ({ value }: ValidatorInput): number => {
        if (
            typeof value !== 'number' ||
            !Number.isSafeInteger(value) ||
            value < min ||
            (typeof max === 'number' && value > max)
        ) {
            return refuseConfigValue(`must be an integer from ${min}${typeof max === 'number' ? ` to ${max}` : ''}`);
        }

        return value;
    };
}

export function createOneOfValidator<T extends string>(values: readonly T[]) {
    return ({ value }: ValidatorInput): T => {
        if (typeof value !== 'string' || !(values as readonly string[]).includes(value)) {
            return refuseConfigValue(`must be one of ${values.join(', ')}`);
        }

        return value as T;
    };
}

/** An absolute URL with one of `protocols`, trailing slashes removed. */
export function createUrlValidator(protocols: readonly string[]) {
    return ({ value }: ValidatorInput): string => {
        if (typeof value !== 'string' || !URL.canParse(value) || !protocols.includes(new URL(value).protocol)) {
            return refuseConfigValue(`must be an absolute URL using one of ${protocols.join(', ')}`);
        }

        return value.replace(/\/+$/, '');
    };
}

export function validateConfigString({ value }: ValidatorInput): string {
    if (typeof value !== 'string') {
        return refuseConfigValue('must be a string');
    }

    return value;
}

export function validateConfigBoolean({ value }: ValidatorInput): boolean {
    if (typeof value !== 'boolean') {
        return refuseConfigValue('must be a boolean');
    }

    return value;
}

/** Empty, or a lower-case path such as /api without a trailing slash. */
export function validateBasePath({ value }: ValidatorInput): string {
    if (typeof value !== 'string' || (value.length > 0 && !BASE_PATH_PATTERN.test(value))) {
        return refuseConfigValue('must be a lower-case path such as /api, without a trailing slash');
    }

    return value;
}

/** Bare package specifiers, each once. */
export function validateAgentPackages({ value }: ValidatorInput): string[] {
    if (!Array.isArray(value)) {
        return refuseConfigValue('must be a list');
    }

    const invalid = value.some((entry) => !isPackageSpecifier(entry));

    if (invalid) {
        return refuseConfigValue('must list bare package specifiers');
    }

    if (new Set(value).size !== value.length) {
        return refuseConfigValue('must list each package once');
    }

    return value;
}

/**
 * A token's `permissions`: `"*"` (every chamvi permission, unrestricted) or
 * an array of permission bindings, copied. Anything else, also a string
 * entry in the array, is undefined.
 */
function readPermissions(input: unknown): readonly PermissionBinding[] | '*' | undefined {
    if (input === '*') {
        return input;
    }

    if (!Array.isArray(input)) {
        return undefined;
    }

    const invalid = input.some((entry) => !isPermissionBinding(entry));

    if (invalid) {
        return undefined;
    }

    return structuredClone(input);
}

/** TOKENS: a non-empty array of static tokens with unique values; other keys are dropped. */
export function validateStaticTokens({ value: input }: ValidatorInput): StaticToken[] {
    if (!Array.isArray(input) || input.length === 0) {
        return refuseConfigValue('must be a non-empty array');
    }

    const seen = new Set<string>();

    return input.map((item: unknown) => {
        if (!isObject(item)) {
            return refuseConfigValue('must hold objects');
        }

        const {
            value,
            id,
            permissions,
        } = item;

        if (typeof value !== 'string' || value.length < TOKEN_VALUE_MIN_LENGTH || seen.has(value)) {
            return refuseConfigValue(`must hold unique values of at least ${TOKEN_VALUE_MIN_LENGTH} characters`);
        }

        seen.add(value);

        if (typeof id !== 'string' || id.length === 0) {
            return refuseConfigValue('must hold non-empty ids');
        }

        const bindings = readPermissions(permissions);

        if (typeof bindings === 'undefined') {
            return refuseConfigValue('must hold permissions "*" or an array of permission bindings');
        }

        return {
            value,
            id,
            permissions: bindings,
        };
    });
}
