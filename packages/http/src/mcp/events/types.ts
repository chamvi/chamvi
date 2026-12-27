/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

/** The arguments of a `run.updated` or `run.step` subscription; internal. */
/** How far a subscriber read a run's steps: those before `index`, and the first `count` of that index. */
export type StepPosition = {
    index: number;
    count: number;
};

export type RunEventArgs = {
    runId: string;
};
