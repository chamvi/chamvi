<script setup lang="ts">
/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { useAlertDialog, useToast } from '@vuecs/overlays';
import {
    computed,
    onScopeDispose,
    ref,
    watch,
} from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import { useAgents } from '../agents/composables.ts';
import { Permission } from '@chamvi/access';
import {
    NavIcon,
    StatusChip,
    useAppContext,
    useTranslate,
} from '@chamvi/ui-kit';
import JsonBlock from '../components/json-block/JsonBlock.vue';
import RunCallouts from '../components/run-callouts/RunCallouts.vue';
import RunChildren from '../components/run-children/RunChildren.vue';
import StepItem from '../components/step-item/StepItem.vue';
import { errorText } from '../components/step-item/helpers.ts';
import { refusalText } from '../errors/helpers.ts';
import UntrustedChip from '../components/untrusted-chip/UntrustedChip.vue';
import UsageMeter from '../components/usage-meter/UsageMeter.vue';
import { RouteName } from '../router/constants.ts';
import { useRunChildren, useRunDetail } from '../runs/composables.ts';
import {
    canCancel,
    formatDuration,
    formatTokens,
    landedModelSteps,
    parentOf,
    runDuration,
    shortId,
    subtreeTotal,
} from '../runs/helpers/index.ts';

const { client, session } = useAppContext();
const translate = useTranslate();
const route = useRoute();
const confirm = useAlertDialog();
const toast = useToast();

const runId = computed(() => String(route.params.id));
const {
    state,
    error,
    live,
    cancel,
} = useRunDetail(client, runId);
const { agents } = useAgents(client);

const now = ref(Date.now());
const clock = setInterval(() => {
    now.value = Date.now();
}, 1000);

onScopeDispose(() => clearInterval(clock));

const run = computed(() => state.value?.run);
const { page: childPage, forbidden: childrenForbidden } = useRunChildren(client, runId, run);
const subtree = computed(() => (run.value ? subtreeTotal(run.value) : undefined));
const budget = computed(() => agents.value.find((agent) => agent.name === run.value?.agent)?.budget);
const parent = computed(() => (run.value ? parentOf(run.value) : undefined));
const cancellable = computed(() => (run.value ? canCancel(run.value, session.allowed) : false));
/** A cancel the API refused (a 403 names the permission), shown under the head. */
const cancelError = ref<string>();

watch(runId, () => {
    cancelError.value = undefined;
});

const liveSteps = computed(() => {
    const { value } = state;

    if (!value) {
        return [];
    }

    return Object.entries(value.live)
        .map(([step, text]) => ({ step: Number(step), ...text }))
        .filter((entry) => entry.step >= landedModelSteps(value.steps))
        .sort((a, b) => a.step - b.step);
});
const stepsCount = computed(() => {
    const done = `${state.value?.steps.length ?? 0} done`;

    return liveSteps.value.length > 0 ? `${done} · ${liveSteps.value.length} streaming` : done;
});
const nextIndex = computed(() => (state.value?.steps.at(-1)?.index ?? -1) + 1);

const tokens = computed(() => (run.value ? run.value.usage.inputTokens + run.value.usage.outputTokens : 0));
const llmSteps = computed(() => (state.value ? landedModelSteps(state.value.steps) : 0));
const startedAt = computed(() => (run.value ? new Date(run.value.startedAt ?? run.value.createdAt).toLocaleTimeString() : ''));
const elapsed = computed(() => (run.value ? runDuration(run.value, now.value) : undefined));
/** The envelope as the model reads it: channel, subscription, address and payload. */
const envelope = computed(() => (run.value ? {
    channel: run.value.trigger.channel,
    trigger: run.value.trigger.trigger,
    address: run.value.trigger.address,
    payload: run.value.trigger.payload,
} : undefined));
const timeValue = computed(() => {
    if (elapsed.value === undefined) {
        return '—';
    }

    const timeout = budget.value?.timeoutMs;

    return timeout ? `${formatDuration(elapsed.value)} / ${formatDuration(timeout)}` : formatDuration(elapsed.value);
});

async function onCancel(): Promise<void> {
    const ok = await confirm({
        title: 'Cancel this run?',
        description: 'The run stops after the current step. Its checkpoints stay; an effect already applied is not undone.',
        confirmLabel: 'Cancel run',
        cancelLabel: 'Keep running',
        tone: 'primary',
    });

    if (!ok) {
        return;
    }

    cancelError.value = undefined;

    const id = runId.value;
    const agent = run.value?.agent ?? 'its agent';

    try {
        await cancel();
        toast.add({ title: `Cancel requested · run ${shortId(id)}` });
    } catch (e) {
        // the view may show another run by now: its refusal belongs to the run it was asked for
        if (runId.value === id) {
            cancelError.value = refusalText(e, 'Cancelling this run', Permission.RUN_CANCEL, agent, translate);
        }
    }
}
</script>

<template>
    <RouterLink
        class="ch-back"
        :to="{ name: RouteName.RUNS }"
    >
        <NavIcon name="back" />runs / {{ shortId(runId) }}
    </RouterLink>

    <div
        v-if="error && !state"
        class="ch-card ch-notice"
    >
        <template v-if="error.status === 404">
            Run <b class="ch-mono">{{ runId }}</b> does not exist.
        </template>
        <template v-else-if="error.status === 403">
            Reading this run needs <b class="ch-mono">chamvi_run_read</b> or <b class="ch-mono">chamvi_agent_run</b> for its agent;
            a private agent's run needs <b class="ch-mono">chamvi_agent_read</b> for its agent.
        </template>
        <template v-else>
            {{ error.code }} · {{ error.message }}
        </template>
    </div>

    <template v-if="state && run">
        <section class="ch-card ch-run-head">
            <div class="ch-run-head-top">
                <div class="ch-run-title">
                    <h1 class="ch-display">
                        Run <span class="ch-mono">{{ shortId(run.id) }}</span>
                    </h1>
                    <StatusChip :status="run.status" />
                    <UntrustedChip :taint="run.taint" />
                    <VCButton
                        v-if="cancellable"
                        class="ch-btn ch-btn-danger"
                        @click="onCancel"
                    >
                        Cancel run
                    </VCButton>
                </div>
                <p
                    v-if="cancelError"
                    class="ch-form-err"
                    role="alert"
                    data-testid="cancel-error"
                >
                    {{ cancelError }}
                </p>
                <dl class="ch-facts">
                    <div>
                        <dt>agent</dt>
                        <dd data-testid="run-agent">
                            <RouterLink
                                :to="{ name: RouteName.AGENT, params: { name: run.agent } }"
                                data-testid="agent-link"
                            >
                                {{ run.agent }}
                            </RouterLink>
                        </dd>
                    </div>
                    <div>
                        <dt>trigger</dt>
                        <dd class="ch-mono">
                            {{ run.trigger.trigger }}
                        </dd>
                    </div>
                    <div v-if="parent">
                        <dt>{{ parent.label }}</dt>
                        <dd class="ch-mono">
                            <span v-if="parent.remote">{{ parent.runId }}</span>
                            <RouterLink
                                v-else
                                :to="{ name: RouteName.RUN, params: { id: parent.runId } }"
                            >
                                {{ parent.runId }}
                            </RouterLink>
                        </dd>
                    </div>
                    <div v-if="subtree !== undefined">
                        <dt>subtree</dt>
                        <dd
                            class="ch-tnum"
                            data-testid="subtree-total"
                        >
                            {{ formatTokens(subtree) }} tok
                        </dd>
                    </div>
                    <div v-if="run.concurrencyKey">
                        <dt>key</dt>
                        <dd class="ch-mono">
                            {{ run.concurrencyKey }}
                        </dd>
                    </div>
                    <div v-if="run.trigger.invoker">
                        <dt>invoker</dt>
                        <dd>
                            {{ run.trigger.invoker.name ?? run.trigger.invoker.id }}
                            <span class="ch-muted ch-mono">({{ run.trigger.invoker.kind }})</span>
                        </dd>
                    </div>
                    <div>
                        <dt>started</dt>
                        <dd class="ch-tnum">
                            {{ startedAt }}
                        </dd>
                    </div>
                    <div v-if="run.finishedAt">
                        <dt>finished</dt>
                        <dd><VCTimeago :datetime="run.finishedAt" /></dd>
                    </div>
                    <div>
                        <dt>live</dt>
                        <dd data-testid="live">
                            {{ live ? 'SSE' : 'off' }}
                        </dd>
                    </div>
                </dl>
            </div>
            <div
                v-if="run.error"
                class="ch-err-line"
            >
                {{ errorText(run.error) }}
            </div>
            <div class="ch-meters">
                <UsageMeter
                    label="Steps"
                    :value="budget ? `${llmSteps} / ${budget.maxSteps}` : String(llmSteps)"
                    :ratio="budget ? llmSteps / budget.maxSteps : 0"
                />
                <UsageMeter
                    label="Tokens"
                    :value="`${formatTokens(run.usage.inputTokens)} in · ${formatTokens(run.usage.outputTokens)} out`"
                    :ratio="budget?.maxTokens ? tokens / budget.maxTokens : 0"
                />
                <UsageMeter
                    label="Time"
                    :value="timeValue"
                    :ratio="elapsed !== undefined && budget?.timeoutMs ? elapsed / budget.timeoutMs : 0"
                />
            </div>
        </section>

        <RunCallouts :run="run" />

        <RunChildren
            :page="childPage"
            :forbidden="childrenForbidden"
        />

        <div class="ch-section-head">
            <h2 class="ch-display">
                Steps
            </h2>
            <span data-testid="steps-count">{{ stepsCount }}</span>
        </div>
        <ol
            class="ch-timeline"
            data-testid="timeline"
        >
            <li class="ch-step ch-step-trigger">
                <span class="ch-step-mark" />
                <VCCollapse class="ch-card ch-step-card">
                    <VCCollapseTrigger class="ch-step-sum">
                        <span class="ch-step-idx">in</span>
                        <span class="ch-kind ch-kind-trigger">trigger</span>
                        <span class="ch-title">Envelope (first user message)</span>
                        <span class="ch-meta">received <VCTimeago :datetime="run.trigger.receivedAt" /></span>
                    </VCCollapseTrigger>
                    <VCCollapseContent class="ch-step-body">
                        <JsonBlock :value="envelope" />
                    </VCCollapseContent>
                </VCCollapse>
            </li>
            <StepItem
                v-for="step in state.steps"
                :key="step.index"
                :step="step"
            />
            <li
                v-for="(entry, i) in liveSteps"
                :key="`live-${entry.step}`"
                class="ch-step ch-step-llm ch-step-live"
                data-testid="live-step"
            >
                <span class="ch-step-mark" />
                <div class="ch-card ch-step-card ch-live-card">
                    <div class="ch-step-sum static">
                        <span class="ch-step-idx">#{{ nextIndex + i }}</span>
                        <span class="ch-kind ch-kind-llm">llm</span>
                        <span class="ch-title">Model turn</span>
                        <span class="ch-streaming-tag">streaming</span>
                        <span class="ch-meta">run.delta · {{ entry.reasoning ? 'reasoning, text' : 'text' }}</span>
                    </div>
                    <div class="ch-stream">
                        <span
                            v-if="entry.reasoning"
                            class="ch-reasoning"
                        >{{ entry.reasoning }}
                        </span><span>{{ entry.text }}</span><span class="ch-caret" />
                    </div>
                </div>
            </li>
        </ol>

        <template v-if="run.status === 'completed' && run.output !== undefined">
            <div class="ch-section-head spaced">
                <h2 class="ch-display">
                    Output
                </h2>
            </div>
            <JsonBlock
                v-if="typeof run.output !== 'string'"
                :value="run.output"
            />
            <div
                v-else
                class="ch-card ch-output-card"
                data-testid="output"
            >
                {{ run.output }}
            </div>
        </template>
    </template>
</template>
