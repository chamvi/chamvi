<script setup lang="ts">
/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { useTranslationsForNamespace } from '@ilingo/vue';
import { TranslatorTranslationAppKey, TranslatorTranslationNamespace } from '@chamvi/i18n';

const t = useTranslationsForNamespace(TranslatorTranslationNamespace.APP, [
    { key: TranslatorTranslationAppKey.BRAND },
]);
</script>

<template>
    <div class="ch-brand">
        <!-- the small chamvi mark (.github/assets/logo-small.svg): the head of the seal with an ice lolly in its mouth -->
        <svg
            class="ch-logo"
            viewBox="0 0 256 256"
            aria-hidden="true"
        >
            <circle
                class="ch-logo-body"
                cx="128"
                cy="122"
                r="114"
            />
            <rect
                class="ch-logo-stick"
                x="117"
                y="214"
                width="22"
                height="38"
                rx="11"
            />
            <circle
                class="ch-logo-tint"
                cx="94"
                cy="148"
                r="40"
            />
            <circle
                class="ch-logo-tint"
                cx="162"
                cy="148"
                r="40"
            />
            <path
                class="ch-logo-cream"
                d="M94 160H162V218Q162 226 154 226H102Q94 226 94 218Z"
            />
            <path
                class="ch-logo-pink"
                d="M94 160H162V192H94Z"
            />
            <path
                class="ch-logo-tint"
                d="M88 150H168V159Q128 182 88 159Z"
            />
            <path
                class="ch-logo-smile"
                d="M80 156Q128 182 176 156"
            />
            <ellipse
                class="ch-logo-ink"
                cx="128"
                cy="124"
                rx="22"
                ry="16"
            />
            <circle
                class="ch-logo-ink"
                cx="70"
                cy="92"
                r="22"
            />
            <circle
                class="ch-logo-ink"
                cx="186"
                cy="92"
                r="22"
            />
            <circle
                class="ch-logo-glint"
                cx="76.6"
                cy="84"
                r="7.7"
            />
            <circle
                class="ch-logo-glint"
                cx="192.6"
                cy="84"
                r="7.7"
            />
        </svg>
        <span>{{ t.brand }}</span>
    </div>
</template>
