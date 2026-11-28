<script setup lang="ts">
/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { useColorMode } from '@vuecs/design';
import { Permission } from '@chamvi/access';
import { computed } from 'vue';
import type { MeWire } from '@chamvi/http-kit';
import { useAppContext } from '../../core/context/module.ts';
import BrandLogo from './BrandLogo.vue';
import { useUiPages } from '../../composables/index.ts';
import NavIcon from './NavIcon.vue';
import type { IconName } from './types.ts';

const props = defineProps<{
    principal?: MeWire;
    /** The open item: a fixed item's key (`agents`, `runs`, ...) or a page's slug. */
    current?: string;
    /** A host with a router takes the fixed items' clicks; without it they are plain links. */
    navigate?: (path: string) => void;
    /** A count on a fixed item, by its key. */
    badges?: Record<string, number>;
    /** `@sign-out`: a host that listens signs out itself; without one the shell does and goes to the login. */
    onSignOut?: () => void;
}>();

const { config, session } = useAppContext();
const {
    pages, 
    types, 
    connections, 
} = useUiPages();
const { host } = globalThis.location;
const colorMode = useColorMode();

const items: ReadonlyArray<{
    key: string; 
    label: string; 
    icon: IconName 
}> = [
    {
        key: 'agents', 
        label: 'Agents', 
        icon: 'agents', 
    },
    {
        key: 'runs', 
        label: 'Runs', 
        icon: 'runs', 
    },
    {
        key: 'approvals', 
        label: 'Approvals', 
        icon: 'approvals', 
    },
    {
        key: 'schedules', 
        label: 'Schedules', 
        icon: 'schedules', 
    },
    {
        key: 'components',
        label: 'Components',
        icon: 'components',
    },
    {
        key: 'connections', 
        label: 'Connections', 
        icon: 'connections', 
    },
];

// connections show only when the app exposes one this principal may read, components only to a principal allowed to list them
const visible = computed(() => items.filter((item) => {
    if (item.key === 'connections') {
        return connections.value.length > 0;
    }

    if (item.key === 'components') {
        return session.allowed(Permission.COMPONENT_READ);
    }

    return true;
}));

function follow(event: globalThis.MouseEvent, key: string): void {
    // a new tab or window stays the browser's
    if (!props.navigate || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
    }

    event.preventDefault();
    props.navigate(`/${key}`);
}

async function signOut(): Promise<void> {
    if (props.onSignOut) {
        props.onSignOut();

        return;
    }

    await session.signOut();
    globalThis.location.replace(`${config.uiBase}/login`);
}

const displayName = computed(() => props.principal?.name ?? props.principal?.id ?? '');
const initials = computed(() => displayName.value.replace(/[^a-z0-9]/gi, '').slice(0, 2).toUpperCase() || '?');
// the names the permission check allowed, not the grants behind them (the server keeps those)
const grants = computed(() => {
    const count = session.permissions.value.size;

    return `${props.principal?.kind ?? ''} · ${count} ${count === 1 ? 'permission' : 'permissions'}`;
});
</script>

<template>
    <div :class="['ch-app', 'ch-shell', { 'has-accounts': $slots.accounts }]">
        <aside class="ch-side">
            <BrandLogo />
            <nav aria-label="Main">
                <div class="ch-nav-group">
                    Operate
                </div>
                <a
                    v-for="item in visible"
                    :key="item.key"
                    :href="`${config.uiBase}/${item.key}`"
                    class="ch-nav-item"
                    :data-nav="item.key"
                    :aria-current="current === item.key ? 'page' : undefined"
                    @click="follow($event, item.key)"
                >
                    <NavIcon :name="item.icon" />
                    {{ item.label }}
                    <span
                        v-if="badges?.[item.key]"
                        class="ch-badge"
                        :aria-label="`${badges[item.key]} waiting`"
                    >{{ badges[item.key] }}</span>
                </a>
                <template v-if="pages.length > 0">
                    <div class="ch-nav-group ch-nav-group-next">
                        Connect
                    </div>
                    <a
                        v-for="page in pages"
                        :key="page.slug"
                        :href="page.path"
                        class="ch-nav-item"
                        :data-page="page.slug"
                        :aria-current="current === page.slug ? 'page' : undefined"
                    >
                        <NavIcon name="connections" />
                        {{ page.label }}
                    </a>
                </template>
            </nav>
            <div class="ch-side-foot">
                <div
                    class="ch-env"
                    :title="host"
                >
                    <span>{{ host }}</span>
                </div>
                <div class="ch-who">
                    <span
                        class="ch-avatar"
                        aria-hidden="true"
                    >{{ initials }}</span>
                    <div class="ch-who-text">
                        <div
                            class="ch-who-name"
                            data-testid="principal"
                        >
                            {{ displayName }}
                        </div>
                        <div class="ch-who-sub">
                            {{ grants }}
                        </div>
                    </div>
                    <div class="ch-who-actions">
                        <button
                            type="button"
                            class="ch-icon-btn"
                            :title="colorMode.isDark.value ? 'Light mode' : 'Dark mode'"
                            :aria-label="colorMode.isDark.value ? 'Light mode' : 'Dark mode'"
                            @click="colorMode.toggle()"
                        >
                            <NavIcon :name="colorMode.isDark.value ? 'sun' : 'moon'" />
                        </button>
                        <button
                            type="button"
                            class="ch-icon-btn"
                            title="Sign out"
                            aria-label="Sign out"
                            @click="signOut"
                        >
                            <NavIcon name="logout" />
                        </button>
                    </div>
                </div>
            </div>
        </aside>
        <aside
            v-if="$slots.accounts"
            class="ch-side-sub"
        >
            <slot
                name="accounts"
                :types="types"
                :connections="connections"
            />
        </aside>
        <div class="ch-canvas">
            <main class="ch-main">
                <slot />
            </main>
        </div>
    </div>
</template>
