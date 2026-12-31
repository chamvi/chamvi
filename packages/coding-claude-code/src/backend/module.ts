/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { workspaceDiff } from '@chamvi/coding';
import type { CodingResult, CodingTask, ICodingBackend } from '@chamvi/coding';
import { reportUsage, systemClock } from '@chamvi/core';
import type { IClock } from '@chamvi/core';
import { issueRunToken } from '@chamvi/model-gateway';
import type { RunTokenHandle } from '@chamvi/model-gateway';
import { EXEC_TIMEOUT_MAX_MS, readRepositoryInstructions } from '@chamvi/sandbox';
import {
    CLAUDE_CODE_MAX_TOKENS,
    CLAUDE_CODE_MAX_TURNS,
    RESULT_SCHEMA,
    SCRIPT,
    SYSTEM_PROMPT,
    TIMEOUT_MARGIN_MS,
    TOKEN_MARGIN_MS,
    TOOLS,
} from './constants.ts';
import { assertCount, readOutcome, splitModel } from './helpers.ts';
import type { ClaudeCodeOptions, ClaudeCodeOutcome } from './types.ts';

/**
 * Runs the Claude Code CLI of the workspace image on a task. It calls its
 * model through the model gateway with a token that is good for this call
 * only, so the workspace never holds a provider key.
 */
export class ClaudeCodeBackend implements ICodingBackend {
    protected provider: string;

    protected model: string;

    protected maxTurns: number;

    protected maxTokens: number;

    protected clock: IClock;

    constructor(options: ClaudeCodeOptions) {
        const { provider, id } = splitModel(options.model);

        this.provider = provider;
        this.model = id;
        this.maxTurns = assertCount(options.maxTurns ?? CLAUDE_CODE_MAX_TURNS, 'maxTurns');
        this.maxTokens = assertCount(options.maxTokens ?? CLAUDE_CODE_MAX_TOKENS, 'maxTokens');
        this.clock = options.clock ?? systemClock;
    }

    async code(task: CodingTask): Promise<CodingResult> {
        const {
            workspace, 
            context, 
            budget, 
        } = task;
        const signal = task.signal ?? context.run.signal;
        const instructions = await readRepositoryInstructions(workspace, undefined, { signal });
        const system = [
            SYSTEM_PROMPT,
            ...instructions.sources.map(({ path, content }) => `# ${path}\n\n${content}`),
        ].join('\n\n');
        const { expiresAt } = context.run;
        const timeoutMs = Math.min(
            EXEC_TIMEOUT_MAX_MS,
            budget?.timeoutMs ?? EXEC_TIMEOUT_MAX_MS,
            expiresAt ? expiresAt.getTime() - this.clock.now() - TIMEOUT_MARGIN_MS : EXEC_TIMEOUT_MAX_MS,
        );

        if (timeoutMs <= 0) {
            return {
                status: 'stuck',
                summary: 'The run has no time left for a coding task: raise the budget.timeoutMs of the agent.',
                diff: await workspaceDiff(workspace, { signal }),
            };
        }

        const handle = await issueRunToken(context, {
            provider: this.provider,
            models: [this.model],
            maxTokens: budget?.maxTokens ?? this.maxTokens,
            ttlMs: timeoutMs + TOKEN_MARGIN_MS,
        });
        let outcome: ClaudeCodeOutcome;

        try {
            outcome = await this.run(task, handle, system, timeoutMs, signal);
        } finally {
            // first: whatever the CLI left running spends nothing from here on
            await handle.close();
            reportUsage(context, await handle.usage());
        }

        const redact = (text: string) => text.replaceAll(handle.token, '[redacted]');

        return {
            status: outcome.status,
            summary: redact(outcome.summary),
            diff: redact(await workspaceDiff(workspace, { signal })),
        };
    }

    protected async run(
        {
            workspace, 
            task, 
            budget, 
        }: CodingTask,
        { url, token }: RunTokenHandle,
        system: string,
        timeoutMs: number,
        signal: AbortSignal,
    ): Promise<ClaudeCodeOutcome> {
        const result = await workspace.exec([
            'sh',
            '-c',
            SCRIPT,
            'sh',
            url,
            String(Buffer.byteLength(system)),
            String(Buffer.byteLength(task)),
            '--bare',
            '-p',
            '--model',
            this.model,
            '--output-format',
            'json',
            '--json-schema',
            RESULT_SCHEMA,
            '--max-turns',
            String(budget?.maxSteps ?? this.maxTurns),
            '--tools',
            TOOLS,
            '--allowedTools',
            TOOLS,
            '--permission-mode',
            'dontAsk',
            '--no-session-persistence',
        ], {
            stdin: `${token}\n${system}${task}`,
            timeoutMs,
            signal,
        });

        return readOutcome(result, timeoutMs);
    }
}

/**
 * Claude Code as the backend of `codingTaskTools()`. The app needs
 * `modelGatewayModule()`, the workspace an image with the CLI
 * (`ghcr.io/chamvi/sandbox-claude-code`).
 */
export function claudeCode(options: ClaudeCodeOptions): ICodingBackend {
    return new ClaudeCodeBackend(options);
}
