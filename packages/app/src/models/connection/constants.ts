/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { HttpModels } from '@chamvi/http';
import { TypedToken } from 'eldin';

/** What `/models` shows, built by the engine module for the http module (internal, not exported). */
export const HTTP_MODELS = new TypedToken<HttpModels>('chamvi.http-models');

/** The connection type of a stored model provider; its stored name is `model-provider-<name>`. */
export const MODEL_PROVIDER_CONNECTION_TYPE = 'model-provider';

/** The type listed for a provider given as an object (createApp's `models`): it has no settings to show or test. */
export const CUSTOM_PROVIDER_TYPE = 'custom';

/** The least time between two reads of the stored providers a model string nobody knows asks for. */
export const MODEL_REFRESH_INTERVAL_MS = 1_000;

/** How long such a read may take: a run waits for it. */
export const MODEL_REFRESH_TIMEOUT_MS = 10_000;

/** The code of a failed provider test. */
export const MODEL_PROVIDER_REQUEST_ERROR_CODE = 'model_provider_request';
