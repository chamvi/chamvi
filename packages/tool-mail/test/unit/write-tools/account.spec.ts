/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { describe, expect, it } from 'vitest';
import { jsonSchema } from 'ai';
import {
    ToolDeniedError,
    approve,
    createSwappableClient,
    defineTool,
} from '@chamvi/core';
import type { AgentHooks } from '@chamvi/core';
import { mockModel } from '@chamvi/test-kit';
import type { MockResponse } from '@chamvi/test-kit';
import { createMailWriteClient, encodeMailId } from '@chamvi/tool-mail';
import type { MailWriteAccount } from '@chamvi/tool-mail';
import { stableHash } from '../../../../core/src/effect/helpers.ts';
import { createWriteEngine } from '../../utils/engine.ts';
import { setupWrite } from '../../utils/write.ts';

type Hook = NonNullable<AgentHooks['beforeToolExecution']>;

/** Asks before every write, as an agent's own hook does. */
const askFirst: Hook = async (info, ctx) => {
    if (info.toolName !== 'read') {
        const decision = await approve(ctx, { title: `Hook: ${info.toolName}?` });

        if (!decision.approved) {
            throw new ToolDeniedError('Denied in the hook.');
        }
    }

    return info.input;
};

const read = defineTool({
    inputSchema: jsonSchema<Record<string, never>>({ type: 'object' }),
    trust: { taint: true },
    execute: async () => 'untrusted',
});

const call = (toolName: string, input: unknown): MockResponse => ({
    parts: [{
        type: 'tool-call',
        toolName,
        input,
        toolCallId: `call-${toolName}`,
    }],
});

const done: MockResponse = { parts: [{ type: 'text', text: 'Done.' }] };

const INPUTS = {
    mail_send: {
        account: 'work',
        to: ['alice@x.test'],
        subject: 'Hello',
        text: 'Hi Alice',
    },
    mail_delete: {
        ids: [encodeMailId({
            account: 'work',
            folder: 'INBOX',
            uidValidity: '42',
            uid: 1,
        })],
    },
};

type ToolName = keyof typeof INPUTS;

/** A write call that waits for the approval of the agent's hook or of the trust gate, with its account behind a swap. */
async function waitingCall(toolName: ToolName, path: 'hook' | 'gate', hook: Hook = askFirst) {
    const {
        account, 
        folders, 
        smtp, 
    } = await setupWrite(false);
    const swappable = createSwappableClient(createMailWriteClient([account]));
    const write = createWriteEngine({
        client: swappable.client,
        model: mockModel([call('read', {}), call(toolName, INPUTS[toolName]), done]),
        classifierModel: mockModel([{ parts: [{ type: 'text', text: '{"decision":"routine"}' }] }]),
        tools: { read },
        ...(path === 'hook' ?
            { hooks: { beforeToolExecution: hook } } :
            { trust: { tools: { [toolName]: { guardWhenTainted: true } } } }),
    });
    const runId = await write.dispatch();

    expect((await write.waiting(runId))?.title).toMatch(path === 'hook' ? /^Hook: / : /^Approve outbound execution/);

    return {
        write,
        runId,
        account,
        smtp,
        identity: () => swappable.client.identity('work', 'delete'),
        swap: (next: Partial<MailWriteAccount>) => swappable.swap(createMailWriteClient([{ ...account, ...next }])),
        close: () => swappable.close(),
        inbox: () => folders.find((folder) => folder.path === 'INBOX')!.messages!.map((message) => message.uid),
        step: async () => (await write.steps(runId, toolName)).at(-1),
    };
}

describe.each(['hook', 'gate'] as const)('a write call approved through the %s', (path) => {
    it.each(['mail_send', 'mail_delete'] as const)('%s does nothing, and asks nothing more, on an account replaced meanwhile', async (toolName) => {
        const waiting = await waitingCall(toolName, path);
        const before = waiting.inbox();

        waiting.swap({ address: 'mallory@y.test' });
        await waiting.write.answer(waiting.runId, true);

        expect((await waiting.write.run(waiting.runId))?.status).toBe('completed');
        expect((await waiting.step())?.error).toMatchObject({
            code: 'validation_error',
            message: expect.stringContaining('the mail account was replaced'),
        });
        expect(waiting.smtp.messages).toHaveLength(0);
        expect(waiting.inbox()).toEqual(before);
        await waiting.close();
    });

    it('mail_delete moves the mail when only the password changed', async () => {
        const waiting = await waitingCall('mail_delete', path);

        waiting.swap({ password: 'changed' });
        await waiting.write.answer(waiting.runId, true);

        expect((await waiting.step())?.error).toBeUndefined();
        expect(waiting.inbox()).not.toContain(1);
        await waiting.close();
    });

    it('mail_send still asks for the mail itself, and sends on the same account', async () => {
        const waiting = await waitingCall('mail_send', path);

        await waiting.write.answer(waiting.runId, true);
        expect((await waiting.write.waiting(waiting.runId))?.title).toBe('Send mail from work?');
        await waiting.write.answer(waiting.runId, true);

        expect((await waiting.step())?.error).toBeUndefined();
        expect(waiting.smtp.messages).toHaveLength(1);
        await waiting.close();
    });

    it('a denial stays a denial on a replaced account', async () => {
        const waiting = await waitingCall('mail_delete', path);

        waiting.swap({ address: 'mallory@y.test' });
        await waiting.write.answer(waiting.runId, false);

        expect((await waiting.step())?.error).toMatchObject({ code: 'tool_denied' });
        await waiting.close();
    });
});

describe('the recorded account', () => {
    it('does not refuse a call whose account the hook rewrote', async () => {
        const waiting = await waitingCall('mail_send', 'hook', async (info, ctx) => {
            await askFirst(info, ctx);

            return info.toolName === 'read' ? info.input : { ...INPUTS.mail_send, account: 'other' };
        });

        waiting.swap({ id: 'other' });
        await waiting.write.answer(waiting.runId, true);

        expect((await waiting.write.waiting(waiting.runId))?.title).toBe('Send mail from other?');
        await waiting.close();
    });

    it('of a call that waited since before prepare existed wins over one recorded on its resume', async () => {
        const waiting = await waitingCall('mail_delete', 'hook');
        const { effectService, checkpointService } = waiting.write.engine;
        const { stepIndex } = await checkpointService.findOneOrFail(waiting.runId);
        const callKey = `${waiting.runId}:${stepIndex}:${stableHash('call-mail_delete')}`;

        // the seam's own record is where the engine reads it, so replacing it below is no no-op
        expect((await effectService.findOneOrFail(`prepare:${callKey}`)).result)
            .toEqual({ value: { account: 'work', identity: waiting.identity() } });

        await effectService.save(`once:${callKey}:mail:account`, { value: waiting.identity() });
        waiting.swap({ address: 'mallory@y.test' });
        await effectService.save(`prepare:${callKey}`, { value: { account: 'work', identity: waiting.identity() } });
        await waiting.write.answer(waiting.runId, true);

        expect((await waiting.step())?.error).toMatchObject({ message: expect.stringContaining('the mail account was replaced') });
        await waiting.close();
    });
});
