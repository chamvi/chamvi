/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { ROOT_CONTEXT, trace } from '@opentelemetry/api';
import type { Span, Tracer } from '@opentelemetry/api';
import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
} from 'vitest';
import { ADMIN_TOKEN, createRunTestApp } from '../../utils/app.ts';
import { callTool, connectMcp } from '../../utils/mcp.ts';

describe('mcp.openTelemetry', () => {
    let spans: { name: string; attributes: Record<string, unknown> }[];

    beforeEach(() => {
        spans = [];

        const tracer = {
            startSpan: (name: string, options: { attributes?: Record<string, unknown> } = {}, context = ROOT_CONTEXT): Span => {
                spans.push({ name, attributes: { ...options.attributes } });

                return trace.wrapSpanContext(trace.getSpanContext(context) ?? {
                    traceId: '', 
                    spanId: '', 
                    traceFlags: 0, 
                });
            },
        } as unknown as Tracer;

        trace.setGlobalTracerProvider({ getTracer: () => tracer });
    });

    afterEach(() => {
        trace.disable();
    });

    const run = async (mcp?: { openTelemetry?: boolean }) => {
        const { app } = createRunTestApp(mcp ? { mcp } : {});
        const client = await connectMcp(app, ADMIN_TOKEN);
        const result = await callTool(client, 'run_echo', { payload: { secret: 'marker7f3a' } });

        await client.close();

        return result;
    };

    it('records nothing by default', async () => {
        expect((await run()).isError).toBeFalsy();
        expect((await run({ openTelemetry: false })).isError).toBeFalsy();
        expect(spans).toEqual([]);
    });

    it('records a span per operation, without the arguments', async () => {
        expect((await run({ openTelemetry: true })).isError).toBeFalsy();
        expect(spans.map((span) => span.name)).toContain('tools/call run_echo');
        expect(JSON.stringify(spans)).not.toContain('marker7f3a');
    });
});
