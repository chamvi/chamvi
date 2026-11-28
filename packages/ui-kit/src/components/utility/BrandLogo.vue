<script setup lang="ts">
/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { TranslatorTranslationAppKey, TranslatorTranslationNamespace } from '@chamvi/i18n';
import { useTranslationsForNamespace } from '../../core/translator/index.ts';

const t = useTranslationsForNamespace(TranslatorTranslationNamespace.APP, [
    { key: TranslatorTranslationAppKey.BRAND },
]);
</script>

<template>
    <div class="ch-brand">
        <!-- the small chamvi mark: an approval seal around one chamber holding its running step -->
        <svg
            class="ch-logo"
            viewBox="0 0 256 256"
            aria-hidden="true"
        >
            <path
                class="ch-seal"
                d="M236.7 116.4 Q229.4 104.9 231.0 91.3 Q232.5 77.7 220.9 70.4 Q209.3 63.2 204.8 50.2 Q200.3 37.3 186.7 35.8
                   Q173.1 34.3 163.5 24.6 Q153.8 14.9 140.9 19.5 Q128.0 24.0 115.1 19.5 Q102.2 14.9 92.5 24.6
                   Q82.9 34.3 69.3 35.8 Q55.7 37.3 51.2 50.2 Q46.7 63.2 35.1 70.4 Q23.5 77.7 25.0 91.3 Q26.6 104.9 19.3 116.4
                   Q12.0 128.0 19.3 139.6 Q26.6 151.1 25.0 164.7 Q23.5 178.3 35.1 185.6 Q46.7 192.8 51.2 205.8
                   Q55.7 218.7 69.3 220.2 Q82.9 221.7 92.5 231.4 Q102.2 241.1 115.1 236.5 Q128.0 232.0 140.9 236.5
                   Q153.8 241.1 163.5 231.4 Q173.1 221.7 186.7 220.2 Q200.3 218.7 204.8 205.8 Q209.3 192.8 220.9 185.6
                   Q232.5 178.3 231.0 164.7 Q229.4 151.1 236.7 139.6 Q244.0 128.0 236.7 116.4 Z"
            />
            <path
                class="ch-chamber"
                d="M84 196 V112 A44 44 0 0 1 172 112 V196 Z"
            />
            <path
                class="ch-arch"
                d="M84 196 V112 A44 44 0 0 1 172 112 V196 M64 200 H192"
            />
            <rect
                class="ch-step"
                x="106"
                y="150"
                width="44"
                height="22"
                rx="11"
            />
        </svg>
        <span>{{ t.brand }}</span>
    </div>
</template>
