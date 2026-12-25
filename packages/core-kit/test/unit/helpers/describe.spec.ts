/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { describe, expect, it } from 'vitest';
import {
    ApprovalValidator,
    AuthorizationValidator,
    ConnectionResetValidator,
    ConnectionValidator,
    PeerStartValidator,
    RunValidator,
    StateValidator,
    ValidatorGroup,
} from '@chamvi/core-kit';

const NO_NUL = '^[^\\u0000]*$';

/** The paths of `schema` described as `{}` (any value). */
function findOpen(schema: Record<string, any>, path = ''): string[] {
    if (Object.keys(schema).length === 0) {
        return [path];
    }

    return [
        ...Object.entries(schema.properties ?? {}).flatMap(([key, child]) => findOpen(child as Record<string, any>, `${path}/${key}`)),
        ...(schema.items ? findOpen(schema.items, `${path}[]`) : []),
    ];
}

describe('Container.describe() of the body validators', () => {
    it('leaves only the values open that are any JSON', () => {
        expect(findOpen(new ApprovalValidator().describe())).toEqual([]);
        expect(findOpen(new AuthorizationValidator().describe())).toEqual([]);
        expect(findOpen(new RunValidator().describe())).toEqual(['/payload']);
        expect(findOpen(new PeerStartValidator().describe())).toEqual(['/payload']);
        expect(findOpen(new StateValidator().describe())).toEqual(['/value']);
        expect(findOpen(new ConnectionValidator().describe({ group: ValidatorGroup.CREATE }))).toEqual([]);
        expect(findOpen(new ConnectionValidator().describe({ group: ValidatorGroup.UPDATE }))).toEqual([]);
        expect(findOpen(new ConnectionResetValidator().describe())).toEqual([]);
    });

    it('carries the limits of the checks', () => {
        expect(new ApprovalValidator().describe()).toMatchObject({
            required: ['approvalId', 'approved'],
            properties: {
                approvalId: {
                    type: 'string',
                    minLength: 1,
                    maxLength: 255,
                    pattern: NO_NUL,
                },
                approved: { type: 'boolean' },
                reason: {
                    type: 'string',
                    maxLength: 1_000,
                    pattern: NO_NUL,
                },
                selected: {
                    type: 'array', 
                    maxItems: 20, 
                    items: { minLength: 1, maxLength: 128 }, 
                },
            },
        });
        expect(new RunValidator().describe()).toMatchObject({
            properties: {
                attachments: {
                    maxItems: 16,
                    items: { required: ['mediaType', 'data'], properties: { data: { type: 'string', contentEncoding: 'base64' } } },
                },
            },
        });
        expect(new PeerStartValidator().describe()).toMatchObject({
            required: ['role', 'peer'],
            properties: {
                role: { type: 'string', maxLength: 64 },
                peer: {
                    properties: {
                        parent: {
                            properties: {
                                depth: {
                                    type: 'integer', 
                                    minimum: 0, 
                                    maximum: 8, 
                                }, 
                            }, 
                        }, 
                    }, 
                },
            },
        });
    });

    it('describes the connection body of the group', () => {
        expect(new ConnectionValidator().describe({ group: ValidatorGroup.CREATE }).required).toEqual(['account', 'settings']);
        expect(new ConnectionValidator().describe({ group: ValidatorGroup.UPDATE })).toMatchObject({
            required: ['revision'],
            properties: { generation: { minLength: 1, maxLength: 64 } },
        });
    });
});
