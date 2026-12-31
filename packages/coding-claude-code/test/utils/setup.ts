/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { 
    chmod, 
    mkdir, 
    mkdtemp, 
    rm, 
    writeFile, 
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { codingTaskTools } from '@chamvi/coding';
import type { CodingResult } from '@chamvi/coding';
import { defineSimpleAgent } from '@chamvi/core';
import type { Run } from '@chamvi/core-kit';
import { claudeCode } from '@chamvi/coding-claude-code';
import type { ClaudeCodeOptions } from '@chamvi/coding-claude-code';
import { provideModelGatewayContext } from '@chamvi/model-gateway';
import type { RunTokenOptions } from '@chamvi/model-gateway';
import { createWorkspaceManager } from '@chamvi/sandbox';
import { createLocalSandbox } from '@chamvi/sandbox-local';
import { ControllableClock, createGitFixture, createTestEngine } from '@chamvi/test-kit';

export const TOKEN = 'chamvi_run_test-token';

export type RunOptions = {
    /** The body of the `claude` of the workspace, a shell script. */
    claude?: string;
    options?: Partial<ClaudeCodeOptions>;
    /** The `timeoutMs` of the agent. */
    timeoutMs?: number;
    task?: string;
};

export type RunOutcome = {
    run: Run;
    result: CodingResult | undefined;
    issued: RunTokenOptions[];
    /** `issue`, `close` and `usage`, in order. */
    calls: string[];
};

/** Prints the result object of the CLI for `output`. */
export function answer(output: unknown, patch: object = {}): string {
    return `cat <<'JSON'\n${JSON.stringify({
        type: 'result',
        subtype: 'success',
        is_error: false,
        structured_output: output,
        ...patch,
    })}\nJSON`;
}

/** One `coding_task` of an engine run, on a local workspace whose `claude` is a script. */
export async function runTask({
    claude = answer({ status: 'done', summary: 'did it' }),
    options,
    timeoutMs = 3_600_000,
    task = 'fix it',
}: RunOptions = {}): Promise<RunOutcome> {
    const root = await mkdtemp(join(tmpdir(), 'chamvi-claude-'));
    const bin = join(root, 'bin');
    const fixture = await createGitFixture({ 'AGENTS.md': 'Use tabs.\n', 'a.txt': 'a\n' });
    const clock = new ControllableClock(new Date('2026-12-31T10:00:00Z'));

    await mkdir(bin);

    if (claude) {
        await writeFile(join(bin, 'claude'), `#!/bin/sh\n${claude}\n`);
        await chmod(join(bin, 'claude'), 0o755);
    }

    const manager = createWorkspaceManager({
        provider: createLocalSandbox({ root, env: { PATH: `${bin}${delimiter}/usr/bin${delimiter}/bin` } }),
        allowFileRepos: true,
        gcIntervalMs: 0,
    });
    const issued: RunTokenOptions[] = [];
    const calls: string[] = [];
    let result: CodingResult | undefined;
    const engine = createTestEngine({
        clock,
        agents: [defineSimpleAgent({
            name: 'coder',
            budget: { timeoutMs },
            tools: codingTaskTools(manager, claudeCode({
                model: 'claude/claude-x', 
                clock, 
                ...options, 
            })),
            run: async (_, ctx) => {
                await manager.acquire(ctx.run.runId, { repo: fixture.url });
                result = await ctx.tools.coding_task!({ task }) as CodingResult;
            },
        })],
    });

    provideModelGatewayContext(engine, {
        route: {
            method: 'POST',
            path: '/unused',
            handler: async () => ({ status: 404 }),
        },
        issue: async (_, given) => {
            issued.push(given);
            calls.push('issue');

            return {
                token: TOKEN,
                url: 'http://gateway.test/model-gateway/claude',
                usage: async () => {
                    calls.push('usage');

                    return { inputTokens: 40, outputTokens: 2 };
                },
                close: async () => {
                    calls.push('close');
                },
            };
        },
    });

    try {
        await engine.start();

        const { runId } = await engine.dispatch({
            agent: 'coder',
            trigger: 'test',
            channel: 'test',
            payload: {},
        });

        await engine.idle();

        return {
            run: await engine.runService.findOneOrFail(runId),
            result,
            issued,
            calls,
        };
    } finally {
        await engine.stop();
        await manager.close();
        await fixture.cleanup();
        await rm(root, { recursive: true, force: true });
    }
}
