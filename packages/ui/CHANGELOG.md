# Changelog

## [0.16.0](https://github.com/chamvi/chamvi/compare/v0.15.0...v0.16.0) (2026-12-31)


### ⚠ BREAKING CHANGES

* change the models and limits of agents at runtime ([#477](https://github.com/chamvi/chamvi/issues/477))

### Features

* add chamvi connections rewrap and fix the leftovers of the roadmap ([#476](https://github.com/chamvi/chamvi/issues/476)) ([49531ae](https://github.com/chamvi/chamvi/commit/49531ae038eb4666b43f2f70d50245f7ad010a99)), refs [#200](https://github.com/chamvi/chamvi/issues/200) [#470](https://github.com/chamvi/chamvi/issues/470) [#471](https://github.com/chamvi/chamvi/issues/471) [#472](https://github.com/chamvi/chamvi/issues/472) [#473](https://github.com/chamvi/chamvi/issues/473) [#474](https://github.com/chamvi/chamvi/issues/474)
* change the models and limits of agents at runtime ([#477](https://github.com/chamvi/chamvi/issues/477)) ([1a9d216](https://github.com/chamvi/chamvi/commit/1a9d216bc80a0675ee7f0bfe606b10ceaef443a0)), refs [#200](https://github.com/chamvi/chamvi/issues/200)
* **ui:** replace the logo with the seal ([dc92c88](https://github.com/chamvi/chamvi/commit/dc92c881a262b4e6b336ad10dc2a77f5904b50d0))
* **ui:** show and change the models and limits of agents in the dashboard ([#478](https://github.com/chamvi/chamvi/issues/478)) ([941b39f](https://github.com/chamvi/chamvi/commit/941b39fe2e2cccf2737955a79b545289eaa71ee6)), refs [#200](https://github.com/chamvi/chamvi/issues/200)


### Bug Fixes

* **deps:** update the vuecs packages ([#479](https://github.com/chamvi/chamvi/issues/479)) ([d42444b](https://github.com/chamvi/chamvi/commit/d42444be2a0d1c41ad7055d55ed2badaf194c8d2))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/access bumped from ^0.15.0 to ^0.16.0
    * @chamvi/app bumped from ^0.15.0 to ^0.16.0
    * @chamvi/channel-cron bumped from ^0.15.0 to ^0.15.1
    * @chamvi/core bumped from ^0.15.0 to ^0.16.0
    * @chamvi/core-kit bumped from ^0.15.0 to ^0.16.0
    * @chamvi/http bumped from ^0.15.0 to ^0.16.0
    * @chamvi/http-kit bumped from ^0.15.0 to ^0.16.0
    * @chamvi/i18n bumped from ^0.15.0 to ^0.15.1
    * @chamvi/store-memory bumped from ^0.15.0 to ^0.16.0
    * @chamvi/test-kit bumped from ^0.15.0 to ^0.16.0
    * @chamvi/ui-kit bumped from ^0.15.0 to ^0.16.0
    * @chamvi/ui-kit-theme bumped from ^0.15.0 to ^0.15.1
  * peerDependencies
    * @chamvi/app bumped from ^0.15.0 to ^0.16.0
    * @chamvi/core bumped from ^0.15.0 to ^0.16.0
    * @chamvi/http bumped from ^0.15.0 to ^0.16.0

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


### ⚠ BREAKING CHANGES

* `@authup/*` peers need `1.0.0-beta.83`; `createSessionCookies()` of `@chamvi/ui-kit` takes no `cookiePath`, and `SessionCookieOptions` is removed.
* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438))
* repair the build and adopt authup 1.0.0-beta.82 and baileys 7.3.0 ([#430](https://github.com/chamvi/chamvi/issues/430))
* adopt playwright, imapflow, skills, rapiq and cron-parser features ([#424](https://github.com/chamvi/chamvi/issues/424))
* deepen agent permissions, run settlement and the run wire types ([#394](https://github.com/chamvi/chamvi/issues/394))

### Features

* adopt authup 1.0.0-beta.83 ([#447](https://github.com/chamvi/chamvi/issues/447)) ([3897b0d](https://github.com/chamvi/chamvi/commit/3897b0da2f81e05825f31dee869dd405888bdfff))
* adopt playwright, imapflow, skills, rapiq and cron-parser features ([#424](https://github.com/chamvi/chamvi/issues/424)) ([6380e37](https://github.com/chamvi/chamvi/commit/6380e37fc5b96cfb077eba2d873e3d9cea613584))
* **chat-telegram:** add a Telegram bot as a chat channel ([#405](https://github.com/chamvi/chamvi/issues/405)) ([9121f18](https://github.com/chamvi/chamvi/commit/9121f184e2e1740926b1be92b8aae112a59df3f4))
* compact long run histories and add prompt cache breakpoints ([#84](https://github.com/chamvi/chamvi/issues/84)) ([#396](https://github.com/chamvi/chamvi/issues/396)) ([ec8a0c9](https://github.com/chamvi/chamvi/commit/ec8a0c9832b5d36e5aa4bdca24513f5728cbc0d2))
* **core:** support validup containers as state collections ([#448](https://github.com/chamvi/chamvi/issues/448)) ([f18ec85](https://github.com/chamvi/chamvi/commit/f18ec85ab18cd4c972a8939bc324df00108609a1))
* **http:** document the request body limits with trapi 3 and TypeScript 7 ([#435](https://github.com/chamvi/chamvi/issues/435)) ([bbfb7ac](https://github.com/chamvi/chamvi/commit/bbfb7ac9aa615dd290a36e4871ee91f281c6c102))


### Bug Fixes

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438)) ([4b61d65](https://github.com/chamvi/chamvi/commit/4b61d65a873c7ea8f75411024e8d583f3ab40247))
* **deps:** bump the minorandpatch group across 1 directory with 24 updates ([#426](https://github.com/chamvi/chamvi/issues/426)) ([5792d83](https://github.com/chamvi/chamvi/commit/5792d8300bc3025dd5087ff811a347ac8a24cc5c))
* **deps:** bump the minorandpatch group with 4 updates ([#385](https://github.com/chamvi/chamvi/issues/385)) ([0db6c92](https://github.com/chamvi/chamvi/commit/0db6c92ff586268fdc5882ad58a370638a546a87))
* repair the build and adopt authup 1.0.0-beta.82 and baileys 7.3.0 ([#430](https://github.com/chamvi/chamvi/issues/430)) ([97f39c3](https://github.com/chamvi/chamvi/commit/97f39c3306eb091523f608555d24101636eccbcc))


### Code Refactoring

* deepen agent permissions, run settlement and the run wire types ([#394](https://github.com/chamvi/chamvi/issues/394)) ([fd63e89](https://github.com/chamvi/chamvi/commit/fd63e893ca8743ab50a3ffefc3bea5a5661e3826))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/access bumped from ^0.14.1 to ^0.15.0
    * @chamvi/app bumped from ^0.14.1 to ^0.15.0
    * @chamvi/channel-cron bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/http bumped from ^0.14.1 to ^0.15.0
    * @chamvi/http-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/i18n bumped from ^0.14.1 to ^0.15.0
    * @chamvi/store-memory bumped from ^0.14.1 to ^0.15.0
    * @chamvi/test-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/ui-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/ui-kit-theme bumped from ^0.14.1 to ^0.15.0
  * peerDependencies
    * @chamvi/app bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/http bumped from ^0.14.1 to ^0.15.0

## [0.14.1](https://github.com/chamvi/chamvi/compare/v0.14.0...v0.14.1) (2026-12-16)


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/access bumped from ^0.14.0 to ^0.14.1
    * @chamvi/app bumped from ^0.14.0 to ^0.14.1
    * @chamvi/channel-cron bumped from ^0.14.0 to ^0.14.1
    * @chamvi/core bumped from ^0.14.0 to ^0.14.1
    * @chamvi/core-kit bumped from ^0.14.0 to ^0.14.1
    * @chamvi/http bumped from ^0.14.0 to ^0.14.1
    * @chamvi/http-kit bumped from ^0.14.0 to ^0.14.1
    * @chamvi/i18n bumped from ^0.14.0 to ^0.14.1
    * @chamvi/store-memory bumped from ^0.14.0 to ^0.14.1
    * @chamvi/test-kit bumped from ^0.14.0 to ^0.14.1
    * @chamvi/ui-kit bumped from ^0.14.0 to ^0.14.1
    * @chamvi/ui-kit-theme bumped from ^0.14.0 to ^0.14.1
  * peerDependencies
    * @chamvi/app bumped from ^0.14.0 to ^0.14.1
    * @chamvi/core bumped from ^0.14.0 to ^0.14.1
    * @chamvi/http bumped from ^0.14.0 to ^0.14.1

## [0.14.0](https://github.com/chamvi/chamvi/compare/v0.13.0...v0.14.0) (2026-12-15)


### ⚠ BREAKING CHANGES

* adopt upstream features in core, store-db and the dashboard ([#371](https://github.com/chamvi/chamvi/issues/371))
* **deps:** bump all dependencies, baileys 7.2.3 for GHSA-gr39-hf76-ppfv ([#367](https://github.com/chamvi/chamvi/issues/367))

### Features

* adopt upstream features in core, store-db and the dashboard ([#371](https://github.com/chamvi/chamvi/issues/371)) ([1085b40](https://github.com/chamvi/chamvi/commit/1085b40259c7dacabf788fe30791fe6634174b17))


### Bug Fixes

* **deps:** bump all dependencies, baileys 7.2.3 for GHSA-gr39-hf76-ppfv ([#367](https://github.com/chamvi/chamvi/issues/367)) ([8d693f0](https://github.com/chamvi/chamvi/commit/8d693f05b69e0fc2f169bce373c258fd0840a10e))
* **deps:** bump the minorandpatch group with 9 updates ([#363](https://github.com/chamvi/chamvi/issues/363)) ([5579f0f](https://github.com/chamvi/chamvi/commit/5579f0f2678fb4786425345f1d63af1ec921a700))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/access bumped from ^0.13.0 to ^0.14.0
    * @chamvi/app bumped from ^0.13.0 to ^0.14.0
    * @chamvi/channel-cron bumped from ^0.13.0 to ^0.14.0
    * @chamvi/core bumped from ^0.13.0 to ^0.14.0
    * @chamvi/core-kit bumped from ^0.13.0 to ^0.14.0
    * @chamvi/http bumped from ^0.13.0 to ^0.14.0
    * @chamvi/http-kit bumped from ^0.13.0 to ^0.14.0
    * @chamvi/i18n bumped from ^0.13.0 to ^0.14.0
    * @chamvi/store-memory bumped from ^0.13.0 to ^0.14.0
    * @chamvi/test-kit bumped from ^0.13.0 to ^0.14.0
    * @chamvi/ui-kit bumped from ^0.13.0 to ^0.14.0
    * @chamvi/ui-kit-theme bumped from ^0.13.0 to ^0.14.0
  * peerDependencies
    * @chamvi/app bumped from ^0.13.0 to ^0.14.0
    * @chamvi/core bumped from ^0.13.0 to ^0.14.0
    * @chamvi/http bumped from ^0.13.0 to ^0.14.0

## [0.13.0](https://github.com/chamvi/chamvi/compare/v0.12.0...v0.13.0) (2026-12-09)


### ⚠ BREAKING CHANGES

* **deps:** bump all dependencies and adopt their features ([#344](https://github.com/chamvi/chamvi/issues/344))
* **ui-kit-theme:** prefix the structural classes with ch- ([#330](https://github.com/chamvi/chamvi/issues/330))
* add @chamvi/ui-kit-theme ([#329](https://github.com/chamvi/chamvi/issues/329))
* **http-kit:** encode path segments and end every method with request options ([#327](https://github.com/chamvi/chamvi/issues/327))
* add @chamvi/core-kit ([#321](https://github.com/chamvi/chamvi/issues/321))
* add @chamvi/errors ([#319](https://github.com/chamvi/chamvi/issues/319))

### Features

* add @chamvi/core-kit ([#321](https://github.com/chamvi/chamvi/issues/321)) ([f1df1cd](https://github.com/chamvi/chamvi/commit/f1df1cdac762082478aea30182cbbf9002e18da5))
* add @chamvi/errors ([#319](https://github.com/chamvi/chamvi/issues/319)) ([4eef92f](https://github.com/chamvi/chamvi/commit/4eef92f2501207a86e605431e19f55337dfcaac5))
* add @chamvi/ui-kit-theme ([#329](https://github.com/chamvi/chamvi/issues/329)) ([e705c22](https://github.com/chamvi/chamvi/commit/e705c22f1e214f1be3d09afc10baad28295963fc))
* **core:** add ActorContext, the system actor and AbstractEntityService ([#325](https://github.com/chamvi/chamvi/issues/325)) ([32383b8](https://github.com/chamvi/chamvi/commit/32383b858c9bc4d421160151cfa42c42c76dde97))
* **http-kit:** encode path segments and end every method with request options ([#327](https://github.com/chamvi/chamvi/issues/327)) ([9e2dfec](https://github.com/chamvi/chamvi/commit/9e2dfeca1adf734ce19334de6627af84ad4c93e9))
* **i18n:** add @chamvi/i18n and read the kit strings through ilingo ([#332](https://github.com/chamvi/chamvi/issues/332)) ([d1250d4](https://github.com/chamvi/chamvi/commit/d1250d4624932ffb5b176113cea640f23c249fb3))


### Bug Fixes

* adopt vuecs components and hapic's origin-bound bearer hook ([#345](https://github.com/chamvi/chamvi/issues/345)) ([f2b8ff2](https://github.com/chamvi/chamvi/commit/f2b8ff20802d9706b5751faaa1d7e61cd26659c2))
* **deps:** bump all dependencies and adopt their features ([#344](https://github.com/chamvi/chamvi/issues/344)) ([227532c](https://github.com/chamvi/chamvi/commit/227532cec38447fe7d04f278032f782f4119c57b))


### Code Refactoring

* **ui-kit-theme:** prefix the structural classes with ch- ([#330](https://github.com/chamvi/chamvi/issues/330)) ([a34d3b7](https://github.com/chamvi/chamvi/commit/a34d3b7de6c492e25ddda8598f0e3745c8d36165))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/access bumped from ^0.12.0 to ^0.13.0
    * @chamvi/app bumped from ^0.12.0 to ^0.13.0
    * @chamvi/channel-cron bumped from ^0.12.0 to ^0.13.0
    * @chamvi/core bumped from ^0.12.0 to ^0.13.0
    * @chamvi/core-kit bumped from ^0.12.0 to ^0.13.0
    * @chamvi/http bumped from ^0.12.0 to ^0.13.0
    * @chamvi/http-kit bumped from ^0.12.0 to ^0.13.0
    * @chamvi/i18n bumped from ^0.12.0 to ^0.13.0
    * @chamvi/store-memory bumped from ^0.12.0 to ^0.13.0
    * @chamvi/test-kit bumped from ^0.12.0 to ^0.13.0
    * @chamvi/ui-kit bumped from ^0.12.0 to ^0.13.0
    * @chamvi/ui-kit-theme bumped from ^0.12.0 to ^0.13.0
  * peerDependencies
    * @chamvi/app bumped from ^0.12.0 to ^0.13.0
    * @chamvi/core bumped from ^0.12.0 to ^0.13.0
    * @chamvi/http bumped from ^0.12.0 to ^0.13.0

## [0.12.0](https://github.com/chamvi/chamvi/compare/v0.11.0...v0.12.0) (2026-11-25)


### ⚠ BREAKING CHANGES

* name env variables after what they configure ([#310](https://github.com/chamvi/chamvi/issues/310))

### Features

* name env variables after what they configure ([#310](https://github.com/chamvi/chamvi/issues/310)) ([64628eb](https://github.com/chamvi/chamvi/commit/64628eb27c4543e8bad96c0318f769b3c6b67231))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/access bumped from ^0.11.0 to ^0.12.0
    * @chamvi/app bumped from ^0.11.0 to ^0.12.0
    * @chamvi/channel-cron bumped from ^0.11.0 to ^0.12.0
    * @chamvi/core bumped from ^0.11.0 to ^0.12.0
    * @chamvi/http bumped from ^0.11.0 to ^0.12.0
    * @chamvi/http-kit bumped from ^0.11.0 to ^0.12.0
    * @chamvi/store bumped from ^0.11.0 to ^0.12.0
    * @chamvi/store-memory bumped from ^0.11.0 to ^0.12.0
    * @chamvi/test-kit bumped from ^0.11.0 to ^0.12.0
    * @chamvi/ui-kit bumped from ^0.11.0 to ^0.12.0
  * peerDependencies
    * @chamvi/app bumped from ^0.11.0 to ^0.12.0
    * @chamvi/core bumped from ^0.11.0 to ^0.12.0
    * @chamvi/http bumped from ^0.11.0 to ^0.12.0

## [0.11.0](https://github.com/chamvi/chamvi/compare/v0.10.0...v0.11.0) (2026-11-25)


### ⚠ BREAKING CHANGES

* own the chamvi permissions by the realm or the dashboard client ([#288](https://github.com/chamvi/chamvi/issues/288))
* **deps:** bump authup, routup, rapiq, validup and adopt their features ([#287](https://github.com/chamvi/chamvi/issues/287))

### Features

* adopt authup and vuecs features and filter runs by date ([#298](https://github.com/chamvi/chamvi/issues/298)) ([76c1b42](https://github.com/chamvi/chamvi/commit/76c1b42faf75fb1f9a7fb0be56ccf36bef848bda))
* own the chamvi permissions by the realm or the dashboard client ([#288](https://github.com/chamvi/chamvi/issues/288)) ([813c5d3](https://github.com/chamvi/chamvi/commit/813c5d3946b49ff1437ef4dbc8a63b440d2b4e7c))


### Bug Fixes

* **deps:** bump authup, routup, rapiq, validup and adopt their features ([#287](https://github.com/chamvi/chamvi/issues/287)) ([98cac0e](https://github.com/chamvi/chamvi/commit/98cac0ec18811859ced7f07dee8307b22bc3891a))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/access bumped from ^0.10.0 to ^0.11.0
    * @chamvi/app bumped from ^0.10.0 to ^0.11.0
    * @chamvi/channel-cron bumped from ^0.10.0 to ^0.11.0
    * @chamvi/core bumped from ^0.10.0 to ^0.11.0
    * @chamvi/http bumped from ^0.10.0 to ^0.11.0
    * @chamvi/http-kit bumped from ^0.10.0 to ^0.11.0
    * @chamvi/store bumped from ^0.10.0 to ^0.11.0
    * @chamvi/store-memory bumped from ^0.10.0 to ^0.11.0
    * @chamvi/test-kit bumped from ^0.10.0 to ^0.11.0
    * @chamvi/ui-kit bumped from ^0.10.0 to ^0.11.0
  * peerDependencies
    * @chamvi/app bumped from ^0.10.0 to ^0.11.0
    * @chamvi/core bumped from ^0.10.0 to ^0.11.0
    * @chamvi/http bumped from ^0.10.0 to ^0.11.0

## [0.10.0](https://github.com/chamvi/chamvi/compare/v0.9.0...v0.10.0) (2026-11-20)


### Features

* **core:** run remote agents as stand-in runs ([#250](https://github.com/chamvi/chamvi/issues/250)) ([4cfc60e](https://github.com/chamvi/chamvi/commit/4cfc60e7556afbc11622c5c907622a7564a33d4c))
* **peer:** connect chamvi apps as peers ([#251](https://github.com/chamvi/chamvi/issues/251)) ([98d539b](https://github.com/chamvi/chamvi/commit/98d539b6d598ddb631406c3c7f441430a6a74abe))
* switch the brand to the Cobalt palette and Geist ([396a5ca](https://github.com/chamvi/chamvi/commit/396a5caa1dcc428d1eecd68a763077c23dc3d3bd))


### Bug Fixes

* **deps:** bump authup to 1.0.0-beta.76 ([#244](https://github.com/chamvi/chamvi/issues/244)) ([4a04438](https://github.com/chamvi/chamvi/commit/4a04438a9cda88bfbd37ae07ad5eedc3f566b25f))
* **deps:** bump the minorandpatch group across 1 directory with 34 updates ([#258](https://github.com/chamvi/chamvi/issues/258)) ([50866c4](https://github.com/chamvi/chamvi/commit/50866c4e5bab2152f8e6cf7c84ba80ca17833689))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/access bumped from ^0.9.0 to ^0.10.0
    * @chamvi/app bumped from ^0.9.0 to ^0.10.0
    * @chamvi/channel-cron bumped from ^0.9.0 to ^0.10.0
    * @chamvi/core bumped from ^0.9.0 to ^0.10.0
    * @chamvi/http bumped from ^0.9.0 to ^0.10.0
    * @chamvi/http-kit bumped from ^0.9.0 to ^0.10.0
    * @chamvi/store bumped from ^0.9.0 to ^0.10.0
    * @chamvi/store-memory bumped from ^0.9.0 to ^0.10.0
    * @chamvi/test-kit bumped from ^0.9.0 to ^0.10.0
    * @chamvi/ui-kit bumped from ^0.9.0 to ^0.10.0
  * peerDependencies
    * @chamvi/app bumped from ^0.9.0 to ^0.10.0
    * @chamvi/core bumped from ^0.9.0 to ^0.10.0
    * @chamvi/http bumped from ^0.9.0 to ^0.10.0

## [0.9.0](https://github.com/chamvi/chamvi/compare/v0.8.0...v0.9.0) (2026-11-18)


### ⚠ BREAKING CHANGES

* **http-kit,ui-kit,ui:** move the API client into @chamvi/http-kit ([#237](https://github.com/chamvi/chamvi/issues/237))
* **core,http,app,knowledge,channel-cron,ui:** run background jobs as hubwire components and list their status ([#236](https://github.com/chamvi/chamvi/issues/236))
* IClock.now() returns epoch milliseconds (a number), not a Date. IClock.setTimeout(fn, ms) takes no options and returns ClockTimer { clear(), unref?() }; ClockTimerOptions is removed. Timers of systemClock hold the process unless unref() is called (chamvi's own timers unref). ControllableClock.now() returns milliseconds.
* IStore, createMemoryStore(), createDatabaseStore(), engine.store and describeRepositoryContract() are removed. An engine takes services, a custom store implements the ports of @chamvi/store, and a start with CHAMVI_MIGRATE=false refuses an unmigrated store.
* **http:** generate and serve an OpenAPI document ([#222](https://github.com/chamvi/chamvi/issues/222))
* **http,ui-kit,ui:** answer dashboard permission checks on the server ([#217](https://github.com/chamvi/chamvi/issues/217))
* **access,core,http,app,ui-kit:** carry authup authorization snapshots and bound authup calls ([#214](https://github.com/chamvi/chamvi/issues/214))
* **access,core,http:** name a holder's binding list bindings ([#212](https://github.com/chamvi/chamvi/issues/212))
* **access,knowledge,http:** the knowledge permission names.
* **ui:** gate the dashboard with permission bindings ([#205](https://github.com/chamvi/chamvi/issues/205))
* **github-ui,chat-discord-ui,chat-whatsapp-ui:** an app using `whatsappModule()` must add `chatWhatsappUiModule()` to pair or re-pair.

### Features

* **access,core,http,app,ui-kit:** carry authup authorization snapshots and bound authup calls ([#214](https://github.com/chamvi/chamvi/issues/214)) ([9bb9619](https://github.com/chamvi/chamvi/commit/9bb961913855b0dca5298f21affda2acf774a0af))
* **access,knowledge,http:** static knowledge permissions and review follow-ups ([#209](https://github.com/chamvi/chamvi/issues/209)) ([ae17b2e](https://github.com/chamvi/chamvi/commit/ae17b2ea9e1ce1e7eed8b0132ae0bfc78fd67370))
* **access:** add the permission check over authup bindings ([#202](https://github.com/chamvi/chamvi/issues/202)) ([9304038](https://github.com/chamvi/chamvi/commit/930403896b0db5e7bc3c34b9230dabdefca7c17c))
* **core,http,app,knowledge,channel-cron,ui:** run background jobs as hubwire components and list their status ([#236](https://github.com/chamvi/chamvi/issues/236)) ([ac9cc0b](https://github.com/chamvi/chamvi/commit/ac9cc0b80d1ef1e065694caa4b0379a7f8b3c4ea))
* **github-ui,chat-discord-ui,chat-whatsapp-ui:** add provider pages ([#191](https://github.com/chamvi/chamvi/issues/191)) ([be7f7c0](https://github.com/chamvi/chamvi/commit/be7f7c0c2dda8efc2a6af1abd68f407c2316c202))
* **http-kit,ui-kit,ui:** move the API client into @chamvi/http-kit ([#237](https://github.com/chamvi/chamvi/issues/237)) ([3b4054a](https://github.com/chamvi/chamvi/commit/3b4054a090144d6e4c43cbc5d06061735eeee275))
* **http,app:** let an app's modules contribute controllers ([#226](https://github.com/chamvi/chamvi/issues/226)) ([40c22ba](https://github.com/chamvi/chamvi/commit/40c22ba5f150ad0a3af05c55c65963f827d7bc63))
* **http,tool-mail,tool-calendar:** add the connection config API ([#185](https://github.com/chamvi/chamvi/issues/185)) ([96b1222](https://github.com/chamvi/chamvi/commit/96b1222171ada44ab5b35b42edd2f0d406789448))
* **http,ui-kit,ui:** answer dashboard permission checks on the server ([#217](https://github.com/chamvi/chamvi/issues/217)) ([708791a](https://github.com/chamvi/chamvi/commit/708791ac34ef3d51fd92f34dc7716fc9cbcebbc2))
* **http,ui-kit:** test saved connections and show configuration state ([#193](https://github.com/chamvi/chamvi/issues/193)) ([18cd2dc](https://github.com/chamvi/chamvi/commit/18cd2dc6b65bb6ce4c74fecff3c4fb6a4ba26387))
* **http:** generate and serve an OpenAPI document ([#222](https://github.com/chamvi/chamvi/issues/222)) ([0d0fc35](https://github.com/chamvi/chamvi/commit/0d0fc3515da029944b0f0584e6b4dcbfb4f4f896))
* services over repository ports, and a database layer for apps ([0eb684e](https://github.com/chamvi/chamvi/commit/0eb684e8469dc49f740114aa57e55af797479f1b))
* **tool-mail-ui,tool-calendar-ui:** add the mail and calendar pages ([#190](https://github.com/chamvi/chamvi/issues/190)) ([5d43bb9](https://github.com/chamvi/chamvi/commit/5d43bb9442f3735c130489220391c1f3cd14dc5d))
* **ui,ui-kit:** add the package sidebar and provider page serving ([#189](https://github.com/chamvi/chamvi/issues/189)) ([cafc140](https://github.com/chamvi/chamvi/commit/cafc1408a48bc9376e3dc3fbaecb693ecae8e191))
* **ui:** gate the dashboard with permission bindings ([#205](https://github.com/chamvi/chamvi/issues/205)) ([3611193](https://github.com/chamvi/chamvi/commit/361119317a7e9eff10a05c3cad997c7163285654))


### Bug Fixes

* close the 0.9.0 release review findings ([#240](https://github.com/chamvi/chamvi/issues/240)) ([ab400cd](https://github.com/chamvi/chamvi/commit/ab400cd55d185bd294f8c6ccc734a789b09b3397))
* **deps:** bump authup packages to 1.0.0-beta.74 ([1d7d6bd](https://github.com/chamvi/chamvi/commit/1d7d6bd7c00f759efb70513e42894d205ce3090e))
* harden connection create, tests and static serving ([#201](https://github.com/chamvi/chamvi/issues/201)) ([7f1518f](https://github.com/chamvi/chamvi/commit/7f1518fb9a1e4485960e404a25547fc23531c3c8))
* **http:** adopt routup decorators 5.1, body 4.1, swagger-ui 5, trapi 2.3 ([#224](https://github.com/chamvi/chamvi/issues/224)) ([556e569](https://github.com/chamvi/chamvi/commit/556e569207610bf2d9317ab830b3d2e5ab6f76bd))
* keep env secrets from stored accounts and close audit findings ([#198](https://github.com/chamvi/chamvi/issues/198)) ([f717a57](https://github.com/chamvi/chamvi/commit/f717a57725b2b532b1c3e4746b5a3fbd4c49e197))


### Code Refactoring

* **access,core,http:** name a holder's binding list bindings ([#212](https://github.com/chamvi/chamvi/issues/212)) ([6e9bc29](https://github.com/chamvi/chamvi/commit/6e9bc296025967123e2fc55738e770db47a09c88))
* align IClock with hubwire's clock shape ([9f112db](https://github.com/chamvi/chamvi/commit/9f112db437a6b5060d56226a76a756c620c7aabe))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/access bumped from ^0.8.0 to ^0.9.0
    * @chamvi/app bumped from ^0.8.0 to ^0.9.0
    * @chamvi/channel-cron bumped from ^0.8.0 to ^0.9.0
    * @chamvi/core bumped from ^0.8.0 to ^0.9.0
    * @chamvi/http bumped from ^0.8.0 to ^0.9.0
    * @chamvi/http-kit bumped from ^0.8.0 to ^0.9.0
    * @chamvi/store bumped from ^0.8.0 to ^0.9.0
    * @chamvi/store-memory bumped from ^0.8.0 to ^0.9.0
    * @chamvi/test-kit bumped from ^0.8.0 to ^0.9.0
    * @chamvi/ui-kit bumped from ^0.8.0 to ^0.9.0
  * peerDependencies
    * @chamvi/app bumped from ^0.8.0 to ^0.9.0
    * @chamvi/core bumped from ^0.8.0 to ^0.9.0
    * @chamvi/http bumped from ^0.8.0 to ^0.9.0

## [0.8.0](https://github.com/chamvi/chamvi/compare/v0.7.3...v0.8.0) (2026-11-08)


### Features

* **ui:** pair WhatsApp connections in the dashboard ([#167](https://github.com/chamvi/chamvi/issues/167)) ([7e5191a](https://github.com/chamvi/chamvi/commit/7e5191aa96522022557f25303c3f59fa24cecad9))


### Bug Fixes

* distinguish uuid v7 run ids and document the 0.8 upgrade ([#176](https://github.com/chamvi/chamvi/issues/176)) ([bd15f1b](https://github.com/chamvi/chamvi/commit/bd15f1be483dcddcfe7bdada5993e8c0cf3f51ec))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/app bumped from ^0.7.3 to ^0.8.0
    * @chamvi/channel-cron bumped from ^0.7.3 to ^0.8.0
    * @chamvi/core bumped from ^0.7.3 to ^0.8.0
    * @chamvi/http bumped from ^0.7.3 to ^0.8.0
    * @chamvi/test-kit bumped from ^0.7.3 to ^0.8.0
  * peerDependencies
    * @chamvi/app bumped from ^0.7.3 to ^0.8.0
    * @chamvi/core bumped from ^0.7.3 to ^0.8.0
    * @chamvi/http bumped from ^0.7.3 to ^0.8.0

## [0.7.3](https://github.com/chamvi/chamvi/compare/v0.7.2...v0.7.3) (2026-11-05)


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/app bumped from ^0.7.2 to ^0.7.3
    * @chamvi/channel-cron bumped from ^0.7.2 to ^0.7.3
    * @chamvi/core bumped from ^0.7.2 to ^0.7.3
    * @chamvi/http bumped from ^0.7.2 to ^0.7.3
    * @chamvi/test-kit bumped from ^0.7.2 to ^0.7.3
  * peerDependencies
    * @chamvi/app bumped from ^0.7.2 to ^0.7.3
    * @chamvi/core bumped from ^0.7.2 to ^0.7.3
    * @chamvi/http bumped from ^0.7.2 to ^0.7.3

## [0.7.2](https://github.com/chamvi/chamvi/compare/v0.7.1...v0.7.2) (2026-11-05)


### Features

* private agents readable only with agent:&lt;name&gt;:read ([#157](https://github.com/chamvi/chamvi/issues/157)) ([b0500ae](https://github.com/chamvi/chamvi/commit/b0500ae86e37e2fd78c3f4f48107a401ebe4bbda))


### Bug Fixes

* **deps:** bump minor and patch dependencies ([ea05be6](https://github.com/chamvi/chamvi/commit/ea05be6b3069e818d9c57c036186213d3ccff266))
* **ui:** add the logo as favicon ([#153](https://github.com/chamvi/chamvi/issues/153)) ([ceb2de6](https://github.com/chamvi/chamvi/commit/ceb2de6a332307caba7f8e0046c5171c3a37a6e2))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/app bumped from ^0.7.1 to ^0.7.2
    * @chamvi/channel-cron bumped from ^0.7.1 to ^0.7.2
    * @chamvi/core bumped from ^0.7.1 to ^0.7.2
    * @chamvi/http bumped from ^0.7.1 to ^0.7.2
    * @chamvi/test-kit bumped from ^0.7.1 to ^0.7.2
  * peerDependencies
    * @chamvi/app bumped from ^0.7.1 to ^0.7.2
    * @chamvi/core bumped from ^0.7.1 to ^0.7.2
    * @chamvi/http bumped from ^0.7.1 to ^0.7.2

## [0.7.1](https://github.com/chamvi/chamvi/compare/v0.7.0...v0.7.1) (2026-11-04)


### Features

* switch the brand to Glacier and the seal logo ([#149](https://github.com/chamvi/chamvi/issues/149)) ([6b79ede](https://github.com/chamvi/chamvi/commit/6b79ede3f5ab2b02b1dfee58ab4e6143e144b02c))


### Bug Fixes

* **deps:** bump the minorandpatch group across 1 directory with 3 updates ([#143](https://github.com/chamvi/chamvi/issues/143)) ([4da222f](https://github.com/chamvi/chamvi/commit/4da222f5a2acc4aa1ca400d18dc01f159596fdc0))
* **ui:** keep the authup session across a reload ([#150](https://github.com/chamvi/chamvi/issues/150)) ([0736e55](https://github.com/chamvi/chamvi/commit/0736e55c2b78268f818a8ad693eec6235fbb5be3))
* **ui:** pass the authup cookie path in the kit's normalized form ([5f96c67](https://github.com/chamvi/chamvi/commit/5f96c67dfb5d93042e872546905c3ef189d6c66b))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/app bumped from ^0.7.0 to ^0.7.1
    * @chamvi/channel-cron bumped from ^0.7.0 to ^0.7.1
    * @chamvi/core bumped from ^0.7.0 to ^0.7.1
    * @chamvi/http bumped from ^0.7.0 to ^0.7.1
    * @chamvi/test-kit bumped from ^0.7.0 to ^0.7.1
  * peerDependencies
    * @chamvi/app bumped from ^0.7.0 to ^0.7.1
    * @chamvi/core bumped from ^0.7.0 to ^0.7.1
    * @chamvi/http bumped from ^0.7.0 to ^0.7.1

## [0.7.0](https://github.com/chamvi/chamvi/compare/v0.6.1...v0.7.0) (2026-11-04)


### ⚠ BREAKING CHANGES

* replace defineAgent with defineModelAgent ([#140](https://github.com/chamvi/chamvi/issues/140))
* **core:** generated dispatch tools and simple agents ([#136](https://github.com/chamvi/chamvi/issues/136))

### Features

* **core:** generated dispatch tools and simple agents ([#136](https://github.com/chamvi/chamvi/issues/136)) ([711ea7a](https://github.com/chamvi/chamvi/commit/711ea7abbe3126817222793d1f3a38edca30b95a))


### Code Refactoring

* replace defineAgent with defineModelAgent ([#140](https://github.com/chamvi/chamvi/issues/140)) ([96a0aa1](https://github.com/chamvi/chamvi/commit/96a0aa188da9af5f78ff65c41df0f0314e57418f))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/app bumped from ^0.6.1 to ^0.7.0
    * @chamvi/channel-cron bumped from ^0.6.1 to ^0.7.0
    * @chamvi/core bumped from ^0.6.1 to ^0.7.0
    * @chamvi/http bumped from ^0.6.1 to ^0.7.0
    * @chamvi/test-kit bumped from ^0.6.1 to ^0.7.0
  * peerDependencies
    * @chamvi/app bumped from ^0.6.1 to ^0.7.0
    * @chamvi/core bumped from ^0.6.1 to ^0.7.0
    * @chamvi/http bumped from ^0.6.1 to ^0.7.0

## [0.6.1](https://github.com/chamvi/chamvi/compare/v0.6.0...v0.6.1) (2026-11-03)


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/app bumped from ^0.6.0 to ^0.6.1
    * @chamvi/channel-cron bumped from ^0.6.0 to ^0.6.1
    * @chamvi/core bumped from ^0.6.0 to ^0.6.1
    * @chamvi/http bumped from ^0.6.0 to ^0.6.1
    * @chamvi/test-kit bumped from ^0.6.0 to ^0.6.1
  * peerDependencies
    * @chamvi/app bumped from ^0.6.0 to ^0.6.1
    * @chamvi/core bumped from ^0.6.0 to ^0.6.1
    * @chamvi/http bumped from ^0.6.0 to ^0.6.1

## [0.6.0](https://github.com/chamvi/chamvi/compare/v0.5.1...v0.6.0) (2026-11-03)


### ⚠ BREAKING CHANGES

* **core:** awaited dispatch, cross-agent and deeper hand-offs, dispatch roles ([#130](https://github.com/chamvi/chamvi/issues/130))
* **core:** attach artifacts to approvals (keyed artifacts) ([#126](https://github.com/chamvi/chamvi/issues/126))

### Features

* **core:** attach artifacts to approvals (keyed artifacts) ([#126](https://github.com/chamvi/chamvi/issues/126)) ([94cf46b](https://github.com/chamvi/chamvi/commit/94cf46ba53ed714a2f8773ac6a5a5bd059cd1e00))
* **core:** awaited dispatch, cross-agent and deeper hand-offs, dispatch roles ([#130](https://github.com/chamvi/chamvi/issues/130)) ([562106c](https://github.com/chamvi/chamvi/commit/562106c09ed861d9ad12360110001f27aac29684))


### Bug Fixes

* **deps:** bump the minorandpatch group across 1 directory with 17 updates ([#127](https://github.com/chamvi/chamvi/issues/127)) ([2829a3b](https://github.com/chamvi/chamvi/commit/2829a3b756ba21e267fcc7f50883bc4ac81cee44))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/app bumped from ^0.5.1 to ^0.6.0
    * @chamvi/channel-cron bumped from ^0.5.1 to ^0.6.0
    * @chamvi/core bumped from ^0.5.1 to ^0.6.0
    * @chamvi/http bumped from ^0.5.1 to ^0.6.0
    * @chamvi/test-kit bumped from ^0.5.1 to ^0.6.0
  * peerDependencies
    * @chamvi/app bumped from ^0.5.1 to ^0.6.0
    * @chamvi/core bumped from ^0.5.1 to ^0.6.0
    * @chamvi/http bumped from ^0.5.1 to ^0.6.0

## [0.5.1](https://github.com/chamvi/chamvi/compare/v0.5.0...v0.5.1) (2026-11-02)


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/app bumped from ^0.5.0 to ^0.5.1
    * @chamvi/channel-cron bumped from ^0.5.0 to ^0.5.1
    * @chamvi/core bumped from ^0.5.0 to ^0.5.1
    * @chamvi/http bumped from ^0.5.0 to ^0.5.1
    * @chamvi/test-kit bumped from ^0.5.0 to ^0.5.1
  * peerDependencies
    * @chamvi/app bumped from ^0.5.0 to ^0.5.1
    * @chamvi/core bumped from ^0.5.0 to ^0.5.1
    * @chamvi/http bumped from ^0.5.0 to ^0.5.1

## [0.5.0](https://github.com/chamvi/chamvi/compare/v0.4.0...v0.5.0) (2026-11-02)


### ⚠ BREAKING CHANGES

* require node 26 and run ci on one version ([#113](https://github.com/chamvi/chamvi/issues/113))

### Build System

* require node 26 and run ci on one version ([#113](https://github.com/chamvi/chamvi/issues/113)) ([0bf352f](https://github.com/chamvi/chamvi/commit/0bf352f63e3f13433396e6ba12ae3b667f8746e4))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/app bumped from ^0.4.0 to ^0.5.0
    * @chamvi/channel-cron bumped from ^0.4.0 to ^0.5.0
    * @chamvi/core bumped from ^0.4.0 to ^0.5.0
    * @chamvi/http bumped from ^0.4.0 to ^0.5.0
    * @chamvi/test-kit bumped from ^0.4.0 to ^0.5.0
  * peerDependencies
    * @chamvi/app bumped from ^0.4.0 to ^0.5.0
    * @chamvi/core bumped from ^0.4.0 to ^0.5.0
    * @chamvi/http bumped from ^0.4.0 to ^0.5.0

## [0.4.0](https://github.com/chamvi/chamvi/compare/v0.3.1...v0.4.0) (2026-11-01)


### ⚠ BREAKING CHANGES

* **store-db,core:** migrations from the pre-release window are replaced by `ConversationsRunTaint1792713600000`, so recreate or reconcile development databases. Writes for unknown runs reject with `RunNotFoundError`. Upgrading from 0.3 needs downtime, as described in the upgrade guide.
* Node.js 22 is no longer supported. All packages require Node.js >=24.3.0.
* add durable conversation memory and composable repositories ([#96](https://github.com/chamvi/chamvi/issues/96))

### Features

* add durable conversation memory and composable repositories ([#96](https://github.com/chamvi/chamvi/issues/96)) ([a183f1c](https://github.com/chamvi/chamvi/commit/a183f1c723b573603ee50533dd4ff25fc2efcc20))
* gate untrusted runs and add allowlisted file proposals ([#101](https://github.com/chamvi/chamvi/issues/101)) ([d49d07f](https://github.com/chamvi/chamvi/commit/d49d07f7b3555100857207abe778ce238b2cfe49))


### Bug Fixes

* **deps:** bump authup to 1.0.0-beta.72, vuecs, ilingo, vueuse 15, nx 24 and @types/node 26 ([0582ff2](https://github.com/chamvi/chamvi/commit/0582ff263dc48d7d339dbccf51d4fc7c68bb744f))
* **store-db,core:** bundle the 0.4 migrations and finish the release audit ([#105](https://github.com/chamvi/chamvi/issues/105)) ([d8c671a](https://github.com/chamvi/chamvi/commit/d8c671a0afc81d85b0bcf627206b0cf74f5cb580))


### Build System

* upgrade eslint config to 3.2.0 and require Node 24 ([00fa9b4](https://github.com/chamvi/chamvi/commit/00fa9b463c9e78ec783d3352c8ba8d16b7191758))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/app bumped from ^0.3.1 to ^0.4.0
    * @chamvi/channel-cron bumped from ^0.3.1 to ^0.4.0
    * @chamvi/core bumped from ^0.3.1 to ^0.4.0
    * @chamvi/http bumped from ^0.3.1 to ^0.4.0
    * @chamvi/test-kit bumped from ^0.3.1 to ^0.4.0
  * peerDependencies
    * @chamvi/app bumped from ^0.3.1 to ^0.4.0
    * @chamvi/core bumped from ^0.3.1 to ^0.4.0
    * @chamvi/http bumped from ^0.3.1 to ^0.4.0

## [0.3.1](https://github.com/chamvi/chamvi/compare/v0.3.0...v0.3.1) (2026-10-27)


### Features

* **core:** approvals with options ([#65](https://github.com/chamvi/chamvi/issues/65)) ([994da69](https://github.com/chamvi/chamvi/commit/994da698399a0b3c08e7aa9d3d4a55f82ff23169))
* **core:** start runs of the same agent from a tool ([#64](https://github.com/chamvi/chamvi/issues/64)) ([083c385](https://github.com/chamvi/chamvi/commit/083c3852f1a0c494193e9e6ae36ca5739d1b275c))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/app bumped from ^0.3.0 to ^0.3.1
    * @chamvi/channel-cron bumped from ^0.2.2 to ^0.3.1
    * @chamvi/core bumped from ^0.3.0 to ^0.3.1
    * @chamvi/http bumped from ^0.2.2 to ^0.3.1
    * @chamvi/test-kit bumped from ^0.3.0 to ^0.3.1
  * peerDependencies
    * @chamvi/app bumped from ^0.3.0 to ^0.3.1
    * @chamvi/core bumped from ^0.3.0 to ^0.3.1
    * @chamvi/http bumped from ^0.2.2 to ^0.3.1

## [0.3.0](https://github.com/chamvi/chamvi/compare/v0.2.1...v0.3.0) (2026-10-26)


### ⚠ BREAKING CHANGES

* **app:** resolve models through declared providers and add chamvi doctor ([#58](https://github.com/chamvi/chamvi/issues/58))

### Features

* **app:** resolve models through declared providers and add chamvi doctor ([#58](https://github.com/chamvi/chamvi/issues/58)) ([04309b9](https://github.com/chamvi/chamvi/commit/04309b93b217c270639d0951eb1d5f00009d4ce0))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/app bumped from ^0.2.1 to ^0.3.0
    * @chamvi/channel-cron bumped from ^0.2.1 to ^0.2.2
    * @chamvi/core bumped from ^0.2.1 to ^0.3.0
    * @chamvi/http bumped from ^0.2.1 to ^0.2.2
    * @chamvi/test-kit bumped from ^0.2.1 to ^0.3.0
  * peerDependencies
    * @chamvi/app bumped from ^0.2.1 to ^0.3.0
    * @chamvi/core bumped from ^0.2.1 to ^0.3.0
    * @chamvi/http bumped from ^0.2.1 to ^0.2.2

## [0.2.1](https://github.com/chamvi/chamvi/compare/v0.2.0...v0.2.1) (2026-10-25)


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/app bumped from ^0.2.0 to ^0.2.1
    * @chamvi/channel-cron bumped from ^0.2.0 to ^0.2.1
    * @chamvi/core bumped from ^0.2.0 to ^0.2.1
    * @chamvi/http bumped from ^0.2.0 to ^0.2.1
    * @chamvi/test-kit bumped from ^0.2.0 to ^0.2.1
  * peerDependencies
    * @chamvi/app bumped from ^0.2.0 to ^0.2.1
    * @chamvi/core bumped from ^0.2.0 to ^0.2.1
    * @chamvi/http bumped from ^0.2.0 to ^0.2.1

## [0.2.0](https://github.com/chamvi/chamvi/compare/ui-v0.1.0...ui-v0.2.0) (2026-10-25)


### ⚠ BREAKING CHANGES

* provider/model strings, entry-less apps and approvals without resume tokens ([#38](https://github.com/chamvi/chamvi/issues/38))
* replace triggers and notifiers with channels ([#36](https://github.com/chamvi/chamvi/issues/36))
* add agent folders and a live agent registry ([#34](https://github.com/chamvi/chamvi/issues/34))

### Features

* add @chamvi/app and @chamvi/cli ([#29](https://github.com/chamvi/chamvi/issues/29)) ([b6f618f](https://github.com/chamvi/chamvi/commit/b6f618f1fbefe76d7afa075d2e644bf1745c7c98))
* add agent folders and a live agent registry ([#34](https://github.com/chamvi/chamvi/issues/34)) ([fe96152](https://github.com/chamvi/chamvi/commit/fe9615226c3ca2af96457d9fa9ffa03dc46c20b2))
* add the web ui ([#25](https://github.com/chamvi/chamvi/issues/25)) ([27d7642](https://github.com/chamvi/chamvi/commit/27d7642abb3faeefddde3153bc4a72f15c6afac6))
* provider/model strings, entry-less apps and approvals without resume tokens ([#38](https://github.com/chamvi/chamvi/issues/38)) ([9ce771e](https://github.com/chamvi/chamvi/commit/9ce771ed4255e667d5592e70239ef6f44f937afe))
* replace triggers and notifiers with channels ([#36](https://github.com/chamvi/chamvi/issues/36)) ([78e8e7e](https://github.com/chamvi/chamvi/commit/78e8e7edc02e21da1dddec493887847eb4e61c7f))
* switch to self-hosted instrument sans and jetbrains mono ([7942db1](https://github.com/chamvi/chamvi/commit/7942db125d6e2325f665503403dfa71381303e88))


### Bug Fixes

* **deps:** bump the minorandpatch group across 1 directory with 4 updates ([#37](https://github.com/chamvi/chamvi/issues/37)) ([655adfc](https://github.com/chamvi/chamvi/commit/655adfcb7807d233a218fc62458f52e92dda0853))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/app bumped from ^0.1.0 to ^0.2.0
    * @chamvi/channel-cron bumped from ^0.1.0 to ^0.2.0
    * @chamvi/core bumped from ^0.1.0 to ^0.2.0
    * @chamvi/http bumped from ^0.1.0 to ^0.2.0
    * @chamvi/test-kit bumped from ^0.1.0 to ^0.2.0
  * peerDependencies
    * @chamvi/app bumped from ^0.1.0 to ^0.2.0
    * @chamvi/core bumped from ^0.1.0 to ^0.2.0
    * @chamvi/http bumped from ^0.1.0 to ^0.2.0
