/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { Tool } from 'ai';
import { SandboxError, defineTool } from '@chamvi/core';
import { EXEC_TIMEOUT_MAX_MS } from '@chamvi/sandbox';
import type { IWorkspace } from '@chamvi/sandbox';
import { OUTPUT_LOG_MAX_BYTES } from '../constants.ts';
import {
    inputObject,
    objectSchema,
    optionalInteger,
    signalOf,
    workspaceOf,
} from '../helpers/index.ts';
import { runCommand } from '../shell.ts';
import type {
    BashResult,
    CodingWorkspaces,
    VerifyCheck,
    VerifyRepositoryOptions,
    VerifyRepositoryResult,
} from '../types.ts';
import {
    EXISTING_FILES_SCRIPT,
    VERIFY_FILES,
    VERIFY_INNER_SCRIPT,
    VERIFY_OUTPUT_MAX_CHARS,
    VERIFY_TEXT_FILES,
    VERIFY_TIMEOUT_MS,
} from './constants.ts';
import { detectVerifyCommands } from './detect.ts';
import type { RootFiles } from './types.ts';

type VerifyRepositoryInput = {
    timeoutMs?: number;
    workspace?: string;
};

async function readRootFiles(workspace: IWorkspace, signal: AbortSignal): Promise<RootFiles> {
    const listed = await workspace.exec(['sh', '-c', EXISTING_FILES_SCRIPT, 'sh', ...VERIFY_FILES], { signal });

    if (listed.exitCode !== 0) {
        throw new SandboxError(`cannot list the root files: exit code ${listed.exitCode}: ${listed.stderr.trim().slice(0, 500)}`);
    }

    const files: Record<string, string> = {};

    for (const file of listed.stdout.split('\n').filter(Boolean)) {
        files[file] = VERIFY_TEXT_FILES.includes(file) ? await workspace.readFile(file) : '';
    }

    return files;
}

function verifyCheckOf(name: string, run: BashResult): VerifyCheck {
    if (run.exitCode === 0 && !run.timedOut && !run.outputCapped) {
        return {
            name, 
            result: 'passed', 
            durationMs: run.durationMs, 
        };
    }

    return {
        name,
        result: run.timedOut ? 'timed out' : 'failed',
        durationMs: run.durationMs,
        exitCode: run.exitCode,
        stdout: run.stdout.slice(-VERIFY_OUTPUT_MAX_CHARS),
        stderr: run.stderr.slice(-VERIFY_OUTPUT_MAX_CHARS),
        stdoutLog: run.stdoutLog,
        stderrLog: run.stderrLog,
    };
}

/**
 * Builds and tests the repository in `workspace` with the commands its root
 * files name, one after the other within one deadline. A failed check does
 * not stop the later ones. `ok` is false when nothing was found to check.
 */
export async function verifyRepository(workspace: IWorkspace, options: VerifyRepositoryOptions = {}): Promise<VerifyRepositoryResult> {
    const signal = options.signal ?? new AbortController().signal;
    let left = optionalInteger(options.timeoutMs, 'timeoutMs', 1, EXEC_TIMEOUT_MAX_MS) ?? VERIFY_TIMEOUT_MS;
    const checks: VerifyCheck[] = [];

    for (const { name, command } of detectVerifyCommands(await readRootFiles(workspace, signal))) {
        if (left < 1) {
            checks.push({ name, result: 'not run' });

            continue;
        }

        const run = await runCommand(workspace, {
            script: VERIFY_INNER_SCRIPT,
            command,
            timeoutMs: left,
            signal,
            outputLogMaxBytes: options.outputLogMaxBytes ?? OUTPUT_LOG_MAX_BYTES,
        });

        left = run.timedOut ? 0 : Math.floor(left - run.durationMs);
        checks.push(verifyCheckOf(name, run));
    }

    return { ok: checks.length > 0 && checks.every((check) => check.result === 'passed'), checks };
}

export function verifyRepositoryTool(workspaces: CodingWorkspaces, outputLogMaxBytes: number): Tool<VerifyRepositoryInput, VerifyRepositoryResult> {
    return defineTool<VerifyRepositoryInput, VerifyRepositoryResult>({
        trust: { taint: true },
        description: 'Build and test the repository in the workspace: detects its commands from the root files (mise tasks, npm, Cargo, Go, sbt, ' +
            'Maven, Gradle), installs missing tools and dependencies, then runs lint, typecheck, test and build where they exist. ' +
            'Each check is passed, failed, timed out or not run (no time left); one that did not pass shows the end of its output, ' +
            'the whole of it is in stdoutLog and stderrLog (read them with read_file, grep or bash). ' +
            'It fixes nothing. ok: false with no checks means it found no command it knows: use bash. ' +
            'It does not see variables exported in bash.',
        inputSchema: objectSchema<VerifyRepositoryInput>({
            timeoutMs: {
                type: 'integer',
                minimum: 1,
                maximum: EXEC_TIMEOUT_MAX_MS,
                description: `Time for all checks together, in milliseconds. Default ${VERIFY_TIMEOUT_MS}.`,
            },
        }),
        execute: async (input, { context, abortSignal }) => {
            const body = inputObject(input);
            const timeoutMs = optionalInteger(body.timeoutMs, 'timeoutMs', 1, EXEC_TIMEOUT_MAX_MS);
            const workspace = await workspaceOf(workspaces, body, context);

            return verifyRepository(workspace, {
                timeoutMs, 
                signal: signalOf(abortSignal, context), 
                outputLogMaxBytes, 
            });
        },
    });
}
