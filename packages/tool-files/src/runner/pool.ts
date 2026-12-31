/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { EventEmitter, once } from 'node:events';
import { FILES_MAX_PROCESSES, FILES_MAX_WAITING } from '../tools/constants.ts';
import { runInterpreter } from './module.ts';
import type { InterpreterJob, InterpreterLimits, InterpreterOutcome } from './types.ts';

/** Bounds the interpreter processes of its owner, and the calls that wait for one. */
export class InterpreterPool {
    private running = 0;

    private readonly ended = new EventEmitter().setMaxListeners(FILES_MAX_WAITING);

    /** Runs the job once a process may start; `timeoutMs` counts from there. */
    async run(job: InterpreterJob, limits: InterpreterLimits): Promise<InterpreterOutcome> {
        limits.signal.throwIfAborted();

        while (this.running >= FILES_MAX_PROCESSES) {
            if (this.ended.listenerCount('end') >= FILES_MAX_WAITING) {
                return { type: 'failed', message: 'Too many files are being processed, try again later.' };
            }

            // rejects only when aborted; the run expects its own reason
            await once(this.ended, 'end', { signal: limits.signal }).catch(() => limits.signal.throwIfAborted());
        }

        this.running += 1;

        try {
            return await runInterpreter(job, limits);
        } finally {
            this.running -= 1;
            this.ended.emit('end');
        }
    }
}
