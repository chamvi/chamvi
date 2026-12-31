/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { Ref } from 'vue';
import type { ApiError, ModelsWire } from '@chamvi/http-kit';

/** `GET /models` as the signed-in principal gets it: one answer for the sidebar and every page. */
export interface IModelsState {
    /** Undefined until it answered, and for a principal it refuses. */
    readonly view: Readonly<Ref<ModelsWire | undefined>>;
    /** Why the last read failed. */
    readonly error: Readonly<Ref<ApiError | undefined>>;
    /**
     * Reads it again, or joins the read in progress; never rejects. A
     * principal who got a 403 is not asked for again.
     */
    refresh(): Promise<void>;
}
