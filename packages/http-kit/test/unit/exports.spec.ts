/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    describe,
    expect,
    expectTypeOf,
    it,
} from 'vitest';
import type {
    AgentListView,
    ApproveBody,
    KvEntry,
    RunDetailView,
    RunListView,
    StartRunRequestBody,
    StartRunView,
} from '@chamvi/core-kit';
import * as kit from '@chamvi/http-kit';

describe('public api', () => {
    it('exports the client, the domain APIs, the hook, the errors and the helpers', () => {
        expect(Object.keys(kit).sort()).toEqual([
            'AccountAPI',
            'AgentAPI',
            'ApiError',
            'ArtifactAPI',
            'AuthorizationAPI',
            'BaseAPI',
            'Client',
            'ClientAuthenticationHook',
            'ComponentAPI',
            'ConnectionAPI',
            'ConnectionTypeAPI',
            'FATAL_STREAM_STATUSES',
            'PATH_SEGMENT_INVALID_ERROR_CODE',
            'RATE_LIMIT_BACKOFF_MS',
            'RECONNECT_DELAYS_MS',
            'REQUEST_TIMEOUT_MS',
            'RUN_LIST_QUERY_SCHEMA',
            'RunAPI',
            'ScheduleAPI',
            'StateAPI',
            'UiPageAPI',
            'asApiError',
            'buildQueryString',
            'buildRequestConfig',
            'createClient',
            'decodeRunListQuery',
            'encodePathSegment',
            'openConnectionStream',
            'parseEventStream',
            'retryDelayOf',
            'sleep',
            'toApiError',
        ]);
    });

    it('takes its bodies and views from core-kit', () => {
        expectTypeOf<Parameters<kit.IAgentAPI['startRun']>[1]>().toEqualTypeOf<StartRunRequestBody>();
        expectTypeOf<Awaited<ReturnType<kit.IAgentAPI['startRun']>>>().toEqualTypeOf<StartRunView>();
        expectTypeOf<Parameters<kit.IRunAPI['approve']>[1]>().toEqualTypeOf<ApproveBody>();
        expectTypeOf<kit.RunPage>().toEqualTypeOf<kit.Wire<RunListView>>();
        expectTypeOf<kit.RunDetail>().toEqualTypeOf<kit.Wire<RunDetailView>>();
        expectTypeOf<kit.AgentList>().toEqualTypeOf<kit.Wire<AgentListView>>();
        expectTypeOf<Awaited<ReturnType<kit.IStateAPI['getKv']>>>().toEqualTypeOf<KvEntry[]>();
    });
});
