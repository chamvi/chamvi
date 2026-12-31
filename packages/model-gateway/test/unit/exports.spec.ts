/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { describe, expect, it } from 'vitest';
import * as pkg from '@chamvi/model-gateway';
import * as module from '@chamvi/model-gateway/module';

describe('public api', () => {
    it('is the gateway and what a tool needs of it', () => {
        expect(Object.keys(pkg).sort()).toEqual([
            'MODEL_GATEWAY_PATH',
            'ModelGateway',
            'issueRunToken',
            'provideModelGatewayContext',
        ]);
    });

    it('has the module in its own entry', () => {
        expect(Object.keys(module).sort()).toEqual(['ModelGatewayModule', 'modelGatewayModule']);
    });
});
