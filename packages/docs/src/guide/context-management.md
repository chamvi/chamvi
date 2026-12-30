# Context Window & Prompt Cache

A long run (many tool calls, large tool results) can outgrow its model's context window. chamvi compacts the run's stored history before a model call would get too close to the limit, and the run goes on. For Anthropic models it also sets prompt-cache breakpoints, so a long prefix is not paid in full on every call.

This is about one run. What a new run recalls from earlier ones is [Conversation Memory](/guide/conversations).

## Tell chamvi the window

Neither the AI SDK nor chamvi knows how large a model's window is, so you set it, per model in `chamvi.json`:

```json
{
    "model": "anthropic/claude-sonnet-5-5",
    "modelSettings": {
        "anthropic/claude-sonnet-5-5": { "contextWindow": 200000 }
    }
}
```

The key is the model string an agent uses. `context.contextWindow` on an agent overrides it, and is the only way for an agent whose `model` is a `LanguageModel` object. An engine without `@chamvi/app` supplies the number through the optional `contextWindow?(ref)` of its `IModelResolver`.

**Without a known window an agent is compacted only after a call [overflowed it](#when-a-call-overflows-the-window).** An app logs one warning per such agent name when it starts (or when the agent is added later):

```
Agent "maintainer": no context window is known for its model, so its runs are compacted only after a call overflowed it. Set modelSettings["anthropic/claude-sonnet-5-5"].contextWindow in chamvi.json or context.contextWindow on the agent.
```

`context: false` turns compaction off for the agent, and the warning with it. `chamvi start --check` and `run-job` do not log it.

## Options of an agent

```ts
defineModelAgent({
    name: 'maintainer',
    // ...
    context: {
        keepRecent: 20,
        summaryModel: 'anthropic/claude-haiku-5-5',
    },
});
```

| `context` field | Default | Meaning |
|---|---|---|
| `contextWindow` | the model's setting | The window in tokens |
| `thresholdPercent` | `0.9` | The fraction of the window at which a compaction starts, above 0 and at most 1 |
| `keepRecent` | `10` | The trailing messages no compaction touches; at most 4 after an [overflow](#when-a-call-overflows-the-window) |
| `summaryModel` | the agent's model | The model that writes the summary, a [model reference](/guide/models#model-references) |

Only model agents take `context` and `promptCache`; a simple or a remote agent refuses them.

## What a compaction does

Before each model call after the first step, the engine takes the input tokens the last call reported and adds an estimate of what came since (characters / 4). An execution that resumes has no reported number yet and estimates the whole history, without the tool definitions. At `thresholdPercent` of the window it compacts, in two stages:

1. **Trim.** Every tool result above 4000 characters outside the last `keepRecent` messages is cut to its first and last 1500 characters, with a marker naming the removed length between them. No model is called. In a result made of several content parts, the limit applies to each text part, so the whole can stay larger. The result of a tool the provider executed itself (such as Anthropic's web search) is not cut.
2. **Summary**, when the history is still over the threshold. `summaryModel` summarizes the older part, an earlier summary included, in at most 4000 output tokens. The summary replaces that part as one user message.

The summary is skipped when the new messages it would replace (an earlier summary does not count) are estimated below 8000 tokens or 25 % of the window, whichever is smaller: it would save too little for its price.

A compaction never touches:

- the agent's instructions,
- the message that triggered the run, with its attachments,
- a tool call that has no result yet, such as one waiting for an approval,
- the results of tools defined with `retain: true`,
- the last `keepRecent` messages (at most 4 after an [overflow](#when-a-call-overflows-the-window)).

A tool call and its result always stay or go together, so the kept tail can start a little earlier than `keepRecent`.

### When a call overflows the window

A provider refuses an input above the window ("prompt is too long"), which can happen without a known window or when the estimate was too low. chamvi then runs both stages at once, whatever the estimate says, and repeats the call. This pass keeps at most the last 4 messages, or `keepRecent` when that is smaller, so a run of a few large steps is shortened too. The refused call counts neither for `maxSteps` nor as a step of the history; its `llm` step may still show in the timeline. The summary call gets at most half of the estimated history, its middle cut out, because it has to fit the same window.

The call is repeated once. When it overflows again, or the compaction shortened nothing, the run fails with the provider's error; after a call that succeeded, the next overflow is answered again. An overflow of the run's first call always fails: there is nothing to compact yet. It also fails when what is never touched, such as those last messages, exceeds the window on its own.

chamvi recognizes the overflow messages of the providers in [Models](/guide/models), of Amazon Bedrock, and of vLLM, llama.cpp and Ollama behind `openai-compatible`. Any other error fails the run as it is, and `context: false` turns this off too.

### Keep a tool's results

Set `retain` on a tool whose result the run needs until its end. The `load_skill` tool of [`@chamvi/skills`](/guide/skills) sets it.

```ts
const readPolicy = defineTool({
    description: 'Reads the release policy.',
    inputSchema: z.object({}),
    retain: true,
    execute: async () => loadPolicy(),
});
```

`defineEffectTool()` takes it too. A plain AI SDK `tool()` cannot be retained.

### Reasoning of Anthropic models

After a compaction that changed the history, the reasoning parts of an Anthropic model are removed from the messages that stay. Anthropic [rejects a thinking block](https://platform.claude.com/docs/en/build-with-claude/preserved-thinking/prefix-checks) sent back after an earlier message changed. Reasoning produced later is kept, and other providers keep theirs.

An Anthropic model is recognized by its provider, by `anthropic` or `claude` in its model id, or by a signed or redacted thinking block in the run's history. The last one covers a model whose name says nothing, such as the ARN of a Bedrock application inference profile.

## What is stored

The compacted history replaces the [checkpoint](/guide/execution#checkpoints) of the last completed step, so a recovery or an approval resume starts from the small history. The `llm` and `tool` steps are not changed: they still hold every tool result in full.

Each compaction is a step of kind `compaction`, shown in the dashboard's run timeline. Its `name` is the stage (`trim` or `summary`) and its `output` a `CompactionStepOutput`:

```ts
{
    stage: 'summary',
    messages: { before: 64, after: 13 },
    tokens: { before: 181_000, after: 32_000 }, // estimates
    contextWindow: 200_000, // the window it compacted for, absent when unknown
    usage: { inputTokens: 96_000, outputTokens: 1_900 }, // the summary call
}
```

`engine.on('run.compacted', ({ runId, step }) => ...)` reports it as well, after the checkpoint is saved. A failed summary that changed nothing saves no checkpoint and is reported as `step.appended` only.

## Costs and limits

- **Tokens.** The summary call counts for `run.usage` and [`maxTokens`](/guide/budgets). A compaction step does not count for `maxSteps`.
- **A failed summary does not fail the run.** An error, an empty answer, one cut at the output limit or one that is not smaller than what it replaces leaves the run on the trimmed history. The step is then a `trim` with an `error`, and what the call spent still counts if the model reported it.
- **No compaction per call.** The next one waits until the estimate grew by 10 % of the window, also after a failed summary and in a run that resumed. A run that resumes with a smaller window does not wait.
- **The rest can still be too large.** When the parts that are never touched exceed the window, the provider's error fails the run, after the one retry.
- **Detail is lost.** The model continues on the summary, not on the original messages. Raise `keepRecent` or `retain` a tool when it needs more.
- **Trust.** A summary of untrusted content is untrusted: the run's [taint](/guide/tools#untrusted-content-and-outbound-tools) stays as it is.
- **Prompt cache.** A compaction changes the prefix, so the next call misses the cache once.

## Prompt cache

chamvi marks the last tool, the last system message and the last message of each call as cache breakpoints. On Amazon Bedrock the last tool gets none, because the provider package reads none there; the system message's covers the tools. The marks exist only in the request, never in a checkpoint.

| `promptCache` | Effect |
|---|---|
| unset | On for Anthropic's provider and for Anthropic models on Amazon Bedrock, off for every other model |
| `true` | Forces the breakpoints |
| `false` | No breakpoints |

`true` is needed where the model does not show as Anthropic's: a Bedrock inference profile ARN, an Anthropic provider created with a custom `name`, or a gateway that passes Anthropic's options on.

Breakpoints you set yourself through `providerOptions` are never changed. They count towards the provider's limit of 4, and chamvi adds only what still fits. It also adds none before a breakpoint of yours with `ttl: '1h'`, because Anthropic requires longer lifetimes first. This looks at your tools, instructions and example messages only: a `ttl: '1h'` breakpoint inside the trigger message or a tool result is not reordered, so it follows chamvi's 5 minute ones and Anthropic refuses the call.
