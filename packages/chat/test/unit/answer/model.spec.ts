/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { defineModelAgent, defineTool } from '@chamvi/core';
import type { Engine } from '@chamvi/core';
import type { ApprovalWaitPoint } from '@chamvi/core-kit';
import { chatAddress } from '@chamvi/chat';
import { mockModel } from '@chamvi/test-kit';
import {
    afterEach,
    expect,
    it,
    vi,
} from 'vitest';
import { z } from 'zod';
import { createTextMessage } from '../../utils/adapter.ts';
import { createIntakeFixture } from '../../utils/intake.ts';

const ADDRESS = chatAddress({ adapter: 'fake', threadId: 'fake:chat-1' });

let engine: Engine | undefined;

afterEach(async () => {
    await engine?.stop();
});

it.each([
    ['the model an operator set', 'p/set', 'p/set'],
    ['the agent\'s without a setting', undefined, 'p/code'],
])('reads the reply to a run\'s approval with %s', async (_name, setting, expected) => {
    const refs: string[] = [];
    const fixture = createIntakeFixture({
        agents: () => [defineModelAgent({
            name: 'asker',
            instructions: 'Ask.',
            model: 'p/code',
            tools: {
                ask: defineTool({
                    inputSchema: z.object({}),
                    execute: async (_input, { context }) => (await context.channels.findOneOrFail('chat').approve({ title: 'Deploy?', address: ADDRESS })).approved,
                }),
            },
        })],
        models: {
            check() {},
            resolve: (ref) => {
                refs.push(ref);

                return refs.length === 1 ?
                    mockModel([{
                        parts: [{
                            type: 'tool-call',
                            toolName: 'ask',
                            input: {},
                        }],
                    }]) :
                    mockModel([{ parts: [{ type: 'text', text: '{"decision":"approve"}' }] }]);
            },
        },
        patch: {
            answers: {},
            resolveInvoker: () => ({
                id: 'owner',
                kind: 'chat',
                bindings: [{ permission: { name: 'chamvi_agent_run' } }, { permission: { name: 'chamvi_agent_approve' } }],
            }),
        },
    });

    engine = fixture.engine;

    if (setting) {
        await engine.agentSettingService!.save('asker', [{ name: 'model', value: setting }]);
    }

    await engine.start();

    const { runId } = await engine.dispatch({
        agent: 'asker',
        trigger: 'test',
        channel: 'chat',
        address: ADDRESS,
        payload: {},
    });

    await engine.idle();
    await vi.waitFor(async () => {
        expect(((await fixture.engine.runService.findOne(runId))?.waiting as ApprovalWaitPoint).notifiedAt).toBeDefined();
    });
    fixture.clock.advance(1);
    await fixture.adapter.deliver(createTextMessage({
        id: 'r-1',
        text: 'yes',
        sentAt: new Date(fixture.clock.now()),
    }));
    await engine.idle();

    // the execution, the reading of the reply, the resumed execution
    expect(refs).toEqual([expected, expected, expected]);
    expect(fixture.errors).toEqual([]);
    expect((await engine.runService.findOne(runId))?.status).toBe('completed');
});
