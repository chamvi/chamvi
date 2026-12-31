/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { InvalidAgentDefinitionError } from '@chamvi/core';
import { describe, expect, it } from 'vitest';
import { claudeCode } from '@chamvi/coding-claude-code';
import { TOKEN, answer, runTask } from '../../utils/setup.ts';

/** The content `claude` wrote into `name`, from the diff. */
function written(diff: string, name: string): string {
    const [, file = ''] = diff.split(`+++ b/${name}\n`);

    return file.split('\ndiff --git ')[0]!
        .split('\n')
        .filter((line) => line.startsWith('+') && !line.startsWith('+++'))
        .map((line) => line.slice(1))
        .join('\n');
}

const DONE = answer({ status: 'done', summary: 'did it' });

describe('claudeCode()', () => {
    it('answers with what the CLI reports and the diff, and counts the tokens for the run', async () => {
        const outcome = await runTask({ claude: `echo b >> a.txt\n${DONE}` });

        expect(outcome.result).toEqual({
            status: 'done', 
            summary: 'did it', 
            diff: expect.stringContaining('+b'), 
        });
        expect(outcome.run).toMatchObject({ status: 'completed', usage: { inputTokens: 40, outputTokens: 2 } });
        // closed before the count is read
        expect(outcome.calls).toEqual(['issue', 'close', 'usage']);
        expect(outcome.issued).toEqual([{
            provider: 'claude',
            models: ['claude-x'],
            maxTokens: 10_000_000,
            ttlMs: 1_830_000,
        }]);
    });

    it('hands the token to the environment of the CLI only, the task on stdin, the guidance in a file', async () => {
        const { result } = await runTask({
            task: 'fix it\nwith "care" $HOME ü',
            claude: [
                'printf "%s\\n" "$ANTHROPIC_BASE_URL" "$CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC" > env.txt',
                '[ "$ANTHROPIC_API_KEY" = chamvi_run_test-token ] && echo yes > key.txt',
                'printf "%s\\n" "$@" > args.txt',
                'cat > task.txt',
                'while [ "$1" != --append-system-prompt-file ]; do shift; done; cp "$2" system.txt',
                DONE,
            ].join('\n'),
        });
        const { diff } = result!;

        expect(written(diff, 'env.txt')).toBe('http://gateway.test/model-gateway/claude\n1');
        expect(written(diff, 'key.txt')).toBe('yes');
        expect(written(diff, 'task.txt')).toBe('fix it\nwith "care" $HOME ü');
        expect(written(diff, 'system.txt')).toContain('The task may have been started before');
        expect(written(diff, 'system.txt')).toContain('# AGENTS.md\n\nUse tabs.');

        const args = written(diff, 'args.txt');

        expect(args).not.toContain(TOKEN);
        expect(args.split('\n')).toEqual(expect.arrayContaining(['--bare', '-p', 'claude-x', 'dontAsk', '--no-session-persistence', '200']));
    });

    it('names the token in no text it returns', async () => {
        const { result } = await runTask({ claude: `echo "$ANTHROPIC_API_KEY" > leak.txt\n${answer({ status: 'done', summary: `the key is ${TOKEN}` })}` });

        expect(JSON.stringify(result)).not.toContain(TOKEN);
        expect(result).toMatchObject({ summary: 'the key is [redacted]', diff: expect.stringContaining('+[redacted]') });
    });

    it.each([
        ['the CLI says so', answer({ status: 'stuck', summary: 'no idea' }), 'no idea'],
        ['the API refused', `${answer(undefined, { is_error: true, result: 'API Error: 403 The run token has used all its tokens.' })}\nexit 1`, 'exit code 1: API Error: 403 The run token has used all its tokens.'],
        ['the turns ran out', `${answer(undefined, { is_error: true, subtype: 'error_max_turns' })}\nexit 1`, 'exit code 1 (error_max_turns): no message'],
        ['the exit code is not 0', `${DONE}\nexit 3`, 'exit code 3'],
        ['an error comes with a result', answer({ status: 'done', summary: 'x' }, { is_error: true }), 'exit code 0'],
        ['the result has another form', answer({ status: 'fine' }), 'exit code 0'],
        ['the result is unreadable', 'echo nonsense; echo why >&2', 'exit code 0: why'],
        ['the image has no CLI', '', 'use ghcr.io/chamvi/sandbox-claude-code'],
    ])('is stuck, with the reason and the diff, when %s', async (_, claude, reason) => {
        const {
            result, 
            calls, 
            run, 
        } = await runTask({ claude: claude && `echo b >> a.txt\n${claude}` });

        expect(result).toMatchObject({ status: 'stuck', summary: expect.stringContaining(reason) });
        expect(run.status).toBe('completed');
        expect(calls).toEqual(['issue', 'close', 'usage']);

        if (claude) {
            expect(result!.diff).toContain('+b');
        }
    });

    it('takes at most what the run has left, and is stuck past it', async () => {
        const { result, issued } = await runTask({ claude: 'echo b >> a.txt\nsleep 30', timeoutMs: 61_000 });

        expect(issued).toMatchObject([{ ttlMs: 31_000 }]);
        expect(result).toMatchObject({
            status: 'stuck', 
            summary: expect.stringContaining('did not finish'), 
            diff: expect.stringContaining('+b'), 
        });
    });

    it('starts nothing when the run has no time left', async () => {
        const { result, issued } = await runTask({ timeoutMs: 60_000 });

        expect(issued).toEqual([]);
        expect(result).toMatchObject({ status: 'stuck', summary: expect.stringContaining('raise the budget.timeoutMs') });
    });

    it('passes the limits on, and refuses ones that are none', async () => {
        const { result, issued } = await runTask({ claude: `printf "%s\\n" "$@" > args.txt\n${DONE}`, options: { maxTurns: 7, maxTokens: 99 } });

        expect(written(result!.diff, 'args.txt')).toContain('--max-turns\n7\n');
        expect(issued).toMatchObject([{ maxTokens: 99 }]);

        for (const options of [{ model: 'claude-x' }, { model: 'claude/' }, { model: 'a/b', maxTurns: 0 }, { model: 'a/b', maxTokens: 1.5 }]) {
            expect(() => claudeCode(options)).toThrow(InvalidAgentDefinitionError);
        }
    });
});
