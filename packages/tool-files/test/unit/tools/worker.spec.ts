/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { execFile, fork, spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import {
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import type { ToolContext } from '@chamvi/core';
import { fileTools } from '@chamvi/tool-files';
import { runInterpreter } from '../../../src/runner/module.ts';
import { InterpreterPool } from '../../../src/runner/pool.ts';
import { FILES_MAX_PROCESSES, FILES_MAX_WAITING } from '../../../src/tools/constants.ts';
import type { InterpreterJob } from '../../../src/runner/types.ts';
import { callTool, toolContext } from '../../utils/context.ts';

async function select(ctx: ToolContext, files: Record<string, string>) {
    const encoder = new TextEncoder();
    const inputs = [];

    for (const [path, text] of Object.entries(files)) {
        const artifact = await ctx.artifacts.put({ mediaType: 'text/plain', data: encoder.encode(text) });

        inputs.push({ artifactId: artifact.id, path });
    }

    return inputs;
}

/** The longest pause of the host event loop while `work` runs. */
async function withLongestStall<T>(work: () => Promise<T>): Promise<{ result: T; stall: number }> {
    let last = performance.now();
    let stall = 0;
    const timer = setInterval(() => {
        const now = performance.now();

        stall = Math.max(stall, now - last);
        last = now;
    }, 10);

    try {
        const result = await work();

        stall = Math.max(stall, performance.now() - last);

        return { result, stall };
    } finally {
        clearInterval(timer);
    }
}

/** Never ends by itself: the interpreter's own limits are out of the way, so only the host can stop it. */
const ENDLESS: InterpreterJob = {
    command: 'while :; do :; done',
    files: {},
    commands: [],
    executionLimits: {
        maxLoopIterations: Number.MAX_SAFE_INTEGER,
        maxCommandCount: Number.MAX_SAFE_INTEGER,
        maxExecutionTimeMs: 600_000,
    },
    outputs: [],
    maxBytes: 10,
};

/** The interpreter processes this host has open. */
const children = () => process.getActiveResourcesInfo().filter((name) => name === 'ProcessWrap').length;

describe('interpreter isolation', () => {
    it('keeps the host event loop responsive and ends a command that ignores its deadline', async () => {
        const started = performance.now();
        const { result, stall } = await withLongestStall(() => runInterpreter(ENDLESS, { timeoutMs: 100, signal: new AbortController().signal }));

        expect(stall).toBeLessThan(1000);
        expect(performance.now() - started).toBeLessThan(5000);
        expect(result).toMatchObject({
            exitCode: 124, 
            stderr: expect.stringMatching(/deadline/), 
            outputs: [], 
        });
    });

    it('ends a stuck command as soon as the run is cancelled', async () => {
        const controller = new AbortController();
        const reason = new Error('cancelled while stuck');
        const started = performance.now();
        const running = runInterpreter(ENDLESS, { timeoutMs: 30_000, signal: controller.signal });
        const timer = setTimeout(() => controller.abort(reason), 500);

        await expect(running).rejects.toBe(reason);
        clearTimeout(timer);
        expect(performance.now() - started).toBeLessThan(2000);
    });

    it('leaves no stuck process behind when the host is killed', async () => {
        const runner = fileURLToPath(new URL('../../../src/runner/module.ts', import.meta.url));
        const host = spawn(process.execPath, ['--input-type=module', '-e', `
            const { runInterpreter } = await import(${JSON.stringify(runner)});
            await runInterpreter(${JSON.stringify(ENDLESS)}, { timeoutMs: 60_000, signal: new AbortController().signal });
        `], { stdio: 'ignore' });
        const child = await vi.waitFor(async () => {
            const { stdout } = await promisify(execFile)('pgrep', ['-P', String(host.pid)]);

            return Number(stdout);
        }, { timeout: 5_000, interval: 50 });

        // in its loop by then
        await sleep(500);
        expect(() => process.kill(child, 0)).not.toThrow();
        host.kill('SIGKILL');

        await vi.waitFor(() => expect(() => process.kill(child, 0)).toThrow('ESRCH'), { timeout: 5_000, interval: 50 });
    }, 15_000);

    it('ends itself when its host died before it could watch it', async () => {
        const worker = fileURLToPath(new URL('../../../src/runner/worker.ts', import.meta.url));
        // the pid of no parent it has: as after it was adopted
        const child = fork(worker, ['0'], {
            env: {}, 
            serialization: 'advanced', 
            stdio: ['ignore', 'ignore', 'ignore', 'ipc'], 
        });
        const ended = once(child, 'exit');

        try {
            child.send(ENDLESS);

            expect(await Promise.race([ended, sleep(5_000, 'still running', { ref: false })])).toEqual([null, 'SIGKILL']);
        } finally {
            child.kill('SIGKILL');
        }
    }, 15_000);

    it('reports a process that cannot start as a failure of the runner', async () => {
        const runner = fileURLToPath(new URL('../../../src/runner/module.ts', import.meta.url));
        // the host has no file descriptor left
        const { stdout } = await promisify(execFile)('sh', ['-c', 'ulimit -n 256; exec "$0" --input-type=module -e "$1"', process.execPath, `
            import { openSync } from 'node:fs';
            const { runInterpreter } = await import(${JSON.stringify(runner)});
            console.log('');
            try { for (;;) openSync('/dev/null'); } catch {}
            const outcome = await runInterpreter(${JSON.stringify(ENDLESS)}, { timeoutMs: 1_000, signal: new AbortController().signal });
            console.log(JSON.stringify(outcome));
        `]);

        expect(JSON.parse(stdout)).toMatchObject({ type: 'failed', cause: expect.stringContaining('EMFILE') });
    }, 15_000);

    it('reports heap exhaustion as a failed command instead of taking the host down', async () => {
        // A few large strings reach the limit fast; many small objects spend it in garbage collection.
        const command = 's=$(printf "%0100000d" 0); declare -a a; for i in $(seq 1 20000); do a[i]="$s$i"; done';
        const result = await callTool(fileTools(), { command }, toolContext('heap'));

        expect(result.exitCode).toBe(137);
        expect(result.stderr).toMatch(/memory/);
    });

    it('runs no command in the host process, which a thread out of memory can abort', async () => {
        const before = children();
        const running = runInterpreter({
            command: 'echo hi',
            files: {},
            commands: ['echo'],
            executionLimits: {},
            outputs: [],
            maxBytes: 10,
        }, { timeoutMs: 10_000, signal: new AbortController().signal });

        expect(children()).toBe(before + 1);
        expect(await running).toMatchObject({ exitCode: 0, stdout: 'hi\n' });
        // settled only once the process is gone
        expect(children()).toBe(before);
    });
});

describe('process limit', () => {
    it('refuses a command once enough of them wait, unless it is cancelled already', async () => {
        const controller = new AbortController();
        const reason = new Error('cancelled');
        const pool = new InterpreterPool();
        const start = (signal = controller.signal) => pool.run(ENDLESS, { timeoutMs: 30_000, signal });
        const accepted = Promise.allSettled(Array.from({ length: FILES_MAX_PROCESSES + FILES_MAX_WAITING }, () => start()));

        try {
            expect(await Promise.race([start(), sleep(2_000, 'waits')])).toMatchObject({
                type: 'failed',
                message: expect.stringMatching(/try again/),
            });
            await expect(start(AbortSignal.abort(reason))).rejects.toBe(reason);
        } finally {
            controller.abort(reason);
        }

        // none of them was refused
        expect(await accepted).toEqual(Array.from({ length: FILES_MAX_PROCESSES + FILES_MAX_WAITING }, () => ({ status: 'rejected', reason })));
    });

    it('starts a waiting command when another one ends, and drops a cancelled one', async () => {
        const pool = new InterpreterPool();
        const start = (job: InterpreterJob) => {
            const controller = new AbortController();
            const result = pool.run(job, { timeoutMs: 30_000, signal: controller.signal });

            // handled where it is awaited below
            result.catch(() => undefined);

            return { result, cancel: () => controller.abort(new Error('cancelled')) };
        };
        const noneLeft = () => vi.waitFor(() => expect(children()).toBe(0), { timeout: 5_000 });

        // the handles of an earlier test close a moment after its processes ended
        await noneLeft();

        const running = Array.from({ length: FILES_MAX_PROCESSES }, () => start(ENDLESS));
        const cancelled = start(ENDLESS);
        const next = start({
            ...ENDLESS,
            command: 'echo hi',
            commands: ['echo'],
            executionLimits: {},
        });

        try {
            expect(children()).toBe(FILES_MAX_PROCESSES);

            cancelled.cancel();
            await expect(cancelled.result).rejects.toThrow('cancelled');
            expect(children()).toBe(FILES_MAX_PROCESSES);

            running[0]!.cancel();
            expect(await next.result).toMatchObject({ exitCode: 0, stdout: 'hi\n' });
        } finally {
            for (const { cancel } of [...running, cancelled, next]) {
                cancel();
            }

            await Promise.allSettled(running.map(({ result }) => result));
        }

        // every slot is free again
        await noneLeft();

        const again = Array.from({ length: FILES_MAX_PROCESSES }, () => start(ENDLESS));

        expect(children()).toBe(FILES_MAX_PROCESSES);
        again.forEach(({ cancel }) => cancel());
        await Promise.allSettled(again.map(({ result }) => result));
    }, 15_000);
});

describe('record budgets', () => {
    const json = JSON.stringify(Array.from({ length: 20_000 }, (_, id) => ({
        id,
        group: id % 10,
        value: id % 100,
    })));
    const jsonLines = Array.from({ length: 20_000 }, (_, id) => JSON.stringify({ id, value: id % 100 })).join('\n');
    const csv = (rows: number) => `name,value\n${Array.from({ length: rows }, (_, id) => `row${id},${id % 100}`).join('\n')}\n`;

    it.each([
        ['jq filter', 'jq "map(select(.value > 10)) | length" in', json, '17800'],
        ['jq group', 'jq "group_by(.group) | length" in', json, '10'],
        ['jq lines', 'jq -c "select(.value > 10)" in | wc -l', jsonLines, '17800'],
        ['jq raw lines', 'jq -R . in | wc -l', jsonLines, '20000'],
        ['awk', 'awk -F, \'NR>1{s+=$2} END{print s}\' in', csv(20_000), '990000'],
        ['cut', 'cut -d, -f1 in | wc -l', csv(20_000), '20001'],
        ['shell loop', 'n=0; while read -r line; do n=$((n+1)); done < in; echo $n', csv(20_000), '20001'],
        ['xan beyond 100k rows', 'xan count in', csv(150_000), '150000'],
        ['awk beyond 100k rows', 'awk -F, \'NR>1{n++} END{print n}\' in', csv(150_000), '150000'],
    ])('processes realistic data below the byte limit: %s', async (_, command, text, expected) => {
        const ctx = toolContext('records');
        const inputs = await select(ctx, { in: text });
        const result = await callTool(fileTools(), { command, inputs }, ctx);

        expect(result.stderr).toBe('');
        expect(result.exitCode).toBe(0);
        expect(result.stdout.trim()).toBe(expected);
    });

    it('reports a document whose formatted form outgrows the filesystem as a failed command', async () => {
        const ctx = toolContext('pretty');
        const rows = [];

        for (let id = 0, size = 0; size < 5_200_000; id++) {
            const row = JSON.stringify({
                id,
                group: id % 10,
                name: `row${id}`,
            });

            rows.push(row);
            size += row.length + 1;
        }

        const inputs = await select(ctx, { in: `[${rows.join(',')}]` });
        const result = await callTool(fileTools(), { command: 'jq . in > out; wc -c out', inputs }, ctx);

        expect(result.exitCode).toBe(1);
        expect(result.stderr).toMatch(/filesystem byte limit/);
    });

    it('still stops a runaway loop within its budget', async () => {
        const result = await callTool(fileTools({ timeoutMs: 500 }), { command: 'while :; do :; done' }, toolContext('runaway'));

        expect(result.exitCode).not.toBe(0);
        expect(result.stderr).toMatch(/too many commands|deadline/);
    });
});
