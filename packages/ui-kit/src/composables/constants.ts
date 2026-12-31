/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { InjectionKey } from 'vue';
import type { UiPages } from './types.ts';

/** @internal The lists a page reads, shared with the `AppShell` inside it. */
export const UI_PAGES: InjectionKey<UiPages> = Symbol('chamvi:ui-pages');
