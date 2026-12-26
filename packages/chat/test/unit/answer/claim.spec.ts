/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { z } from 'zod';
import { defineModelAgent, defineTool } from '@chamvi/core';
import type { Agent, Engine } from '@chamvi/core';
import type { ApprovalWaitPoint } from '@chamvi/core-kit';
import { CHAT_STOP_TIMEOUT_MS, chatAddress } from '@chamvi/chat';
import type { ChatChannel } from '@chamvi/chat';
import { approvalModel, mockModel, textModel } from '@chamvi/test-kit';
import type { ControllableClock } from '@chamvi/test-kit';
import { createTextMessage } from '../../utils/adapter.ts';
import { createIntakeFixture, flush } from '../../utils/intake.ts';
import type { IntakeFixture } from '../../utils/intake.ts';
import { CHAT_ANSWER_ACCEPT_TIMEOUT_MS } from '../../../src/answer/constants.ts';
import { isRetryableIntakeError } from '../../../src/intake/module.ts';

const ADDRESS = chatAddress({ adapter: 'fake', threadId: 'fake:chat-1' });

const engines: Engine[] = [];
/** ends what a test left hanging */
const releases: Array<() => void> = [];

afterEach(async () => {
    for (const release of releases.splice(0)) {
        release();
    }

    await flush();
    await Promise.all(engines.map((engine) => engine.stop()));
    engines.length = 0;
});

const agents = (channel: ChatChannel): Agent[] => [
    defineModelAgent({
        name: 'asker',
        instructions: 'Ask.',
        model: approvalModel('ask', {}),
        tools: {
            ask: defineTool({
                inputSchema: z.object({}),
                execute: async (_input, { context }) => (await context.channels.findOneOrFail('chat').approve({ title: 'Deploy?', address: ADDRESS })).approved,
            }),
        },
    }),
    defineModelAgent({
        name: 'assistant',
        instructions: 'Answer.',
        model: textModel(),
        channels: [channel.on()],
    }),
];

/** A started channel; with `replicaOf` a later process on the same store and clock. */
async function connect(replicaOf?: Engine) {
    const model = mockModel(Array.from({ length: 3 }, () => ({ parts: [{ type: 'text' as const, text: '{"decision":"approve"}' }] })));
    const fixture = createIntakeFixture({
        agents,
        ...(replicaOf ? { replicaOf } : {}),
        patch: {
            answers: { model },
            resolveInvoker: () => ({
                id: 'owner',
                kind: 'chat',
                bindings: [{ permission: { name: 'chamvi_agent_run' } }, { permission: { name: 'chamvi_agent_approve' } }],
            }),
        },
    });

    engines.push(fixture.engine);
    await fixture.engine.start();

    return { ...fixture, model };
}

/** A channel whose approval reached the chat, and the reply to it. */
async function asked() {
    const fixture = await connect();
    const { runId } = await fixture.engine.dispatch({
        agent: 'asker',
        trigger: 'test',
        channel: 'chat',
        address: ADDRESS,
        payload: {},
    });

    await fixture.engine.idle();
    await vi.waitFor(async () => {
        expect(((await fixture.engine.runService.findOne(runId))?.waiting as ApprovalWaitPoint).notifiedAt).toBeDefined();
    });
    fixture.clock.advance(1);

    return {
        fixture,
        runId,
        message: createTextMessage({
            id: 'r-1',
            text: 'yes',
            sentAt: new Date(fixture.clock.now()),
        }),
    };
}

/** Moves the clock in steps, so what a timer starts runs before the next one. */
async function elapse(clock: ControllableClock, ms: number): Promise<void> {
    await flush();

    for (let left = ms; left > 0; left -= 500) {
        clock.advance(Math.min(500, left));
        await flush();
        await flush();
    }
}

/** Stops the engine while an accept hangs: its channel gives up waiting after its bound. */
async function stopHanging(fixture: IntakeFixture): Promise<void> {
    const stopping = fixture.engine.stop();

    await flush();
    await elapse(fixture.clock, CHAT_STOP_TIMEOUT_MS);
    await stopping;
}

const approvalsOf = async (fixture: IntakeFixture, id: string) => (await fixture.engine.stepService.find(id))
    .filter((step) => step.kind === 'wait' && (step.output as { approved?: boolean }).approved === true);
const statusOf = async (fixture: IntakeFixture, id: string) => (await fixture.engine.runService.findOne(id))?.status;
const assistantRuns = async (fixture: IntakeFixture) => (await fixture.runs()).filter((run) => run.agent === 'assistant');

describe('the claim of a reply\'s answer (#413)', () => {
    it('answers a redelivered reply whose first answer hung across a stop', async () => {
        const {
            fixture, 
            runId, 
            message, 
        } = await asked();
        const { runService } = fixture.engine;
        const update = runService.update.bind(runService);
        const held = Promise.withResolvers<never>();

        releases.push(() => held.reject(new Error('store down')));
        // the store call of the answer hangs: the approval stays open
        runService.update = async (id, patch, options) => (id === runId && patch.status === 'queued' ? held.promise : update(id, patch, options));

        const first = fixture.adapter.deliver(message).catch((error: unknown) => error);

        await vi.waitFor(() => expect(fixture.model.doGenerateCalls).toHaveLength(1));
        await flush();
        await stopHanging(fixture);
        runService.update = update;
        expect(await statusOf(fixture, runId)).toBe('waiting');

        const later = await connect(fixture.engine);
        const second = later.adapter.deliver(message);

        await elapse(later.clock, CHAT_ANSWER_ACCEPT_TIMEOUT_MS);
        await second;
        await later.engine.idle();

        expect(await approvalsOf(later, runId)).toHaveLength(1);
        expect(await assistantRuns(later)).toEqual([]);
        expect(later.errors).toEqual([]);

        // the abandoned accept ends late: nothing more is answered, and the reply stays consumed
        held.reject(new Error('store down'));
        await expect(first).resolves.toMatchObject({ message: 'store down' });
        await later.adapter.deliver(message);
        await later.engine.idle();
        expect(await approvalsOf(later, runId)).toHaveLength(1);
        expect(await assistantRuns(later)).toEqual([]);
    });

    it('drops a redelivery of a completed answer at once', async () => {
        const {
            fixture, 
            runId, 
            message, 
        } = await asked();

        await fixture.adapter.deliver(message);
        await fixture.engine.idle();
        await fixture.engine.stop();

        const later = await connect(fixture.engine);

        // the clock stands still: nothing is waited for
        await later.adapter.deliver(message);
        expect(later.model.doGenerateCalls).toHaveLength(0);
        expect(await approvalsOf(later, runId)).toHaveLength(1);
        expect(await assistantRuns(later)).toEqual([]);
    });

    it('waits for an answer another process is still giving, then drops the redelivery', async () => {
        const {
            fixture, 
            runId, 
            message, 
        } = await asked();
        const approve = fixture.engine.approve.bind(fixture.engine);
        const held = Promise.withResolvers<void>();

        releases.push(held.resolve);
        fixture.engine.approve = async (...args) => {
            await held.promise;
            await approve(...args);
        };

        const first = fixture.adapter.deliver(message);

        await vi.waitFor(() => expect(fixture.model.doGenerateCalls).toHaveLength(1));
        await flush();

        const replica = await connect(fixture.engine);
        const second = replica.adapter.deliver(message);

        await elapse(replica.clock, 1000);
        held.resolve();
        await first;
        await elapse(replica.clock, 1000);
        await second;

        expect(replica.model.doGenerateCalls).toHaveLength(0);
        expect(await approvalsOf(fixture, runId)).toHaveLength(1);
        expect(await assistantRuns(fixture)).toEqual([]);
        expect(replica.adapter.posts).toEqual([]);
    });

    it('drops a redelivery of an answer that landed without its completion', async () => {
        const {
            fixture, 
            runId, 
            message, 
        } = await asked();
        const { idempotencyService } = fixture.engine;
        const claim = idempotencyService.claim.bind(idempotencyService);
        const failure = new Error('store down');

        idempotencyService.claim = async (scope, ...rest) => {
            if (scope.startsWith('chat_answered:')) {
                throw failure;
            }

            return claim(scope, ...rest);
        };
        await fixture.adapter.deliver(message);
        await fixture.engine.idle();
        expect(fixture.errors).toEqual([failure]);
        idempotencyService.claim = claim;
        await fixture.engine.stop();

        const later = await connect(fixture.engine);

        await later.adapter.deliver(message);
        expect(await approvalsOf(later, runId)).toHaveLength(1);
        expect(await assistantRuns(later)).toEqual([]);
        expect(later.adapter.posts).toEqual([]);
    });

    it('refuses a redelivery while the answer is half stored, and answers once it was undone', async () => {
        const {
            fixture, 
            runId, 
            message, 
        } = await asked();
        const { effectService } = fixture.engine;
        const save = effectService.save.bind(effectService);
        const held = Promise.withResolvers<never>();

        releases.push(() => held.reject(new Error('store down')));
        // the run left waiting already, the decision is not stored yet
        effectService.save = async (key, ...rest) => (key.startsWith('approval:') ? held.promise : save(key, ...rest));

        const first = fixture.adapter.deliver(message).catch((error: unknown) => error);

        await vi.waitFor(async () => expect(await statusOf(fixture, runId)).toBe('queued'));

        const replica = await connect(fixture.engine);
        const second = replica.adapter.deliver(message).catch((error: unknown) => error);

        await elapse(replica.clock, CHAT_ANSWER_ACCEPT_TIMEOUT_MS);

        // a redelivery may fix it (a webhook answers 503)
        const refused = await second;

        expect(refused).toMatchObject({ code: 'chat_intake_failed' });
        expect(isRetryableIntakeError(refused)).toBe(true);
        expect(await assistantRuns(replica)).toEqual([]);

        effectService.save = save;
        held.reject(new Error('store down'));
        await first;
        expect(await statusOf(replica, runId)).toBe('waiting');

        // the failed answer released its claim
        await replica.adapter.deliver(message);
        await replica.engine.idle();
        expect(await approvalsOf(replica, runId)).toHaveLength(1);
        expect(await assistantRuns(replica)).toEqual([]);
    });

    it('starts no run for a redelivery read as unclear once another one answered', async () => {
        const {
            fixture, 
            runId, 
            message, 
        } = await asked();
        const held = Promise.withResolvers<never>();

        releases.push(() => held.reject(new Error('store down')));
        // the first delivery is gone: its answer never lands
        fixture.engine.approve = () => held.promise;
        fixture.adapter.deliverIgnored(message);
        await vi.waitFor(() => expect(fixture.model.doGenerateCalls).toHaveLength(1));
        await flush();

        const [answering, unclear] = [await connect(fixture.engine), await connect(fixture.engine)];
        const read = Promise.withResolvers<never>();
        const generate = vi.spyOn(unclear.model, 'doGenerate').mockImplementation(() => read.promise);
        const deliveries = [answering.adapter.deliver(message), unclear.adapter.deliver(message)];

        await elapse(fixture.clock, CHAT_ANSWER_ACCEPT_TIMEOUT_MS);
        await deliveries[0];
        expect(await approvalsOf(answering, runId)).toHaveLength(1);
        expect(generate).toHaveBeenCalled();

        // its classifier fails, so the reading is unclear
        read.reject(new Error('rate limited'));
        await elapse(fixture.clock, CHAT_ANSWER_ACCEPT_TIMEOUT_MS);
        await deliveries[1];

        expect(await approvalsOf(answering, runId)).toHaveLength(1);
        expect(await assistantRuns(answering)).toEqual([]);
    });

    it('starts no run for a reply an earlier delivery took, also when the store fails or the channel stops', async () => {
        const { fixture, message } = await asked();
        const held = Promise.withResolvers<never>();

        releases.push(() => held.reject(new Error('store down')));
        fixture.engine.approve = () => held.promise;
        fixture.adapter.deliverIgnored(message);
        await vi.waitFor(() => expect(fixture.model.doGenerateCalls).toHaveLength(1));
        await flush();

        const replica = await connect(fixture.engine);
        const second = replica.adapter.deliver(message).catch((error: unknown) => error);

        await flush();
        await replica.engine.stop();
        await expect(second).resolves.toMatchObject({ code: 'invalid_run_state' });
        expect(await assistantRuns(replica)).toEqual([]);

        const other = await connect(fixture.engine);
        const failure = new Error('read failed');

        other.engine.runService.findOne = async () => {
            throw failure;
        };
        await expect(other.adapter.deliver(message)).rejects.toBe(failure);
        expect(await assistantRuns(other)).toEqual([]);
    });

    /** A redelivery that gave up the hanging first delivery and stands before its approval scan. */
    async function takenOver() {
        const {
            fixture, 
            runId, 
            message, 
        } = await asked();
        const approve = fixture.engine.approve.bind(fixture.engine);
        const { idempotencyService } = fixture.engine;
        const claim = idempotencyService.claim.bind(idempotencyService);
        const [answer, completion] = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];

        releases.push(answer.resolve, completion.resolve);
        fixture.engine.approve = async (...args) => {
            await answer.promise;
            await approve(...args);
        };
        // the answer lands, its completion does not yet
        idempotencyService.claim = async (scope, ...rest) => {
            if (scope.startsWith('chat_answered:')) {
                await completion.promise;
            }

            return claim(scope, ...rest);
        };
        fixture.adapter.deliverIgnored(message);
        await vi.waitFor(() => expect(fixture.model.doGenerateCalls).toHaveLength(1));
        await flush();

        const replica = await connect(fixture.engine);
        const { runService } = replica.engine;
        const find = runService.find.bind(runService);
        const scan = Promise.withResolvers<void>();
        const scanning = Promise.withResolvers<void>();

        releases.push(scan.resolve);
        runService.find = async (query) => {
            if (query?.waitKind === 'approval') {
                scanning.resolve();
                await scan.promise;
            }

            return find(query);
        };

        const second = replica.adapter.deliver(message).catch((error: unknown) => error);

        await elapse(replica.clock, CHAT_ANSWER_ACCEPT_TIMEOUT_MS);
        await scanning.promise;

        // the first delivery goes on after all
        answer.resolve();
        await vi.waitFor(async () => expect(await approvalsOf(fixture, runId)).toHaveLength(1));

        return {
            replica,
            scan,
            second,
        };
    }

    it('starts no run when the given up delivery answered before the scan, its completion pending', async () => {
        const {
            replica, 
            scan, 
            second, 
        } = await takenOver();

        scan.resolve();
        await expect(second).resolves.toBeUndefined();
        expect(await assistantRuns(replica)).toEqual([]);
    });

    it('refuses a redelivery whose scan fails after it gave the earlier delivery up', async () => {
        const {
            replica, 
            scan, 
            second, 
        } = await takenOver();
        const failure = new Error('scan failed');

        scan.reject(failure);
        await expect(second).resolves.toBe(failure);
        expect(isRetryableIntakeError(failure)).toBe(true);
        expect(await assistantRuns(replica)).toEqual([]);
    });

    it('keeps the reply retryable while another delivery\'s answer is half stored', async () => {
        const {
            fixture, 
            runId, 
            message, 
        } = await asked();
        const { effectService } = fixture.engine;
        const save = effectService.save.bind(effectService);
        const approve = fixture.engine.approve.bind(fixture.engine);
        const [answer, stored] = [Promise.withResolvers<void>(), Promise.withResolvers<never>()];

        releases.push(answer.resolve, () => stored.reject(new Error('store down')));
        effectService.save = async (key, ...rest) => (key.startsWith('approval:') ? stored.promise : save(key, ...rest));
        fixture.engine.approve = async (...args) => {
            await answer.promise;
            await approve(...args);
        };

        const first = fixture.adapter.deliver(message).catch((error: unknown) => error);

        await vi.waitFor(() => expect(fixture.model.doGenerateCalls).toHaveLength(1));
        await flush();

        // takes the hanging delivery over; the first one starts storing its answer right before it
        const replica = await connect(fixture.engine);
        const replicaApprove = replica.engine.approve.bind(replica.engine);

        replica.engine.approve = async (...args) => {
            answer.resolve();
            await vi.waitFor(async () => expect(await statusOf(fixture, runId)).toBe('queued'));
            await replicaApprove(...args);
        };

        const second = replica.adapter.deliver(message).catch((error: unknown) => error);

        await elapse(replica.clock, CHAT_ANSWER_ACCEPT_TIMEOUT_MS);

        const refused = await second;

        expect(refused).toMatchObject({ code: 'chat_intake_failed' });
        expect(isRetryableIntakeError(refused)).toBe(true);
        expect(replica.adapter.posts).toEqual([]);

        // a third delivery in this state starts no run either
        const third = replica.adapter.deliver(message).catch((error: unknown) => error);

        await elapse(replica.clock, CHAT_ANSWER_ACCEPT_TIMEOUT_MS);
        expect(await third).toMatchObject({ code: 'chat_intake_failed' });
        expect(await assistantRuns(replica)).toEqual([]);

        effectService.save = save;
        stored.reject(new Error('store down'));
        await first;
        expect(await statusOf(replica, runId)).toBe('waiting');

        replica.engine.approve = replicaApprove;

        const fourth = replica.adapter.deliver(message);

        await elapse(replica.clock, CHAT_ANSWER_ACCEPT_TIMEOUT_MS);
        await fourth;
        expect(await approvalsOf(replica, runId)).toHaveLength(1);
        expect(await assistantRuns(replica)).toEqual([]);
    });
});
