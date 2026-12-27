/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { Permission } from '@chamvi/access';
import { z } from 'zod';
import {
    agent,
    agentChannel,
    defineModelAgent,
    defineTool,
    dispatchTo,
    waitForDispatch,
} from '@chamvi/core';
import { http } from '@chamvi/http';
import { TasksClientExtension } from '@modelcontextprotocol/client/ext/tasks';
import {
    ADMIN_TOKEN,
    READER_TOKEN,
    call,
    createRunAgents,
    createRunTestApp,
    deployTool,
    restricted,
    tokenFor,
} from '../../utils/app.ts';
import type { TestAppOverrides } from '../../utils/app.ts';
import { approvalModel, failingModel, textModel } from '../../utils/model.ts';
import { callTool, connectMcp } from '../../utils/mcp.ts';

type Setup = ReturnType<typeof createRunTestApp>;

function createTaskApp(overrides: TestAppOverrides = {}) {
    return createRunTestApp({ mcp: { tasks: true }, ...overrides });
}

async function connectTasks(app: Setup['app'], token: string) {
    const tasks = new TasksClientExtension();
    const client = await connectMcp(app, token, { extensions: [tasks] });

    return { client, tasks };
}

async function startTask(setup: Setup, token: string, name: string, args: Record<string, unknown> = {}) {
    const { client, tasks } = await connectTasks(setup.app, token);
    const outcome = await tasks.callTool({ name, arguments: args });

    if (outcome.kind !== 'task') {
        throw new Error(`expected a task, got ${JSON.stringify(outcome)}`);
    }

    return {
        client, 
        tasks, 
        task: outcome.task, 
    };
}

const NOT_FOUND = { code: -32_602, message: 'Task not found' };

describe('mcp tasks', () => {
    it('answers a handle whose id is the run id, then the result the tool would have given', async () => {
        const setup = createTaskApp();
        const { tasks, task } = await startTask(setup, ADMIN_TOKEN, 'run_echo');

        expect(task).toMatchObject({ status: 'working', ttlMs: null });
        expect((await setup.store.runService.findOne(task.taskId))?.agent).toBe('echo');
        expect((await tasks.get(task.taskId)).status).toBe('working');

        await setup.engine.start();
        await setup.engine.idle();

        const done = await tasks.get(task.taskId);

        expect(done).toMatchObject({
            status: 'completed',
            result: {
                structuredContent: {
                    runId: task.taskId, 
                    status: 'completed', 
                    deduplicated: false, 
                    output: 'done', 
                }, 
            },
        });
    });

    it('answers a failed run as a completed task carrying the run\'s error', async () => {
        const setup = createTaskApp({
            agents: [defineModelAgent({
                name: 'broken',
                model: failingModel(),
                instructions: 'Break.',
                channels: [http.on()],
            })],
        });
        const { tasks, task } = await startTask(setup, ADMIN_TOKEN, 'run_broken');

        await setup.engine.start();
        await setup.engine.idle();

        expect(await tasks.get(task.taskId)).toMatchObject({
            status: 'completed',
            result: { structuredContent: { status: 'failed', error: { message: 'mock script exhausted' } } },
        });
    });

    it('waits first with waitSeconds and answers a settled run without a task', async () => {
        const setup = createTaskApp();

        await setup.engine.start();

        const { tasks } = await connectTasks(setup.app, ADMIN_TOKEN);
        const outcome = await tasks.callTool({ name: 'run_echo', arguments: { waitSeconds: 30 } });

        expect(outcome).toMatchObject({ kind: 'result', result: { structuredContent: { status: 'completed', output: 'done' } } });
        expect(setup.engine.isDraining).toBe(false);
    });

    it('answers a deduplicated start of a settled run with its result', async () => {
        const setup = createTaskApp();
        const { tasks } = await startTask(setup, ADMIN_TOKEN, 'run_echo', { idempotencyKey: 'k' });

        await setup.engine.start();
        await setup.engine.idle();

        expect(await tasks.callTool({ name: 'run_echo', arguments: { idempotencyKey: 'k' } })).toMatchObject({
            kind: 'result',
            result: {
                structuredContent: {
                    status: 'completed', 
                    deduplicated: true, 
                    output: 'done', 
                }, 
            },
        });
    });

    it('leaves a client that does not declare the extension as it is', async () => {
        const setup = createTaskApp();
        const legacy = await connectMcp(setup.app, ADMIN_TOKEN);
        const modern = await connectMcp(setup.app, ADMIN_TOKEN, { extensions: [] });

        for (const client of [legacy, modern]) {
            expect((await callTool(client, 'run_echo')).structuredContent).toEqual({
                runId: expect.any(String),
                status: 'queued',
                deduplicated: false,
            });
        }
    });

    it('is off by default: not advertised, and the call answers as before', async () => {
        const setup = createRunTestApp();
        const { client, tasks } = await connectTasks(setup.app, ADMIN_TOKEN);

        expect(client.getServerCapabilities()?.extensions).toBeUndefined();
        expect(await tasks.callTool({ name: 'run_echo', arguments: {} })).toMatchObject({
            kind: 'result',
            result: { structuredContent: { status: 'queued' } },
        });

        const on = await connectTasks(createTaskApp().app, ADMIN_TOKEN);

        expect(on.client.getServerCapabilities()?.extensions).toHaveProperty(['io.modelcontextprotocol/tasks']);
    });

    it('names a pending approval in the status message, answered with approve_run', async () => {
        const setup = createTaskApp();
        const {
            client, 
            tasks, 
            task, 
        } = await startTask(setup, ADMIN_TOKEN, 'run_gate');

        await setup.engine.start();
        await setup.engine.idle();

        const approvalId = await setup.approvalIdOf(task.taskId);
        const waiting = await tasks.get(task.taskId);

        expect(waiting.status).toBe('working');
        expect(waiting.statusMessage).toContain('approve_run');
        expect(waiting.statusMessage).toContain(task.taskId);
        expect(waiting.statusMessage).toContain(approvalId);
        await expect(tasks.update(task.taskId, {})).rejects.toMatchObject({ code: -32_602, message: expect.stringContaining('approve_run') });

        await callTool(client, 'approve_run', {
            runId: task.taskId, 
            approvalId, 
            approved: true, 
        });
        await setup.engine.idle();

        expect(await tasks.get(task.taskId)).toMatchObject({ status: 'completed', result: { structuredContent: { output: 'done' } } });
    });

    it('names the approval a dispatched run waits on', async () => {
        const setup = createTaskApp({
            engineChannels: [agentChannel()],
            agents: [
                defineModelAgent({
                    name: 'lead',
                    model: approvalModel('delegate'),
                    instructions: 'Lead.',
                    channels: [http.on()],
                    tools: () => ({
                        delegate: defineTool({
                            inputSchema: z.object({}),
                            execute: async (_input, { context }) => {
                                const child = await dispatchTo(context, { agent: 'worker', payload: {} });

                                return (await waitForDispatch(context, child)).status;
                            },
                        }),
                    }),
                }),
                defineModelAgent({
                    name: 'worker',
                    model: approvalModel('deploy'),
                    instructions: 'Work.',
                    channels: [agent.on({ from: ['lead'] })],
                    tools: () => ({ deploy: deployTool() }),
                }),
            ],
        });
        const { tasks, task } = await startTask(setup, ADMIN_TOKEN, 'run_lead');

        await setup.engine.start();
        await setup.engine.idle();

        const [child] = (await setup.store.runService.find({ agent: 'worker' })).data;
        const { statusMessage } = await tasks.get(task.taskId);

        expect(statusMessage).toContain(`runId ${child!.id}`);
        expect(statusMessage).toContain(await setup.approvalIdOf(child!.id));
        // the dispatched run itself is no task
        await expect(tasks.get(child!.id)).rejects.toMatchObject(NOT_FOUND);
    });

    it('sends a peer\'s approval to the peer, not to approve_run', async () => {
        const setup = createTaskApp();
        const { tasks, task } = await startTask(setup, ADMIN_TOKEN, 'run_echo');
        const run = (await setup.store.runService.findOne(task.taskId))!;

        vi.spyOn(setup.engine.runService, 'findOne').mockResolvedValue({
            ...run,
            status: 'waiting',
            waiting: {
                kind: 'remote',
                peer: 'hub',
                agent: 'echo',
                remoteRunId: 'r1',
                expiresAt: new Date(2_000_000),
                remote: {
                    approval: {
                        runId: 'r1',
                        approvalId: 'a1',
                        title: 'Ship?',
                        url: 'https://hub.test/a1',
                    },
                },
            },
        } as never);

        expect((await tasks.get(task.taskId)).statusMessage)
            .toBe('Waits on the approval "Ship?" at the peer hub: answer it there (https://hub.test/a1), not with approve_run (runId r1, approvalId a1).');
    });

    it('hides a private agent\'s content from a principal that may only run it', async () => {
        const agents = createRunAgents();
        const setup = createTaskApp({
            agents: [
                defineModelAgent({ ...agents.find((agent) => agent.name === 'gate')!.definition, private: true } as never),
                defineModelAgent({
                    name: 'secret',
                    model: textModel('hidden'),
                    instructions: 'Secret.',
                    channels: [http.on()],
                    private: true,
                }),
            ],
        });
        const token = tokenFor(Permission.AGENT_RUN);
        const gate = await startTask(setup, token, 'run_gate');
        const secret = await startTask(setup, token, 'run_secret');

        await setup.engine.start();
        await setup.engine.idle();

        const waiting = await gate.tasks.get(gate.task.taskId);

        expect(waiting.status).toBe('working');
        expect(waiting.statusMessage).toBeUndefined();

        const done = await secret.tasks.get(secret.task.taskId);

        expect(done).toMatchObject({ status: 'completed' });
        expect(JSON.stringify(done)).not.toContain('hidden');
        expect((done as { result: Record<string, unknown> }).result.structuredContent).toEqual({
            runId: secret.task.taskId,
            status: 'completed',
            deduplicated: false,
        });
    });

    it('is unknown to every other principal, and so are runs MCP did not start', async () => {
        const setup = createTaskApp();
        const { task } = await startTask(setup, ADMIN_TOKEN, 'run_echo');
        const { tasks: reader } = await connectTasks(setup.app, READER_TOKEN);

        await expect(reader.get(task.taskId)).rejects.toMatchObject(NOT_FOUND);
        await expect(reader.cancel(task.taskId)).rejects.toMatchObject(NOT_FOUND);
        await expect(reader.update(task.taskId, {})).rejects.toMatchObject(NOT_FOUND);

        const { tasks: admin } = await connectTasks(setup.app, ADMIN_TOKEN);
        const response = await call(setup.app, 'POST', '/agents/echo/runs', { token: ADMIN_TOKEN, body: {} });
        const { runId } = await response.json() as { runId: string };

        await expect(admin.get(runId)).rejects.toMatchObject(NOT_FOUND);
        await expect(admin.cancel(runId)).rejects.toMatchObject(NOT_FOUND);
        await expect(admin.get('nope')).rejects.toMatchObject(NOT_FOUND);
        expect((await setup.store.runService.findOne(runId))?.status).toBe('queued');
    });

    it('is unknown to a principal of the same id but another kind', async () => {
        const kinds: Record<string, string> = { a: 'user', b: 'client' };
        const setup = createTaskApp({
            auth: async (request) => {
                const kind = kinds[request.headers.get('authorization')?.slice('Bearer '.length) ?? ''];

                return kind ? {
                    id: 'same', 
                    kind, 
                    bindings: [{ permission: { name: Permission.AGENT_RUN } }], 
                } : undefined;
            },
        });
        const { tasks, task } = await startTask(setup, 'a', 'run_echo');
        const { tasks: other } = await connectTasks(setup.app, 'b');

        expect((await tasks.get(task.taskId)).status).toBe('working');
        await expect(other.get(task.taskId)).rejects.toMatchObject(NOT_FOUND);
    });

    it('cancels through chamvi_run_cancel, idempotent once settled', async () => {
        const setup = createTaskApp();
        const { tasks, task } = await startTask(setup, ADMIN_TOKEN, 'run_echo');

        await tasks.cancel(task.taskId);
        await tasks.cancel(task.taskId);
        expect((await tasks.get(task.taskId)).status).toBe('cancelled');
        expect((await setup.store.runService.findOne(task.taskId))?.status).toBe('cancelled');
    });

    it('refuses a cancel without the grant, and the run goes on', async () => {
        const onError = vi.fn();
        const setup = createTaskApp({ onError });
        const { tasks, task } = await startTask(setup, tokenFor(restricted(Permission.AGENT_RUN, { name: 'echo' })), 'run_echo');

        await expect(tasks.cancel(task.taskId)).rejects.toMatchObject({ code: -32_600, message: expect.stringContaining(Permission.RUN_CANCEL) });
        expect((await tasks.get(task.taskId)).status).toBe('working');
        expect(onError).not.toHaveBeenCalled();
    });

    it('answers for a task another app instance over the same store created', async () => {
        const setup = createTaskApp();
        const { task } = await startTask(setup, ADMIN_TOKEN, 'run_echo');
        const rebuilt = createRunTestApp({ engine: setup.engine, mcp: { tasks: true } });
        const { tasks } = await connectTasks(rebuilt.app, ADMIN_TOKEN);

        expect(await tasks.get(task.taskId)).toMatchObject({ taskId: task.taskId, status: 'working' });
    });

    it('hands out the task of a started run also when the run cannot be read', async () => {
        const onError = vi.fn();
        const setup = createTaskApp({ onError });
        const { tasks } = await connectTasks(setup.app, ADMIN_TOKEN);
        const failure = new Error('secret dsn');
        const findOne = vi.spyOn(setup.engine.runService, 'findOne').mockRejectedValue(failure);
        const outcome = await tasks.callTool({ name: 'run_echo', arguments: {} });

        findOne.mockRestore();
        expect(outcome).toMatchObject({ kind: 'task', task: { status: 'working', ttlMs: null } });
        expect(onError).toHaveBeenCalledWith(failure);

        const { taskId } = (outcome as { task: { taskId: string } }).task;

        expect((await setup.store.runService.findOne(taskId))?.agent).toBe('echo');
    });

    it('reports a failing store to onError without its message', async () => {
        const onError = vi.fn();
        const setup = createTaskApp({ onError });
        const { tasks, task } = await startTask(setup, ADMIN_TOKEN, 'run_echo');
        const failure = new Error('secret dsn');

        vi.spyOn(setup.engine.runService, 'findOne').mockRejectedValue(failure);

        await expect(tasks.get(task.taskId)).rejects.toMatchObject({ code: -32_603, message: 'Internal Server Error' });
        expect(onError).toHaveBeenCalledWith(failure);
    });
});
