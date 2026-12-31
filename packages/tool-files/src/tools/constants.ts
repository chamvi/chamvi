/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { CommandName } from 'just-bash';

export const FILES_MAX_BYTES = 5_242_880;
export const FILES_MAX_FILES = 16;
export const FILES_TIMEOUT_MS = 30_000;

export const FILES_MAX_COMMAND_BYTES = 16_384;
export const FILES_MAX_DIAGNOSTIC_BYTES = 65_536;
export const FILES_FILESYSTEM_OVERHEAD_BYTES = 65_536;
/** Headroom after the interpreter's own deadline, covering process startup, before the process is killed. */
export const FILES_WORKER_GRACE_MS = 2_000;
export const FILES_WORKER_HEAP_MB = 512;
/** Interpreter processes at once per `fileTools()` call; bounds their heaps to 2 GiB together. */
export const FILES_MAX_PROCESSES = 4;
/** Calls that may wait for a process, each holding its input bytes; one more is refused. */
export const FILES_MAX_WAITING = 16;

/** Count budgets sized for the byte limit: hardened defaults stop near 10,000 records, a fraction of 5 MiB. */
export const FILES_RECORD_BUDGETS = {
    maxCommandCount: 1_000_000,
    maxLoopIterations: 1_000_000,
    maxAwkIterations: 1_000_000,
    maxSedIterations: 1_000_000,
    maxJqIterations: 1_000_000,
    maxQueryElements: 1_000_000,
    maxArrayElements: 1_000_000,
    maxCsvRows: 1_000_000,
    maxCsvCells: 10_000_000,
    maxWorkUnits: 100_000_000,
};

export const FILES_COMMANDS: CommandName[] = [
    'awk',
    'base64',
    'basename',
    'cat',
    'column',
    'comm',
    'cp',
    'cut',
    'diff',
    'dirname',
    'echo',
    'env',
    'expand',
    'find',
    'fold',
    'grep',
    'head',
    'help',
    'join',
    'jq',
    'ls',
    'mkdir',
    'mv',
    'nl',
    'paste',
    'printf',
    'pwd',
    'rev',
    'rg',
    'rm',
    'rmdir',
    'sed',
    'seq',
    'sort',
    'split',
    'tail',
    'tee',
    'touch',
    'tr',
    'uniq',
    'wc',
    'xan',
    'xargs',
    'yq',
];
