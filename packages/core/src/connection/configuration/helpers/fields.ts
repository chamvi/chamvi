/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { ConnectionField, ConnectionValue } from '../../types.ts';
import { isStorableConnectionText } from '../../validate.ts';

/** A setting's typed value, `null` for an empty one (unset), `undefined` when it does not fit the field. */
export function normalizeConnectionSetting(field: ConnectionField, raw: unknown): ConnectionValue | null | undefined {
    if (raw === null || raw === '') {
        return null;
    }

    switch (field.kind) {
        case 'number':
            return typeof raw === 'number' && Number.isSafeInteger(raw) && raw >= 0 ? raw : undefined;
        case 'boolean':
            return typeof raw === 'boolean' ? raw : undefined;
        case 'list': {
            const isTextList = Array.isArray(raw) && raw.every(isStorableConnectionText);

            if (!isTextList) {
                return undefined;
            }

            const items = (raw as string[]).map((item) => item.trim()).filter((item) => item.length > 0);

            return items.length > 0 ? items : null;
        }
        case 'select':
            return isStorableConnectionText(raw) && (!field.options || field.options.includes(raw)) ? raw : undefined;
        default:
            return isStorableConnectionText(raw) ? raw : undefined;
    }
}
