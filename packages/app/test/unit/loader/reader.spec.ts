/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
} from 'vitest';
import { loadAgent } from '@chamvi/app';
import { createModuleReader, createPackageAliases } from '../../../src/loader/helpers/index.ts';
import { createTempDir, writeTree } from '../../utils/folder.ts';

describe('the default module reader', () => {
    let root: { path: string; remove: () => Promise<void> };

    beforeEach(async () => {
        root = await createTempDir();
    });

    afterEach(async () => {
        await root.remove();
    });

    it('re-reading a changed folder returns the new code, including an imported file', async () => {
        const dir = join(root.path, 'triage');

        await writeTree(dir, {
            'agent.ts': 'import { defineModelAgent } from \'@chamvi/core\';\nimport { text } from \'./_text.ts\';\nexport default defineModelAgent({ name: \'triage\', model: \'test/model\', instructions: text });\n',
            '_text.ts': 'export const text: string = \'one\';\n',
        });

        expect((await loadAgent(dir)).agent.definition.instructions).toBe('one');

        await writeFile(join(dir, '_text.ts'), 'export const text: string = \'two\';\n');

        expect((await loadAgent(dir)).agent.definition.instructions).toBe('two');
    });

    it('re-reading returns the new code of a .mts helper imported from agent.ts and from a tool file it imports', async () => {
        const dir = join(root.path, 'triage');

        await writeTree(dir, {
            'agent.ts': 'import { defineModelAgent } from \'@chamvi/core\';\nimport echo from \'./tools/echo.ts\';\nimport { text } from \'./_text.mts\';\nexport default defineModelAgent({ name: \'triage\', model: \'test/model\', instructions: text, tools: { echo } });\n',
            'tools/echo.ts': 'import { text } from \'../_text.mts\';\nexport default { description: text, inputSchema: { type: \'object\' } };\n',
            '_text.mts': 'export const text: string = \'one\';\n',
        });

        const read = async () => {
            const { agent } = await loadAgent(dir);

            return [agent.definition.instructions, (agent.definition.tools as Record<string, { description: string }>).echo?.description];
        };

        expect(await read()).toEqual(['one', 'one']);

        await writeFile(join(dir, '_text.mts'), 'export const text: string = \'two\';\n');

        expect(await read()).toEqual(['two', 'two']);
    });

    it('a required JSON file is read again', async () => {
        const dir = join(root.path, 'triage');

        await writeTree(dir, {
            'agent.ts': 'import { defineModelAgent } from \'@chamvi/core\';\nimport data from \'./_data.json\';\nexport default defineModelAgent({ name: \'triage\', model: \'test/model\', instructions: data.text });\n',
            '_data.json': JSON.stringify({ text: 'one' }),
        });

        expect((await loadAgent(dir)).agent.definition.instructions).toBe('one');

        await writeFile(join(dir, '_data.json'), JSON.stringify({ text: 'two' }));

        expect((await loadAgent(dir)).agent.definition.instructions).toBe('two');
    });

    it('a pinned package resolves to the app\'s copy, also for an agents dir outside the app tree', async () => {
        const fake = (label: string) => ({
            'package.json': JSON.stringify({
                name: '@chamvi/fake',
                type: 'module',
                exports: { '.': { import: './index.mjs' }, './sub': { import: './sub.mjs' } },
            }),
            'index.mjs': `export const label = '${label}';\nexport const registry = new WeakSet();\nexport function mark(value) { registry.add(value); return value; }\n`,
            'sub.mjs': `export const sub = '${label} sub';\n`,
        });
        const tree: Record<string, string> = { 'app/src/main.ts': '' };

        for (const [file, content] of Object.entries(fake('app'))) {
            tree[`app/node_modules/@chamvi/fake/${file}`] = content;
        }

        // a second copy where a resolution from the agent file upwards would find it
        for (const [file, content] of Object.entries(fake('elsewhere'))) {
            tree[`data/node_modules/@chamvi/fake/${file}`] = content;
        }

        tree['data/volume/agents/triage/agent.ts'] = [
            'import { label, mark } from \'@chamvi/fake\';',
            'import { sub } from \'@chamvi/fake/sub\';',
            'export default { name: \'triage\', definition: { model: \'test/model\', instructions: `${label} ${sub}`, output: mark({}) } };',
            '',
        ].join('\n');
        await writeTree(root.path, tree);

        const reader = createModuleReader(join(root.path, 'app/src/main.ts'));

        const loaded = await loadAgent(join(root.path, 'data/volume/agents/triage'), { load: (path) => reader.read(path) });
        const app = await import(pathToFileURL(join(root.path, 'app/node_modules/@chamvi/fake/index.mjs')).href) as { registry: WeakSet<object> };

        expect(loaded.agent.definition.instructions).toBe('app app sub');
        expect(app.registry.has(loaded.agent.definition.output as object)).toBe(true);
    });

    it('pins @chamvi/*, ai and @ai-sdk/* to the copies the app resolves', () => {
        const aliases = createPackageAliases(import.meta.url);

        expect(Object.keys(aliases)).toEqual(expect.arrayContaining(['@chamvi/core', 'ai', 'ai/test', '@ai-sdk/provider']));
        expect(aliases['@chamvi/core']).toMatch(/core[\\/]dist[\\/]index\.mjs$/);
        expect(Object.keys(aliases).some((key) => key.includes('*') || key.endsWith('/package.json'))).toBe(false);
    });

    it('pins a require-only subpath of a pinned package, after the import conditions', async () => {
        await writeTree(root.path, {
            'app/src/main.ts': '',
            'app/node_modules/@chamvi/fake/package.json': JSON.stringify({
                name: '@chamvi/fake',
                exports: { '.': { import: './index.mjs', require: './index.cjs' }, './legacy': { require: './legacy.cjs' } },
            }),
            'app/node_modules/@chamvi/fake/index.mjs': 'export const label = \'import\';\n',
            'app/node_modules/@chamvi/fake/index.cjs': 'exports.label = \'require\';\n',
            'app/node_modules/@chamvi/fake/legacy.cjs': 'exports.legacy = true;\n',
        });

        const aliases = createPackageAliases(join(root.path, 'app/src/main.ts'));

        expect(aliases['@chamvi/fake']).toMatch(/index\.mjs$/);
        expect(aliases['@chamvi/fake/legacy']).toMatch(/legacy\.cjs$/);
    });

    it('a package from node_modules is the same instance as a native import', async () => {
        const pkg = join(root.path, 'node_modules', 'fake-registry');

        await writeTree(root.path, {
            'node_modules/fake-registry/package.json': JSON.stringify({
                name: 'fake-registry',
                type: 'module',
                exports: { '.': { import: './index.mjs', require: './index.cjs' } },
            }),
            'node_modules/fake-registry/index.mjs': 'export const registry = new WeakSet();\nexport function mark(value) { registry.add(value); return value; }\n',
            'node_modules/fake-registry/index.cjs': 'exports.registry = new WeakSet();\nexports.mark = (value) => { exports.registry.add(value); return value; };\n',
            'agents/triage/agent.ts': [
                'import { mark } from \'fake-registry\';',
                'export default { name: \'triage\', definition: { model: \'test/model\', instructions: \'x\', output: mark({ marked: true }) } };',
                '',
            ].join('\n'),
        });

        const loaded = await loadAgent(join(root.path, 'agents', 'triage'));
        const native = await import(pathToFileURL(join(pkg, 'index.mjs')).href) as { registry: WeakSet<object> };

        expect(native.registry.has(loaded.agent.definition.output as object)).toBe(true);
    });

    it('an agent.ts that imports a .tsx file loads, through the automatic runtime of react by default', async () => {
        await writeTree(root.path, {
            'node_modules/react/package.json': JSON.stringify({
                name: 'react',
                type: 'module',
                exports: { './jsx-runtime': './jsx-runtime.mjs' },
            }),
            'node_modules/react/jsx-runtime.mjs': 'export function jsx(type, props) { return `<${type}>${props.children}</${type}>`; }\nexport const jsxs = jsx;\n',
            'agents/triage/agent.ts': 'import { defineModelAgent } from \'@chamvi/core\';\nimport { text } from \'./_text.tsx\';\nexport default defineModelAgent({ name: \'triage\', model: \'test/model\', instructions: text });\n',
            'agents/triage/_text.tsx': 'const label: string = \'one\';\nexport const text = <b>{label}</b>;\n',
        });

        const dir = join(root.path, 'agents', 'triage');

        expect((await loadAgent(dir)).agent.definition.instructions).toBe('<b>one</b>');

        await writeFile(join(dir, '_text.tsx'), 'const label: string = \'two\';\nexport const text = <b>{label}</b>;\n');

        expect((await loadAgent(dir)).agent.definition.instructions).toBe('<b>two</b>');
    });

    it.each(['.jsx', '.mtsx', '.ctsx'])('a %s file follows a per-file @jsxImportSource pragma', async (extension) => {
        const dir = join(root.path, 'agents', 'triage');

        await writeTree(root.path, {
            'node_modules/cards/package.json': JSON.stringify({
                name: 'cards',
                type: 'module',
                exports: { './jsx-runtime': './jsx-runtime.mjs' },
            }),
            'node_modules/cards/jsx-runtime.mjs': 'export function jsx(type, props) { return `card:${type}:${props.title}`; }\nexport const jsxs = jsx;\n',
            'agents/triage/agent.ts': `import { defineModelAgent } from '@chamvi/core';\nimport { text } from './_text${extension}';\nexport default defineModelAgent({ name: 'triage', model: 'test/model', instructions: text });\n`,
            [`agents/triage/_text${extension}`]: '/** @jsxImportSource cards */\nexport const text = <card title="hi" />;\n',
        });

        expect((await loadAgent(dir)).agent.definition.instructions).toBe('card:card:hi');
    });

    it('a TypeScript enum loads', async () => {
        const dir = join(root.path, 'triage');

        await writeTree(dir, { 'agent.ts': 'import { defineModelAgent } from \'@chamvi/core\';\nenum Kind { Sort = \'sort the inbox\' }\nexport default defineModelAgent({ name: \'triage\', model: \'test/model\', instructions: Kind.Sort });\n' });

        expect((await loadAgent(dir)).agent.definition.instructions).toBe('sort the inbox');
    });
});
