/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { ComputedRef, ShallowRef } from 'vue';
import type {
    ApiError,
    ConnectionTypeWire,
    ConnectionWire,
    UiPageWire,
} from '@chamvi/http-kit';

export type UiPages = {
    pages: ComputedRef<UiPageWire[]>;
    types: ShallowRef<ConnectionTypeWire[]>;
    typesLoaded: ShallowRef<boolean>;
    connections: ShallowRef<ConnectionWire[]>;
    /** Why the last read of `connections` failed: an empty list then says nothing about the app. */
    connectionsError: ShallowRef<ApiError | undefined>;
    loaded: ShallowRef<boolean>;
    refresh: () => Promise<void>;
};
