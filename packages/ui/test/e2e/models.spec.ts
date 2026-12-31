/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { expect, test } from '@playwright/test';
import { signInBeforeLoad } from './visual.ts';

test('change the model of an agent, then a limit, and reset both', async ({ page }) => {
    const row = page.locator('tr[data-agent="deploy"]');
    const dialog = page.getByTestId('model-dialog');

    await signInBeforeLoad(page);
    await page.goto('agents');
    await page.getByRole('link', { name: 'Models' }).click();

    // a provider the app cannot use: refused at the field, with the server's words
    await row.getByRole('button', { name: 'Change' }).click();
    await dialog.getByRole('combobox', { name: 'Provider' }).click();
    await page.getByRole('option', { name: 'lab' }).click();
    await dialog.getByLabel('Model id').fill('small');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog).toContainText('names no usable provider');

    await dialog.getByRole('combobox', { name: 'Provider' }).click();
    await page.getByRole('option', { name: 'team' }).click();
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog).toBeHidden();
    await expect(row).toContainText('team/small');
    await expect(row).toContainText('assigned');

    await row.getByRole('link', { name: 'deploy' }).click();
    await expect(page.getByTestId('agent-model')).toContainText('team/small');
    await page.getByRole('link', { name: 'Settings' }).click();

    const steps = page.locator('[data-setting="maxSteps"]');
    const save = page.getByRole('button', { name: 'Save' });

    await expect(save).toBeDisabled();
    await steps.getByRole('textbox').fill('12');
    await save.click();
    await expect(steps).toContainText('overridden');

    await steps.getByRole('button', { name: 'Reset' }).click();
    await page.locator('[data-setting="model"]').getByRole('button', { name: 'Reset' }).click();
    await save.click();
    await expect(steps).not.toContainText('overridden');
    await expect(save).toBeDisabled();
    await page.getByRole('link', { name: 'Cancel' }).click();
    await expect(page.getByTestId('agent-model')).toContainText('from code');
});
