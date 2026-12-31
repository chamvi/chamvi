/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { Client as BaseClient, FetchTransport, createBearerTokenHook } from 'hapic';
import {
    AccountAPI,
    AgentAPI,
    ArtifactAPI,
    AuthorizationAPI,
    ComponentAPI,
    ConnectionAPI,
    ConnectionTypeAPI,
    ModelAPI,
    RunAPI,
    ScheduleAPI,
    StateAPI,
    UiPageAPI,
} from '../domains/index.ts';
import { REQUEST_TIMEOUT_MS } from '../error/constants.ts';
import { redactRequestError } from '../error/redact.ts';
import type { ClientOptions, IClient } from './types.ts';

/**
 * The chamvi API client (`baseURL` = the API base): hapic plus one API per
 * domain, `client.run.getMany()`. A bearer goes only to the origin of an
 * absolute `baseURL`: a client with a relative one sends none. A failed
 * raw request (`client.get()`) throws hapic's error without the request's
 * headers, body, query and cause, unless `errorTransform` says otherwise.
 */
export class Client extends BaseClient implements IClient {
    readonly timeoutMs: number;

    readonly account: AccountAPI;

    readonly agent: AgentAPI;

    readonly artifact: ArtifactAPI;

    readonly authorization: AuthorizationAPI;

    readonly component: ComponentAPI;

    readonly connection: ConnectionAPI;

    readonly connectionType: ConnectionTypeAPI;

    readonly model: ModelAPI;

    readonly run: RunAPI;

    readonly schedule: ScheduleAPI;

    readonly state: StateAPI;

    readonly uiPage: UiPageAPI;

    constructor(options: ClientOptions = {}) {
        const { timeoutMs, ...rest } = options;

        // the platform fetch per call: hapic's default binds the one present when it was imported
        super({
            transport: new FetchTransport({ fetch: (input, init) => fetch(input, init) }),
            ...rest,
            // after the error hooks, which need the whole request for a retry
            errorTransform: rest.errorTransform ?? redactRequestError,
        });

        this.timeoutMs = timeoutMs ?? REQUEST_TIMEOUT_MS;

        if (!this.getHeader('accept')) {
            this.setHeader('accept', 'application/json');
        }

        // a call's fixed `token` (`bearerToken`), sent only to the origin of an absolute baseURL
        this.on('request', createBearerTokenHook({ options: {}, origins: () => [this.getBaseURL()] }));

        this.account = new AccountAPI({ client: this });
        this.agent = new AgentAPI({ client: this });
        this.artifact = new ArtifactAPI({ client: this });
        this.authorization = new AuthorizationAPI({ client: this });
        this.component = new ComponentAPI({ client: this });
        this.connection = new ConnectionAPI({ client: this });
        this.connectionType = new ConnectionTypeAPI({ client: this });
        this.model = new ModelAPI({ client: this });
        this.run = new RunAPI({ client: this });
        this.schedule = new ScheduleAPI({ client: this });
        this.state = new StateAPI({ client: this });
        this.uiPage = new UiPageAPI({ client: this });
    }
}
