// #region app
import { createApp, defineModelAgent, http } from '@chamvi/app';
import { codingTaskTools } from '@chamvi/coding';
import { claudeCode } from '@chamvi/coding-claude-code';
import { modelGatewayModule } from '@chamvi/model-gateway/module';
import { injectSandboxContext } from '@chamvi/sandbox';
import { sandboxModule } from '@chamvi/sandbox/module';

// "claude" is a model provider of type anthropic: here from env, or stored in the dashboard
const backend = claudeCode({ model: 'claude/claude-opus-5-6' });

const maintainer = defineModelAgent({
    name: 'maintainer',
    instructions: 'Check out the repository named in the payload and hand the work to coding_task. ' +
        'Answer with its summary, and say so when it is stuck.',
    channels: [http.on()],
    tools: (ctx) => {
        const workspaces = injectSandboxContext(ctx);

        return { ...workspaces.tools(), ...codingTaskTools(workspaces, backend) };
    },
    // a task takes up to 30 minutes, a run 15 by default
    budget: { timeoutMs: 45 * 60_000 },
});

export default createApp({
    agents: [maintainer],
    modules: [
        sandboxModule({ allowRepo: (url) => url.startsWith('https://github.com/acme/') }),
        modelGatewayModule(),
    ],
});
// #endregion app
