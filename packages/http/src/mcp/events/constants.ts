/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { StepPosition } from './types.ts';

export const RUN_UPDATED_EVENT = 'run.updated';

export const RUN_STEP_EVENT = 'run.step';

/** The `run.step` cursor before the first step: subscribing with it replays every step. */
export const RUN_STEP_START = '-1';

/**
 * How long the SDK remembers a poll subscription after its last poll. Nothing
 * is lost when it forgets one: the client brings its cursor.
 */
export const POLL_LEASE_MS = 30_000;

/**
 * The SDK's own cap, as a multiple of `stream.maxOpen`: it counts remembered
 * polls too and gives one principal a quarter, so the plain value would let
 * polls take the room of push streams, which `acquireStreamSlot()` bounds.
 */
export const SUBSCRIPTIONS_PER_STREAM = 4;

/** The steps one check returns when the SDK names no limit. */
export const RUN_STEP_PAGE = 100;

/** The position before every step, cursor `-1`. */
export const NO_STEP: StepPosition = { index: -1, count: 1 };
