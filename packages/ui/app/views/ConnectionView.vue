<script setup lang="ts">
/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { TranslatorTranslationConnectionKey, TranslatorTranslationNamespace } from '@chamvi/i18n';
import { ITranslateT } from '@ilingo/vue';
import { computed } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import { Permission } from '@chamvi/access';
import {
    ConnectionPanel,
    NavIcon,
    useAppContext,
    useTranslationsForNamespace,
} from '@chamvi/ui-kit';
import { RouteName } from '../router/constants.ts';

const { client, session } = useAppContext();
const api = client.connection;
const route = useRoute();
const name = computed(() => String(route.params.name));
// widgets, the live stream and reset: an upper bound, a refused reset shows its 403 inline
const write = computed(() => session.allowed(Permission.CONNECTION_WRITE));
const t = useTranslationsForNamespace(TranslatorTranslationNamespace.CONNECTION, [{ key: TranslatorTranslationConnectionKey.BACK, data: { name } }]);
const connectionNamespace = TranslatorTranslationNamespace.CONNECTION;
</script>

<template>
    <RouterLink
        class="ch-back"
        :to="{ name: RouteName.CONNECTIONS }"
    >
        <NavIcon name="back" />{{ t.back }}
    </RouterLink>

    <ConnectionPanel
        :key="`${name}:${write}`"
        :api="api"
        :name="name"
        :write="write"
    >
        <!-- pairing material renders on the provider's page, never here: the dashboard names no provider -->
        <template #widgets="{ widgets }">
            <div
                v-if="widgets.some((widget) => widget.kind === 'qr')"
                class="ch-card ch-notice"
                data-testid="connection-pairing"
            >
                <ITranslateT
                    tag=""
                    :path="`${connectionNamespace}.${TranslatorTranslationConnectionKey.PAIRING_NOTICE}`"
                >
                    <template #suffix>
                        <b class="ch-mono">-ui</b>
                    </template>
                </ITranslateT>
            </div>
        </template>
    </ConnectionPanel>
</template>
