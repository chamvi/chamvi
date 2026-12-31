/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { InvalidAgentDefinitionError, defineModelAgent } from '@chamvi/core';
import { createTestEngine, mockModel } from '@chamvi/test-kit';
import type { GitFixture } from '@chamvi/test-kit';
import {
    afterAll,
    afterEach,
    beforeAll,
    beforeEach,
    describe,
    expect,
    it,
} from 'vitest';
import { codingTaskTools, workspaceDiff } from '@chamvi/coding';
import type { CodingTask, ICodingBackend } from '@chamvi/coding';
import { callTool, toolContext } from '../../utils/context.ts';
import { createFixture, setupCoding } from '../../utils/setup.ts';
import type { CodingSetup } from '../../utils/setup.ts';

let fixture: GitFixture;
let s: CodingSetup;

beforeAll(async () => {
    fixture = await createFixture();
});
afterAll(async () => {
    await fixture.cleanup();
});
beforeEach(async () => {
    s = await setupCoding(fixture);
});
afterEach(async () => {
    await s.cleanup();
});

const { signal } = new AbortController();

/** A backend that writes one file and answers with the diff. */
function fakeBackend(): ICodingBackend & { tasks: CodingTask[] } {
    const tasks: CodingTask[] = [];

    return {
        tasks,
        code: async (task) => {
            tasks.push(task);
            await task.workspace.writeFile('made.txt', 'made\n');

            return {
                status: 'done', 
                summary: 'made it', 
                diff: await workspaceDiff(task.workspace, { signal }), 
            };
        },
    };
}

describe('coding_task', () => {
    it('hands the task, the workspace of the run and the tool context to the backend', async () => {
        const backend = fakeBackend();
        const context = toolContext('r1');
        const result = await callTool(codingTaskTools(s.manager, backend), 'coding_task', { task: 'make a file' }, context);

        expect(result).toEqual({
            status: 'done', 
            summary: 'made it', 
            diff: expect.stringContaining('+made'), 
        });
        expect(backend.tasks).toHaveLength(1);
        expect(backend.tasks[0]).toMatchObject({ task: 'make a file', workspace: { id: s.workspace.id } });
        expect(backend.tasks[0]!.context).toBe(context);
    });

    it('reaches no workspace of another run', async () => {
        const backend = fakeBackend();

        await expect(callTool(codingTaskTools(s.manager, backend), 'coding_task', { task: 'x', workspace: s.workspace.id }, toolContext('r2')))
            .rejects.toThrow('not found');
        expect(backend.tasks).toEqual([]);
    });

    it('aborts the backend with the call and with the run', async () => {
        const backend = fakeBackend();
        const run = new AbortController();
        const call = new AbortController();
        const tools = codingTaskTools(s.manager, backend);

        await callTool(tools, 'coding_task', { task: 'x' }, toolContext('r1', run.signal), call.signal);
        await callTool(tools, 'coding_task', { task: 'x' }, toolContext('r1', run.signal), new AbortController().signal);
        call.abort();
        expect(backend.tasks.map((task) => task.signal!.aborted)).toEqual([true, false]);
        run.abort();
        expect(backend.tasks[1]!.signal!.aborted).toBe(true);
    });

    it('taints the run in an engine', async () => {
        const engine = createTestEngine({
            agents: [defineModelAgent({
                name: 'coder',
                instructions: 'code',
                tools: codingTaskTools({ get: async () => s.workspace } as never, fakeBackend()),
                model: mockModel([
                    {
                        parts: [{
                            type: 'tool-call',
                            toolName: 'coding_task',
                            toolCallId: 'c1',
                            input: { task: 'x' },
                        }],
                    },
                    { parts: [{ type: 'text', text: 'done' }] },
                ]),
            })],
        });

        await engine.start();

        const { runId } = await engine.dispatch({
            agent: 'coder',
            trigger: 'test',
            channel: 'test',
            payload: 'go',
        });

        await engine.idle();
        expect(await engine.runService.findOne(runId)).toMatchObject({ status: 'completed', taint: { source: expect.stringContaining('coding_task') } });
        await engine.stop();
    });

    it('needs a workspace manager and a backend', () => {
        expect(() => codingTaskTools(undefined as never, fakeBackend())).toThrow(InvalidAgentDefinitionError);
        expect(() => codingTaskTools(s.manager, {} as never)).toThrow(InvalidAgentDefinitionError);
    });
});

describe('workspaceDiff()', () => {
    it('holds commits, staged, unstaged and untracked changes, and leaves the index as it was', async () => {
        await s.call('bash', {
            command: 'echo one > committed.txt && git add committed.txt && git -c user.name=a -c user.email=a@b commit -qm one' +
                ' && echo two > staged.txt && git add staged.txt && echo three > untracked.txt && mkdir -p dist && echo no > dist/ignored.txt' +
                ' && rm package.json && mkdir -p sub && cd sub',
        });

        const before = await s.call<{ status: string }>('git_diff', {});
        const diff = await workspaceDiff(s.workspace, { signal });

        expect(diff).toContain('+one');
        expect(diff).toContain('+two');
        expect(diff).toContain('+three');
        expect(diff).toContain('deleted file mode');
        expect(diff).not.toContain('ignored.txt');
        expect(await s.call('git_diff', {})).toEqual(before);
        expect(before.status).toContain('?? untracked.txt');
        // the shell of the agent stays where it was
        expect(await s.call('bash', { command: 'echo "[$GIT_INDEX_FILE]"' })).toMatchObject({ cwd: '/workspace/sub', stdout: '[]\n' });
    });

    it('is empty without a change', async () => {
        expect(await workspaceDiff(s.workspace, { signal })).toBe('');
    });

    it('cuts a long diff and names the log with the whole of it', async () => {
        await s.workspace.writeFile('big.txt', `first\n${'x'.repeat(99)}\n`.repeat(2_000));

        const diff = await workspaceDiff(s.workspace, { signal });
        const [, log] = /full output in (\S+)\]/.exec(diff) ?? [];

        expect(diff.length).toBeLessThan(40_000);
        expect(await s.call('read_file', { path: log })).toMatchObject({ content: expect.stringContaining('+first') });
    });

    it('starts from nothing in a workspace without a checkout', async () => {
        const { workspace } = await s.manager.acquire('r3', {});

        await workspace.writeFile('a.txt', 'a\n');
        expect(await workspaceDiff(workspace, { signal })).toContain('+a');
    });
});
