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
    * @chamvi/core-kit bumped from ^0.15.0 to ^0.16.0
    * @chamvi/http-kit bumped from ^0.15.0 to ^0.16.0
    * @chamvi/i18n bumped from ^0.15.0 to ^0.15.1
    * @chamvi/ui-kit-theme bumped from ^0.15.0 to ^0.15.1
  * peerDependencies
    * @chamvi/access bumped from ^0.15.0 to ^0.16.0
    * @chamvi/core-kit bumped from ^0.15.0 to ^0.16.0
    * @chamvi/http-kit bumped from ^0.15.0 to ^0.16.0
    * @chamvi/i18n bumped from ^0.15.0 to ^0.15.1
    * @chamvi/ui-kit-theme bumped from ^0.15.0 to ^0.15.1

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


### ⚠ BREAKING CHANGES

* `@authup/*` peers need `1.0.0-beta.83`; `createSessionCookies()` of `@chamvi/ui-kit` takes no `cookiePath`, and `SessionCookieOptions` is removed.
* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438))
* repair the build and adopt authup 1.0.0-beta.82 and baileys 7.3.0 ([#430](https://github.com/chamvi/chamvi/issues/430))
* **chat:** bind in-chat approval answers to the delivering account ([#422](https://github.com/chamvi/chamvi/issues/422))
* reset unreadable connections and follow chat bots in the dashboard ([#406](https://github.com/chamvi/chamvi/issues/406))

### Features

* adopt authup 1.0.0-beta.83 ([#447](https://github.com/chamvi/chamvi/issues/447)) ([3897b0d](https://github.com/chamvi/chamvi/commit/3897b0da2f81e05825f31dee869dd405888bdfff))
* apply stored chat connection changes without a restart ([#399](https://github.com/chamvi/chamvi/issues/399)) ([bb70213](https://github.com/chamvi/chamvi/commit/bb702132c650f97ec7f8b070e26fb0f74f0fbbec))
* apply stored connection changes to mail, calendar and GitHub without a restart ([#398](https://github.com/chamvi/chamvi/issues/398)) ([d19d88e](https://github.com/chamvi/chamvi/commit/d19d88e8603a84db0bc2bcb70035aac74a918b4d))
* **chat-telegram-ui:** add the Telegram dashboard page ([#407](https://github.com/chamvi/chamvi/issues/407)) ([c760125](https://github.com/chamvi/chamvi/commit/c760125bfa07949d276addf4c3fda9c02dbf0b87))
* **chat-telegram:** add a Telegram bot as a chat channel ([#405](https://github.com/chamvi/chamvi/issues/405)) ([9121f18](https://github.com/chamvi/chamvi/commit/9121f184e2e1740926b1be92b8aae112a59df3f4))
* **chat:** bind in-chat approval answers to the delivering account ([#422](https://github.com/chamvi/chamvi/issues/422)) ([5931459](https://github.com/chamvi/chamvi/commit/59314599955294fadb1dd90f3c35b922e3c175ad))
* **core:** support validup containers as state collections ([#448](https://github.com/chamvi/chamvi/issues/448)) ([f18ec85](https://github.com/chamvi/chamvi/commit/f18ec85ab18cd4c972a8939bc324df00108609a1))
* **http:** document the request body limits with trapi 3 and TypeScript 7 ([#435](https://github.com/chamvi/chamvi/issues/435)) ([bbfb7ac](https://github.com/chamvi/chamvi/commit/bbfb7ac9aa615dd290a36e4871ee91f281c6c102))
* reset unreadable connections and follow chat bots in the dashboard ([#406](https://github.com/chamvi/chamvi/issues/406)) ([2dc9913](https://github.com/chamvi/chamvi/commit/2dc99136a5bc6b2cb5c3a22835a00653adbdee19))


### Bug Fixes

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438)) ([4b61d65](https://github.com/chamvi/chamvi/commit/4b61d65a873c7ea8f75411024e8d583f3ab40247))
* **deps:** bump the minorandpatch group across 1 directory with 24 updates ([#426](https://github.com/chamvi/chamvi/issues/426)) ([5792d83](https://github.com/chamvi/chamvi/commit/5792d8300bc3025dd5087ff811a347ac8a24cc5c))
* **deps:** bump the minorandpatch group with 3 updates ([#391](https://github.com/chamvi/chamvi/issues/391)) ([b37cc3e](https://github.com/chamvi/chamvi/commit/b37cc3e42bb902352ba4671898c3175fbd4ab539))
* **deps:** bump the minorandpatch group with 4 updates ([#385](https://github.com/chamvi/chamvi/issues/385)) ([0db6c92](https://github.com/chamvi/chamvi/commit/0db6c92ff586268fdc5882ad58a370638a546a87))
* repair the build and adopt authup 1.0.0-beta.82 and baileys 7.3.0 ([#430](https://github.com/chamvi/chamvi/issues/430)) ([97f39c3](https://github.com/chamvi/chamvi/commit/97f39c3306eb091523f608555d24101636eccbcc))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/access bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/http-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/i18n bumped from ^0.14.1 to ^0.15.0
    * @chamvi/ui-kit-theme bumped from ^0.14.1 to ^0.15.0
  * peerDependencies
    * @chamvi/access bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/http-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/i18n bumped from ^0.14.1 to ^0.15.0
    * @chamvi/ui-kit-theme bumped from ^0.14.1 to ^0.15.0

## [0.14.1](https://github.com/chamvi/chamvi/compare/v0.14.0...v0.14.1) (2026-12-16)


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/access bumped from ^0.14.0 to ^0.14.1
    * @chamvi/core-kit bumped from ^0.14.0 to ^0.14.1
    * @chamvi/http-kit bumped from ^0.14.0 to ^0.14.1
    * @chamvi/i18n bumped from ^0.14.0 to ^0.14.1
    * @chamvi/ui-kit-theme bumped from ^0.14.0 to ^0.14.1
  * peerDependencies
    * @chamvi/access bumped from ^0.14.0 to ^0.14.1
    * @chamvi/core-kit bumped from ^0.14.0 to ^0.14.1
    * @chamvi/http-kit bumped from ^0.14.0 to ^0.14.1
    * @chamvi/i18n bumped from ^0.14.0 to ^0.14.1
    * @chamvi/ui-kit-theme bumped from ^0.14.0 to ^0.14.1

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
    * @chamvi/core-kit bumped from ^0.13.0 to ^0.14.0
    * @chamvi/http-kit bumped from ^0.13.0 to ^0.14.0
    * @chamvi/i18n bumped from ^0.13.0 to ^0.14.0
    * @chamvi/ui-kit-theme bumped from ^0.13.0 to ^0.14.0
  * peerDependencies
    * @chamvi/access bumped from ^0.13.0 to ^0.14.0
    * @chamvi/core-kit bumped from ^0.13.0 to ^0.14.0
    * @chamvi/http-kit bumped from ^0.13.0 to ^0.14.0
    * @chamvi/i18n bumped from ^0.13.0 to ^0.14.0
    * @chamvi/ui-kit-theme bumped from ^0.13.0 to ^0.14.0

## [0.13.0](https://github.com/chamvi/chamvi/compare/v0.12.0...v0.13.0) (2026-12-09)


### ⚠ BREAKING CHANGES

* **deps:** bump all dependencies and adopt their features ([#344](https://github.com/chamvi/chamvi/issues/344))
* **ui-kit-theme:** prefix the structural classes with ch- ([#330](https://github.com/chamvi/chamvi/issues/330))
* add @chamvi/ui-kit-theme ([#329](https://github.com/chamvi/chamvi/issues/329))
* **http-kit:** encode path segments and end every method with request options ([#327](https://github.com/chamvi/chamvi/issues/327))
* **core:** move the domain rules to @chamvi/core-kit ([#322](https://github.com/chamvi/chamvi/issues/322))
* add @chamvi/core-kit ([#321](https://github.com/chamvi/chamvi/issues/321))
* add @chamvi/errors ([#319](https://github.com/chamvi/chamvi/issues/319))

### Features

* add @chamvi/core-kit ([#321](https://github.com/chamvi/chamvi/issues/321)) ([f1df1cd](https://github.com/chamvi/chamvi/commit/f1df1cdac762082478aea30182cbbf9002e18da5))
* add @chamvi/errors ([#319](https://github.com/chamvi/chamvi/issues/319)) ([4eef92f](https://github.com/chamvi/chamvi/commit/4eef92f2501207a86e605431e19f55337dfcaac5))
* add @chamvi/ui-kit-theme ([#329](https://github.com/chamvi/chamvi/issues/329)) ([e705c22](https://github.com/chamvi/chamvi/commit/e705c22f1e214f1be3d09afc10baad28295963fc))
* **core-kit:** validate request bodies with zod validators ([#323](https://github.com/chamvi/chamvi/issues/323)) ([cdc5246](https://github.com/chamvi/chamvi/commit/cdc52467f00eb5d1d0d058328d06b738b6a87579))
* **http-kit:** encode path segments and end every method with request options ([#327](https://github.com/chamvi/chamvi/issues/327)) ([9e2dfec](https://github.com/chamvi/chamvi/commit/9e2dfeca1adf734ce19334de6627af84ad4c93e9))
* **i18n:** add @chamvi/i18n and read the kit strings through ilingo ([#332](https://github.com/chamvi/chamvi/issues/332)) ([d1250d4](https://github.com/chamvi/chamvi/commit/d1250d4624932ffb5b176113cea640f23c249fb3))


### Bug Fixes

* adopt vuecs components and hapic's origin-bound bearer hook ([#345](https://github.com/chamvi/chamvi/issues/345)) ([f2b8ff2](https://github.com/chamvi/chamvi/commit/f2b8ff20802d9706b5751faaa1d7e61cd26659c2))
* **deps:** bump all dependencies and adopt their features ([#344](https://github.com/chamvi/chamvi/issues/344)) ([227532c](https://github.com/chamvi/chamvi/commit/227532cec38447fe7d04f278032f782f4119c57b))


### Code Refactoring

* **core:** move the domain rules to @chamvi/core-kit ([#322](https://github.com/chamvi/chamvi/issues/322)) ([0ceb9ca](https://github.com/chamvi/chamvi/commit/0ceb9ca3c42bb2faf5757a0580ad11f415e590dd))
* **ui-kit-theme:** prefix the structural classes with ch- ([#330](https://github.com/chamvi/chamvi/issues/330)) ([a34d3b7](https://github.com/chamvi/chamvi/commit/a34d3b7de6c492e25ddda8598f0e3745c8d36165))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/access bumped from ^0.12.0 to ^0.13.0
    * @chamvi/core-kit bumped from ^0.12.0 to ^0.13.0
    * @chamvi/http-kit bumped from ^0.12.0 to ^0.13.0
    * @chamvi/i18n bumped from ^0.12.0 to ^0.13.0
    * @chamvi/ui-kit-theme bumped from ^0.12.0 to ^0.13.0
  * peerDependencies
    * @chamvi/access bumped from ^0.12.0 to ^0.13.0
    * @chamvi/core-kit bumped from ^0.12.0 to ^0.13.0
    * @chamvi/http-kit bumped from ^0.12.0 to ^0.13.0
    * @chamvi/i18n bumped from ^0.12.0 to ^0.13.0
    * @chamvi/ui-kit-theme bumped from ^0.12.0 to ^0.13.0

## [0.12.0](https://github.com/chamvi/chamvi/compare/v0.11.0...v0.12.0) (2026-11-25)


### ⚠ BREAKING CHANGES

* name env variables after what they configure ([#310](https://github.com/chamvi/chamvi/issues/310))

### Features

* name env variables after what they configure ([#310](https://github.com/chamvi/chamvi/issues/310)) ([64628eb](https://github.com/chamvi/chamvi/commit/64628eb27c4543e8bad96c0318f769b3c6b67231))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/access bumped from ^0.11.0 to ^0.12.0
    * @chamvi/core bumped from ^0.11.0 to ^0.12.0
    * @chamvi/http bumped from ^0.11.0 to ^0.12.0
    * @chamvi/http-kit bumped from ^0.11.0 to ^0.12.0
    * @chamvi/store bumped from ^0.11.0 to ^0.12.0
  * peerDependencies
    * @chamvi/access bumped from ^0.11.0 to ^0.12.0
    * @chamvi/core bumped from ^0.11.0 to ^0.12.0
    * @chamvi/http bumped from ^0.11.0 to ^0.12.0
    * @chamvi/http-kit bumped from ^0.11.0 to ^0.12.0
    * @chamvi/store bumped from ^0.11.0 to ^0.12.0

## [0.11.0](https://github.com/chamvi/chamvi/compare/v0.10.0...v0.11.0) (2026-11-25)


### ⚠ BREAKING CHANGES

* **deps:** bump authup, routup, rapiq, validup and adopt their features ([#287](https://github.com/chamvi/chamvi/issues/287))

### Features

* adopt authup and vuecs features and filter runs by date ([#298](https://github.com/chamvi/chamvi/issues/298)) ([76c1b42](https://github.com/chamvi/chamvi/commit/76c1b42faf75fb1f9a7fb0be56ccf36bef848bda))


### Bug Fixes

* **deps:** bump authup, routup, rapiq, validup and adopt their features ([#287](https://github.com/chamvi/chamvi/issues/287)) ([98cac0e](https://github.com/chamvi/chamvi/commit/98cac0ec18811859ced7f07dee8307b22bc3891a))
* **deps:** bump the minorandpatch group across 1 directory with 4 updates ([#279](https://github.com/chamvi/chamvi/issues/279)) ([02cce84](https://github.com/chamvi/chamvi/commit/02cce84e56cedec3ffe38b5c19ea806c3e6065a1))
* **deps:** bump the minorandpatch group with 2 updates ([#283](https://github.com/chamvi/chamvi/issues/283)) ([30b851e](https://github.com/chamvi/chamvi/commit/30b851edd5a778066700d0319df12a4fb4ad3024))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/access bumped from ^0.10.0 to ^0.11.0
    * @chamvi/core bumped from ^0.10.0 to ^0.11.0
    * @chamvi/http bumped from ^0.10.0 to ^0.11.0
    * @chamvi/http-kit bumped from ^0.10.0 to ^0.11.0
    * @chamvi/store bumped from ^0.10.0 to ^0.11.0
  * peerDependencies
    * @chamvi/access bumped from ^0.10.0 to ^0.11.0
    * @chamvi/core bumped from ^0.10.0 to ^0.11.0
    * @chamvi/http bumped from ^0.10.0 to ^0.11.0
    * @chamvi/http-kit bumped from ^0.10.0 to ^0.11.0
    * @chamvi/store bumped from ^0.10.0 to ^0.11.0

## [0.10.0](https://github.com/chamvi/chamvi/compare/v0.9.0...v0.10.0) (2026-11-20)


### ⚠ BREAKING CHANGES

* identify connection rows by generation and refuse stale saves ([#243](https://github.com/chamvi/chamvi/issues/243))

### Features

* identify connection rows by generation and refuse stale saves ([#243](https://github.com/chamvi/chamvi/issues/243)) ([5f14b6c](https://github.com/chamvi/chamvi/commit/5f14b6c564227231fefe62eb154fbb2e69bffb22))
* switch the brand to the Cobalt palette and Geist ([396a5ca](https://github.com/chamvi/chamvi/commit/396a5caa1dcc428d1eecd68a763077c23dc3d3bd))


### Bug Fixes

* **deps:** bump authup to 1.0.0-beta.76 ([#244](https://github.com/chamvi/chamvi/issues/244)) ([4a04438](https://github.com/chamvi/chamvi/commit/4a04438a9cda88bfbd37ae07ad5eedc3f566b25f))
* **deps:** bump the minorandpatch group across 1 directory with 34 updates ([#258](https://github.com/chamvi/chamvi/issues/258)) ([50866c4](https://github.com/chamvi/chamvi/commit/50866c4e5bab2152f8e6cf7c84ba80ca17833689))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/access bumped from ^0.9.0 to ^0.10.0
    * @chamvi/core bumped from ^0.9.0 to ^0.10.0
    * @chamvi/http bumped from ^0.9.0 to ^0.10.0
    * @chamvi/http-kit bumped from ^0.9.0 to ^0.10.0
    * @chamvi/store bumped from ^0.9.0 to ^0.10.0
  * peerDependencies
    * @chamvi/access bumped from ^0.9.0 to ^0.10.0
    * @chamvi/core bumped from ^0.9.0 to ^0.10.0
    * @chamvi/http bumped from ^0.9.0 to ^0.10.0
    * @chamvi/http-kit bumped from ^0.9.0 to ^0.10.0
    * @chamvi/store bumped from ^0.9.0 to ^0.10.0

## [0.9.0](https://github.com/chamvi/chamvi/compare/v0.8.0...v0.9.0) (2026-11-18)


### ⚠ BREAKING CHANGES

* **http-kit,ui-kit,ui:** move the API client into @chamvi/http-kit ([#237](https://github.com/chamvi/chamvi/issues/237))
* **core,http,app,knowledge,channel-cron,ui:** run background jobs as hubwire components and list their status ([#236](https://github.com/chamvi/chamvi/issues/236))
* IStore, createMemoryStore(), createDatabaseStore(), engine.store and describeRepositoryContract() are removed. An engine takes services, a custom store implements the ports of @chamvi/store, and a start with CHAMVI_MIGRATE=false refuses an unmigrated store.
* **http,ui-kit,ui:** answer dashboard permission checks on the server ([#217](https://github.com/chamvi/chamvi/issues/217))
* **access,core,http,app,ui-kit:** carry authup authorization snapshots and bound authup calls ([#214](https://github.com/chamvi/chamvi/issues/214))
* **access,core,http:** name a holder's binding list bindings ([#212](https://github.com/chamvi/chamvi/issues/212))
* **ui:** gate the dashboard with permission bindings ([#205](https://github.com/chamvi/chamvi/issues/205))
* **app,ui-kit:** the token format in `CHAMVI_TOKENS` and `chamvi.json`.
* **github-ui,chat-discord-ui,chat-whatsapp-ui:** an app using `whatsappModule()` must add `chatWhatsappUiModule()` to pair or re-pair.

### Features

* **access,core,http,app,ui-kit:** carry authup authorization snapshots and bound authup calls ([#214](https://github.com/chamvi/chamvi/issues/214)) ([9bb9619](https://github.com/chamvi/chamvi/commit/9bb961913855b0dca5298f21affda2acf774a0af))
* **access:** add the permission check over authup bindings ([#202](https://github.com/chamvi/chamvi/issues/202)) ([9304038](https://github.com/chamvi/chamvi/commit/930403896b0db5e7bc3c34b9230dabdefca7c17c))
* **app,ui-kit:** configure tokens as permission bindings ([#204](https://github.com/chamvi/chamvi/issues/204)) ([b715aa5](https://github.com/chamvi/chamvi/commit/b715aa55588097506ba062a4fb9d89999ced5400))
* **core,http,app,knowledge,channel-cron,ui:** run background jobs as hubwire components and list their status ([#236](https://github.com/chamvi/chamvi/issues/236)) ([ac9cc0b](https://github.com/chamvi/chamvi/commit/ac9cc0b80d1ef1e065694caa4b0379a7f8b3c4ea))
* **github-ui,chat-discord-ui,chat-whatsapp-ui:** add provider pages ([#191](https://github.com/chamvi/chamvi/issues/191)) ([be7f7c0](https://github.com/chamvi/chamvi/commit/be7f7c0c2dda8efc2a6af1abd68f407c2316c202))
* **http-kit,ui-kit,ui:** move the API client into @chamvi/http-kit ([#237](https://github.com/chamvi/chamvi/issues/237)) ([3b4054a](https://github.com/chamvi/chamvi/commit/3b4054a090144d6e4c43cbc5d06061735eeee275))
* **http,ui-kit,ui:** answer dashboard permission checks on the server ([#217](https://github.com/chamvi/chamvi/issues/217)) ([708791a](https://github.com/chamvi/chamvi/commit/708791ac34ef3d51fd92f34dc7716fc9cbcebbc2))
* **http,ui-kit:** test saved connections and show configuration state ([#193](https://github.com/chamvi/chamvi/issues/193)) ([18cd2dc](https://github.com/chamvi/chamvi/commit/18cd2dc6b65bb6ce4c74fecff3c4fb6a4ba26387))
* services over repository ports, and a database layer for apps ([0eb684e](https://github.com/chamvi/chamvi/commit/0eb684e8469dc49f740114aa57e55af797479f1b))
* **tool-mail-ui,tool-calendar-ui:** add the mail and calendar pages ([#190](https://github.com/chamvi/chamvi/issues/190)) ([5d43bb9](https://github.com/chamvi/chamvi/commit/5d43bb9442f3735c130489220391c1f3cd14dc5d))
* **ui,ui-kit:** add the package sidebar and provider page serving ([#189](https://github.com/chamvi/chamvi/issues/189)) ([cafc140](https://github.com/chamvi/chamvi/commit/cafc1408a48bc9376e3dc3fbaecb693ecae8e191))
* **ui:** gate the dashboard with permission bindings ([#205](https://github.com/chamvi/chamvi/issues/205)) ([3611193](https://github.com/chamvi/chamvi/commit/361119317a7e9eff10a05c3cad997c7163285654))


### Bug Fixes

* close the 0.9.0 release review findings ([#240](https://github.com/chamvi/chamvi/issues/240)) ([ab400cd](https://github.com/chamvi/chamvi/commit/ab400cd55d185bd294f8c6ccc734a789b09b3397))
* **deps:** bump authup packages to 1.0.0-beta.74 ([1d7d6bd](https://github.com/chamvi/chamvi/commit/1d7d6bd7c00f759efb70513e42894d205ce3090e))
* keep env secrets from stored accounts and close audit findings ([#198](https://github.com/chamvi/chamvi/issues/198)) ([f717a57](https://github.com/chamvi/chamvi/commit/f717a57725b2b532b1c3e4746b5a3fbd4c49e197))
* **ui-kit:** fail a request the API does not answer in time ([#219](https://github.com/chamvi/chamvi/issues/219)) ([eb3ec8c](https://github.com/chamvi/chamvi/commit/eb3ec8c3500b8fcd44069c8b9ef745e559e5afc5))


### Code Refactoring

* **access,core,http:** name a holder's binding list bindings ([#212](https://github.com/chamvi/chamvi/issues/212)) ([6e9bc29](https://github.com/chamvi/chamvi/commit/6e9bc296025967123e2fc55738e770db47a09c88))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/access bumped from ^0.8.0 to ^0.9.0
    * @chamvi/core bumped from ^0.8.0 to ^0.9.0
    * @chamvi/http bumped from ^0.8.0 to ^0.9.0
    * @chamvi/http-kit bumped from ^0.8.0 to ^0.9.0
    * @chamvi/store bumped from ^0.8.0 to ^0.9.0
  * peerDependencies
    * @chamvi/access bumped from ^0.8.0 to ^0.9.0
    * @chamvi/core bumped from ^0.8.0 to ^0.9.0
    * @chamvi/http bumped from ^0.8.0 to ^0.9.0
    * @chamvi/http-kit bumped from ^0.8.0 to ^0.9.0
    * @chamvi/store bumped from ^0.8.0 to ^0.9.0
