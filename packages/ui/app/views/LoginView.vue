<script setup lang="ts">
/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { ITranslateT, useTranslateSync, useTranslationsForNamespace  } from '@ilingo/vue';
import { TranslatorTranslationAppKey, TranslatorTranslationNamespace } from '@chamvi/i18n';
import { IFieldValidation } from '@ilingo/validup-vue';
import { useValidup } from '@validup/vue';
import { Container } from 'validup';
import {
    computed,
    reactive,
    ref,
} from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { 
    BrandLogo, 
    isPagePath, 
    safeReturnPath, 
    useAppContext, 
} from '@chamvi/ui-kit';
import { ApiError } from '@chamvi/http-kit';
import { UI_VERSION } from '../config/constants.ts';
import { isFilled } from '../forms/validators.ts';

const { config, session } = useAppContext();
const route = useRoute();
const router = useRouter();

const form = reactive({ token: '' });
const tokenForm = new Container<{ token: string }>();

tokenForm.mount('token', isFilled());

// lazy: an untouched sign-in page shows no message
const v = useValidup(tokenForm, form, { lazy: true });
/** A refused or failed sign-in; an empty token is the field's issue. */
const error = ref<string>();
const busy = ref(false);

const returnTo = computed(() => safeReturnPath(route.query.redirect, '/', config.uiBase));
const authupHost = computed(() => (config.auth.authup ? new URL(config.auth.authup.url).host : ''));
const { host } = globalThis.location;

const translate = useTranslateSync();
const t = useTranslationsForNamespace(TranslatorTranslationNamespace.APP, [
    { key: TranslatorTranslationAppKey.DASHBOARD },
    { key: TranslatorTranslationAppKey.SIGN_IN },
    { key: TranslatorTranslationAppKey.CONTINUE_WITH_AUTHUP },
    { key: TranslatorTranslationAppKey.AUTHUP_HINT, data: { host: authupHost } },
    { key: TranslatorTranslationAppKey.OR_PASTE_TOKEN },
    { key: TranslatorTranslationAppKey.TOKEN_LABEL },
    { key: TranslatorTranslationAppKey.TOKEN_PLACEHOLDER },
    { key: TranslatorTranslationAppKey.USE_TOKEN },
    { key: TranslatorTranslationAppKey.FOOTER, data: { version: UI_VERSION, host } },
]);
const appNamespace = TranslatorTranslationNamespace.APP;

/** `Sign-in failed: <message>`. */
const failure = (e: unknown) => translate({
    namespace: TranslatorTranslationNamespace.APP,
    key: TranslatorTranslationAppKey.SIGN_IN_FAILED_REASON,
    data: { message: e instanceof Error ? e.message : String(e) },
});

async function useToken(): Promise<void> {
    error.value = undefined;

    const checked = await v.$validate();

    if (!checked.success) {
        return;
    }

    busy.value = true;

    try {
        await session.signInWithToken(checked.data.token);
        form.token = '';
        v.$reset();

        // a *-ui page is outside this router: only a full navigation reaches it
        if (isPagePath(returnTo.value, config.uiBase)) {
            globalThis.location.assign(returnTo.value);

            return;
        }

        await router.replace(returnTo.value);
    } catch (e) {
        error.value = e instanceof ApiError && e.status === 401 ?
            translate({ namespace: TranslatorTranslationNamespace.APP, key: TranslatorTranslationAppKey.TOKEN_REFUSED }) :
            failure(e);
    } finally {
        busy.value = false;
    }
}

async function useAuthup(): Promise<void> {
    busy.value = true;
    error.value = undefined;

    try {
        await session.startAuthup(returnTo.value);
    } catch (e) {
        error.value = failure(e);
        busy.value = false;
    }
}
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
                        {{ t.signIn }}
                    </h1>
                </div>
                <template v-if="config.auth.authup">
                    <VCButton
                        class="ch-btn ch-btn-primary ch-btn-block"
                        :loading="busy"
                        @click="useAuthup"
                    >
                        {{ t.continueWithAuthup }}
                    </VCButton>
                    <p
                        class="ch-hint"
                        style="text-align: center; margin-top: -8px"
                    >
                        {{ t.authupHint }}
                    </p>
                </template>
                <div
                    v-if="config.auth.authup && config.auth.tokens"
                    class="ch-or"
                >
                    {{ t.orPasteToken }}
                </div>
                <form
                    v-if="config.auth.tokens"
                    @submit.prevent="useToken"
                >
                    <IFieldValidation
                        v-slot="{ value: validation }"
                        :field="v.fields.token"
                    >
                        <VCFormGroup
                            label-tag="span"
                            :validation="validation"
                        >
                            <template #label>
                                <label for="login-token">{{ t.tokenLabel }}</label>
                            </template>
                            <VCFormInput
                                id="login-token"
                                v-model="v.fields.token.$model.value"
                                class="ch-mono"
                                type="password"
                                :placeholder="t.tokenPlaceholder"
                                autocomplete="off"
                                name="token"
                            />
                        </VCFormGroup>
                    </IFieldValidation>
                    <VCButton
                        type="submit"
                        :class="['ch-btn', 'ch-btn-block', { 'ch-btn-primary': !config.auth.authup }]"
                        :loading="busy"
                    >
                        {{ t.useToken }}
                    </VCButton>
                    <p class="ch-hint">
                        <ITranslateT
                            tag=""
                            :path="`${appNamespace}.${TranslatorTranslationAppKey.TOKEN_HINT}`"
                        >
                            <template #code>
                                <span class="ch-mono">staticTokens()</span>
                            </template>
                        </ITranslateT>
                    </p>
                </form>
                <p
                    v-if="error"
                    class="ch-form-err"
                    role="alert"
                >
                    {{ error }}
                </p>
            </div>
            <p class="ch-login-foot">
                {{ t.footer }}
            </p>
        </div>
    </div>
</template>
