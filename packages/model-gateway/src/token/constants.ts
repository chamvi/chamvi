/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

/** What a run token starts with: names it in a log or a secret scan. */
export const RUN_TOKEN_PREFIX = 'chamvi_run_';

/** The AAD of the data key and of the payload: nothing else the keyring sealed opens as a run token. */
export const RUN_TOKEN_AAD = 'model-gateway:run-token';
