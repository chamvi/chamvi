/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { wrapLanguageModel } from 'ai';
import type { LanguageModel } from 'ai';
import { DEFAULT_MODEL_CHUNK_MS, DEFAULT_MODEL_FIRST_CHUNK_MS } from '../../../agent/constants.ts';
import type { AgentModelTimeout } from '../../../agent/types.ts';
import type { IClock } from '../../../clock/types.ts';
import { ModelStalledError } from '../../../errors/index.ts';
import { untilAborted } from '../../../run/helpers.ts';
import type { RunExecution } from './module.ts';
import type { ModelStreamCall, ModelStreamPart, ModelStreamResult } from './types.ts';

/** Sent with the response headers, before the model did anything: no sign that it answers. */
const SILENT_PARTS: ReadonlySet<ModelStreamPart['type']> = new Set(['stream-start', 'response-metadata', 'raw']);

/**
 * The silence limits of one provider call (internal). Only the time a wait on
 * the provider is pending counts, so neither a tool nor a slow reader does.
 */
class ModelCallWatch {
    /** Aborted with the ModelStalledError once a limit passed. */
    readonly stalled = new AbortController();

    protected readonly clock: IClock;

    protected readonly limits: AgentModelTimeout | false;

    protected readonly signal: AbortSignal | undefined;

    protected limit: keyof AgentModelTimeout = 'firstChunkMs';

    /** What is left of the current limit; false without one. */
    protected left: number | false;

    constructor(clock: IClock, limits: AgentModelTimeout | false, signal: AbortSignal | undefined) {
        this.clock = clock;
        this.limits = limits;
        this.signal = signal;
        this.left = this.limitMs();
    }

    /** `work` of the provider, or the ModelStalledError when the limit passes first; an abort of the call stops the timer only. */
    async wait<T>(work: PromiseLike<T>): Promise<T> {
        const {
            clock,
            signal,
            left,
        } = this;

        if (left === false || signal?.aborted) {
            return work;
        }

        const startedAt = clock.now();
        const timer = clock.setTimeout(() => {
            this.stalled.abort(new ModelStalledError(this.limit, this.limitMs() || 0));
        }, left);
        const stop = () => timer.clear();

        timer.unref?.();
        signal?.addEventListener('abort', stop, { once: true });

        try {
            return await untilAborted(Promise.resolve(work), this.stalled.signal);
        } finally {
            stop();
            signal?.removeEventListener('abort', stop);
            this.left = Math.max(0, left - Math.max(0, clock.now() - startedAt));
        }
    }

    /**
     * Starts the next limit after a part. An opened reasoning block gets the
     * long one: providers open it at once and may then hide all of the thinking.
     */
    received(part: ModelStreamPart): void {
        if (SILENT_PARTS.has(part.type)) {
            return;
        }

        this.limit = part.type === 'reasoning-start' ? 'firstChunkMs' : 'chunkMs';
        this.left = this.limitMs();
    }

    protected limitMs(): number | false {
        if (this.limits === false) {
            return false;
        }

        return this.limits[this.limit] ?? (this.limit === 'firstChunkMs' ? DEFAULT_MODEL_FIRST_CHUNK_MS : DEFAULT_MODEL_CHUNK_MS);
    }
}

/** A stream that only fails: the run fails with the error as it is, where a rejected call could end in a RetryError. */
function failedStream(error: unknown): ModelStreamResult['stream'] {
    return new ReadableStream({
        start(controller) {
            controller.enqueue({ type: 'error', error });
            controller.close();
        },
    });
}

/** `doStream()` of the provider with its waits watched and its error kept on the execution. */
async function streamWatched(
    execution: RunExecution,
    { model, params }: ModelStreamCall,
): Promise<ModelStreamResult> {
    const { clock, agent } = execution.ctx;
    const { abortSignal } = params;
    const watch = new ModelCallWatch(clock, agent.definition.modelTimeout ?? {}, abortSignal);
    const { signal: stalled } = watch.stalled;

    execution.modelError = undefined;

    // a call that throws at once rejects like any other
    const request = Promise.try(() => model.doStream({
        ...params,
        abortSignal: abortSignal ? AbortSignal.any([abortSignal, stalled]) : stalled,
    }));
    let result: ModelStreamResult;

    try {
        result = await watch.wait(request);
    } catch (error) {
        execution.modelError = { error };

        if (stalled.aborted) {
            // the provider may ignore its signal and answer later: nobody would read that stream
            request.then((late) => late.stream.cancel(error)).catch(() => {});

            return { stream: failedStream(error) };
        }

        throw error;
    }

    const reader = result.stream.getReader();
    let finished = false;

    const stream = new ReadableStream<ModelStreamPart>({
        async pull(controller) {
            let read: Awaited<ReturnType<typeof reader.read>>;

            try {
                read = await watch.wait(reader.read());
            } catch (error) {
                if (finished && stalled.aborted) {
                    // the answer is complete, the provider only never closed its stream
                    reader.cancel(error).catch(() => {});
                    controller.close();

                    return;
                }

                execution.modelError = { error };

                if (!stalled.aborted) {
                    throw error;
                }

                // the provider may ignore its signal; nothing waits for it
                reader.cancel(error).catch(() => {});
                controller.enqueue({ type: 'error', error });
                controller.close();

                return;
            }

            if (read.done) {
                controller.close();

                return;
            }

            if (read.value.type === 'error') {
                execution.modelError = { error: read.value.error };
            }

            finished ||= read.value.type === 'finish';
            watch.received(read.value);
            controller.enqueue(read.value);
        },
        cancel: (reason) => reader.cancel(reason),
    }, {
        // nothing is read ahead: a part nobody asked for is no wait on the provider
        highWaterMark: 0,
    });

    return { ...result, stream };
}

/**
 * The model an execution streams from (internal), with the identity of
 * `model`: a call that goes silent past the agent's `modelTimeout` is aborted
 * and its stream fails with a ModelStalledError, and the error of the last
 * call is kept as `execution.modelError`. Calls that do not stream pass through.
 */
export function watchExecutionModel(execution: RunExecution, model: LanguageModel): LanguageModel {
    // a resolver may hand out an id for the AI SDK's own provider, which nothing here can wrap
    if (typeof model === 'string') {
        return model;
    }

    return wrapLanguageModel({ model, middleware: { wrapStream: (call) => streamWatched(execution, call) } });
}
