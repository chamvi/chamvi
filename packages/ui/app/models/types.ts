/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

/** A provider a model cannot use: with its `problem`, or absent from the app without one. */
export type ProviderIssue = { name: string; problem?: string };

/** Whose new runs go to a provider. */
export type ProviderUsers = {
    agents: string[];
    /** The app's default model names it. */
    isDefault: boolean;
};
