/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { describe, expect, it } from 'vitest';
import type { PeerStartBody } from '@chamvi/core-kit';
import { json } from '../../utils/responses.ts';
import { createKitClient, linesOf } from '../../utils/kit.ts';

describe('AgentAPI', () => {
    it('posts a peer start with its role and peer fields unchanged', async () => {
        const { client, requests } = createKitClient([json({ runId: 'r', deduplicated: false }, 202)]);
        const peer: PeerStartBody = {
            standIn: 's1',
            parent: {
                runId: 'p1',
                agent: 'lead',
                depth: 1,
            },
            taint: true,
            origin: 'Ada',
        };

        await expect(client.agent.startRun('developer', {
            payload: { task: 'x' },
            idempotencyKey: 'k',
            role: 'review',
            peer,
        })).resolves.toEqual({ runId: 'r', deduplicated: false });

        expect(linesOf(requests)).toEqual(['POST /api/agents/developer/runs']);
        expect(JSON.parse(requests[0]!.body!)).toEqual({
            payload: { task: 'x' },
            idempotencyKey: 'k',
            role: 'review',
            peer,
        });
    });

    it('sends the address of a start', async () => {
        const { client, requests } = createKitClient([json({ runId: 'r', deduplicated: false }, 202)]);

        await client.agent.startRun('deploy', { payload: { env: 'prod' }, address: 'thread-7' });

        expect(JSON.parse(requests[0]!.body!)).toEqual({ payload: { env: 'prod' }, address: 'thread-7' });
    });
});
