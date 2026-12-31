import { claudeCode } from '@chamvi/coding-claude-code';
import { codingTaskTools } from '@chamvi/coding';
import { defineModelAgent } from '@chamvi/core';
import type { ModelRef } from '@chamvi/core';
import type { IWorkspaceManager } from '@chamvi/sandbox';

export function createMaintainer(model: ModelRef, workspaces: IWorkspaceManager) {
    return defineModelAgent({
        name: 'maintainer',
        model,
        instructions: 'Check out the repository named in the payload and hand the work to coding_task. ' +
            'Answer with its summary, and say so when it is stuck.',
        tools: {
            ...workspaces.tools(),
            // the provider "claude" of the app, of type anthropic
            ...codingTaskTools(workspaces, claudeCode({ model: 'claude/claude-opus-5-6' })),
        },
        // a task takes up to 30 minutes, the default of a run is 15
        budget: { timeoutMs: 45 * 60_000 },
    });
}
