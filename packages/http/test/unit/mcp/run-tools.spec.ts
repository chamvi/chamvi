/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { Permission } from '@chamvi/access';
import { z } from 'zod';
import {
    InvalidAgentDefinitionError,
    defineModelAgent,
    defineSimpleAgent,
} from '@chamvi/core';
import { assertMcpRunTool, http, httpChannel } from '@chamvi/http';
import {
    ADMIN_TOKEN,
    call,
    createRunAgents,
    createRunTestApp,
    restricted,
    tokenFor,
} from '../../utils/app.ts';
import { textModel } from '../../utils/model.ts';
import { callTool, connectMcp, textOf } from '../../utils/mcp.ts';
import { createTestEngine } from '@chamvi/test-kit';
import type { ToolResultFor } from '@modelcontextprotocol/server';
import type { RUN_TOOL_OUTPUT } from '../../../src/mcp/helpers/index.ts';
import { toolError, toolResult } from '../../../src/mcp/helpers/index.ts';
import type { RunToolResult } from '../../../src/mcp/types.ts';

type TreeNode = { name: string; children: TreeNode[] };

const TreeNodeSchema: z.ZodType<TreeNode> = z.object({
    name: z.string(),
    get children() {
        return z.array(TreeNodeSchema);
    },
});

function recursiveAgent() {
    return defineModelAgent({
        name: 'tree',
        model: textModel(),
        instructions: 'Tree runs.',
        channels: [http.on({ schema: z.object({ root: TreeNodeSchema, alias: TreeNodeSchema }) })],
    });
}

/** Every local `$ref` in `schema`, resolved as a JSON pointer from `root`. */
function resolveRefs(root: unknown, node: unknown = root): unknown[] {
    if (Array.isArray(node)) {
        return node.flatMap((item) => resolveRefs(root, item));
    }

    if (typeof node !== 'object' || node === null) {
        return [];
    }

    const resolved: unknown[] = [];

    for (const [key, value] of Object.entries(node)) {
        if (key === '$ref' && typeof value === 'string') {
            expect(value.startsWith('#')).toBe(true);

            const target = value.slice(1).split('/').filter(Boolean)
                .map((segment) => segment.replaceAll('~1', '/').replaceAll('~0', '~'))
                .reduce<unknown>((current, segment) => (current as Record<string, unknown> | undefined)?.[segment], root);

            resolved.push(target);
        } else {
            resolved.push(...resolveRefs(root, value));
        }
    }

    return resolved;
}

function typedAgent() {
    return defineModelAgent({
        name: 'typed',
        model: textModel(),
        instructions: 'Typed runs.\nSecond line.',
        channels: [http.on({ schema: z.object({ n: z.number() }) })],
    });
}

describe('mcp run_<agent>', () => {
    it('describes structured instructions using only the first nonblank system line', async () => {
        const agents = [defineModelAgent({
            name: 'structured',
            model: textModel(),
            channels: [http.on()],
            instructions: [
                { role: 'user', content: 'private example' },
                { role: 'system', content: '  \n ' },
                { role: 'assistant', content: 'private answer' },
                { role: 'system', content: '\n  Structured runs.  \nMore.' },
            ],
        }), defineModelAgent({
            name: 'examples',
            model: textModel(),
            channels: [http.on()],
            instructions: [
                {
                    role: 'user',
                    content: [{
                        type: 'image',
                        image: new Uint8Array([1]),
                        mediaType: 'image/png',
                    }],
                },
                { role: 'assistant', content: 'private answer' },
            ],
        })];
        const { app } = createRunTestApp({ agents });
        const client = await connectMcp(app, ADMIN_TOKEN);
        const { tools } = await client.listTools();

        expect(tools.find((entry) => entry.name === 'run_structured')?.description).toBe('Structured runs.');
        expect(tools.find((entry) => entry.name === 'run_examples')?.description).toBe('Starts a run of agent "examples".');
        await client.close();
    });

    it('describes an agent by its description, a simple agent included', async () => {
        const agents = [defineSimpleAgent({
            name: 'fan',
            description: 'Fans out reviews.',
            channels: [http.on()],
            run: () => 'ok',
        }), defineSimpleAgent({
            name: 'plain',
            channels: [http.on()],
            run: () => 'ok',
        }), defineModelAgent({
            name: 'described',
            description: 'Described runs.',
            model: textModel(),
            instructions: 'Instruction runs.',
            channels: [http.on()],
        })];
        const { app } = createRunTestApp({ agents });
        const client = await connectMcp(app, ADMIN_TOKEN);
        const { tools } = await client.listTools();

        expect(tools.find((entry) => entry.name === 'run_fan')?.description).toBe('Fans out reviews.');
        expect(tools.find((entry) => entry.name === 'run_plain')?.description).toBe('Starts a run of agent "plain".');
        expect(tools.find((entry) => entry.name === 'run_described')?.description).toBe('Described runs.');
        await client.close();
    });

    it('lists one tool per agent with an http subscription', async () => {
        const { app } = createRunTestApp();
        const client = await connectMcp(app, ADMIN_TOKEN);
        const names = (await client.listTools()).tools.map((t) => t.name);

        expect(names).toEqual(expect.arrayContaining(['run_echo', 'run_gate']));
        expect(names).not.toContain('run_sweep');
        expect(names).not.toContain('run_hooked');
        await client.close();
    });

    it('lists only the agents the principal may run', async () => {
        const { app } = createRunTestApp();
        const client = await connectMcp(app, tokenFor(restricted(Permission.AGENT_RUN, { name: 'echo' })));
        const names = (await client.listTools()).tools.map((t) => t.name);

        expect(names).toContain('run_echo');
        expect(names).not.toContain('run_gate');
        await client.close();
    });

    it('describes its input, including the payload schema', async () => {
        const { app } = createRunTestApp({ agents: [...createRunAgents(), typedAgent()] });
        const client = await connectMcp(app, ADMIN_TOKEN);
        const { tools } = await client.listTools();
        const echo = tools.find((t) => t.name === 'run_echo')!;

        expect(echo.inputSchema.properties).toHaveProperty('waitSeconds');

        const typed = tools.find((t) => t.name === 'run_typed')!;

        expect(typed.description).toContain('Typed runs.');
        expect(typed.description).not.toContain('Second line.');
        expect(typed.inputSchema.properties?.payload).toMatchObject({
            type: 'object',
            properties: { n: { type: 'number' } },
        });
        await client.close();
    });

    it('dispatches through the http subscription as channel mcp', async () => {
        const { app, store } = createRunTestApp();
        const client = await connectMcp(app, ADMIN_TOKEN);
        const result = await callTool(client, 'run_echo', { payload: { n: 1 } });

        expect(result.isError).toBeFalsy();

        const content = result.structuredContent as { runId: string };

        expect(content).toEqual({
            runId: expect.any(String),
            status: 'queued',
            deduplicated: false,
        });
        expect((await store.runService.findOne(content.runId))?.trigger).toMatchObject({
            agent: 'echo',
            trigger: 'http',
            channel: 'mcp',
            payload: { n: 1 },
        });
        await client.close();
    });

    it('advertises its output schema and answers the structured result as text too', async () => {
        const { app } = createRunTestApp();
        const client = await connectMcp(app, ADMIN_TOKEN);
        const { tools } = await client.listTools();

        expect(tools.find((tool) => tool.name === 'run_echo')?.outputSchema).toMatchObject({
            type: 'object',
            required: ['runId', 'status', 'deduplicated'],
            properties: { waiting: { anyOf: expect.any(Array) } },
        });

        const started = await callTool(client, 'run_echo', {});

        expect(started.content).toEqual([{ type: 'text', text: JSON.stringify(started.structuredContent) }]);

        const read = await callTool(client, 'get_run', { runId: started.structuredContent!.runId });

        expect(read.content).toEqual([{ type: 'text', text: JSON.stringify(read.structuredContent) }]);
        expect(read.structuredContent!.createdAt).toEqual(expect.stringMatching(/Z$/));
        await client.close();
    });

    it('checks a result against the output schema at compile time', () => {
        const callback = (result: ToolResultFor<typeof RUN_TOOL_OUTPUT>) => result;

        callback(toolResult<RunToolResult>({
            runId: 'r1',
            status: 'queued',
            deduplicated: false,
        }));
        // a refusal carries no structured content
        callback(toolError('refused'));
        // @ts-expect-error no run id
        callback(toolResult({ status: 'queued' as const, deduplicated: false }));

        expect(callback(toolError('refused')).isError).toBe(true);
    });

    it('dedupes an idempotencyKey within mcp, not across transports', async () => {
        const { app, store } = createRunTestApp();
        const client = await connectMcp(app, ADMIN_TOKEN);
        const first = await callTool(client, 'run_echo', { idempotencyKey: 'k-1' });
        const second = await callTool(client, 'run_echo', { idempotencyKey: 'k-1' });

        expect(second.structuredContent).toMatchObject({
            runId: (first.structuredContent as { runId: string }).runId,
            status: 'queued',
            deduplicated: true,
        });

        await call(app, 'POST', '/agents/echo/runs', { token: ADMIN_TOKEN, body: { idempotencyKey: 'k-1' } });
        expect((await store.runService.find({ agent: 'echo' })).total).toBe(2);
        await client.close();
    });

    it('rejects an invalid payload without dispatching', async () => {
        const { app, store } = createRunTestApp({ agents: [...createRunAgents(), typedAgent()] });
        const client = await connectMcp(app, ADMIN_TOKEN);
        const result = await callTool(client, 'run_typed', { payload: { n: 'x' } });

        expect(result.isError).toBe(true);
        expect(textOf(result)).toContain('payload');
        expect((await store.runService.find({ agent: 'typed' })).total).toBe(0);
        await client.close();
    });

    it('rejects unknown arguments', async () => {
        const { app, store } = createRunTestApp();
        const client = await connectMcp(app, ADMIN_TOKEN);
        const result = await callTool(client, 'run_echo', { extra: 1 });

        expect(result.isError).toBe(true);
        expect((await store.runService.find({})).total).toBe(0);
        await client.close();
    });

    it('advertises a recursive payload schema whose refs resolve from the tool schema', async () => {
        const { app, store } = createRunTestApp({ agents: [...createRunAgents(), recursiveAgent()] });
        const client = await connectMcp(app, ADMIN_TOKEN);
        const { tools } = await client.listTools();
        const tree = tools.find((t) => t.name === 'run_tree')!;
        const targets = resolveRefs(tree.inputSchema);

        expect(targets.length).toBeGreaterThan(0);

        for (const target of targets) {
            expect(target).toMatchObject({ type: 'object' });
        }

        const payload = {
            root: { name: 'a', children: [{ name: 'b', children: [] }] },
            alias: { name: 'c', children: [] },
        };
        const result = await callTool(client, 'run_tree', { payload });

        expect(result.isError, textOf(result)).toBeFalsy();

        const { runId } = result.structuredContent as { runId: string };

        expect((await store.runService.findOne(runId))?.trigger.payload).toEqual(payload);

        const invalid = await callTool(client, 'run_tree', { payload: { root: { name: 'a', children: [{ name: 1 }] }, alias: payload.alias } });

        expect(invalid.isError).toBe(true);
        await client.close();
    });

    it('converts the payload schema once, not per request', async () => {
        const schema = z.object({ n: z.number() });
        const input = vi.spyOn(schema['~standard'].jsonSchema!, 'input');
        const agent = defineModelAgent({
            name: 'counted',
            model: textModel(),
            instructions: 'Counted.',
            channels: [http.on({ schema })],
        });
        const { app } = createRunTestApp({ agents: [...createRunAgents(), agent] });

        for (let i = 0; i < 3; i++) {
            const client = await connectMcp(app, ADMIN_TOKEN);

            await client.listTools();
            await callTool(client, 'run_counted', { payload: { n: i } });
            await client.close();
        }

        expect(input).toHaveBeenCalledTimes(1);
    });

    it('fails the app when run_<agent> would exceed the 64 characters MCP allows', () => {
        const long = defineModelAgent({
            name: 'a'.repeat(61),
            model: textModel(),
            instructions: 'Long.',
            channels: [http.on()],
        });

        expect(() => createRunTestApp({ agents: [long] })).toThrow(InvalidAgentDefinitionError);
        expect(() => createRunTestApp({ agents: [long], mcp: false })).not.toThrow();

        const fits = defineModelAgent({ ...long.definition, name: 'a'.repeat(60) });

        expect(() => createRunTestApp({ agents: [fits] })).not.toThrow();
    });

    it('reports a folder agent whose run_<agent> cannot be built instead of failing the app', async () => {
        const long = defineModelAgent({
            name: 'a'.repeat(61),
            model: textModel(),
            instructions: 'Long.',
            channels: [http.on()],
        });
        const engine = createTestEngine({
            agents: [],
            channels: [httpChannel()],
        });

        await engine.putAgent(long, { revision: 'h1' });

        const errors: unknown[] = [];

        const { app } = createRunTestApp({
            engine,
            onError: (error) => {
                errors.push(error);
            },
        });

        expect(errors).toEqual([expect.any(InvalidAgentDefinitionError)]);

        const client = await connectMcp(app, ADMIN_TOKEN);

        expect((await client.listTools()).tools.map((t) => t.name)).not.toContain(`run_${long.name}`);
        await client.close();
    });

    it('assertMcpRunTool refuses what createHttpApp refuses', () => {
        const agent = (name: string) => defineModelAgent({
            name,
            model: textModel(),
            instructions: 'x',
            channels: [http.on()],
        });

        expect(() => assertMcpRunTool(agent('a'.repeat(61)))).toThrow(InvalidAgentDefinitionError);
        expect(() => assertMcpRunTool(agent('a'.repeat(60)))).not.toThrow();
        expect(() => assertMcpRunTool(defineModelAgent({
            name: 'a'.repeat(64),
            model: textModel(),
            instructions: 'x',
        }))).not.toThrow();
    });

    it('lists run_<agent> for an agent added later', async () => {
        const { app, engine } = createRunTestApp();

        await engine.putAgent(typedAgent());

        const client = await connectMcp(app, ADMIN_TOKEN);

        expect((await client.listTools()).tools.map((t) => t.name)).toContain('run_typed');

        const result = await callTool(client, 'run_typed', { payload: { n: 1 } });

        expect(result.isError, textOf(result)).toBeFalsy();
        await client.close();

        await engine.removeAgent('typed');

        const after = await connectMcp(app, ADMIN_TOKEN);

        expect((await after.listTools()).tools.map((t) => t.name)).not.toContain('run_typed');
        await after.close();
    });

    it('answers a tool error when the checked agent was replaced by a private one, and starts no run of it', async () => {
        const {
            app, 
            engine, 
            store, 
        } = createRunTestApp();
        const client = await connectMcp(app, tokenFor(restricted(Permission.AGENT_RUN, { private: false })));
        const dispatch = engine.dispatch.bind(engine);

        expect((await client.listTools()).tools.map((t) => t.name)).toContain('run_echo');

        vi.spyOn(engine, 'dispatch').mockImplementationOnce(async (envelope) => {
            await engine.putAgent(defineModelAgent({
                name: 'echo',
                model: textModel(),
                instructions: 'Now private.',
                channels: [http.on()],
                private: true,
            }));

            return dispatch(envelope);
        });

        const result = await callTool(client, 'run_echo', { payload: { n: 1 } });

        expect(result.isError).toBe(true);
        expect(textOf(result)).toContain('was replaced');
        expect((await store.runService.find({})).total).toBe(0);
        await client.close();
    });

    it('replaces run_<agent> when its agent is replaced', async () => {
        const { app, engine } = createRunTestApp({ agents: [...createRunAgents(), typedAgent()] });
        const first = await connectMcp(app, ADMIN_TOKEN);

        expect((await first.listTools()).tools.find((t) => t.name === 'run_typed')?.description).toContain('Typed runs.');
        await first.close();

        const schema = z.object({ s: z.string() });
        const input = vi.spyOn(schema['~standard'].jsonSchema!, 'input');

        await engine.putAgent(defineModelAgent({
            name: 'typed',
            model: textModel(),
            instructions: 'Retyped runs.',
            channels: [http.on({ schema })],
        }));

        for (let i = 0; i < 3; i++) {
            const client = await connectMcp(app, ADMIN_TOKEN);
            const typed = (await client.listTools()).tools.find((t) => t.name === 'run_typed')!;

            expect(typed.description).toContain('Retyped runs.');
            expect(typed.inputSchema.properties?.payload).toMatchObject({ properties: { s: { type: 'string' } } });
            await client.close();
        }

        expect(input).toHaveBeenCalledTimes(1);
    });

    it('reports an uncompilable payload schema of a later agent and skips its tool', async () => {
        const errors: unknown[] = [];
        const { app, engine } = createRunTestApp({
            onError: (error) => {
                errors.push(error);
            },
        });
        const schema = z.object({ n: z.number() });

        vi.spyOn(schema['~standard'].jsonSchema!, 'input').mockReturnValue({ type: 'nonsense' });
        await engine.putAgent(defineModelAgent({
            name: 'broken',
            model: textModel(),
            instructions: 'Broken.',
            channels: [http.on({ schema })],
        }));
        await engine.putAgent(defineModelAgent({
            name: 'a'.repeat(61),
            model: textModel(),
            instructions: 'Long.',
            channels: [http.on()],
        }));

        for (let i = 0; i < 2; i++) {
            const client = await connectMcp(app, ADMIN_TOKEN);
            const names = (await client.listTools()).tools.map((t) => t.name);

            expect(names).toContain('run_echo');
            expect(names).not.toContain('run_broken');
            expect(names).not.toContain(`run_${'a'.repeat(61)}`);
            await client.close();
        }

        expect(errors).toHaveLength(2);
        expect(errors[0]).toBeInstanceOf(InvalidAgentDefinitionError);
        expect((errors[0] as Error).message).toContain('"broken"');
        expect(errors[1]).toBeInstanceOf(InvalidAgentDefinitionError);
    });
});

describe('mcp approve_run on a dispatch wait', () => {
    it('approve_run on a dispatch wait is refused', async () => {
        const { app, store } = createRunTestApp();
        const at = new Date(0);
        const waitId = '0:call-1:w0';

        await store.runService.create({
            id: 'parent',
            agent: 'gate',
            status: 'waiting',
            trigger: {
                id: 't-parent',
                agent: 'gate',
                trigger: 'http',
                channel: 'mcp',
                payload: {},
                receivedAt: at,
            },
            usage: { inputTokens: 0, outputTokens: 0 },
            waiting: {
                kind: 'dispatch',
                id: waitId,
                toolName: 'delegate',
                toolCallId: 'call-1',
                runIds: ['child'],
                expiresAt: new Date(86_400_000),
            },
            createdAt: at,
            updatedAt: at,
        });

        const client = await connectMcp(app, ADMIN_TOKEN);
        const result = await callTool(client, 'approve_run', {
            runId: 'parent',
            approvalId: waitId,
            approved: true,
        });

        expect(result.isError).toBe(true);
        expect((await store.runService.findOne('parent'))?.status).toBe('waiting');
        await client.close();
    });
});
