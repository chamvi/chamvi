/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

/** The longest name `errorClassName()` returns. */
const ERROR_CLASS_MAX_LENGTH = 64;

/**
 * The class name of an error, at most 64 characters: what a log line or a
 * status reason may show of one whose message may quote a value (so may its
 * `name`, which anyone can set). `unknown` for no error. Never throws: it
 * runs while a failure is being handled.
 */
export function errorClassName(error: unknown): string {
    let name: unknown;

    try {
        // from the prototype: an own `constructor` can be set as easily as `name`
        name = Error.isError(error) ? Object.getPrototypeOf(error)?.constructor?.name : undefined;
    } catch {
        // a getter that throws names no class
    }

    return typeof name === 'string' && name.length > 0 ? name.slice(0, ERROR_CLASS_MAX_LENGTH) : 'unknown';
}
