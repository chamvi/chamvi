/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { describe, expect, it } from 'vitest';
import { json } from '../../utils/responses.ts';
import { createKitClient, linesOf } from '../../utils/kit.ts';

describe('ModelAPI and the agent settings', () => {
    it('call their routes', async () => {
        const answers = Array.from({ length: 6 }, () => json({}));
        const { client, requests } = createKitClient(answers);

        await client.model.getMany();
        await client.model.saveDefault({ model: 'a/b' });
        await client.model.deleteDefault('r/1');
        await client.model.deleteDefault();
        await client.agent.getSettings('ops');
        await client.agent.saveSettings('ops', { changes: [{ name: 'maxSteps', value: null }] });

        expect(linesOf(requests)).toEqual([
            'GET /api/models',
            'PUT /api/models/default',
            'DELETE /api/models/default?revision=r%2F1',
            'DELETE /api/models/default',
            'GET /api/agents/ops/settings',
            'PATCH /api/agents/ops/settings',
        ]);
        expect(JSON.parse(requests[1]!.body!)).toEqual({ model: 'a/b' });
        expect(JSON.parse(requests[5]!.body!)).toEqual({ changes: [{ name: 'maxSteps', value: null }] });
    });
});
