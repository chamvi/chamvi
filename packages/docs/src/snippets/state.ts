import { tool } from 'ai';
import type { LanguageModel } from 'ai';
import { createValidator } from '@validup/zod';
import { defineSchema } from 'validup';
import { z } from 'zod';
import { ValidationError } from '@chamvi/errors';
import { StateService, createAgentState, defineModelAgent } from '@chamvi/core';
import { MemoryRegistry, MemoryStateDocumentRepository, MemoryStateRepository } from '@chamvi/store-memory';

// #region schema
const loop = z.object({
    title: z.string(),
    status: z.enum(['open', 'resolved']),
    due: z.string().optional(),
});
// #endregion schema

// #region container
export const loopContainer = defineSchema()
    .mount('title', createValidator(z.string()))
    .mount('status', createValidator(z.enum(['open', 'resolved'])))
    .mount('due', { optional: true }, createValidator(z.string()))
    .build();
// #endregion container

export function createDigest(model: LanguageModel) {
    // #region agent
    const digest = defineModelAgent({
        name: 'digest',
        model,
        instructions: 'Track open loops across days.',
        state: { loops: loop },
        tools: ({ state }) => ({
            countOpenLoops: tool({
                description: 'Counts the open loops.',
                inputSchema: z.object({}),
                execute: async () => {
                    const open = await state.collection('loops').list({ where: { status: 'open' } });

                    return open.length;
                },
            }),
        }),
    });
    // #endregion agent

    return digest;
}

export async function stateOutsideARun() {
    // #region direct
    // the state service of an engine (`engine.stateService`), here on memory repositories
    const registry = new MemoryRegistry();
    const service = new StateService({
        repository: new MemoryStateRepository({ registry }),
        documentRepository: new MemoryStateDocumentRepository({ registry }),
    });
    const state = createAgentState('digest', { loops: loop }, service);

    await state.set('lastUid', 1042);
    await state.get<number>('lastUid'); // 1042

    const loops = state.collection('loops');

    await loops.upsert('reply-anna', { title: 'Reply to Anna', status: 'open' });
    await loops.list({ where: { status: 'open' }, limit: 10 });
    // [{ id: 'reply-anna', title: 'Reply to Anna', status: 'open' }]
    await loops.remove('reply-anna');
    // #endregion direct
}

export async function invalidDocument() {
    const registry = new MemoryRegistry();
    const state = createAgentState('digest', { loops: loop }, new StateService({
        repository: new MemoryStateRepository({ registry }),
        documentRepository: new MemoryStateDocumentRepository({ registry }),
    }));

    // #region invalid
    try {
        await state.collection('loops').upsert('x', { title: 'Call Bob', status: 'later' as 'open' });
    } catch (error) {
        if (error instanceof ValidationError) {
            for (const issue of error.issues) {
                console.log(issue.path, issue.message);
            }
        }
    }
    // #endregion invalid
}
