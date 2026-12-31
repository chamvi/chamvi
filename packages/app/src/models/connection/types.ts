/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { IDestinationGuard } from '@chamvi/core';

/** The guard of stored destinations; undefined when private ones are allowed. Asked per use: a module may replace it after this one's setup. */
export type DestinationGuardSource = () => IDestinationGuard | undefined;
