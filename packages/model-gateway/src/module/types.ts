/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { Env } from '@chamvi/app';

export type ModelGatewayModuleOptions = {
    /** Where a sandbox reaches the app, its base path included; default `MODEL_GATEWAY_URL`, else `PUBLIC_URL` and the base path. */
    url?: string;
    /** Default `process.env`, read when the factory is called. */
    env?: Env;
};
