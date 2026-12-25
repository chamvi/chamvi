/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { expect, test } from '@playwright/test';
import type { APIRequestContext, Page } from '@playwright/test';
import {
    E2E_BOT_TOKEN,
    E2E_REFUSED_TOKEN,
    E2E_SUPPORT_TOKEN,
    E2E_TOKEN,
} from './demo/constants.ts';

const AUTH = { authorization: `Bearer ${E2E_TOKEN}` };
const CONFIG = '/connections/telegram/config';

// one server: the tests change the same bot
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

/** Brings the bot back to nothing stored, whatever ran before (a retry included). */
async function clearBot(request: APIRequestContext): Promise<void> {
    const { revision, generation } = await (await request.get(CONFIG, { headers: AUTH })).json() as { revision: number; generation?: string };

    if (revision > 0) {
        const response = await request.put(CONFIG, {
            headers: AUTH,
            data: {
                revision,
                generation,
                settings: {},
                secrets: { clear: ['token'] },
            },
        });

        expect(response.status()).toBe(200);
    }

    await expect(async () => {
        const config = await (await request.get(CONFIG, { headers: AUTH })).json() as { state: string; applying?: boolean };

        expect(config.applying).toBeUndefined();
        expect(config.state).toBe('not_configured');
    }).toPass();
}

async function openPage(page: Page, query = ''): Promise<void> {
    await page.goto(`/ui/ext/chat-telegram${query}`);
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    await page.getByLabel('Bearer token').fill(E2E_TOKEN);
    await page.getByRole('button', { name: 'Use token' }).click();
    await expect(page.getByRole('heading', { name: 'Bot and access' })).toBeVisible();
}

const secretInput = (page: Page) => page.locator('[data-field="token"] input');

async function saveToken(page: Page, token: string): Promise<void> {
    await secretInput(page).fill(token);
    await page.getByRole('button', { name: 'Save' }).click();
}

/** The form reads the connection again only every 15 seconds: moves the page's clock until `check` holds. */
async function pollUntil(page: Page, check: () => Promise<void>): Promise<void> {
    await expect(async () => {
        await page.clock.fastForward(15_000);
        await check();
    }).toPass({ timeout: 20_000 });
}

test.beforeEach(async ({ page, request }) => {
    await clearBot(request);
    await page.clock.install();
});

test('saves a token and users, sees the change being applied, then the bot connected', async ({ page }) => {
    const errors = watchErrors(page);
    const notice = page.getByTestId('connection-notice');
    const status = page.getByTestId('connection-status');

    // the app may apply the change before the form first reads it: the answers say applying until the test saw the notice
    await page.route(`**${CONFIG}`, async (route) => {
        const response = await route.fetch();

        await route.fulfill({ response, json: { ...await response.json(), ...(route.request().method() === 'PUT' && { applying: true }) } });
    });

    await openPage(page);
    await expect(status).toHaveText('disconnected');
    await expect(page.getByTestId('connection-state')).toHaveText('No bot configured yet: enter the token from BotFather and the users who may start runs.');

    await page.getByLabel('Users').fill('100000001, 100000002');
    await saveToken(page, E2E_BOT_TOKEN);

    await expect(notice).toHaveText('Saved. The change is being applied.');
    await expect(page.getByTestId('secret-set')).toHaveText('Set');
    await expect(secretInput(page)).toHaveCount(0);
    // the status is the live one: no reload, no poll of the page
    await expect(status).toHaveText('connected');

    await page.unroute(`**${CONFIG}`);
    await pollUntil(page, () => expect(notice).toHaveText('Saved. The change is applied.', { timeout: 500 }));

    await page.reload();
    await expect(status).toHaveText('connected');
    await expect(page.getByLabel('Users')).toHaveValue('100000001, 100000002');
    await expect(notice).toHaveCount(0);
    expect(await page.content()).not.toContain('made-up-token');
    expect(errors).toEqual([]);
});

test('a refused token shows the bot as failed, and saving again retries it', async ({ page, request }) => {
    const errors = watchErrors(page);
    const status = page.getByTestId('connection-status');

    await openPage(page);
    await saveToken(page, E2E_REFUSED_TOKEN);
    await expect(status).toHaveText('failed');
    await pollUntil(page, () => expect(page.getByTestId('connection-bot-retry')).toContainText('save again to retry', { timeout: 500 }));

    // an unchanged save writes a new revision, so the app tries the bot again
    const { revision } = await (await request.get(CONFIG, { headers: AUTH })).json() as { revision: number };
    const saved = page.waitForResponse((response) => response.request().method() === 'PUT');

    await page.getByRole('button', { name: 'Save' }).click();
    expect(await (await saved).json()).toMatchObject({ revision: revision + 1 });

    await page.getByRole('button', { name: 'Replace' }).click();
    await saveToken(page, E2E_BOT_TOKEN);
    await expect(status).toHaveText('connected');
    await pollUntil(page, () => expect(page.getByTestId('connection-bot-failed')).toHaveCount(0, { timeout: 500 }));
    expect(errors).toEqual([]);
});

test('a bot another instance polls is held elsewhere, and the page says what that means', async ({ page }) => {
    const errors = watchErrors(page);

    await openPage(page);
    await saveToken(page, E2E_SUPPORT_TOKEN);

    await expect(page.getByTestId('connection-status')).toHaveText('held elsewhere');
    await expect(page.getByTestId('telegram-held')).toContainText('Another replica or instance polls this bot');
    expect(errors).toEqual([]);
});

test('fields from the environment are locked and name their variable', async ({ page }) => {
    const errors = watchErrors(page);

    await openPage(page, '?connection=support');
    await expect(page.getByTestId('connection-status')).toHaveText('connected');
    await expect(page.locator('[data-field="token"]')).toContainText('TELEGRAM_SUPPORT_TOKEN');
    await expect(page.locator('[data-field="users"]')).toContainText('TELEGRAM_SUPPORT_USERS');
    await expect(page.locator('[data-field="token"] input, [data-field="users"] input')).toHaveCount(0);
    expect(errors).toEqual([]);
});
