<p align="center">
    <img src="https://raw.githubusercontent.com/chamvi/chamvi/master/.github/assets/logo.svg" alt="@chamvi/chat-telegram-ui" width="128" height="128" />
</p>

<h1 align="center">@chamvi/chat-telegram-ui</h1>

<p align="center">
    <b>The Telegram bot in the chamvi dashboard.</b><br>
    Configure a `telegramModule()` bot, its token and who may start runs.
</p>

<p align="center">
    <a href="https://www.npmjs.com/package/@chamvi/chat-telegram-ui"><img src="https://img.shields.io/npm/v/@chamvi/chat-telegram-ui" alt="npm version" /></a>
    <a href="https://github.com/chamvi/chamvi/actions/workflows/ci.yml"><img src="https://github.com/chamvi/chamvi/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
    <a href="https://github.com/chamvi/chamvi/blob/master/packages/chat-telegram-ui/LICENSE"><img src="https://img.shields.io/npm/l/@chamvi/chat-telegram-ui" alt="License" /></a>
</p>

---

## Installation

```bash
npm install @chamvi/chat-telegram-ui @chamvi/chat-telegram @chamvi/ui @chamvi/app --save
```

ESM only, Node.js `>=26.0.0`. `@chamvi/app` is an optional peer dependency of the `/module` entry. The page is prebuilt: it ships no runtime dependency of its own.

## Usage

```typescript
import { createApp } from '@chamvi/app';
import { telegramModule } from '@chamvi/chat-telegram/module';
import { chatTelegramUiModule } from '@chamvi/chat-telegram-ui/module';
import { uiModule } from '@chamvi/ui/module';

export const app = createApp({
    modules: [uiModule(), telegramModule({ state, resolveInvoker }), chatTelegramUiModule()],
});
```

Telegram appears in the dashboard's sidebar and is served at `<uiBase>/ext/chat-telegram`. Viewing needs `chamvi_connection_read`, saving `chamvi_connection_write` for the connection `telegram` (the module's `name`). Several bots are several `telegramModule()`s, one page.

- **The status of the bot**, live: connecting, connected, disconnected, held elsewhere (another replica or instance polls this bot) or failed.
- **The form**: the token (write-only), the users and chats by their numeric ids, and the mention rule. An empty user list admits nobody: such a bot polls and answers nobody.
- **A saved change applies [without a restart](https://chamvi.dev/guide/ui#when-a-saved-change-applies)**, and the page follows the bot until it is connected or has failed; saving again retries a failed one (with several replicas an unchanged save does so only when it reaches one whose bot failed). A value set in the environment or in code is locked here and needs a restart.
- **Reset connection** discards a stored token that can no longer be read, for example after its encryption key was lost.

## Options

| Option | Default | |
|---|---|---|
| `uiBase` | `'/ui'` | The dashboard's path; set it to the value given to `uiModule({ basePath })` |

See [Dashboard](https://chamvi.dev/guide/ui#connection-pages) for the field states and permissions, and [Telegram](https://chamvi.dev/deployment/telegram#editing-it-in-the-dashboard) for the bot.

## License

Published under [Apache License 2.0](./LICENSE).
