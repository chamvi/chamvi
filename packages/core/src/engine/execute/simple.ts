/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { ValidationError } from '@chamvi/errors';
import type { SimpleRunContext } from '../../agent/types.ts';
import { bindRunSnapshot } from '../../dispatch/helpers/index.ts';
import { endToolCall, runToolCall } from '../../effect/frame.ts';
import type { ToolCallFrame } from '../../effect/types.ts';
import { InvalidAgentDefinitionError } from '../../errors/index.ts';
import { RunStatus } from '@chamvi/core-kit';
import type { Step } from '@chamvi/core-kit';
import { untilAborted } from '../../run/helpers.ts';
import type { RunContext } from '../../run/types.ts';
import { bindRunUsage } from '../../run/usage.ts';
import { assertTrust, bindTrust } from '../../trust/module.ts';
import { resolveBudget, timeoutSignal } from '../budget.ts';
import { assertApprovalFits } from '../approvals/message.ts';
import { createSimpleTools } from './simple-tools.ts';
import {
    assembleTools,
    closeExecution,
    createToolContext,
    persistTaint,
    toRunError,
} from './helpers/index.ts';
import type { ExecuteContext, ExecutionGate, SimpleToolStep } from './types.ts';

/** The synthetic tool call a simple run's `run()` executes in: part of its approval and wait ids (`0:run:<n>`). */
const SIMPLE_RUN_TOOL_CALL_ID = 'run';

/**
 * `value` as plain JSON (undefined stays undefined), so every store keeps
 * the same output; undefined when it is no JSON value (a function, a
 * symbol, a BigInt, a cycle).
 */
function toJsonOutput(value: unknown): { value: unknown } | undefined {
    if (value === undefined) {
        return { value };
    }

    try {
        const json = JSON.stringify(value, (_key, item: unknown) => {
            if (typeof item === 'function' || typeof item === 'symbol') {
                throw new TypeError('not JSON');
            }

            return item;
        });

        return json === undefined ? undefined : { value: JSON.parse(json) };
    } catch {
        return undefined;
    }
}

/**
 * One execution of a claimed, `running` run of a simple agent: runs
 * `run(payload, ctx)` inside one synthetic tool-call frame (`toolCallId`
 * `run`, `toolName` the agent, step index 0), so dispatch(),
 * waitForDispatch(), approve() and ctx.channels work as inside a tool
 * call. `ctx.tools` holds the agent's tools wrapped as for a model run
 * (createSimpleTools). Each execution re-runs `run()` from the start; its
 * effect-recorded calls return their records. A suspension pauses the run, whatever `run()`
 * did with the signal afterwards; else the returned value completes it (one
 * `tool` step) and a throw fails it. No model call, no `llm` step, no
 * checkpoint. Its ToolContext writes nothing once the execution ended (the
 * gate ends with run()'s frame), except from a `ctx.tools` call that has not
 * settled yet.
 */
export async function executeSimpleRun(ctx: ExecuteContext): Promise<void> {
    const {
        run,
        agent,
        stepService,
        effectService,
        clock,
    } = ctx;

    if (agent.kind !== 'simple') {
        throw new InvalidAgentDefinitionError(`Agent "${agent.name}" is not a simple agent.`);
    }

    const { run: body } = agent.definition;

    const budget = resolveBudget(agent, run.settings);
    const timeout = budget.timeoutMs === undefined ? undefined : timeoutSignal(clock, budget.timeoutMs);
    // aborted on every exit, so work run() left behind sees the end of its execution
    const local = new AbortController();
    const signal = AbortSignal.any([ctx.signal, local.signal, ...(timeout ? [timeout.signal] : [])]);
    // ended together with run()'s frame, before its steps and the settle
    const gate: ExecutionGate = { ended: false, releases: new Set() };
    const runContext: RunContext = {
        runId: run.id,
        agent: run.agent,
        trigger: run.trigger,
        signal,
        ...(timeout && { expiresAt: timeout.expiresAt }),
    };
    const usage = { ...run.usage };

    bindTrust(runContext, {
        taint: run.taint,
        policy: agent.definition.trust,
        now: () => new Date(clock.now()),
        persist: persistTaint(ctx, gate),
        engine: ctx.engine,
    });

    bindRunSnapshot(runContext);
    bindRunUsage(runContext, usage);

    const toolContext = createToolContext(ctx, runContext, gate);
    const frame: ToolCallFrame = {
        runId: run.id,
        toolCallId: SIMPLE_RUN_TOOL_CALL_ID,
        toolName: agent.name,
        stepIndex: 0,
        approvals: 0,
        effects: effectService,
        artifacts: toolContext.artifacts,
        steps: stepService,
        fitsApproval: (request) => assertApprovalFits(ctx.engine, clock, runContext, request),
    };
    // one write at a time, so concurrent ctx.tools calls get distinct step indexes
    let steps: Promise<void> = Promise.resolve();
    const appendStep = (step: SimpleToolStep): Promise<void> => {
        const write = steps.then(async () => {
            // work run() left behind after its execution ended writes nothing more
            if (local.signal.aborted || (ctx.ownsRun && !await ctx.ownsRun())) {
                return;
            }

            const stored: Step = {
                runId: run.id,
                index: (await stepService.find(run.id)).length,
                kind: 'tool',
                ...step,
            };

            await stepService.create(stored);
            ctx.onStepAppended(stored);
        });

        steps = write.catch(() => {});

        return write;
    };
    const startedAt = new Date(clock.now());
    const inflight = new Set<Promise<unknown>>();
    let fatal: { error: unknown } | undefined;
    let outcome: { output: unknown } | { error: unknown };

    try {
        // the same ToolContext the tools get, so the provided values bound to it stay reachable through inject()
        const assembling = assembleTools(ctx, runContext, {
            toolContext,
            gate,
            onSuspend: (request) => {
                // a suspension inside a tool pauses the run like a direct approve()
                frame.suspended ??= request;
            },
        });

        // bounded by the run signal like run() itself; never leak its rejection
        assembling.catch(() => {});

        const assembled = await untilAborted(assembling, signal);
        const simpleContext: SimpleRunContext = Object.assign(toolContext, {
            tools: createSimpleTools({
                agent: agent.name,
                tools: assembled.tools,
                activeTools: assembled.activeTools,
                toolsContext: assembled.toolsContext,
                frame,
                signal,
                onStep: appendStep,
                now: () => new Date(clock.now()),
                inflight,
                onFatal: (error) => {
                    fatal ??= { error };
                },
            }),
        });
        const work = runToolCall(frame, async () => body(run.trigger.payload, simpleContext));

        // run() may keep going after an abort; never leak its rejection
        work.catch(() => {});
        outcome = { output: await untilAborted(work, signal) };
        assertTrust(runContext);
    } catch (error) {
        outcome = { error };
    }

    // the ctx.tools calls run() left running finish first, as a model step waits for all its calls,
    // so a pause or settle never leaves an effect running that the next execution would apply again
    while (inflight.size > 0 && !signal.aborted) {
        await untilAborted(Promise.allSettled([...inflight]), signal).catch(() => {});
    }

    endToolCall(frame);

    const closed = closeExecution(gate);

    local.abort();
    timeout?.clear();

    // the writes in flight land before the run settles or pauses, never after: a late one would read as a lost claim
    await closed;
    await steps;

    // a FatalToolError fails the run whatever run() did with it, before a pause (as in a model run)
    if (fatal && !ctx.signal.aborted && !timeout?.signal.aborted) {
        outcome = { error: fatal.error };
    } else if (frame.suspended) {
        // run() may have caught the SuspendSignal and returned (or thrown) anyway
        await ctx.pause(frame.suspended, usage);

        return;
    }

    if (ctx.signal.aborted) {
        await ctx.finish({ status: RunStatus.CANCELLED, usage });

        return;
    }

    if (timeout?.signal.aborted) {
        await ctx.finish({
            status: RunStatus.FAILED,
            usage,
            error: toRunError(timeout.signal.reason),
        });

        return;
    }

    if ('output' in outcome) {
        const json = toJsonOutput(outcome.output);

        outcome = json ? { output: json.value } : { error: new ValidationError(`The output of simple agent "${agent.name}" is not JSON-serialisable.`) };
    }

    // a run another owner took over gets no step from this execution
    if (!ctx.ownsRun || await ctx.ownsRun()) {
        const step: Step = {
            runId: run.id,
            index: (await stepService.find(run.id)).length,
            kind: 'tool',
            name: agent.name,
            input: run.trigger.payload,
            ...('error' in outcome ? { error: toRunError(outcome.error) } : { output: outcome.output }),
            startedAt,
            finishedAt: new Date(clock.now()),
        };

        await stepService.create(step);
        ctx.onStepAppended(step);
    }

    if ('error' in outcome) {
        await ctx.finish({
            status: RunStatus.FAILED,
            usage,
            error: toRunError(outcome.error),
        });

        return;
    }

    await ctx.finish({
        status: RunStatus.COMPLETED,
        usage,
        ...(outcome.output !== undefined ? { output: outcome.output } : {}),
    });
}
