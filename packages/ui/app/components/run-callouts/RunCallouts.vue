<script setup lang="ts">
/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { TranslatorTranslationActionKey, TranslatorTranslationNamespace, TranslatorTranslationRunKey } from '@chamvi/i18n';
import { ITranslateT } from '@ilingo/vue';
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import type { RunWire } from '@chamvi/http-kit';
import {
    NavIcon,
    StatusChip,
    useTranslate,
    useTranslationsForNamespace,
} from '@chamvi/ui-kit';
import { approvalLinkQuery, approvalWaitOf } from '../../approvals/helpers/index.ts';
import { RouteName } from '../../router/constants.ts';
import { dispatchCallout, remoteCallout, waitToolName } from '../../runs/helpers/index.ts';

const props = defineProps<{ run: RunWire }>();

const translate = useTranslate();
const t = useTranslationsForNamespace(TranslatorTranslationNamespace.RUN, [
    { key: TranslatorTranslationRunKey.WAITS_FOR_APPROVAL },
    { key: TranslatorTranslationRunKey.REMOTE_ANSWER },
]);
const actions = useTranslationsForNamespace(TranslatorTranslationNamespace.ACTION, [{ key: TranslatorTranslationActionKey.OPEN_APPROVALS }]);
const runNamespace = TranslatorTranslationNamespace.RUN;

const dispatchLine = computed(() => dispatchCallout(props.run, translate));
const remoteWait = computed(() => remoteCallout(props.run));
// the remote approval's title is the peer's data: interpolated as plain text, never into a slot template
const remoteApproval = (title: string) => translate({
    namespace: TranslatorTranslationNamespace.RUN,
    key: TranslatorTranslationRunKey.REMOTE_APPROVAL,
    data: { title },
});
</script>

<template>
    <div
        v-if="run.status === 'waiting' && approvalWaitOf(run)"
        class="ch-callout"
        style="margin-bottom: 26px"
    >
        <div class="ch-callout-head">
            <span class="ch-callout-icon"><NavIcon name="hand" /></span>
            <div class="ch-callout-title">
                <h2>{{ approvalWaitOf(run)?.toolName }}<StatusChip status="waiting" /></h2>
                <p>{{ t.waitsForApproval }}</p>
            </div>
            <RouterLink
                class="ch-btn ch-btn-sm"
                :to="{ name: RouteName.APPROVALS, query: approvalLinkQuery(run) }"
            >
                {{ actions.openApprovals }}
            </RouterLink>
        </div>
    </div>

    <div
        v-if="dispatchLine"
        class="ch-callout"
        style="margin-bottom: 26px"
        data-testid="dispatch-callout"
    >
        <div class="ch-callout-head">
            <span class="ch-callout-icon"><NavIcon name="play" /></span>
            <div class="ch-callout-title">
                <h2>{{ waitToolName(run) }}<StatusChip status="waiting" /></h2>
                <p>{{ dispatchLine }}.</p>
            </div>
        </div>
    </div>

    <div
        v-if="remoteWait"
        class="ch-callout"
        style="margin-bottom: 26px"
        data-testid="remote-callout"
    >
        <div class="ch-callout-head">
            <span class="ch-callout-icon"><NavIcon name="play" /></span>
            <div class="ch-callout-title">
                <h2>{{ remoteWait.target }}<StatusChip status="waiting" /></h2>
                <p>
                    <ITranslateT
                        tag=""
                        :path="`${runNamespace}.${TranslatorTranslationRunKey.REMOTE_WAIT}`"
                    >
                        <template #id>
                            <span class="ch-mono">{{ remoteWait.remoteRunId }}</span>
                        </template>
                    </ITranslateT>
                </p>
                <p
                    v-if="remoteWait.approval"
                    data-testid="remote-approval"
                >
                    {{ remoteApproval(remoteWait.approval.title) }}
                </p>
            </div>
            <a
                v-if="remoteWait.approval?.url"
                class="ch-btn ch-btn-sm"
                :href="remoteWait.approval.url"
                target="_blank"
                rel="noopener noreferrer"
            >
                {{ t.remoteAnswer }}
            </a>
        </div>
    </div>
</template>
