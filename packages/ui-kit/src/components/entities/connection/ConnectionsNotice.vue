<script setup lang="ts">
/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { ApiError } from '@chamvi/http-kit';

/** What a page without an open connection says: why the list could not be read, else that it holds none. */
defineProps<{
    /** Why the last `GET /connections` failed (`connectionsError` of `useUiPages()`). */
    error?: ApiError;
    /** The text for an answered list without a connection of the page's type. */
    emptyText: string;
}>();
</script>

<template>
    <div
        v-if="error"
        class="ch-card ch-notice"
        role="status"
        data-testid="connections-error"
    >
        {{ error.code }} · {{ error.message }}
    </div>
    <div
        v-else
        class="ch-card ch-notice"
        data-testid="connections-empty"
    >
        {{ emptyText }}
    </div>
</template>
