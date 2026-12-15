/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import vuecs from '@vuecs/core';
import installElements from '@vuecs/elements';
import installForms from '@vuecs/forms';
import tailwind from '@vuecs/theme-tailwind';
import { describe, expect, it } from 'vitest';
import { createSSRApp } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { createMemoryHistory, createRouter } from 'vue-router';
import type { AppContext } from '@chamvi/ui-kit';
import type { RunWire } from '@chamvi/http-kit';
import ApprovalCallout from '../../../../app/components/approval-callout/ApprovalCallout.vue';
import { APP_CONTEXT, installTranslator } from '@chamvi/ui-kit';
import { RouteName } from '../../../../app/router/constants.ts';
import { fakeClient } from '../../../utils/client.ts';
import { wireRun } from '../../../utils/runs.ts';

async function render(run: RunWire, canAnswer = false): Promise<string> {
    const router = createRouter({
        history: createMemoryHistory(),
        routes: [
            { path: '/', component: { render: () => null } },
            {
                path: '/agents/:name',
                name: RouteName.AGENT,
                component: { render: () => null },
            },
            {
                path: '/runs/:id',
                name: RouteName.RUN,
                component: { render: () => null },
            },
        ],
    });

    await router.push('/');
    await router.isReady();

    const app = createSSRApp(ApprovalCallout, { run, canAnswer });

    app.use(router);
    app.use(vuecs, { themes: [tailwind()] });
    app.use(installElements);
    app.use(installForms);
    installTranslator(app);
    // SSR never mounts, so the client is never asked
    app.provide(APP_CONTEXT, { client: fakeClient() } as unknown as AppContext);

    // the other vuecs components are global in the app; here they render as nothing
    for (const name of ['VCCountdown', 'VCTimeago', 'VCButton', 'VCModal']) {
        app.component(name, { render: () => null });
    }

    return renderToString(app);
}

const waiting = {
    kind: 'approval' as const,
    id: 'call-1:0',
    approvalId: 'call-1:0',
    toolName: 'deploy',
    toolCallId: 'call-1',
    title: 'Deploy <prod>?',
    expiresAt: '2026-10-22T10:00:00.000Z',
};

describe('ApprovalCallout', () => {
    it('warns when the run consumed untrusted content', async () => {
        const html = await render(wireRun({
            status: 'waiting',
            waiting,
            taint: { source: 'web.fetch', at: '2026-10-30T10:00:00.000Z' },
        }));

        expect(html).toContain('This run consumed untrusted content. Review this request carefully before approving.');
    });

    it('does not warn for a run without taint', async () => {
        const html = await render(wireRun({ status: 'waiting', waiting }));

        expect(html).not.toContain('approval-untrusted-content');
    });

    it('the approval callout shows title and body', async () => {
        const html = await render(wireRun({
            status: 'waiting',
            waiting: { ...waiting, body: 'Rolls out v2.3.1 to every region.\nTakes ten minutes.' },
        }));

        expect(html).toContain('data-testid="approval-title"');
        expect(html).toContain('Deploy &lt;prod&gt;?');
        expect(html).toContain('data-testid="approval-body"');
        expect(html).toContain('Rolls out v2.3.1 to every region.\nTakes ten minutes.');
        expect(html).toContain('data-testid="approval-tool"');
        expect(html).not.toContain('Tool input');
    });

    it('pretty-prints a JSON body (a trust approval) as a JSON block', async () => {
        const body = JSON.stringify({
            tool: 'git_push',
            input: { branch: 'fix/x' },
            taint: { source: 'channel:github' },
        });
        const html = await render(wireRun({ status: 'waiting', waiting: { ...waiting, body } }));
        const block = html.match(/<div[^>]*data-testid="approval-body"[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? '';

        expect(block).toContain('<pre class="ch-code">');
        expect(block.replace(/<[^>]+>/g, '')).toContain('{\n  &quot;tool&quot;: &quot;git_push&quot;,\n  &quot;input&quot;: {\n    &quot;branch&quot;');
        expect(html).not.toContain(body.replace(/"/g, '&quot;'));
    });

    it.each(['{ not json', '42', '"quoted"'])('keeps a body that is no JSON object as text: %s', async (body) => {
        const html = await render(wireRun({ status: 'waiting', waiting: { ...waiting, body } }));

        expect(html).toContain('<p class="ch-callout-text" data-testid="approval-body"');
        expect(html).not.toContain('<pre class="ch-code">');
    });

    it('leaves the body out when the request has none', async () => {
        const html = await render(wireRun({ status: 'waiting', waiting }));

        expect(html).toContain('Deploy &lt;prod&gt;?');
        expect(html).not.toContain('data-testid="approval-body"');
    });

    const options = [
        {
            id: 'a',
            label: 'Alpha',
            detail: '@@ -1 +1 @@\n-old\n+new <script>x</script>',
        },
        { id: 'b', label: 'Beta' },
    ];

    it('renders radios for a single choice', async () => {
        const html = await render(wireRun({ status: 'waiting', waiting: { ...waiting, options } }));

        expect(html).toContain('data-testid="approval-options"');
        expect(html).toContain('Choose one');

        expect(html.match(/role="radiogroup"/g)).toHaveLength(1);

        const radios = html.match(/<button[^>]*role="radio"[^>]*>/g) ?? [];

        expect(radios).toHaveLength(2);

        // every option labelled by its own label
        for (const [index, radio] of radios.entries()) {
            expect(radio).toContain(`id="option-r1-${index}"`);
            expect(html).toContain(`<label for="option-r1-${index}">`);
        }

        expect(html.match(/<details/g)).toHaveLength(1);
        expect(html).toContain('<pre class="ch-option-detail"');
        expect(html).toContain('<span class="ch-diff-add">+new &lt;script&gt;x&lt;/script&gt;</span>');
        // one line per span, the SSR fragment markers aside
        expect(html.replace(/<!--[[\]]-->/g, '')).toContain('<span class="ch-diff-del">-old</span>\n<span class="ch-diff-add">');
        expect(html).not.toContain('<script>x');
        expect(html).toContain('Alpha');
        expect(html).toContain('Beta');
    });

    it('renders checkboxes for a multiple choice', async () => {
        const html = await render(wireRun({
            status: 'waiting',
            waiting: {
                ...waiting,
                options,
                multiple: true,
            },
        }));

        // the options and the one that selects them all
        expect(html.match(/<button[^>]*role="checkbox"[^>]*>/g)).toHaveLength(3);
        expect(html).not.toContain('role="radio"');
        expect(html).toContain('Choose one or more');
    });

    it('disables the choice without the approve grant and enables it with', async () => {
        const run = wireRun({ status: 'waiting', waiting: { ...waiting, options } });
        const reader = await render(run);
        const approver = await render(run, true);

        const disabledRadios = (html: string) => (html.match(/<button[^>]*role="radio"[^>]*>/g) ?? []).filter((radio) => / disabled /.test(radio));

        expect(disabledRadios(reader)).toHaveLength(2);
        expect(disabledRadios(approver)).toHaveLength(0);
        expect(approver).toContain('Reason (optional, sent to the model)');
        expect(approver).toContain('<textarea');
    });

    it('renders a plain approval without options', async () => {
        const html = await render(wireRun({ status: 'waiting', waiting }));

        expect(html).not.toContain('role="radio"');
        expect(html).not.toContain('role="checkbox"');
        expect(html).not.toContain('data-testid="approval-options"');
    });

    it('shows the request strip above the options', async () => {
        const html = await render(wireRun({
            status: 'waiting',
            waiting: {
                ...waiting,
                artifacts: ['r1.k.overview'],
                options,
            },
        }));
        const strip = html.indexOf('data-testid="artifact-strip"');

        expect(strip).toBeGreaterThan(-1);
        expect(strip).toBeLessThan(html.indexOf('data-testid="approval-options"'));
        expect(html).toContain('data-artifact="r1.k.overview"');
    });

    it('shows each option\'s strip under its label and above Details', async () => {
        const html = await render(wireRun({
            status: 'waiting',
            waiting: {
                ...waiting,
                options: [
                    { ...options[0]!, artifacts: ['r1.k.a1', 'r1.k.a2'] },
                    { ...options[1]!, artifacts: ['r1.k.b1'] },
                ],
            },
        }));
        const rows = html.split('class="ch-callout-option"').slice(1);

        expect(rows).toHaveLength(2);
        expect(rows[0]!.match(/data-artifact="[^"]+"/g)).toEqual(['data-artifact="r1.k.a1"', 'data-artifact="r1.k.a2"']);
        expect(rows[0]!.indexOf('Alpha')).toBeLessThan(rows[0]!.indexOf('data-testid="artifact-strip"'));
        expect(rows[0]!.indexOf('data-testid="artifact-strip"')).toBeLessThan(rows[0]!.indexOf('<details'));
        expect(rows[1]!.match(/data-artifact="[^"]+"/g)).toEqual(['data-artifact="r1.k.b1"']);
    });

    it('renders no strip for a wait point without artifacts', async () => {
        const html = await render(wireRun({ status: 'waiting', waiting: { ...waiting, options } }));

        expect(html).not.toContain('data-testid="artifact-strip"');
    });
});
