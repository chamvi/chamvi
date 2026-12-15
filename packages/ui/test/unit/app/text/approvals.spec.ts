/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

// @vitest-environment happy-dom

import { Permission } from '@chamvi/access';
import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { ApiError } from '@chamvi/http-kit';
import type { IClient, RunWire } from '@chamvi/http-kit';
import { RouteName } from '../../../../app/router/constants.ts';
import ApprovalsView from '../../../../app/views/ApprovalsView.vue';
import { fakeClient } from '../../../utils/client.ts';
import type { FakeClientOverrides } from '../../../utils/client.ts';
import { ALL } from '../../../utils/permissions.ts';
import { wireRun } from '../../../utils/runs.ts';
import { renderedText } from '../../../utils/text.ts';
import { mountView, settle } from '../../../utils/view.ts';

/*
 * The rendered text of the approvals inbox: the callouts (body kinds, choice
 * options with a diff detail, artifacts, the notified line, a reader), every
 * linked-approval notice, the decided cards and the empty inbox, pinned
 * before their strings move into the catalogs: the conversion must leave
 * every line as it is.
 */

const NOW = Date.parse('2026-11-28T10:00:00.000Z');
const MINUTE = 60_000;
const at = (ms: number) => new Date(NOW + ms).toISOString();

const waiting = (id: string, wait: Record<string, unknown>, overrides: Partial<RunWire> = {}): RunWire => wireRun({
    id,
    agent: 'deploy',
    status: 'waiting',
    waiting: {
        kind: 'approval',
        id: 'a1',
        approvalId: 'a1',
        toolName: 'deploy_prod',
        toolCallId: 'call-1',
        title: 'Deploy prod?',
        expiresAt: at(90 * MINUTE),
        ...wait,
    },
    createdAt: at(-10 * MINUTE),
    updatedAt: at(-5 * MINUTE),
    ...overrides,
} as Partial<RunWire>);

const TEXT = waiting('01890000-0000-7000-8000-00000000000a', {
    body: 'Ship v1.2.0 to prod.',
    channel: 'github',
    address: 'acme/app#12',
    notifiedAt: at(-4 * MINUTE),
}, { concurrencyKey: 'prod', taint: { at: at(-6 * MINUTE), source: 'web_fetch' } } as Partial<RunWire>);

const CHOICE = waiting('01890000-0000-7000-8000-00000000000b', {
    approvalId: 'a2',
    title: 'Pick a slot',
    body: '{"tool":"deploy","input":{"env":"prod"}}',
    channel: 'chat',
    artifacts: ['art-missing'],
    options: [
        {
            id: 'blue',
            label: 'Blue slot',
            detail: '--- a/slot\n+++ b/slot\n@@ -1 +1 @@\n-green\n+blue',
            artifacts: ['art-file'],
        },
        {
            id: 'green',
            label: 'Green slot',
            detail: 'Keeps the current slot.',
        },
    ],
});

const MULTI = waiting('01890000-0000-7000-8000-00000000000c', {
    approvalId: 'a3',
    title: 'Notify teams',
    options: [{ id: 'ops', label: 'Ops' }, { id: 'dev', label: 'Dev' }],
    multiple: true,
}, { agent: 'digest' });

const page = (data: RunWire[]) => ({
    data,
    meta: {
        total: data.length,
        limit: 50,
        offset: 0,
    },
});

const refused = (permission: string) => new ApiError(403, 'FORBIDDEN', `Missing permission "${permission}".`);

function client(inbox: RunWire[], overrides: FakeClientOverrides = {}): IClient {
    return fakeClient({
        run: {
            getMany: async () => page(inbox),
            getOne: async (id: string) => ({ ...(inbox.find((run) => run.id === id) ?? TEXT), steps: [] }),
            approve: async () => ({ queued: true }),
        },
        artifact: {
            getMany: async () => [{
                id: 'art-file',
                mediaType: 'application/pdf',
                filename: 'plan.pdf',
                size: 10,
                createdAt: at(-MINUTE),
            }],
        },
    } as unknown as FakeClientOverrides, overrides);
}

let unmount: (() => void) | undefined;

beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW });
});

afterEach(() => {
    unmount?.();
    unmount = undefined;
    vi.useRealTimers();
    document.body.innerHTML = '';
});

async function open(api: IClient, path = '/approvals', names: readonly string[] = ALL) {
    const view = await mountView(ApprovalsView, {
        path,
        pattern: '/approvals',
        name: RouteName.APPROVALS,
        client: api,
        names,
    });

    unmount = view.unmount;
    await settle(30);

    return view;
}

const LINK = `/approvals?run=${TEXT.id}&approval=a1`;

async function answer(root: HTMLElement, testId: 'approve' | 'deny', reason = '') {
    const card = root.querySelector<HTMLElement>(`[data-run="${CSS.escape(TEXT.id)}"]`)!;
    const textarea = card.querySelector<HTMLTextAreaElement>('textarea')!;

    textarea.value = reason;
    textarea.dispatchEvent(new Event('input'));
    await settle();
    card.querySelector<HTMLElement>(`[data-testid="${CSS.escape(testId)}"]`)!.click();
    await settle(30);
}

describe('the rendered text of the approvals inbox', () => {
    it('lists the callouts: text, JSON and choice bodies, artifacts and the notified line', async () => {
        const { root } = await open(client([TEXT, CHOICE, MULTI]));

        for (const details of Array.from(root.querySelectorAll('details'))) {
            details.open = true;
        }

        expect(renderedText(root)).toMatchInlineSnapshot(`
          "operate
          /
          approvals
          Approvals
          Tool calls waiting for a person. Approving or denying queues the run again; the model sees your reason.
          polling · 5 s
          Deploy prod?
          waiting
          deploy
          · run
          0000000a
          · prod
          Expires in
          01:30:00
          then denied
          This run consumed untrusted content. Review this request carefully before approving.
          Ship v1.2.0 to prod.
          tool
          deploy_prod
          requested
          5 minutes ago
          notified
          github · acme/app#12
          Reason (optional, sent to the model)
          Approving or denying queues the run again.
          Deny
          Approve
          Pick a slot
          waiting
          deploy
          · run
          0000000b
          Expires in
          01:30:00
          then denied
          {
          "tool"
          :
          "deploy"
          ,
          "input"
          :
          {
          "env"
          :
          "prod"
          } }
          Not available
          art-missing
          Choose one
          Blue slot
          blue
          Download
          plan.pdf
          Details
          --- a/slot
          +++ b/slot
          @@ -1 +1 @@
          -green
          +blue
          Green slot
          green
          Details
          Keeps the current slot.
          tool
          deploy_prod
          requested
          5 minutes ago
          notified
          not sent (retrying)
          Reason (optional, sent to the model)
          Approving or denying queues the run again.
          Deny
          Approve
          Notify teams
          waiting
          digest
          · run
          0000000c
          Expires in
          01:30:00
          then denied
          No details given.
          Choose one or more
          Select all
          Ops
          ops
          Dev
          dev
          tool
          deploy_prod
          requested
          5 minutes ago
          notified
          inbox only
          Reason (optional, sent to the model)
          Approving or denying queues the run again.
          Deny
          Approve
          [title=5 minutes ago]
          [placeholder=Why, in one line]
          [aria-label=Blue slotblue]
          [aria-label=Download plan.pdf]
          [title=application/pdf]
          [aria-label=Green slotgreen]
          [title=5 minutes ago]
          [placeholder=Why, in one line]
          [aria-label=Select all]
          [aria-label=Opsops]
          [aria-label=Devdev]
          [title=5 minutes ago]
          [placeholder=Why, in one line]"
        `);
    });

    it('shows a reader who may not answer', async () => {
        const { root } = await open(client([TEXT]), '/approvals', [Permission.RUN_READ]);

        expect(renderedText(root.querySelector('.ch-callout-foot')!)).toMatchInlineSnapshot(`
          "Answering needs
          chamvi_agent_approve
          for deploy."
        `);
    });

    it('shows the image viewer', async () => {
        const image = waiting('01890000-0000-7000-8000-00000000000d', { artifacts: ['art-image'] });
        const { root } = await open(client([image], {
            artifact: {
                getMany: async () => [{
                    id: 'art-image',
                    runId: '01890000-0000-7000-8000-00000000000d',
                    agent: 'deploy',
                    mediaType: 'image/png',
                    filename: 'shot.png',
                    size: 4,
                    createdAt: at(-MINUTE),
                }],
                read: async () => new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'image/png' }),
            },
        }));

        root.querySelector<HTMLElement>('[data-testid="artifact-open"]')!.click();
        await settle(30);

        expect(renderedText(document.querySelector('[data-testid="artifact-viewer"]')!)).toMatchInlineSnapshot(`
          "shot.png
          Full size. Escape closes.
          Close
          [alt=shot.png]"
        `);
    });

    it('shows an empty inbox', async () => {
        const { root } = await open(client([]));

        expect(renderedText(root)).toMatchInlineSnapshot(`
          "operate
          /
          approvals
          Approvals
          Tool calls waiting for a person. Approving or denying queues the run again; the model sees your reason.
          polling · 5 s
          Nothing waiting for you
          Every paused tool call has an answer. New ones appear here and in the channel that asked."
        `);
    });

    it('names the permissions a 403 lacks', async () => {
        const { root } = await open(client([], {
            run: {
                getMany: async () => {
                    throw refused(Permission.RUN_READ);
                },
            },
        }));

        expect(renderedText(root)).toMatchInlineSnapshot(`
          "operate
          /
          approvals
          Approvals
          Tool calls waiting for a person. Approving or denying queues the run again; the model sees your reason.
          polling · 5 s
          Listing waiting runs needs
          chamvi_run_read
          . An approval link still opens a run of an agent you may run (
          chamvi_agent_run
          )."
        `);
    });
});

describe('the rendered text of a linked approval', () => {
    it('highlights a pending one', async () => {
        const { root } = await open(client([TEXT]), LINK);

        expect(renderedText(root)).toMatchInlineSnapshot(`
          "operate
          /
          approvals
          Approvals
          Tool calls waiting for a person. Approving or denying queues the run again; the model sees your reason.
          polling · 5 s
          Deploy prod?
          waiting
          deploy
          · run
          0000000a
          · prod
          Expires in
          01:30:00
          then denied
          This run consumed untrusted content. Review this request carefully before approving.
          Ship v1.2.0 to prod.
          tool
          deploy_prod
          requested
          5 minutes ago
          notified
          github · acme/app#12
          Reason (optional, sent to the model)
          Approving or denying queues the run again.
          Deny
          Approve
          [aria-label=Linked approval: Deploy prod?, run 0000000a]
          [title=5 minutes ago]
          [placeholder=Why, in one line]"
        `);
    });

    it('says a forbidden one needs the approve permission', async () => {
        const { root } = await open(client([TEXT]), LINK, [Permission.RUN_READ]);

        expect(renderedText(root.querySelector('[data-testid="link-notice"]')!)).toMatchInlineSnapshot(`
          "403
          Answering this approval needs chamvi_agent_approve for deploy, which you do not hold.
          Open run 0000000a"
        `);
    });

    it('says the run no longer waits', async () => {
        const done = wireRun({ id: TEXT.id, status: 'completed' });
        const { root } = await open(client([], { run: { getOne: async () => ({ ...done, steps: [] }) } }), LINK);

        expect(renderedText(root.querySelector('[data-testid="link-notice"]')!)).toMatchInlineSnapshot(`
          "This run no longer waits on this approval: it is completed now.
          Open run 0000000a"
        `);
    });

    it('says the run waits on another approval', async () => {
        const other = waiting(TEXT.id, { approvalId: 'a9', toolName: 'rollback' });
        const { root } = await open(client([], { run: { getOne: async () => ({ ...other, steps: [] }) } }), LINK);

        expect(renderedText(root.querySelector('[data-testid="link-notice"]')!)).toMatchInlineSnapshot(`
          "This run now waits on another approval (rollback); it is listed below.
          Open run 0000000a"
        `);
    });

    it('says the approval expired', async () => {
        const expired = waiting(TEXT.id, { expiresAt: at(-MINUTE) });
        const { root } = await open(client([], { run: { getOne: async () => ({ ...expired, steps: [] }) } }), LINK);

        expect(renderedText(root.querySelector('[data-testid="link-notice"]')!)).toMatchInlineSnapshot(`
          "This approval expired; the engine denies it on its next poll.
          Open run 0000000a"
        `);
    });

    it('says the run is not readable', async () => {
        const { root } = await open(client([], {
            run: {
                getOne: async () => {
                    throw refused(Permission.RUN_READ);
                },
            },
        }), LINK);

        expect(renderedText(root.querySelector('[data-testid="link-notice"]')!)).toMatchInlineSnapshot(`
          "403
          Run 0000000a is not readable with your permissions (chamvi_run_read or chamvi_agent_run for its agent)."
        `);
    });

    it('says the run was not found', async () => {
        const { root } = await open(client([], {
            run: {
                getOne: async () => {
                    throw new ApiError(404, 'not_found', 'no run');
                },
            },
        }), LINK);

        expect(renderedText(root.querySelector('[data-testid="link-notice"]')!)).toMatchInlineSnapshot('"Run 0000000a was not found."');
    });

    it('says the run could not be loaded', async () => {
        const { root } = await open(client([], {
            run: {
                getOne: async () => {
                    throw new ApiError(500, 'internal_error', 'store offline');
                },
            },
        }), LINK);

        expect(renderedText(root.querySelector('[data-testid="link-notice"]')!)).toMatchInlineSnapshot('"Run 0000000a could not be loaded: store offline"');
    });

    it('shows an answered one as decided', async () => {
        const { root } = await open(client([TEXT]), LINK);

        await answer(root, 'approve', 'ship it');

        expect(renderedText(root.querySelector('.ch-callouts')!)).toMatchInlineSnapshot(`
          "deploy_prod
          queued
          deploy
          · run
          0000000a
          Approved
          by a
          : “ship it”
          ·
          less than a minute ago
          Nothing waiting for you
          Every paused tool call has an answer. New ones appear here and in the channel that asked.
          [title=less than a minute ago]"
        `);
    });
});

describe('the rendered text of the decided cards', () => {
    it('shows a denial', async () => {
        const { root } = await open(client([TEXT]));

        await answer(root, 'deny');

        expect(renderedText(root.querySelector('[data-testid="decided"]')!)).toMatchInlineSnapshot(`
          "deploy_prod
          queued
          deploy
          · run
          0000000a
          Denied
          by a
          ·
          less than a minute ago
          [title=less than a minute ago]"
        `);
    });

    it('shows an answer that came too late', async () => {
        const { root } = await open(client([TEXT], {
            run: {
                approve: async () => {
                    throw new ApiError(409, 'conflict', 'moved on');
                },
            },
        }));

        await answer(root, 'approve');

        expect(renderedText(root.querySelector('[data-testid="decided"]')!)).toMatchInlineSnapshot(`
          "deploy_prod
          deploy
          · run
          0000000a
          Already answered, expired or moved on
          ·
          less than a minute ago
          [title=less than a minute ago]"
        `);
    });

    it('shows a refused answer', async () => {
        const { root } = await open(client([TEXT], {
            run: {
                approve: async () => {
                    throw refused(Permission.AGENT_APPROVE);
                },
            },
        }));

        await answer(root, 'approve');

        expect(renderedText(root.querySelector('[data-testid="decided"]')!)).toMatchInlineSnapshot(`
          "deploy_prod
          deploy
          · run
          0000000a
          Answering this approval needs chamvi_agent_approve for deploy
          ·
          less than a minute ago
          [title=less than a minute ago]"
        `);
    });
});
