/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { ChamviError } from '@chamvi/errors';
import { systemClock } from '@chamvi/core';
import { normalizePrivateKey } from '../auth/helpers.ts';
import { createInstallationTokens } from '../auth/module.ts';
import { GITHUB_REQUEST_ERROR_CODE } from '../tools/constants.ts';
import { destinationRefusalOf } from '../tools/helpers/index.ts';
import { normalizeAppId, normalizeBaseUrl, normalizeInstallationId } from './helpers/index.ts';
import type { GithubAppOptions } from './types.ts';

const WEBHOOK_SECRET_MISSING = 'The GitHub App has no webhook secret set.';

function failure(message: string): ChamviError {
    return new ChamviError({ message, code: GITHUB_REQUEST_ERROR_CODE });
}

/** The fixed sentence of a failed `GET /app`: a bad JWT gets 401 or 403, a wrong API URL usually 404. */
function refusalOf(status: number | undefined): string {
    if (status === 401 || status === 403) {
        return 'GitHub refused the App ID or private key.';
    }

    if (status === 404) {
        return 'GitHub answered 404 at the configured API URL; a GitHub Enterprise Server URL ends in /api/v3.';
    }

    return 'GitHub cannot be reached at the configured API URL.';
}

/**
 * Creates the App's JWT and calls `GET /app` on its `baseUrl`, then checks
 * that the App has a webhook secret (GitHub masks it, so only its presence)
 * and that `installationId`, when set, is an installation of the App. Bounded
 * by `signal`. A malformed option is an InvalidAgentDefinitionError, a
 * destination a guarded `fetch` refuses its DestinationRefusedError; any other
 * failure is a fixed sentence, never GitHub's text.
 */
export async function verifyGithubApp(
    options: Pick<GithubAppOptions, 'appId' | 'privateKey' | 'baseUrl' | 'fetch' | 'clock' | 'installationId'>,
    signal: AbortSignal,
): Promise<void> {
    signal.throwIfAborted();

    const installationId = normalizeInstallationId(options.installationId);
    const tokens = createInstallationTokens({
        appId: normalizeAppId(options.appId),
        key: normalizePrivateKey(options.privateKey),
        clock: options.clock ?? systemClock,
        baseUrl: normalizeBaseUrl(options.baseUrl),
        fetch: options.fetch,
    });

    /** `send`'s answer; a 404 is `missing`, when what it means is known. */
    const answerOf = async <T>(send: () => Promise<T>, missing?: string): Promise<T> => {
        try {
            return await send();
        } catch (error) {
            signal.throwIfAborted();

            const { status } = error as { status?: number };

            throw destinationRefusalOf(error) ?? failure(status === 404 && missing ? missing : refusalOf(status));
        }
    };

    // signing the JWT can fail too
    const octokit = await answerOf(() => tokens.app());

    await answerOf(() => octokit.request('GET /app', { request: { signal } }));

    const hook = await answerOf(() => octokit.request('GET /app/hook/config', { request: { signal } }), WEBHOOK_SECRET_MISSING);

    if (!hook.data.secret) {
        throw failure(WEBHOOK_SECRET_MISSING);
    }

    if (installationId !== undefined) {
        await answerOf(
            () => octokit.request('GET /app/installations/{installation_id}', { installation_id: installationId, request: { signal } }),
            'GitHub knows no installation with the configured installation ID.',
        );
    }
}
