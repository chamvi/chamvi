/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { App, Component } from 'vue';
import ConnectionPanel from './components/entities/connection/ConnectionPanel.vue';
import StatusBadge from './components/entities/connection/StatusBadge.vue';
import { APP_CONTEXT } from './core/context/constants.ts';
import { createModelsState } from './core/models/module.ts';
import BrandLogo from './components/utility/BrandLogo.vue';
import NavIcon from './components/utility/NavIcon.vue';
import StatusChip from './components/utility/StatusChip.vue';
import type { UiKitOptions } from './types.ts';

const COMPONENTS: Record<string, Component> = {
    BrandLogo,
    ConnectionPanel,
    NavIcon,
    StatusBadge,
    StatusChip,
};

export function installComponents(app: App, input?: boolean | string[]): void {
    if (input === undefined || input === false) {
        return;
    }

    for (const [name, component] of Object.entries(COMPONENTS)) {
        if (input === true || input.includes(name)) {
            app.component(name, component);
        }
    }
}

/**
 * The kit's Vue plugin. It installs no vuecs package: their theme manager
 * is first-install-wins, so the app (or `mountPage`) installs vuecs itself,
 * with its themes, first.
 */
export function install(app: App, options: UiKitOptions = {}): void {
    if (options.context) {
        app.provide(APP_CONTEXT, { ...options.context, models: createModelsState(options.context) });
    }

    installComponents(app, options.components);
}
