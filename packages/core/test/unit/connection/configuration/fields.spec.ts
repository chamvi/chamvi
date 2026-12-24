/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { describe, expect, it } from 'vitest';
import { InvalidAgentDefinitionError, resolveConnection } from '@chamvi/core';
import type { ConnectionField, ConnectionValue } from '@chamvi/core';
import { normalizeConnectionSetting } from '../../../../src/connection/configuration/helpers/fields.ts';
import { mailDefinition } from '../../../utils/connection-config.ts';

const VARIABLE = 'MAIL_VALUE';

function fieldOf(kind: ConnectionField['kind']): ConnectionField {
    return {
        key: 'value',
        label: 'Value',
        kind,
        ...(kind === 'select' && { options: ['x', 'y'] }),
        env: () => VARIABLE,
    };
}

/** The typed value of the variable, as a start resolves it. */
function resolveVariable(field: ConnectionField, raw: string): ConnectionValue | undefined {
    return resolveConnection({
        definition: mailDefinition({ fields: [field] }),
        name: 'mail-work',
        readVariable: () => raw,
    }).values.value;
}

describe('a variable and a form input of one field', () => {
    it.each<[ConnectionField['kind'], string, unknown, ConnectionValue]>([
        ['string', 'a', 'a', 'a'],
        ['number', '993', 993, 993],
        ['boolean', 'true', true, true],
        ['boolean', '1', true, true],
        ['boolean', 'false', false, false],
        ['boolean', '0', false, false],
        ['list', 'a, b,,', ['a', ' b', ''], ['a', 'b']],
        ['select', 'x', 'x', 'x'],
    ])('are typed alike: %s %j and %j', (kind, variable, form, value) => {
        const field = fieldOf(kind);

        expect(resolveVariable(field, variable)).toEqual(value);
        expect(normalizeConnectionSetting(field, form)).toEqual(value);
    });

    it('are both unset for a list without items', () => {
        const field = fieldOf('list');

        expect(resolveVariable(field, ',')).toBeUndefined();
        expect(normalizeConnectionSetting(field, [])).toBeNull();
    });

    it.each<[ConnectionField['kind'], string, unknown]>([
        ['number', '-1', -1],
        ['number', '1.5', 1.5],
        ['boolean', 'yes', 'yes'],
        ['select', 'z', 'z'],
    ])('are both refused: %s %j and %j', (kind, variable, form) => {
        const field = fieldOf(kind);

        expect(() => resolveVariable(field, variable)).toThrow(InvalidAgentDefinitionError);
        expect(() => resolveVariable(field, variable)).toThrow(VARIABLE);
        expect(normalizeConnectionSetting(field, form)).toBeUndefined();
    });
});
