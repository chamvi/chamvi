/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { fork } from 'node:child_process';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FILES_WORKER_GRACE_MS, FILES_WORKER_HEAP_MB } from '../tools/constants.ts';
import { withProcessSlot } from './slots.ts';
import type {
    InterpreterJob,
    InterpreterLimits,
    InterpreterOutcome,
} from './types.ts';

// worker.ts beside this source under type stripping (tests), worker.mjs beside the built entry.
const WORKER_PATH = fileURLToPath(new URL(`./worker${extname(import.meta.url)}`, import.meta.url));
const MAX_TIMER_MS = 2_147_483_647;
/** How a process ends that ran out of memory: V8 aborts (a trap on some platforms), the kernel kills. */
const OUT_OF_MEMORY_SIGNALS: (NodeJS.Signals | null)[] = ['SIGABRT', 'SIGTRAP', 'SIGKILL'];

function killed(exitCode: number, stderr: string): InterpreterOutcome {
    return {
        type: 'completed',
        exitCode,
        stdout: '',
        stderr,
        outputs: [],
    };
}

/**
 * Runs one job in its own process, after a wait while `FILES_MAX_PROCESSES` run
 * (`timeoutMs` counts from its start). The interpreter checks its limits only
 * between operations, so a single long operation would otherwise hold the
 * host event loop and every lease renewal on it; killing the process is
 * the only preemption there is. Not a worker thread: V8 may abort the whole
 * process when a thread reaches its heap limit.
 */
export function runInterpreter(job: InterpreterJob, limits: InterpreterLimits): Promise<InterpreterOutcome> {
    return withProcessSlot(limits.signal, () => runProcess(job, limits));
}

function runProcess(job: InterpreterJob, { timeoutMs, signal }: InterpreterLimits): Promise<InterpreterOutcome> {
    return new Promise((resolve, reject) => {
        signal.throwIfAborted();

        const child = fork(WORKER_PATH, [String(process.pid)], {
            env: {},
            execArgv: [`--max-old-space-size=${FILES_WORKER_HEAP_MB}`],
            serialization: 'advanced',
            // V8 prints its report of an exhausted heap
            stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
        });
        let finish: (() => void) | undefined;

        // Settles only after the process is gone, so drain never leaves one behind.
        const settle = (fn: () => void) => {
            if (finish) {
                return;
            }

            finish = fn;
            clearTimeout(timer);
            signal.removeEventListener('abort', onAbort);

            if (child.pid === undefined || child.exitCode !== null || child.signalCode !== null) {
                fn();
            } else {
                child.once('exit', fn);
                child.kill('SIGKILL');
            }
        };
        const fail = (cause: string) => settle(() => resolve({
            type: 'failed',
            message: 'File processing failed.',
            cause,
        }));
        const onAbort = () => settle(() => reject(signal.reason));
        const timer = setTimeout(() => {
            settle(() => resolve(killed(124, `process_files: execution exceeded the ${timeoutMs} ms deadline.\n`)));
        }, Math.min(timeoutMs + FILES_WORKER_GRACE_MS, MAX_TIMER_MS));

        signal.addEventListener('abort', onAbort, { once: true });

        child.once('message', (outcome) => settle(() => resolve(outcome as InterpreterOutcome)));
        child.once('exit', (code, exitSignal) => {
            if (OUT_OF_MEMORY_SIGNALS.includes(exitSignal)) {
                settle(() => resolve(killed(137, `process_files: the interpreter exceeded its ${FILES_WORKER_HEAP_MB} MiB memory limit.\n`)));
            } else {
                fail(`The interpreter process exited with ${exitSignal ?? `code ${code}`}.`);
            }
        });
        // also a job that could not be sent, and a process that could not start
        child.on('error', (cause) => fail(String(cause)));
        // a process that could not start may have no channel
        child.once('spawn', () => child.send(job));
    });
}
