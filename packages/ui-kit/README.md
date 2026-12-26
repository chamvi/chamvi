# @chamvi/ui-kit

The shared base of the chamvi dashboard (`@chamvi/ui`) and its `*-ui` pages: the session, the shell pieces, the connection components and the page bootstrap, over the API client of `@chamvi/http-kit`.

Vue, vue-router and the vuecs packages are peer dependencies. A page bundles the kit at build time, so nothing but the built page reaches the app.

## Installation

```bash
npm install @chamvi/ui-kit --save-dev
```

ESM only. A `*-ui` package bundles the kit; a page is registered with its own `/module` entry over `uiPageModule()` from `@chamvi/app`.

## A page on the kit

```ts
// vite.config.ts
import { definePageConfig } from '@chamvi/ui-kit/vite';

export default definePageConfig({ root: 'app' });
```

```ts
// app/main.ts
import '@chamvi/ui-kit-theme/index.css';
import { mountPage } from '@chamvi/ui-kit';
import App from './App.vue';

await mountPage(App);
```

`definePageConfig` carries the Vue plugin, Tailwind and the Lucide icons as a bundled collection, so a page stays within the dashboard's content security policy: nothing is fetched at runtime.

`mountPage` reads the config block the server injects, installs authup when configured and vuecs, restores the session and provides the app context (`useAppContext()`). A page without a principal goes to the dashboard's login. The dashboard passes a router factory for its own routed navigation: `mountPage(App, { router: ({ config, session }) => createRouter(...) })`.

## Connection pages

`ConnectionsPage` is the whole page of a provider: the accounts, the form and its actions.

```vue
<ConnectionsPage slug="chat-discord" type="discord" bot />
```

- `slug` is the page's own slug, `type` the connection type it configures.
- `bot` is for connections that run a bot that logs in. After a save the form follows the bot until it is connected or has failed, at most `BOT_START_FOLLOW_MS` (two minutes), and tells the reader of a failed bot to save again. Set it only when the provider offers `wantsRetry()` on its declared connection: without it, saving again without a change does nothing.
- `ConnectionForm`, for a page of your own, takes the same `bot`.
- A page of your own that has no open connection shows `ConnectionsNotice` with `connectionsError` of `useUiPages()`, and passes `failed` to `AccountsColumn`: a `GET /connections` that failed is not an app without accounts.
- A connection whose stored secrets cannot be read shows a reset with a confirmation in the page. The form does this by itself (`ConnectionRepair`, not exported) when the API says `resettable`; an `embedded` form leaves it out, since the `ConnectionPanel` above has the reset of the session.

## Permissions

The browser never evaluates a permission. The session asks the server which `chamvi_*` names the principal may attempt (`POST /authorization/check`) on sign-in, on restore and every `VERDICT_REFRESH_MS` (60 s), and keeps the answer:

```ts
const { session } = useAppContext();

session.allowed('chamvi_agent_run'); // reactive inside computed() and templates
session.permissions.value.size;      // the allowed names
```

Nothing is allowed until the first answer arrives, nor after it failed or after sign-out. A verdict is an upper bound: a control it shows can still meet a 403 for one resource, and the route behind it decides.

## License

Apache-2.0
