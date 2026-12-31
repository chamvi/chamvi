/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

/** Where the route is mounted below the app's `basePath`. */
export const MODEL_GATEWAY_PATH = '/model-gateway';

/** A request of a long session with images; the vendor's own limit is 32 MB. */
export const GATEWAY_BODY_LIMIT = 16 * 1024 * 1024;

/** Requests of one token per `REQUEST_WINDOW_MS`. */
export const REQUEST_MAX = 120;

export const REQUEST_WINDOW_MS = 60_000;

/** The most weight one use of the limit service holds. */
export const WEIGHT_MAX = 2 ** 31 - 1;

/** The scope the closed tokens are recorded in, by the hash of the token. */
export const CLOSED_SCOPE = 'model-gateway:closed';

/** Bytes per token, to estimate the input of a call whose answer named none. */
export const BYTES_PER_TOKEN = 4;

/** One text for everything about the token itself: a caller learns nothing about a token it does not own. */
export const TOKEN_REFUSED = 'The run token is not valid for this request.';

export const TOKENS_USED = 'The run token has used all its tokens.';

export const BODY_REFUSED = 'The request body cannot be read or is too large.';

export const KEY_REFUSED = 'The model provider refused the configured key.';

export const UPSTREAM_FAILED = 'The model provider cannot be reached.';
