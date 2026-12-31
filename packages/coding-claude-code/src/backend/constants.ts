/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

export const CLAUDE_CODE_MAX_TURNS = 200;

/** Each turn sends the whole session again, most of it read from the provider's cache. */
export const CLAUDE_CODE_MAX_TOKENS = 10_000_000;

/** Kept of the run's timeout for what follows the task: the diff and an answer to the model. */
export const TIMEOUT_MARGIN_MS = 60_000;

/** How much longer than the CLI its token may live: the workspace starts it a moment later. */
export const TOKEN_MARGIN_MS = 30_000;

/** Of an error text in a summary. */
export const REASON_MAX_CHARS = 1_000;

/** The CLI's built-in tools it may use, without asking; one a version lacks is ignored. */
export const TOOLS = 'Bash,Read,Edit,Write,Glob,Grep';

export const RESULT_SCHEMA = JSON.stringify({
    type: 'object',
    properties: {
        status: {
            type: 'string', 
            enum: ['done', 'stuck'], 
            description: 'done: the task is solved and checked. stuck: it is not.', 
        },
        summary: { type: 'string', description: 'What you changed and how you checked it, or what kept you from it. At most 20 lines.' },
    },
    required: ['status', 'summary'],
    additionalProperties: false,
});

/** Appended to the CLI's system prompt, the repository's guidance after it. */
export const SYSTEM_PROMPT = [
    'You work on your own in a disposable checkout: nobody can answer a question or approve a step.',
    'The task may have been started before, also by you: look at git status, git log and git diff first and continue from what is there.',
    'Do not push and do not open pull requests; whoever gave you the task does so after a review.',
    'Leave the changes in the working tree, or commit them when the repository\'s guidance asks for it. Leave no process running.',
].join('\n');

/**
 * `sh -c SCRIPT sh <base url> <bytes of the system prompt> <bytes of the
 * task> <claude arguments...>`. stdin holds the token as its first line, then
 * the two texts: an argument would show in `ps`, and `exec` takes no
 * environment. The texts are read by length, since a pod's stdin has no
 * end, and at once, since a `head` may read past its count.
 * Only the CLI gets the token. Its result goes to a file, so nothing a tool
 * prints can mix with it, and is printed once the CLI ended.
 */
export const SCRIPT = [
    'IFS= read -r key || exit 1',
    'umask 077',
    'd=$(mktemp -d) || exit 1',
    'trap \'rm -rf "$d"\' EXIT',
    'head -c "$(($2 + $3))" > "$d/in" && head -c "$2" "$d/in" > "$d/system.md" && tail -c "$3" "$d/in" > "$d/task.md" || exit 1',
    'url=$1; shift 3',
    'ANTHROPIC_BASE_URL=$url ANTHROPIC_API_KEY=$key CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1 ' +
    'claude "$@" --append-system-prompt-file "$d/system.md" < "$d/task.md" > "$d/result.json" 2> "$d/error.log"',
    's=$?',
    'cat "$d/result.json"',
    `tail -c ${REASON_MAX_CHARS} "$d/error.log" >&2`,
    'exit $s',
].join('\n');
