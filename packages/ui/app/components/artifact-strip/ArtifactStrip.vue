<script setup lang="ts">
/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { useTranslateSync, useTranslationsForNamespace } from '@ilingo/vue';
import { TranslatorTranslationNamespace, TranslatorTranslationRunKey } from '@chamvi/i18n';
import type { ArtifactTile } from '../../artifacts/types.ts';

defineProps<{ tiles: ArtifactTile[] }>();

const emit = defineEmits<{
    /** An inline image was clicked: show it full size. */
    open: [tile: ArtifactTile];
    /** A non-inline artifact was clicked: save it as a file. */
    download: [id: string];
}>();

const translate = useTranslateSync();
const t = useTranslationsForNamespace(TranslatorTranslationNamespace.RUN, [
    { key: TranslatorTranslationRunKey.ARTIFACT_DOWNLOAD },
    { key: TranslatorTranslationRunKey.ARTIFACT_MISSING },
    { key: TranslatorTranslationRunKey.ARTIFACT_LOADING },
]);
const downloadLabel = (name: string) => translate({
    namespace: TranslatorTranslationNamespace.RUN,
    key: TranslatorTranslationRunKey.ARTIFACT_DOWNLOAD_LABEL,
    data: { name },
});
</script>

<template>
    <div
        v-if="tiles.length > 0"
        class="ch-artifact-strip"
        data-testid="artifact-strip"
    >
        <figure
            v-for="tile in tiles"
            :key="tile.id"
            class="ch-artifact"
            data-testid="artifact"
            :data-artifact="tile.id"
            :data-status="tile.status"
        >
            <button
                v-if="tile.status === 'image'"
                type="button"
                class="ch-artifact-thumb"
                data-testid="artifact-open"
                @click="emit('open', tile)"
            >
                <img
                    :src="tile.url"
                    :alt="tile.name"
                    loading="lazy"
                >
            </button>
            <button
                v-else-if="tile.status === 'file'"
                type="button"
                class="ch-artifact-thumb ch-artifact-file"
                data-testid="artifact-download"
                :title="tile.mediaType"
                :aria-label="downloadLabel(tile.name)"
                @click="emit('download', tile.id)"
            >
                {{ t.artifactDownload }}
            </button>
            <div
                v-else
                class="ch-artifact-thumb ch-artifact-placeholder"
            >
                {{ tile.status === 'missing' ? t.artifactMissing : t.artifactLoading }}
            </div>
            <figcaption class="ch-artifact-name ch-mono">
                {{ tile.name }}
            </figcaption>
        </figure>
    </div>
</template>
