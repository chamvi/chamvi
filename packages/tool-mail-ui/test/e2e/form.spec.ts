/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { E2E_TOKEN } from './demo/constants.ts';

// the second test deletes the account the first one added
test.describe.configure({ mode: 'serial' });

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
}

test('adds a mail account, sees the change applied, reload keeps the session', async ({ page }) => {
    const errors = watchErrors(page);
    const notice = page.getByTestId('connection-notice');
    const config = '**/connections/mail-work/config';

    // the form reads the connection again only every 15 seconds: the test moves the page's clock
    await page.clock.install();
    // the app may apply the account before the form first reads it: the answers say applying until the test saw the notice
    await page.route(config, async (route) => {
        const response = await route.fetch();

        await route.fulfill({ response, json: { ...await response.json(), applying: true } });
    });

    await page.goto('/ui/ext/tool-mail');
    await signIn(page);

    await expect(page.getByTestId('connections-empty')).toBeVisible();
    await page.getByRole('button', { name: '+ Add account' }).click();
    await page.getByLabel('Account id').fill('work');
    await page.getByLabel('Address').fill('agent@example.com');
    await page.getByLabel('IMAP host').fill('imap.example.com');
    await page.locator('[data-field="password"] input').fill('s3cret-value');
    // the typed secret stays a DOM property, never markup
    expect(await page.locator('[data-field="password"] input').getAttribute('value')).toBeNull();
    expect(await page.locator('form').evaluate((element) => element.outerHTML)).not.toContain('s3cret-value');
    await page.getByRole('button', { name: 'Save' }).click();

    await expect(notice).toHaveText('Saved. The change is being applied.');
    await expect(page.getByRole('heading', { name: 'Mail account: work' })).toBeVisible();
    await expect(page.getByTestId('secret-set')).toHaveText('Set');
    await expect(page.locator('[data-field="password"] input')).toHaveCount(0);
    expect(new URL(page.url()).searchParams.get('connection')).toBe('mail-work');
    await expect(page.locator('[data-account="mail-work"]')).toBeVisible();
    await expect(page.locator('[data-account="mail-work"]')).not.toContainText('disconnected');
    await expect(page.getByRole('button', { name: 'Test', exact: true })).toBeVisible();

    await page.getByLabel('IMAP host').fill('other.example.com');
    await expect(page.getByTestId('connection-rebind')).toContainText('enter Password again');
    await expect(page.locator('[data-field="password"] input')).toHaveCount(1);
    await page.getByLabel('IMAP host').fill('imap.example.com');

    // from here the app itself answers: its watcher applies the account within CONNECTIONS_POLL_MS
    await page.unroute(config);
    await expect(async () => {
        await page.clock.fastForward(15_000);
        await expect(notice).toHaveText('Saved. The change is applied.', { timeout: 500 });
    }).toPass({ timeout: 15_000 });

    await page.reload();

    await expect(page.getByTestId('principal')).toHaveText('e2e');
    await expect(page.getByRole('heading', { name: 'Mail account: work' })).toBeVisible();
    await expect(page.getByLabel('IMAP host')).toHaveValue('imap.example.com');
    // the form is loaded: nothing waits for a restart
    await expect(notice).toHaveCount(0);
    await expect(page.locator('body')).not.toContainText('s3cret-value');
    expect(await page.evaluate(() => sessionStorage.getItem('chamvi.token'))).toBe(E2E_TOKEN);
    expect(errors).toEqual([]);
});

test('deletes the account after a confirmation in the page and opens nothing stale', async ({ page }) => {
    const errors = watchErrors(page);

    await page.goto('/ui/ext/tool-mail?connection=mail-work');
    await signIn(page);

    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(page.getByRole('alertdialog')).toContainText('work');
    await page.getByRole('button', { name: 'Delete account' }).click();

    await expect(page.getByTestId('connections-empty')).toBeVisible();
    await expect(page.locator('[data-account="mail-work"]')).toHaveCount(0);
    await expect(page.getByTestId('connection-form-error')).toHaveCount(0);
    expect(errors).toEqual([]);
});

test('a multi-line secret reaches the API with its newlines', async ({ page }) => {
    const errors = watchErrors(page);
    const pem = '-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBgkq\nhkiG9w0BAQEFAASC\n-----END PRIVATE KEY-----\n';

    // the mail type has no multi-line field: the served definition gets one
    await page.route('**/connection-types', async (route) => {
        const response = await route.fetch();
        const body = await response.json() as { data: { fields: { key: string; multiline?: boolean }[] }[] };

        for (const field of body.data.flatMap((type) => type.fields)) {
            if (field.key === 'password') {
                field.multiline = true;
            }
        }

        await route.fulfill({ response, json: body });
    });

    await page.goto('/ui/ext/tool-mail?add=1');
    await signIn(page);

    await page.getByLabel('Account id').fill('pem');
    await page.getByLabel('Address').fill('pem@example.com');
    await page.getByLabel('IMAP host').fill('imap.example.com');

    const area = page.locator('[data-field="password"] textarea');

    await area.fill(pem);
    expect(await area.getAttribute('value')).toBeNull();
    expect(await area.evaluate((element) => element.outerHTML)).not.toContain('MIIEvQIBADANBgkq');

    const created = page.waitForRequest((request) => request.method() === 'POST' && request.url().endsWith('/connection-types/mail/connections'));

    await page.getByRole('button', { name: 'Save' }).click();

    expect(((await created).postDataJSON() as { secrets: { password: string } }).secrets.password).toBe(pem);
    await expect(page.getByTestId('secret-set')).toHaveText('Set');

    // the replacement goes through a PUT, cleared again once saved
    await page.getByRole('button', { name: 'Replace' }).click();
    await expect(area).toHaveValue('');
    await area.fill(pem);

    const saved = page.waitForRequest((request) => request.method() === 'PUT');

    await page.getByRole('button', { name: 'Save' }).click();

    expect(((await saved).postDataJSON() as { secrets: { set: { password: string } } }).secrets.set.password).toBe(pem);
    await expect(area).toHaveCount(0);
    expect(errors).toEqual([]);
});
