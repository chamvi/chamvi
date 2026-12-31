/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { readFileSync } from 'node:fs';
import { createWorkspaceManager } from '@chamvi/sandbox';
import { createLocalSandbox } from '@chamvi/sandbox-local';
import { mockModel } from '@chamvi/test-kit';
import { describe, expect, it } from 'vitest';
import { createMaintainer } from '../fixtures/readme-example.ts';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('README example', () => {
    it('is the code of test/fixtures/readme-example.ts', () => {
        const blocks = read('../../README.md').matchAll(/```typescript\n([\s\S]*?)```/g).map((match) => match[1]).toArray();

        expect(blocks).toContain(read('../fixtures/readme-example.ts'));
    });

    it('is an agent with coding_task', async () => {
        const manager = createWorkspaceManager({ provider: createLocalSandbox(), gcIntervalMs: 0 });
        const { definition } = createMaintainer(mockModel([]), manager);

        expect(Object.keys(definition.tools!)).toEqual(expect.arrayContaining(['create_workspace', 'coding_task']));
        await manager.close();
    });
});
