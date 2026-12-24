/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { ToolSet } from 'ai';
import { ChamviError, ErrorCode } from '@chamvi/errors';
import { ConnectionNotConfiguredError, createSwappableClient } from '@chamvi/core';
import type { GithubEvent } from '../subscription/types.ts';
import { normalizeProposals } from '../tools/proposals.ts';
import { buildReadTools, buildWriteTools } from './tools.ts';
import type {
    DeferredGithubAppOptions,
    GithubOctokit,
    GithubRepositoryToken,
    GithubWriteToolsOptions,
    IDeferredGithubApp,
    IGithubApp,
} from './types.ts';

/** What the facade points to: an App, or none while not configured. */
type Binding = {
    app: IGithubApp | undefined;
    close(): Promise<void>;
};

function bindingOf(app: IGithubApp | undefined): Binding {
    // an App holds nothing open
    return { app, close: async () => undefined };
}

/**
 * An `IGithubApp` whose real App arrives later (`bind`), possibly never:
 * while none is bound every use throws ConnectionNotConfiguredError (for an `agent`
 * no connection serves, a ChamviError of the same code naming the agent),
 * which tools turn into a tool error; reaching the object is fine. The tool
 * sets are built on the facade, so they work when built before the App is
 * bound.
 */
export function createDeferredGithubApp(options: DeferredGithubAppOptions): IDeferredGithubApp {
    const proposals = normalizeProposals(options.proposals);
    // one App per tool call: an installation id looked up by one App is unknown to the next
    const binding = createSwappableClient(bindingOf(undefined));

    function resolved(): IGithubApp {
        const target = binding.client.app;

        if (!target) {
            throw 'connection' in options ?
                new ConnectionNotConfiguredError(options.connection) :
                new ChamviError({
                    message: `No GitHub connection is available to the agent "${options.agent}": no GitHub module lists it in agents and none serves every agent.`,
                    code: ErrorCode.CONNECTION_NOT_CONFIGURED,
                });
        }

        return target;
    }

    const app: IDeferredGithubApp = {
        get appId() {
            return resolved().appId;
        },
        get installationId() {
            return resolved().installationId;
        },
        get configured() {
            return binding.client.app !== undefined;
        },
        bind(value: IGithubApp) {
            binding.swap(bindingOf(value));
        },
        unbind() {
            binding.swap(bindingOf(undefined));
        },
        current() {
            return binding.client.app ?? app;
        },
        async octokit(id: number): Promise<GithubOctokit> {
            return resolved().octokit(id);
        },
        async botLogin() {
            return resolved().botLogin();
        },
        async botIdentity() {
            return resolved().botIdentity();
        },
        async repositoryToken(repository, tokenOptions): Promise<GithubRepositoryToken | undefined> {
            return resolved().repositoryToken(repository, tokenOptions);
        },
        async installationFor(repository) {
            return resolved().installationFor(repository);
        },
        async repositoryInstallation(repository) {
            return resolved().repositoryInstallation(repository);
        },
        async installations() {
            return resolved().installations();
        },
        verifySignature(body: Uint8Array, signature: string | null): boolean {
            return resolved().verifySignature(body, signature);
        },
        readTools(): ToolSet {
            return buildReadTools(app);
        },
        writeTools(toolsOptions?: GithubWriteToolsOptions): ToolSet {
            return buildWriteTools(app, proposals, toolsOptions);
        },
    };

    return app;
}

/** The App behind `app` now: one object for work of several requests, whatever is bound meanwhile. */
export function currentGithubApp(app: IGithubApp): IGithubApp {
    return (app as Partial<IDeferredGithubApp>).current?.() ?? app;
}

/**
 * The run payload of a delivery `app` took for the channel of `facade`: with
 * the App's id where another App can replace it, since an installation id
 * means nothing to the next one.
 */
export function deliveryPayloadOf(event: GithubEvent, facade: IGithubApp, app: IGithubApp): GithubEvent & { appId?: string } {
    return app === facade ? event : { ...event, appId: app.appId };
}

/** Whether another App than `app` took the delivery of this run payload; false for a payload without an App id. */
export function isDeliveryOfAnotherApp(payload: Record<string, unknown>, app: IGithubApp): boolean {
    return payload.appId !== undefined && payload.appId !== app.appId;
}

/** False only for a deferred App while none is bound. */
export function isGithubAppConfigured(app: IGithubApp): boolean {
    return (app as Partial<IDeferredGithubApp>).configured !== false;
}
