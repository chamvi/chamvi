/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { IWorkspace } from '@chamvi/sandbox';
import { EXEC_TIMEOUT_MS } from '@chamvi/sandbox';
import { EMPTY_TREE, OUTPUT_LOG_MAX_BYTES } from './constants.ts';
import { gitFailure } from './helpers/index.ts';
import { runCommand } from './shell.ts';

/**
 * Prints the diff of the working tree against `base`. In a subshell, so
 * nothing of it stays in the shell the `bash` tool keeps, and on a copy of
 * the index, so untracked files count without being staged for the agent.
 */
function diffCommand(base: string): string {
    return [
        '(',
        '  set -e',
        '  i=$(mktemp -d)',
        '  trap \'rm -rf "$i"\' EXIT',
        '  o=$(git rev-parse --git-path index)',
        '  if [ -f "$o" ]; then cp "$o" "$i/index"; fi',
        '  export GIT_INDEX_FILE="$i/index"',
        '  git add --all >/dev/null',
        `  git diff --cached --no-color --no-ext-diff --no-textconv ${base}`,
        ')',
    ].join('\n');
}

/**
 * Everything that changed since the workspace was checked out: commits,
 * staged, unstaged and untracked files (ignored ones not), as one unified
 * diff. A long one is cut in the middle like the output of `bash` and names
 * the log that holds the whole of it.
 */
export async function workspaceDiff(workspace: IWorkspace, options: { signal: AbortSignal }): Promise<string> {
    const result = await runCommand(workspace, {
        command: diffCommand(workspace.info.commit ?? EMPTY_TREE),
        cwd: '.',
        timeoutMs: EXEC_TIMEOUT_MS,
        signal: options.signal,
        outputLogMaxBytes: OUTPUT_LOG_MAX_BYTES,
    });

    if (result.exitCode !== 0) {
        throw gitFailure('git diff', result);
    }

    return result.stdout;
}
