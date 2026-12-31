/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

export const DEFAULT_UI_BASE_PATH = '/ui';

/** @internal Lower case only: routup matches case-insensitively and the path is echoed into `<base>`. */
export const UI_BASE_PATH_PATTERN = /^(?:\/[a-z0-9._~-]+)+$/;
