<p align="center">
    <img src="https://raw.githubusercontent.com/chamvi/chamvi/master/.github/assets/logo.svg" alt="@chamvi/chat-discord-ui" width="128" height="128" />
</p>

<h1 align="center">@chamvi/chat-discord-ui</h1>

<p align="center">
    <b>The Discord bot in the chamvi dashboard.</b><br>
    Configure a `discordModule()` bot, its token and who may start runs.
</p>

<p align="center">
    <a href="https://www.npmjs.com/package/@chamvi/chat-discord-ui"><img src="https://img.shields.io/npm/v/@chamvi/chat-discord-ui" alt="npm version" /></a>
    <a href="https://github.com/chamvi/chamvi/actions/workflows/ci.yml"><img src="https://github.com/chamvi/chamvi/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
    <a href="https://github.com/chamvi/chamvi/blob/master/packages/chat-discord-ui/LICENSE"><img src="https://img.shields.io/npm/l/@chamvi/chat-discord-ui" alt="License" /></a>
</p>

---

## Installation

```bash
npm install @chamvi/chat-discord-ui @chamvi/chat-discord @chamvi/ui @chamvi/app --save
```

ESM only, Node.js `>=26.0.0`. `@chamvi/app` is an optional peer dependency of the `/module` entry. The page is prebuilt: it ships no runtime dependency of its own.

## Usage

```typescript
import { createApp } from '@chamvi/app';
import { discordModule } from '@chamvi/chat-discord/module';
import { chatDiscordUiModule } from '@chamvi/chat-discord-ui/module';
import { uiModule } from '@chamvi/ui/module';

export const app = createApp({
    modules: [uiModule(), discordModule({ state, resolveInvoker }), chatDiscordUiModule()],
});
```

Discord appears in the dashboard's sidebar and is served at `<uiBase>/ext/chat-discord`. Viewing needs `chamvi_connection_read`, saving `chamvi_connection_write` for the connection `discord` (the module's `name`). A saved change applies [without a restart](https://chamvi.dev/guide/ui#when-a-saved-change-applies), and the page follows the bot until it is connected or has failed; saving again retries a failed one (with several replicas an unchanged save does so only when it reaches one whose bot failed). A value set in the environment or in code is locked here and needs a restart.

## Options

| Option | Default | |
|---|---|---|
| `uiBase` | `'/ui'` | The dashboard's path; set it to the value given to `uiModule({ basePath })` |

See [Dashboard](https://chamvi.dev/guide/ui#connection-pages) for the field states and permissions.

## License

Published under [Apache License 2.0](./LICENSE).
