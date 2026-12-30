/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    afterAll,
    afterEach,
    beforeAll,
    beforeEach,
    describe,
    expect,
    it,
} from 'vitest';
import { verifyRepository } from '@chamvi/coding';
import type { BashResult, ReadFileResult, VerifyRepositoryResult } from '@chamvi/coding';
import { ValidationError } from '@chamvi/errors';
import type { IWorkspace } from '@chamvi/sandbox';
import type { GitFixture } from '@chamvi/test-kit';
import { createFixture, setupCoding } from '../../../utils/setup.ts';
import type { CodingSetup } from '../../../utils/setup.ts';

let fixture: GitFixture;
let s: CodingSetup;

beforeAll(async () => {
    fixture = await createFixture();
});
afterAll(async () => {
    await fixture.cleanup();
});
beforeEach(async () => {
    s = await setupCoding(fixture, { verifyRepository: true });
});
afterEach(async () => {
    await s.cleanup();
});

/** Makes the workspace an npm repository whose scripts each run a file of that name. */
async function writeScripts(scripts: Record<string, string>) {
    await s.workspace.writeFile('package.json', JSON.stringify({
        name: 'x',
        version: '1.0.0',
        scripts: Object.fromEntries(Object.keys(scripts).map((name) => [name, `node ${name}.js`])),
    }));

    for (const [name, source] of Object.entries(scripts)) {
        await s.workspace.writeFile(`${name}.js`, source);
    }
}

const resultsOf = (result: VerifyRepositoryResult) => Object.fromEntries(result.checks.map((check) => [check.name, check.result]));

describe('verify_repository', () => {
    it('runs every check and shows the output of the failed ones only', async () => {
        await writeScripts({
            lint: 'console.log("clean");',
            test: 'console.log("expected 3"); console.error("1 failing"); process.exit(3);',
            build: 'console.log("built");',
        });

        const result = await s.call<VerifyRepositoryResult>('verify_repository', {});

        expect(result.ok).toBe(false);
        expect(resultsOf(result)).toEqual({
            'npm, else mise use -g node@lts': 'passed',
            'npm install --no-package-lock': 'passed',
            'npm run lint': 'passed',
            'npm run test': 'failed',
            'npm run build': 'passed',
        });
        expect(result.checks[2]).toEqual({
            name: 'npm run lint', 
            result: 'passed', 
            durationMs: expect.any(Number), 
        });
        expect(result.checks[3]).toMatchObject({ exitCode: 3 });
        expect(result.checks[3]!.stdout).toContain('expected 3');
        expect(result.checks[3]!.stderr).toContain('1 failing');
    });

    it('is ok when every check passed', async () => {
        await writeScripts({ test: '' });

        await expect(s.call('verify_repository', {})).resolves.toMatchObject({ ok: true });
    });

    it('is not ok when it found nothing to check', async () => {
        await s.workspace.exec(['rm', 'package.json']);

        await expect(s.call('verify_repository', {})).resolves.toEqual({ ok: false, checks: [] });
    });

    it('shows the end of a long output and names the log that holds all of it', async () => {
        await writeScripts({ test: 'for (let i = 0; i < 20000; i++) { console.log("line " + i); } console.log("the reason"); process.exitCode = 1;' });

        const { checks } = await s.call<VerifyRepositoryResult>('verify_repository', {});
        const check = checks.at(-1)!;

        expect(check.stdout!.length).toBeLessThanOrEqual(4_000);
        expect(check.stdout).toContain('the reason');

        const log = await s.call<ReadFileResult>('read_file', { path: check.stdoutLog, limit: 5 });

        expect(log.content).toContain('> node test.js');
    });

    it('runs as on CI, without what bash exported or its working directory', async () => {
        await writeScripts({ test: 'console.log(process.env.CI, process.env.NODE_ENV, process.cwd() === process.env.INIT_CWD); process.exit(1);' });
        await s.call('bash', { command: 'export NODE_ENV=production; cd src' });

        const { checks } = await s.call<VerifyRepositoryResult>('verify_repository', {});

        expect(checks.at(-1)!.stdout).toContain('true undefined true');

        // and it leaves the state of bash as it was
        const after = await s.call<BashResult>('bash', { command: 'echo "$NODE_ENV:$CI"' });

        expect(after.stdout).toMatch(/^production:/);
        expect(after.cwd).toBe('/workspace/src');
    });

    it('spends one deadline over all checks', async () => {
        await writeScripts({ lint: 'console.log("started"); setInterval(() => {}, 1000);', test: '' });

        const result = await s.call<VerifyRepositoryResult>('verify_repository', { timeoutMs: 6_000 });

        expect(result.ok).toBe(false);
        expect(result.checks.at(-2)).toMatchObject({ name: 'npm run lint', result: 'timed out' });
        expect(result.checks.at(-2)!.stdout).toContain('started');
        expect(result.checks.at(-1)).toEqual({ name: 'npm run test', result: 'not run' });
    });

    it('redacts what the workspace redacts', async () => {
        await writeScripts({ test: 'console.log("tok" + "en-1"); process.exit(1);' });

        const redacting = new Proxy(s.workspace, {
            get: (target, key) => {
                if (key === 'redact') {
                    return (text: string) => text.replaceAll('token-1', '[redacted]');
                }

                const value = Reflect.get(target, key, target);

                return typeof value === 'function' ? value.bind(target) : value;
            },
        });
        const { checks } = await verifyRepository(redacting);

        expect(checks.at(-1)!.stdout).toContain('[redacted]');
        expect(checks.at(-1)!.stdout).not.toContain('token-1');
    });

    it('rejects when the workspace fails instead of finding nothing', async () => {
        const broken = {
            exec: async () => {
                throw new TypeError('gone'); 
            }, 
        } as unknown as IWorkspace;

        await expect(verifyRepository(broken)).rejects.toThrow('gone');
    });

    it('stops when the call is aborted', async () => {
        await writeScripts({ test: 'setInterval(() => {}, 1000);' });

        const controller = new AbortController();
        const call = s.call('verify_repository', {}, undefined, controller.signal);

        controller.abort(new TypeError('stop'));

        await expect(call).rejects.toThrow();
    });

    it.each([0, -1, 1.5, '5', 1_800_001])('refuses timeoutMs %s', async (timeoutMs) => {
        await expect(s.call('verify_repository', { timeoutMs })).rejects.toThrow(ValidationError);
        await expect(verifyRepository(s.workspace, { timeoutMs: timeoutMs as number })).rejects.toThrow(ValidationError);
    });
});
