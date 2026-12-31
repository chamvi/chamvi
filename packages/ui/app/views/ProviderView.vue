<script setup lang="ts">
/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { useTranslateSync, useTranslationsForNamespace } from '@ilingo/vue';
import { useToast } from '@vuecs/overlays';
import { Permission } from '@chamvi/access';
import { TranslatorTranslationModelKey, TranslatorTranslationNamespace } from '@chamvi/i18n';
import { ConnectionForm, NavIcon, useAppContext } from '@chamvi/ui-kit';
import type { ConnectionCreated, ConnectionDeleted } from '@chamvi/ui-kit';
import { computed } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { MODEL_PROVIDER_TYPE } from '../models/constants.ts';
import { providerUsers } from '../models/helpers.ts';
import { RouteName } from '../router/constants.ts';

/** A stored model provider: the connection form of its type, which adds one without a name. */
const {
    client,
    models,
    session,
} = useAppContext();
const route = useRoute();
const router = useRouter();
const toast = useToast();
const translate = useTranslateSync();

const connection = computed(() => (route.params.name ? String(route.params.name) : undefined));

const t = useTranslationsForNamespace(TranslatorTranslationNamespace.MODEL, [
    { key: TranslatorTranslationModelKey.BACK },
    { key: TranslatorTranslationModelKey.PROVIDER_IN_USE_DEFAULT },
    { key: TranslatorTranslationModelKey.PROVIDER_IN_USE_UNKNOWN },
]);
const text = (key: TranslatorTranslationModelKey, data: Record<string, unknown>) => translate({
    namespace: TranslatorTranslationNamespace.MODEL,
    key,
    data,
});
const providerOf = (name: string) => name.slice(MODEL_PROVIDER_TYPE.length + 1);

/** Who loses its model with this provider, as it is now: the page may be open for a while. */
async function describeDelete(): Promise<string | undefined> {
    const [agents] = await Promise.all([
        client.agent.getMany().then(({ data }) => data, () => undefined),
        models.refresh(),
    ]);

    if (!connection.value || !agents || !models.view.value || models.error.value) {
        return t.providerInUseUnknown;
    }

    const { agents: names, isDefault } = providerUsers(providerOf(connection.value), agents, models.view.value);
    const users = [...(isDefault ? [t.providerInUseDefault] : []), ...names];

    return users.length > 0 ? text(TranslatorTranslationModelKey.PROVIDER_IN_USE, { users: users.join(', ') }) : undefined;
}

function onCreated({ name }: ConnectionCreated): void {
    toast.add({ title: text(TranslatorTranslationModelKey.PROVIDER_ADDED, { name: providerOf(name) }), color: 'success' });

    // its form says when the app applied it; without the permission to read it, only the list can
    const readable = session.allowed(Permission.CONNECTION_READ) || session.allowed(Permission.CONNECTION_WRITE);

    void router.replace(readable ? { name: RouteName.PROVIDER, params: { name } } : { name: RouteName.MODELS });
}

function onDeleted({ name }: ConnectionDeleted): void {
    toast.add({ title: text(TranslatorTranslationModelKey.PROVIDER_DELETED, { name: providerOf(name) }), color: 'success' });
    void router.push({ name: RouteName.MODELS });
}
</script>

<template>
    <RouterLink
        class="ch-back"
        :to="{ name: RouteName.MODELS }"
    >
        <NavIcon name="back" />{{ t.back }}
    </RouterLink>

    <ConnectionForm
        :key="connection ?? ''"
        :name="connection"
        :type="MODEL_PROVIDER_TYPE"
        :describe-delete="describeDelete"
        @created="onCreated"
        @deleted="onDeleted"
    />
</template>
