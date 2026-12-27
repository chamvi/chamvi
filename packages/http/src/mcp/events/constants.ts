/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

export const RUN_UPDATED_EVENT = 'run.updated';

export const RUN_STEP_EVENT = 'run.step';

/** The `run.step` cursor before the first step: subscribing with it replays every step. */
export const RUN_STEP_START = '-1';

/** The steps one check returns when the SDK names no limit. */
export const RUN_STEP_PAGE = 100;
