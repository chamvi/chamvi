<script setup lang="ts">
/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { useTranslationsForNamespace } from '@ilingo/vue';
import { TranslatorTranslationAppKey, TranslatorTranslationNamespace } from '@chamvi/i18n';
import { onMounted, ref } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { BrandLogo, isPagePath, useAppContext } from '@chamvi/ui-kit';
import { RouteName } from '../router/constants.ts';

const { config, session } = useAppContext();
const route = useRoute();
const router = useRouter();
const error = ref<string>();
const t = useTranslationsForNamespace(TranslatorTranslationNamespace.APP, [
    { key: TranslatorTranslationAppKey.DASHBOARD },
    { key: TranslatorTranslationAppKey.SIGN_IN_FAILED },
    { key: TranslatorTranslationAppKey.SIGNING_IN },
    { key: TranslatorTranslationAppKey.BACK_TO_SIGN_IN },
    { key: TranslatorTranslationAppKey.COMPLETING_AUTHUP },
]);

onMounted(async () => {
    const pick = (value: unknown) => (typeof value === 'string' ? value : undefined);

    try {
        if (route.query.error) {
            throw new Error(pick(route.query.error_description) ?? pick(route.query.error));
        }

        const returnTo = await session.completeAuthup({ code: pick(route.query.code), state: pick(route.query.state) });

        // a *-ui page is outside this router: only a full navigation reaches it
        if (isPagePath(returnTo, config.uiBase)) {
            globalThis.location.assign(returnTo);

            return;
        }

        await router.replace(returnTo);
    } catch (e) {
        error.value = e instanceof Error ? e.message : String(e);
    }
});
</script>

<template>
    <div class="ch-login">
        <div class="ch-login-wrap">
            <div class="ch-card ch-login-card">
                <BrandLogo />
                <div>
                    <p class="ch-eyebrow">
                        {{ t.dashboard }}
                    </p>
                    <h1 class="ch-display">
                        {{ error ? t.signInFailed : t.signingIn }}
                    </h1>
                </div>
                <template v-if="error">
                    <p
                        class="ch-form-err"
                        role="alert"
                    >
                        {{ error }}
                    </p>
                    <RouterLink :to="{ name: RouteName.LOGIN }">
                        {{ t.backToSignIn }}
                    </RouterLink>
                </template>
                <p
                    v-else
                    class="ch-hint"
                >
                    {{ t.completingAuthup }}
                </p>
            </div>
        </div>
    </div>
</template>
