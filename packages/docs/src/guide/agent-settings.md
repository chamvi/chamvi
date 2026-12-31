# Agent Settings & Models

Code and the environment say which model an agent uses and what a run may cost. An operator can change both at run time, without a deploy: a stored setting wins over the code, and a reset brings the code's value back. Instructions, tools and channels stay code.

Settings are stored in the [database](/repositories/database). With memory repositories they work until the process ends.

## The settings

| Name | Value | Kinds |
|---|---|---|
| `model` | `'<provider>/<model id>'`, at most 255 characters | model |
| `maxSteps` | integer from 1 | model |
| `maxTokens` | integer from 1, or `false` for no limit | model |
| `timeoutMs` | integer from 1 to 2147483647 | model, simple |
| `concurrencyMaxRuns` | integer from 1, or `false` for no limit | model, simple, remote |

For each setting the first of these applies:

1. the agent's stored setting (source `setting`)
2. the agent's code (`code`)
3. for `model`, the stored default model (`default-setting`)
4. the default: `MODEL`, the config file or `createApp({ model })`, and the framework's [limits](/guide/budgets) (`default`)

So the stored default model reaches the agents that name no model of their own.

## What a running run does

A run takes the stored settings when it starts and keeps them, also over an approval pause and a restart: `settings` of `GET /runs/:id` holds the ones it took. `{}` means it started without any. A change reaches the next run, on every replica. `concurrencyMaxRuns` is not a run's: each replica reads it before it starts queued runs.

A model that came from the code or the default is not kept in the run: a waiting run follows a deploy that changes it.

## Over the API

`GET /agents/:name/settings` answers what applies and why:

```json
{
    "agent": "triage",
    "registered": true,
    "data": [
        {
            "name": "model",
            "value": "team/large",
            "source": "setting",
            "overridden": "anthropic/claude-sonnet-5-5",
            "revision": "0b8e...",
            "updatedAt": "2026-12-31T10:00:00.000Z",
            "updatedBy": "user:..."
        },
        { "name": "maxSteps", "value": 20, "source": "default" }
    ]
}
```

A model given as an AI SDK object is shown as `<provider>/<model id>` with `object: true`. `PATCH` on the same path takes the changes and applies all or none:

```json
{
    "changes": [
        { "name": "model", "value": "team/small", "revision": "0b8e..." },
        { "name": "maxSteps", "value": 40 },
        { "name": "maxTokens", "value": null }
    ]
}
```

`null` resets a setting. `revision` is the one you read, left out when the setting had none.

| Status | Code | When |
|---|---|---|
| 400 | `validation_error`, `bad_request` | A value the setting cannot hold, a name twice, or a model that does not resolve; the message says why |
| 403 | `forbidden` | No `chamvi_agent_write` for the agent |
| 404 | `agent_not_found` | No such agent, and nothing stored for its name |
| 409 | `agent_setting_changed` | Somebody changed the setting since you read it: read again |
| 409 | `conflict` | The kind of agent has no such setting, the agent is not registered, or the app stores no settings |

The settings of an agent that was removed stay, with `registered: false`, and apply again when the agent comes back. A stored setting nothing uses is listed with `ignored: true`. Both can only be reset.

`GET /models` lists the providers a model string can name (with `source` and, for a broken one, `problem`), the default model, and the agents with a stored model or with settings left behind. `PUT /models/default` with `{ model, revision? }` stores a default, `DELETE /models/default?revision=<revision>` removes it.

## Providers

A provider is declared in [env, the config file or code](/guide/models), or stored as a [connection](/guide/ui) of the type `model-provider`. Storing one needs `ENCRYPTION_KEYS` and `chamvi_connection_create` for the type:

```bash
curl -X POST "$APP/connection-types/model-provider/connections" \
    -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' \
    -d '{ "account": "team", "settings": { "type": "openai-compatible", "baseUrl": "https://models.example.com/v1" }, "secrets": { "apiKey": "sk-..." } }'
```

- The account is the part of a model string before the first `/`: `team/large` is the model `large` of this provider. The connection is named `model-provider-team`.
- `type` is one of the [provider types](/guide/models). Its package must be installed; a provider without it is listed with the problem.
- A declared provider wins: a stored one of its name is ignored with a warning, and its connection is read-only.
- A stored base URL on a private address or over `http:` is refused unless `CONNECTIONS_ALLOW_PRIVATE=true`.
- The [test](/guide/ui) of a connection asks the provider for its model list and spends no tokens.

A stored provider that is incomplete or unreadable does not stop the app: only runs that name it fail. Before you delete one, move the agents and the default that use it: a model in code or in `MODEL` whose provider is gone fails the next start.

### Rotate a key

Save the new key on the connection: `PUT /connections/model-provider-team/config` with `{ "revision": 1, "secrets": { "set": { "apiKey": "sk-..." } } }` and the `revision` that `GET` on the same path answers. Each replica builds the provider again within `CONNECTIONS_POLL_MS`; model calls that started before finish with the old key, so revoke it after that. A key from the environment changes with a restart.

## Permission

`chamvi_agent_write` for `{ name, private }` of the agent reads and changes its settings. `/models` concerns every agent and needs the grant without a policy. Providers are connections and follow the `chamvi_connection_*` permissions. See [Permissions & authup](/guide/permissions).
