/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { Env } from '@chamvi/app';
import { envString } from '@chamvi/app';

/** Whether `url` names the machine itself: inside a container or a pod that is the sandbox, not the app. */
export function isLoopbackUrl(url: string): boolean {
    const { hostname } = new URL(url);

    return hostname === 'localhost' || hostname === '[::1]' || hostname.startsWith('127.');
}

/** Whether workspaces run elsewhere than the app, as far as env says; a provider given in code is not seen. */
export function isRemoteSandbox(env: Env): boolean {
    const provider = envString(env, 'SANDBOX_PROVIDER');

    return provider !== undefined && provider !== 'local';
}
