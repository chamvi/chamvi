/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { expect, test } from '@playwright/test';
import type { APIRequestContext, Page } from '@playwright/test';
import { shortId } from '../../app/runs/helpers/index.ts';
import { E2E_ORIGIN, E2E_TOKEN } from './demo/constants.ts';

const AUTH = { authorization: `Bearer ${E2E_TOKEN}` };

/** Console errors and uncaught page errors, checked at the end of each test. */
function watchErrors(page: Page): string[] {
    const errors: string[] = [];

    page.on('console', (message) => {
        if (message.type() === 'error') {
            errors.push(message.text());
        }
    });
    page.on('pageerror', (error) => {
        errors.push(error.message);
    });

    return errors;
}

async function signIn(page: Page): Promise<void> {
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    await page.getByLabel('Bearer token').fill(E2E_TOKEN);
    await page.getByRole('button', { name: 'Use token' }).click();
    await expect(page.getByTestId('principal')).toHaveText('e2e');
}

async function dispatch(request: APIRequestContext): Promise<string> {
    const response = await request.post(`${E2E_ORIGIN}/agents/deploy/runs`, { headers: AUTH, data: { payload: { env: 'prod' } } });

    expect(response.status()).toBe(202);

    return (await response.json() as { runId: string }).runId;
}

async function readRun(request: APIRequestContext, id: string) {
    const response = await request.get(`${E2E_ORIGIN}/runs/${id}`, { headers: AUTH });

    return await response.json() as { status: string; steps: Array<{ kind: string; output?: Record<string, unknown> }> };
}

test('dispatch, live run, approve, completed', async ({ page, request }) => {
    const errors = watchErrors(page);

    await page.goto('');
    await signIn(page);
    // a full page load would drop this marker: every later step is a client-side navigation
    await page.evaluate(() => {
        (window as unknown as { marker: boolean }).marker = true;
    });
    await page.getByRole('link', { name: 'Runs' }).first().click();
    await expect(page).toHaveURL(/\/ui\/runs$/);

    const runId = await dispatch(request);
    const row = page.getByTestId('runs').locator('tr', { hasText: shortId(runId) });

    await expect(row).toBeVisible({ timeout: 8000 });
    await row.click();

    await expect(page).toHaveURL(new RegExp(`/ui/runs/${runId}$`));
    await expect(page.getByTestId('status').first()).toHaveText('waiting', { timeout: 15_000 });
    await expect(page.getByTestId('timeline').getByTestId('step').filter({ hasText: 'calls deploy' })).toBeVisible();

    await page.getByRole('link', { name: 'Approvals' }).first().click();

    const approval = page.locator(`[data-testid="approval"][data-run="${runId}"]`);

    await expect(approval).toBeVisible();
    await expect(approval.getByTestId('approval-title')).toHaveText('Deploy prod?');
    await expect(approval.getByTestId('approval-body')).toHaveText('Rolls the demo release out to prod.');
    await expect(approval.getByTestId('approval-tool')).toHaveText('deploy');
    await expect(approval.getByTestId('notified')).toHaveText('capture · ops');
    await approval.getByRole('button', { name: 'Approve' }).click();

    const decided = page.getByTestId('decided').filter({ hasText: shortId(runId) });

    await expect(decided).toContainText('Approved by e2e');
    await decided.getByRole('link', { name: shortId(runId) }).click();

    await expect(page).toHaveURL(new RegExp(`/ui/runs/${runId}$`));
    await expect(page.getByTestId('status').first()).toHaveText('completed', { timeout: 20_000 });
    await expect(page.getByTestId('decision')).toHaveText('approved by e2e');
    await expect(page.getByTestId('output')).toContainText('deployed prod');
    expect(await page.evaluate(() => (window as unknown as { marker?: boolean }).marker)).toBe(true);

    expect((await readRun(request, runId)).status).toBe('completed');
    expect(errors.filter((e) => /Content Security Policy/i.test(e))).toEqual([]);
    expect(errors).toEqual([]);
});

test('open an agent and start a run from its page', async ({ page }) => {
    const errors = watchErrors(page);

    await page.goto('');
    await signIn(page);

    // signing in lands on the agents overview
    await expect(page).toHaveURL(/\/ui\/agents$/);
    await expect(page.getByRole('heading', { name: 'Agents' })).toBeVisible();

    const card = page.locator('[data-testid="agent-card"][data-agent="deploy"]');

    await expect(card.getByTestId('channel-chip')).toHaveText(['http']);
    await expect(page.locator('[data-testid="agent-card"][data-agent="digest"]').getByTestId('channel-chip')).toHaveText(['cron0 8 * * 1-5']);
    await card.getByRole('link', { name: 'deploy', exact: true }).click();

    await expect(page).toHaveURL(/\/ui\/agents\/deploy$/);
    await expect(page.getByRole('heading', { name: 'deploy', level: 1 })).toBeVisible();
    await page.getByRole('button', { name: 'Start run' }).first().click();

    const form = page.getByTestId('start-run');

    await form.locator('textarea[name="payload"]').fill('{ "env": "staging" }');
    await form.getByRole('button', { name: 'Start run' }).click();
    await expect(form).toBeHidden();

    // the new run shows on the overview, newest first, and opens its page
    const recent = page.getByTestId('recent-runs').locator('a').first();

    await expect(recent).toBeVisible();
    await recent.click();
    await expect(page).toHaveURL(/\/ui\/runs\/[0-9a-f-]+$/);
    await page.getByTestId('timeline').getByText('Envelope (first user message)').click();
    await expect(page.getByTestId('timeline')).toContainText('"staging"');
    await expect(page.getByTestId('status').first()).toHaveText('waiting', { timeout: 15_000 });

    // the agent name leads back to the agent page
    await page.getByTestId('run-agent').getByRole('link', { name: 'deploy' }).click();
    await expect(page).toHaveURL(/\/ui\/agents\/deploy$/);
    await page.getByRole('tab', { name: /Runs/ }).click();
    await expect(page.getByTestId('runs').locator('tbody tr').first()).toBeVisible();

    await page.goto('agents/digest');
    await expect(page.getByRole('heading', { name: 'digest', level: 1 })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Start run' })).toHaveCount(0);
    await page.getByRole('tab', { name: /State/ }).click();
    await expect(page.getByTestId('kv')).toContainText('last_digest_at');
    expect(errors).toEqual([]);
});

test('fonts are self-hosted, dark mode applies and phones get no sideways scroll', async ({ page }) => {
    const errors = watchErrors(page);
    const fonts: string[] = [];

    page.on('request', (r) => {
        if (r.resourceType() === 'font') {
            fonts.push(r.url());
        }
    });
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('');
    await signIn(page);

    for (const path of [
        'agents',
        'agents/deploy',
        'agents/deploy/settings',
        'runs',
        'approvals',
        'schedules',
        'models',
        'components',
    ]) {
        await page.goto(path);
        // an empty page is never too wide and asks for no font
        await expect(page.getByRole('heading', { level: 1 }), path).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(390);
    }

    // with a text: the default is a space, which every subset holds, so it asks for the unused ones too
    await expect.poll(() => page.evaluate(() => document.fonts.check('700 16px "Geist Variable"', 'Agents'))).toBe(true);
    expect(await page.evaluate(() => document.documentElement.classList.contains('dark'))).toBe(true);
    // the dark page ground of the Cobalt tokens
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(8, 9, 11)');
    expect(fonts.length).toBeGreaterThan(0);
    expect(fonts.every((url) => url.startsWith(E2E_ORIGIN))).toBe(true);
    expect(errors).toEqual([]);
});

test('the components page lists the cron channel and its status', async ({ page }) => {
    const errors = watchErrors(page);

    await page.goto('');
    await signIn(page);
    await page.locator('a[data-nav="components"]').click();
    await expect(page.getByRole('heading', { name: 'Components' })).toBeVisible();
    await expect(page.locator('a[data-nav="components"]')).toHaveAttribute('aria-current', 'page');

    const cron = page.locator('tr[data-component="cron"]');

    await expect(cron).toBeVisible();
    await expect(cron.locator('.ch-kind')).toHaveText('channel');
    await expect(cron.getByTestId('component-status')).toHaveText(/^(idle|running|healthy|failing)$/);
    expect(errors).toEqual([]);
});

test('the run page follows a run live', async ({ page, request }) => {
    const errors = watchErrors(page);

    await page.goto('');
    await signIn(page);

    const runId = await dispatch(request);

    // the run page opens while the first model turn still streams
    await page.goto(`runs/${runId}`);
    await expect(page.getByTestId('status').first()).toHaveText('waiting', { timeout: 15_000 });
    await expect(page.getByTestId('live')).toHaveText('SSE');

    // answered elsewhere: the page sees the resumed turn stream and the run settle
    const run = await request.get(`${E2E_ORIGIN}/runs/${runId}`, { headers: AUTH });
    const { waiting } = await run.json() as { waiting: { approvalId: string } };
    const answer = await request.post(`${E2E_ORIGIN}/runs/${runId}/approve`, { headers: AUTH, data: { approvalId: waiting.approvalId, approved: true } });

    expect(answer.status()).toBe(202);
    await expect(page.getByTestId('live-step')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('status').first()).toHaveText('completed', { timeout: 20_000 });
    await expect(page.getByTestId('live-step')).toHaveCount(0);
    expect(errors).toEqual([]);
});

test('an approval link by run signs in, highlights the card and approves', async ({ page, request }) => {
    const errors = watchErrors(page);
    const runId = await dispatch(request);
    let approvalId = '';

    await expect.poll(async () => {
        const run = await readRun(request, runId) as { status: string; waiting?: { approvalId: string } };

        approvalId = run.waiting?.approvalId ?? '';

        return run.status;
    }, { timeout: 15_000 }).toBe('waiting');

    const link = `approvals?run=${runId}&approval=${approvalId}`;

    await page.goto(link);
    await expect(page).toHaveURL(/\/ui\/login\?redirect=/);
    expect(new URL(page.url()).searchParams.get('redirect')).toBe(`/${link}`);
    await signIn(page);

    await expect(page).toHaveURL(new RegExp(`/ui/approvals\\?run=${runId}&approval=${approvalId}$`));

    const card = page.locator(`[data-testid="approval"][data-run="${runId}"]`);

    await expect(card).toHaveCount(1);
    await expect(card).toHaveAttribute('data-linked', 'true');
    await expect(card).toHaveClass(/\blinked\b/);
    await expect(card).toBeFocused();
    await expect(card).toBeInViewport();
    await expect(page.getByTestId('link-notice')).toHaveCount(0);
    await card.getByRole('button', { name: 'Approve' }).click();

    await expect(page.getByTestId('decided').filter({ hasText: shortId(runId) })).toContainText('Approved by e2e');
    await expect.poll(async () => (await readRun(request, runId)).status, { timeout: 20_000 }).toBe('completed');

    const wait = (await readRun(request, runId)).steps.find((step) => step.kind === 'wait');

    expect(wait?.output).toMatchObject({ approved: true, approver: { id: 'e2e' } });

    // the same link once answered: a notice linking the run, no card
    await page.reload();

    const notice = page.getByTestId('link-notice');

    await expect(notice).toContainText('no longer waits');
    await expect(card).toHaveCount(0);
    await notice.getByTestId('link-notice-run').click();
    await expect(page).toHaveURL(new RegExp(`/ui/runs/${runId}$`));
    expect(errors).toEqual([]);
});

test('choose an option on an approval card', async ({ page, request }) => {
    const errors = watchErrors(page);

    await page.goto('');
    await signIn(page);

    const response = await request.post(`${E2E_ORIGIN}/agents/release/runs`, { headers: AUTH, data: { payload: {} } });

    expect(response.status()).toBe(202);

    const { runId } = await response.json() as { runId: string };

    await expect.poll(async () => (await readRun(request, runId)).status, { timeout: 15_000 }).toBe('waiting');

    await page.getByRole('link', { name: 'Approvals' }).first().click();

    const card = page.locator(`[data-testid="approval"][data-run="${runId}"]`);

    await expect(card).toBeVisible();
    await expect(card.getByTestId('approval-option')).toHaveCount(2);

    const approve = card.getByRole('button', { name: 'Approve' });

    await expect(approve).toBeDisabled();

    // the option's image: a thumbnail under its label, full size in the viewer, Escape closes it
    const thumb = card.locator('[data-option="1.4.0"]').locator('xpath=..').getByTestId('artifact-open');

    await expect(thumb.locator('img')).toHaveAttribute('src', /^blob:/);
    await expect(card.getByText('release-1.4.0.png')).toBeVisible();
    expect(await thumb.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1);
    await thumb.click();

    const viewer = page.getByTestId('artifact-viewer');

    await expect(viewer.locator('img')).toHaveAttribute('alt', 'release-1.4.0.png');
    await page.keyboard.press('Escape');
    await expect(viewer).toBeHidden();

    await card.locator('[data-option="1.4.0"]').locator('xpath=..').getByText('Details').click();
    await expect(card.locator('.ch-diff-add')).toHaveText('+"version": "1.4.0"');
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.setViewportSize({ width: 1280, height: 800 });

    await card.getByLabel('Minor 1.4.0').check();
    await expect(approve).toBeEnabled();
    await approve.click();

    await expect(page.getByTestId('decided').filter({ hasText: shortId(runId) })).toContainText('Approved by e2e');
    await expect.poll(async () => (await readRun(request, runId)).status, { timeout: 20_000 }).toBe('completed');

    const wait = (await readRun(request, runId)).steps.find((step) => step.kind === 'wait');

    expect(wait?.output).toMatchObject({ approved: true, selected: ['1.4.0'] });

    await page.goto(`runs/${runId}`);
    await expect(page.getByTestId('status').first()).toHaveText('completed', { timeout: 20_000 });

    const step = page.getByTestId('timeline').locator('[data-testid="step"][data-kind="wait"]');

    await step.getByTestId('decision').click();
    await expect(step.getByTestId('selected')).toHaveText('Selected: Minor 1.4.0');
    expect(errors).toEqual([]);
});

test('a connection shows its status live and resets, a qr widget is the provider page\'s', async ({ page, request }) => {
    const errors = watchErrors(page);

    // a known start whatever ran before (a retry included): pairing with a QR
    expect((await request.post(`${E2E_ORIGIN}/connections/whatsapp/reset`, { headers: AUTH })).status()).toBe(202);

    await page.goto('');
    await signIn(page);
    await page.getByRole('link', { name: 'Connections' }).first().click();
    await expect(page).toHaveURL(/\/ui\/connections$/);

    const row = page.getByTestId('connections').locator('[data-connection="whatsapp"]');

    await expect(row.getByTestId('connection-status')).toHaveText('pairing');
    await row.getByRole('link', { name: 'whatsapp' }).click();
    await expect(page).toHaveURL(/\/ui\/connections\/whatsapp$/);

    const qr = page.getByTestId('connection-qr');

    await expect(page.getByTestId('connection-status')).toHaveText('pairing');
    await expect(qr).toHaveCount(0);
    // the pairing string itself is never on the page as text
    await expect(page.getByText('demo-pairing-material')).toHaveCount(0);

    expect((await request.post(`${E2E_ORIGIN}/demo/connect`, { headers: AUTH })).status()).toBe(204);
    await expect(page.getByTestId('connection-status')).toHaveText('connected');

    // reset asks in the page, then the status changes over the stream
    page.on('dialog', (dialog) => {
        errors.push(`browser dialog: ${dialog.message()}`);
        void dialog.dismiss();
    });
    await page.getByTestId('connection-reset').click();
    await expect(page.getByTestId('connection-reset-confirm')).toBeVisible();
    await expect(page.getByTestId('connection-reset-keep')).toBeFocused();
    await page.getByTestId('connection-reset-keep').click();
    await expect(page.getByTestId('connection-reset')).toBeFocused();
    await page.getByTestId('connection-reset').click();
    await page.getByTestId('connection-reset-yes').click();
    await expect(page.getByTestId('connection-status')).toHaveText('pairing');
    await expect(qr).toHaveCount(0);
    await expect(page.getByTestId('connection-reset-confirm')).toHaveCount(0);
    expect(errors).toEqual([]);
});
