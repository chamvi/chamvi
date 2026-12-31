/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { ConnectionTypeFieldView } from './types.ts';

/** A plain decimal: no exponent, no hex, no `Infinity` (JSON would turn a non-finite number into `null`, which unsets). */
const DECIMAL_PATTERN = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;

/** The number a number field's draft stands for, or undefined when it is no finite plain decimal. */
export function parseConnectionNumberDraft(draft: string): number | undefined {
    const text = draft.trim();

    if (!DECIMAL_PATTERN.test(text)) {
        return undefined;
    }

    const value = Number(text);

    return Number.isFinite(value) ? value : undefined;
}

/** Whether the field needs a value beside `values` (the values or the drafts of its connection). */
export function isConnectionFieldRequired(
    { required, requiredWhen }: Pick<ConnectionTypeFieldView, 'required' | 'requiredWhen'>,
    values: Record<string, unknown>,
): boolean {
    const decider = requiredWhen && values[requiredWhen.field];

    return required === true || (typeof decider === 'string' && requiredWhen?.in.includes(decider) === true);
}
