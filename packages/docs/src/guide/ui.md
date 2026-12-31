# Dashboard

`@chamvi/ui` is a dashboard for the agents of an app: see what each agent does, start a run, watch runs live, answer approvals, look into agent state and see when cron subscriptions fire next. It is a prebuilt Vue 3 app (vuecs, the Cobalt design) that your own `@chamvi/http` app serves on the same origin, so there is no CORS and no second deployment.

```bash
npm install @chamvi/ui --save
```

`uiRoutes()` returns the extra routes for `createHttpApp({ routes })`:

<<< @/snippets/ui.ts#tokens

Open `/ui/` and paste a token; the dashboard opens on the agents overview. Nothing of the dashboard runs on the server but one static file route; every page talks to the API it already has, with the signed-in principal's bearer token.

## Pages

| Page | Shows | Needs |
|---|---|---|
| Agents | A card per agent: its channel chips (GitHub events, cron expressions, hook paths, http), running and waiting runs, the next cron fire, a 24 h activity strip, the last run, the budget and the state collections; a name filter; a notice listing the [agent folders](/guide/agent-folders) that failed to load, with their messages. The landing page after sign-in. | `chamvi_run_read` |
| Agent | The agent's model, budget, state collections and channel chips, Start run (with an `http.on()` subscription: a JSON payload sent to `POST /agents/:name/runs` as you) and View all runs, and four tabs: Overview (runs, failures, waiting approvals and tokens, recent runs, its waiting approvals, its subscriptions with route, hook or next fire), Runs (filtered by status and creation day), State (key-value entries and collections, read-only) and Schedules. | `chamvi_run_read`; `chamvi_agent_run` to start; `chamvi_state_read` for State; `chamvi_agent_read` for the runs and state of a [private agent](/guide/http#private-agents) |
| Agent settings | Settings on the agent page: the model and the limits of the agent, where each value comes from, and Reset. See [Agent Settings & Models](/guide/agent-settings#in-the-dashboard). | `chamvi_agent_write` for the agent |
| Runs | Every run, newest first (`GET /runs?sort=-createdAt`), filtered by agent, status and a range of creation days (or a preset: today, the last 7 days, this month, this year) in the address bar; running and waiting counts, failures and tokens of the last 24 h; tokens per run. Refreshes every 5 s. | `chamvi_run_read` |
| Run | Status, budgets (steps, tokens, time), the stored settings it took, the envelope (channel, subscription, address, payload) and the step timeline (llm, tool and wait steps, inputs and outputs collapsed). For a [dispatched](/guide/dispatch) run, a "dispatched from" link to its parent; for a parent, its dispatched runs (agent, role, status, at most 100, refreshed as the run updates), the subtree token total, and a "Waits for N dispatched runs" callout while it waits on them. Listing dispatched runs needs `chamvi_run_read`; an agent-scoped principal sees a note instead. Live over the run's SSE stream, including the streamed text of the step in progress. A cancel button with a confirmation. | `chamvi_run_read` or `chamvi_agent_run`; `chamvi_run_cancel` to cancel |
| Approvals | Each waiting run with the request's title and body, the tool, the channel it went out through, the expiry countdown and a reason field; a request with [options](/guide/approvals#offering-options) shows them as radios (one) or checkboxes (several), each `detail` preformatted in a closed `Details` block (a diff colored by line), and Approve waits for a fitting selection; [files](/guide/approvals#showing-files) of the request and of each option show as thumbnails with their filename (PNG, JPEG, GIF and WebP inline, a click opens them full size; any other type is a download); Approve or Deny (`POST /runs/:id/approve`). The sidebar shows the count. | `chamvi_run_read` to list, `chamvi_agent_approve` to answer |
| Schedules | The cron subscriptions per agent with the next fire time in the subscription's time zone. | `chamvi_run_read` |
| Models | The default model, the model each agent uses for new runs and who set it, and the model providers; change a model, add a provider, edit or delete a stored one. See [Agent Settings & Models](/guide/agent-settings#in-the-dashboard). Listed in the sidebar only when you may open it. | `chamvi_agent_write` without a policy; the `chamvi_connection_*` permissions for providers |
| Components | The app's [background components](/guide/app#background-components) and the channels that report a status (the `cron` channel): running, idle (no pass yet: a job that runs only when needed, a channel that has not fired), failing (the last error is newer than the last success) or healthy, with the last success, last error, last pass and running since, as the replica that answered sees them; refreshed every 15 s. Hidden in the sidebar without the permission | `chamvi_component_read` |
| Connections | The connections the app's modules expose (e.g. a [WhatsApp session](/deployment/whatsapp#session-store)) with type and status; a connection's page shows its live status and Reset session behind a confirmation in the page. Configuring a connection happens on its [page](#connection-pages). Listed in the sidebar only when there is a connection you may read. | `chamvi_connection_read`; `chamvi_connection_write` for the live view and reset |

Agent names link to the agent page from every other page. The 24 h figures come from the newest 100 runs (of the agent on its page, of the whole app on the overview and the runs page): more runs than that in a day show `100+`. Only tools that need an approval are listed, because an agent may build its tool set per run.

A principal without the grant a page needs sees a notice naming it; the rest of the dashboard keeps working. An approval link from a channel's message needs read access to its run (`chamvi_run_read` or `chamvi_agent_run`) besides `chamvi_agent_approve`. The dashboard evaluates no permission itself: it asks `POST /authorization/check` ([HTTP API](/guide/http)) once signed in and every minute, and shows a control or page when the answer allows the name (until the first answer nothing shows). The answer ignores which agent or connection a [permission binding](/guide/permissions) is limited to, so a control can show on an item the server then refuses. The dashboard shows that refusal in place, with the missing permission name.

## Connection pages

Mail, calendar, GitHub, Discord, Telegram and WhatsApp connections are configured on their own pages, one package each. Add the page's module next to the provider's module:

| Page | Module | Package |
|---|---|---|
| Mail | `toolMailUiModule()` | `@chamvi/tool-mail-ui/module` |
| Calendar | `toolCalendarUiModule()` | `@chamvi/tool-calendar-ui/module` |
| GitHub | `githubUiModule()` | `@chamvi/github-ui/module` |
| Discord | `chatDiscordUiModule()` | `@chamvi/chat-discord-ui/module` |
| Telegram | `chatTelegramUiModule()` | `@chamvi/chat-telegram-ui/module` |
| WhatsApp | `chatWhatsappUiModule()` | `@chamvi/chat-whatsapp-ui/module` |

```ts
import { toolMailModule } from '@chamvi/tool-mail/module';
import { toolMailUiModule } from '@chamvi/tool-mail-ui/module';
import { uiModule } from '@chamvi/ui/module';

const modules = [uiModule(), toolMailModule(), toolMailUiModule()];
```

Each page is served at `<uiBase>/ext/<slug>` and gets a sidebar item, shown to a principal who may read a connection of its type or holds `chamvi_connection_create` for that type. A connection whose page is not added is listed under Connections and cannot be edited there. A dashboard not at the default `/ui` needs the same value on both sides: `uiModule({ basePath: '/admin' })` and `toolMailUiModule({ uiBase: '/admin' })`. The package pages sign in like the dashboard: `uiModule({ auth })` in code configures them too, and without `uiModule()` they read the environment (`AUTHUP_URL`, `AUTHUP_CLIENT_ID`, `AUTHUP_REALM`) the same way.

A page shows one state per field:

| The field | The form |
|---|---|
| Unset or stored | Editable |
| Set from env or a `_FILE` variable | Locked, naming the variable; env wins over a stored value |
| A stored secret | "Set", with Replace and Clear; a value is never shown or returned by the API |

A saved change applies on every replica [without a restart](#when-a-saved-change-applies). Saving a secret, or anything that creates a stored connection, needs `ENCRYPTION_KEYS` and is refused with a message naming it otherwise. Clearing a required secret is allowed and leaves the connection `incomplete` (a `chamvi start --check` issue, not a failed start, unless an env field is set too). A stored connection whose secrets cannot be read at the start (a key removed from `ENCRYPTION_KEYS` that sealed it, a damaged value, or `ENCRYPTION_KEYS` unset) does not stop the app: unless the environment sets each of those secrets, it is listed `failed` with the reason (`decryption_failed` or the variable), its tools and channel act as not configured, and `chamvi start --check` reports it. [Three ways repair it](#when-stored-secrets-cannot-be-read).

The accounts column and the Connections overview show `not configured`, `incomplete` (with what is missing or why the app refused it, such as a missing `PUBLIC_URL`), `failed` or `configured`; a connection with nothing running in this process, as mail and calendar always are, reads `configured` and not `disconnected`. **Test** checks the saved values only, never what is typed in the form: mail logs in over IMAP (and SMTP, when the account sends) and out again; calendar logs in over CalDAV; GitHub calls `GET /app` with the App JWT, then checks that the App has a webhook secret set (GitHub does not reveal it, so its value is not compared) and that the installation ID, when one is configured, is an installation of the App; Discord calls `GET /users/@me` and compares the application ID with the one of the token; Telegram calls `getMe`. Each runs within 30 seconds and answers a generic reason on failure. Changing a field that decides where a secret is sent (the mail host, port or security, the calendar URL, the GitHub API URL) needs every stored secret entered again, and is refused while one of them comes from the environment.

Editing and deleting need `chamvi_connection_write`, adding an account of a multi-account type (mail, calendar) `chamvi_connection_create` for the type. Deleting is offered for stored accounts only; an account declared in env or a module cannot be deleted.

::: tip An account added here takes its secrets from the store alone
Env wins over a stored value field by field only for an account the environment declares (one listed in `MAIL_ACCOUNTS` or `CALENDAR_ACCOUNTS`). An account that exists only in the store never reads `MAIL_<ID>_USER`, `MAIL_<ID>_PASSWORD`, their `_FILE` forms or the calendar equivalents: a leftover `MAIL_WORK_PASSWORD` is not the password of an account `work` someone adds here, and the start logs a warning naming each ignored variable. An account deleted and added again is tested with its stored values only. Whoever holds `chamvi_connection_create` still chooses where the secrets they enter are sent, so grant it deliberately and keep the app's outbound network limited (the chart's egress policy).
:::

### When a saved change applies

Every replica compares the stored connections with the ones it loaded, every `CONNECTIONS_POLL_MS` (5 seconds by default), and reloads what differs: changed settings or secrets, an account added or deleted. This is the component `connections-watcher` in [`GET /components`](/guide/http#routes). It runs in `chamvi start` and `chamvi dev`; `start --check` and a job read the stored values once, `migrate` reads none.

| Connection | A saved change |
|---|---|
| Mail, calendar, GitHub | Applies on each replica within about one poll |
| Discord | The same; the bot logs in again only when a value it uses changed, or when it gave up ([Discord](/deployment/discord#changing-the-connection-while-the-app-runs)) |
| Telegram | The same; the bot reconnects only when a value it uses changed, or when it gave up ([Telegram](/deployment/telegram#changing-the-connection-while-the-app-runs)) |
| WhatsApp (senders, groups, require mention) | The same; the session stays connected ([WhatsApp](/deployment/whatsapp#the-policy-on-the-dashboard)) |
| A type of another package without a [reload hook](/guide/app#connections-that-reload) | Applies at the next start |

- **While a change is on its way** the connection's settings in the API (`GET /connections/:name/config`) say `applying: true` and `restartRequired: false`. The dashboard shows "Saved. The change is being applied." and reads the connection again every 15 seconds while the page is visible, until it shows "Saved. The change is applied.", or the reason the app refused the change; after a fallback to the restart notice it reads on, so a retry that succeeds shows. It follows the replica that answers; the others apply the change on their own poll.
- **A Discord or Telegram bot is followed until it is connected.** Once the change is applied, the page says "Saved. The change is applied, the bot is still starting." until the bot is connected or has failed, for about two minutes at most. After that, or when its status cannot be read, it says that the bot has not been seen connected yet and stops following; the connections list goes on showing the status. A failed bot shows that saving again retries it, also without a change; with several replicas an unchanged save does so only when it reaches one whose bot failed. A connection the app refused, or whose channel could not start, shows its reason without that hint. A replica that does not run the bot cannot tell its status, so its answer counts as applied. So does `held elsewhere`: another replica polls the Telegram bot and, when it does so for the same connection, applies the change at its own next poll of the store. Another connection with the same token keeps its own users and chats. One that has not applied the change yet still runs the previous bot (`pending: true` in `GET /connections/:name`), so its answer counts as still starting.
- **A reload that does not get there** falls back to `restartRequired: true`: one that did not finish within 60 seconds (tried again once it ended), or one that ended without loading the change (tried again after the next save). A reload that fails is tried again on every poll; after five failures in a row, timeouts included, the connection says `restartRequired: true` until one succeeds. When the database is away the poll cannot read the saved changes and starts no reload: that is logged and tried again on every poll, and does not count as a failed reload.
- **Values from env or code never change while the app runs**, a `_FILE` variable included: a rotated secret file needs a restart.
- **A refused value never mixes with the old ones.** The connection is listed `incomplete` with the reason (`failed` when its secrets cannot be read), and its tools answer `connection_not_configured`; the other accounts keep working. When the mail or calendar client refuses the accounts as a set, every account of that type stays unused, listed `incomplete`, until the set is corrected. What can run without the refused value does: a mail account with refused SMTP settings still reads, a GitHub connection with a refused slug or installation ID still serves, and an account declared in env runs on its env values where they suffice.
- **A tool call that is running finishes on the account it started with.** The next call uses the new one. A saved change to one mail account makes every mail account sign in again on its next use, on each replica, and likewise for calendars.
- **An approval covers the account it was given for.** When the mail or calendar account was replaced before the approved call ran (another server, port or user, for mail another address, for a sent mail another SMTP host or port, for a new event also another calendar or organizer), nothing is sent, moved, created or deleted: the call fails and the agent has to ask again. The same happens to a mail or an invitation when the app crashed while it recorded the answer and can no longer tell what the owner was shown. A denied call reads as denied either way. The exception is a call that already waited for its approval when you upgraded to 0.15: it carries no recorded account and runs on the current one ([upgrading](/guide/upgrading#saved-connection-changes-apply-without-a-restart)).
- The [destination check](#where-a-saved-connection-may-go) applies to a reloaded account as it does at the start.

- **A connection's page works behind several replicas.** The live view needs the replica that runs the connection. When a request reaches another one, the page falls back to reading the state every 15 seconds and opens the live view again once a replica that runs the connection answers. A QR code stays while the live view reconnects, at most 15 seconds, and goes as soon as the answer says there is none. A deleted connection shows "not found".

Known limits: an approval asked by an agent's own `beforeToolExecution` hook, or by the trust gate (`guardWhenTainted` turned on for a write tool), covers the account the model named, not the name of the calendar and not an account the hook rewrites the call to. A database read that never answers holds up the polling of that replica for 60 seconds, then the poll counts as failed and the next one runs. The GitHub channel's own work outside a tool call takes the App once per comment it sends and once per delivery it receives, so a change in between shows from the next one on.

### When stored secrets cannot be read

::: danger Every replica needs the same `ENCRYPTION_KEYS`
Whether a secret can be read is judged by the replica that answers the request, with its own keys. A replica that lacks a key the others still hold lists the connection as `failed` after its start and accepts a reset, which deletes secrets the other replicas can still read. The app cannot tell this from a lost key; only a running session, which holds the connection's lease, is protected. Before you reset, check that the key is missing everywhere. [Rotate keys](/deployment/replicas#encryption-keys) by adding the new one on every replica first and removing the old one last.
:::

A stored connection is `failed` when the key that sealed its secrets is not in `ENCRYPTION_KEYS`, or when a stored secret is damaged. There are three ways out:

1. **Put the old key back** into `ENCRYPTION_KEYS` as a later entry and restart. Nothing is lost. This does not help with a damaged secret.
2. **Reset connection** on the connection's page, with a confirmation in the page. Then enter the deleted secrets again and save.
3. **Enter every secret that cannot be read again and save.** The save repairs the connection without a further question. One that sets some secret but leaves out another that cannot be read is refused (409), naming the missing fields.

What a reset, or such a save, does:

| | The key is gone | The key is there, a secret is damaged |
|---|---|---|
| Stored secrets | All deleted | Only the damaged ones deleted |
| A stored session | Deleted, must be paired again | Kept |
| Encryption | A new data key under the first key of `ENCRYPTION_KEYS` | Unchanged |
| Settings (host, user, allowlists) | Kept | Kept |

The change applies like any save, [without a restart](#when-a-saved-change-applies). It is done completely or not at all. A reset is refused without `chamvi_connection_write` (403), and with a 409 when all stored secrets can be read, while a running session or another change holds the connection, when the connection changed since the page read it, when the reset took too long and changed nothing (try again), and while `ENCRYPTION_KEYS` is unset (naming the variable). The page offers the button only for a connection whose last load `failed` (also while a later save waits to be applied), with secrets to discard and a usable `ENCRYPTION_KEYS`: the API says so with `resettable: true` in `GET /connections/:name/config`.

A connection whose page is not added is reset or saved over the [API](/guide/http#routes).

A WhatsApp session has no stored secrets of this kind and is repaired by **Reset session** instead: see [Losing the key](/deployment/whatsapp#losing-the-key).

### Where a saved connection may go

An IMAP host, SMTP host, calendar URL or GitHub API URL saved in the dashboard must be a public address, and the transport must be encrypted. **Test** and the tools both check it. A host or URL set from env or code is the operator's choice and is never checked.

A host is refused when it is, or when any address of its name is, one of these:

- loopback, private (RFC 1918, `fc00::/7`), link-local (with the cloud metadata addresses) or carrier-grade NAT
- unspecified, multicast, reserved, documentation, benchmarking, IPv6 site-local, Teredo or IPv4-translated
- an IPv4-mapped, NAT64 or 6to4 IPv6 address that carries such an IPv4 address
- an IPv6 address with a zone (`fe80::1%eth0`)

The refusal is a fixed sentence (`The destination is not a public address.`) that names neither the host nor the address.

`CONNECTIONS_ALLOW_PRIVATE` turns the check off for every saved connection, for mail, calendar or GitHub servers on your own network. `true` and `1` turn it on; unset, `false` and `0` leave it off, and any other value fails the start.

| | Default | `CONNECTIONS_ALLOW_PRIVATE=true` |
|---|---|---|
| Private, loopback and link-local addresses | Refused | Allowed |
| Mail security `plain` (IMAP, SMTP), an `http:` calendar URL | Refused | Allowed: the password is sent in cleartext |
| An `http:` GitHub API URL | Refused: the connection is `incomplete` and idle | Still refused |
| Calendar credentials sent to another site | Refused | Still refused |

The connection goes to the address that was checked, so a name that answers differently a moment later gains nothing; TLS still verifies the host name. HTTP redirects are checked the same way, hop by hop, and one from `https:` to `http:` is refused; `CONNECTIONS_ALLOW_PRIVATE` turns this refusal off too. In these cases the URL is checked, but the name is resolved again to connect:

- a `fetch` passed to the calendar or GitHub module in code
- a global `fetch` replaced after `@chamvi/core` was loaded
- HTTP requests through a proxy (`NODE_USE_ENV_PROXY`), where the proxy resolves and connects

The check keeps a saved connection out of private networks, and does no more than that. It restricts no ports, and whoever may edit connections can still point one at any public host. A saved mail host with `plain` set from env is not refused either: only a saved `plain` is. Limit the app's outbound network where that matters.

The credentials of a saved calendar URL go only to the same origin or, over https, to hosts of the same site: `caldav.icloud.com` may hand over to `p12-caldav.icloud.com`, not to another domain. The rule uses no public suffix list: for an account on a shared suffix, such as `user.github.io`, every host under `github.io` counts as the same site. **Test** does not open the calendars, so an account whose server keeps them on another site passes the test and fails in the tools.

## Sign-in

- **Token** (default): a static bearer token of `staticTokens()`. `GET /me` checks it before it is kept, in the tab's `sessionStorage` only; sign-out removes every `chamvi.` key but a pending approval link. Only a 401 drops a stored token: a reload while the API restarts or rate limits keeps it, and the next navigation tries again.
- **authup**: `auth.authup` adds "Continue with authup", the OIDC code flow with PKCE through `@authup/client-web-kit`, whose tokens are kept in the tab's `sessionStorage` (`chamvi.authup.*`), never in cookies. The kit also writes the id token and the user's name and email to `localStorage`; the dashboard removes them right after each write, so nothing of a sign-in outlives the tab. The authup client needs `<origin><uiBase>/login/callback` as a redirect URI. Pair it with the app's `authup()` authenticator. With `@chamvi/app`, `uiModule()` turns it on whenever `AUTHUP_URL` is set, as the public client `AUTHUP_CLIENT_ID` (default `chamvi`, `authMethod: none` in authup) of the realm `AUTHUP_REALM` (default `master`); `uiModule({ auth })` in code wins. `auth.tokens: false` hides the token form (then `auth.authup` is required).

<<< @/snippets/ui.ts#authup

A revoked token or an expired authup session answers 401: the dashboard refreshes the authup session once, else signs out and returns to the sign-in page with the page it was on as the way back. While authup itself is unreachable, or something in front of it answers (a proxy's 403), the session stays: the request fails and the next one tries again.

## Approval links

A channel's approval message (GitHub, OpenClaw, a channel you write) links a person straight to an approval by run, without a token: `<origin><uiBase>/approvals?run=<runId>&approval=<approvalId>` (`approval` is optional and then means the approval the run waits on when the page opens). A signed-out visit goes through sign-in, the token form or the authup round-trip, and comes back to the same URL. Signed in, the dashboard scrolls to that run's approval card, highlights and focuses it; Approve and Deny answer through `POST /runs/:id/approve` as the signed-in principal, so the link is only as powerful as the person who opens it. The page reads the run with `GET /runs/:id` (`chamvi_run_read` or `chamvi_agent_run`) and follows it with the inbox poll:

| The run | The page shows |
|---|---|
| waits on that approval | the highlighted card |
| waits on another approval | a notice linking the run; the new approval is listed in the inbox |
| no longer waits (answered, finished) or the approval expired | a notice linking the run |
| waits, but the principal lacks `chamvi_agent_approve` | a 403 notice naming the grant, and the card without Approve and Deny |
| is not readable with the principal's grants | a 403 notice |
| does not exist | "not found" |

Every answer goes through `POST /runs/:id/approve` by approval id, as the signed-in principal; a run that moved on to another approval answers 409.

## Serving

| Option | Default | |
|---|---|---|
| `basePath` | `'/ui'` | The dashboard's path under the app's `basePath`, lower case |
| `auth.tokens` | `true` | Offer the token form |
| `auth.authup` | none | `{ url, clientId, realmId? }` |
| `root` | the package's `dist/app` | Another build folder |

- Every `GET` below `basePath` answers a file of the build, `index.html` for any other path without an extension (the client routes), or 404. Hashed files under `assets/` are cached for a year (`immutable`), the rest `no-cache`.
- `index.html` gets `<base href="<uiBase>/">` and the config (`apiBase`, `uiBase`, the sign-in modes) as a JSON block, so the same build works under any `basePath`.
- Paths are decoded once and refused on `..`, `.`, empty segments, backslashes, NUL and double encoding: nothing outside the build is read.
- Every answer carries a Content-Security-Policy (`default-src 'self'`, scripts only from the build, `connect-src` and `form-action` add the authup origin, images also from `blob:` (approval files, read with the bearer token), `frame-ancestors 'none'`), `x-content-type-options: nosniff`, `x-frame-options: DENY` and `referrer-policy: no-referrer`. Fonts and icons are part of the build; nothing loads from a CDN.
- The route checks no credentials (the build holds no secret) and skips the rate limiter.

Behind a proxy that mounts the app under a prefix, set the app's `basePath`; the dashboard and the [connection pages](#connection-pages) follow it. Invalid options throw `InvalidAgentDefinitionError`; a missing build is reported on the first request (500 and `onError`), so the build may land later, e.g. in a container image.

## Live updates

The runs list and the inbox poll every 5 s. The run page follows `GET /runs/:id/stream` with a fetch-based reader (an `EventSource` cannot send the bearer header): after a dropped connection it reconnects with the last step index as `Last-Event-ID` (1, 2, 5, then every 10 s, or the `Retry-After` of a 503 from the stream cap), so a step is never lost or shown twice. Streamed text belongs to the model step in progress and gives way to the step once it is stored.
