# Changelog

## [0.16.0](https://github.com/chamvi/chamvi/compare/v0.15.0...v0.16.0) (2026-12-31)


### ⚠ BREAKING CHANGES

* change the models and limits of agents at runtime ([#477](https://github.com/chamvi/chamvi/issues/477))

### Features

* add chamvi connections rewrap and fix the leftovers of the roadmap ([#476](https://github.com/chamvi/chamvi/issues/476)) ([49531ae](https://github.com/chamvi/chamvi/commit/49531ae038eb4666b43f2f70d50245f7ad010a99)), refs [#200](https://github.com/chamvi/chamvi/issues/200) [#470](https://github.com/chamvi/chamvi/issues/470) [#471](https://github.com/chamvi/chamvi/issues/471) [#472](https://github.com/chamvi/chamvi/issues/472) [#473](https://github.com/chamvi/chamvi/issues/473) [#474](https://github.com/chamvi/chamvi/issues/474)
* change the models and limits of agents at runtime ([#477](https://github.com/chamvi/chamvi/issues/477)) ([1a9d216](https://github.com/chamvi/chamvi/commit/1a9d216bc80a0675ee7f0bfe606b10ceaef443a0)), refs [#200](https://github.com/chamvi/chamvi/issues/200)
* **core:** survive stalled, invalid and overflowing model calls ([#462](https://github.com/chamvi/chamvi/issues/462)) ([d64884f](https://github.com/chamvi/chamvi/commit/d64884f27bd8edd90a275ab2709765537336d52f))
* **ui:** show and change the models and limits of agents in the dashboard ([#478](https://github.com/chamvi/chamvi/issues/478)) ([941b39f](https://github.com/chamvi/chamvi/commit/941b39fe2e2cccf2737955a79b545289eaa71ee6)), refs [#200](https://github.com/chamvi/chamvi/issues/200)


### Bug Fixes

* **core,github:** limit crash recovery and defuse proposal text ([#461](https://github.com/chamvi/chamvi/issues/461)) ([4ec5849](https://github.com/chamvi/chamvi/commit/4ec5849ca9a3beeedb47d545da455b2e333b121f))
* **core:** cover the check of a stored answer with the run's timeout ([#466](https://github.com/chamvi/chamvi/issues/466)) ([dec5b71](https://github.com/chamvi/chamvi/commit/dec5b7181ce17cd57c068c81a5009646f40e057d))
* **core:** settle a stored final answer instead of repeating its model call ([#464](https://github.com/chamvi/chamvi/issues/464)) ([905622f](https://github.com/chamvi/chamvi/commit/905622fb430f9be3ea05a963244080ffec8dd794))
* **store-db:** run the store migrations in the schema of the data source ([#468](https://github.com/chamvi/chamvi/issues/468)) ([275df34](https://github.com/chamvi/chamvi/commit/275df3425078ae664cc95e44c59012f66ca427fa))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @chamvi/access bumped from ^0.15.0 to ^0.16.0
    * @chamvi/core-kit bumped from ^0.15.0 to ^0.16.0
    * @chamvi/errors bumped from ^0.15.0 to ^0.16.0
    * @chamvi/store bumped from ^0.15.0 to ^0.16.0
  * devDependencies
    * @chamvi/store-memory bumped from ^0.15.0 to ^0.16.0

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


### ⚠ BREAKING CHANGES

* `@authup/*` peers need `1.0.0-beta.83`; `createSessionCookies()` of `@chamvi/ui-kit` takes no `cookiePath`, and `SessionCookieOptions` is removed.
* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438))
* **store-memory:** build the memory repositories on @repoly/memory ([#433](https://github.com/chamvi/chamvi/issues/433))
* repair the build and adopt authup 1.0.0-beta.82 and baileys 7.3.0 ([#430](https://github.com/chamvi/chamvi/issues/430))
* give the engine the one connection configuration service ([#423](https://github.com/chamvi/chamvi/issues/423))
* **chat:** bind in-chat approval answers to the delivering account ([#422](https://github.com/chamvi/chamvi/issues/422))
* **core:** fence checkpoint writes and let tools record state before an approval ([#421](https://github.com/chamvi/chamvi/issues/421))
* reset unreadable connections and follow chat bots in the dashboard ([#406](https://github.com/chamvi/chamvi/issues/406))
* deepen agent permissions, run settlement and the run wire types ([#394](https://github.com/chamvi/chamvi/issues/394))

### Features

* adopt authup 1.0.0-beta.83 ([#447](https://github.com/chamvi/chamvi/issues/447)) ([3897b0d](https://github.com/chamvi/chamvi/commit/3897b0da2f81e05825f31dee869dd405888bdfff))
* apply stored chat connection changes without a restart ([#399](https://github.com/chamvi/chamvi/issues/399)) ([bb70213](https://github.com/chamvi/chamvi/commit/bb702132c650f97ec7f8b070e26fb0f74f0fbbec))
* apply stored connection changes to mail, calendar and GitHub without a restart ([#398](https://github.com/chamvi/chamvi/issues/398)) ([d19d88e](https://github.com/chamvi/chamvi/commit/d19d88e8603a84db0bc2bcb70035aac74a918b4d))
* **chat-telegram-ui:** add the Telegram dashboard page ([#407](https://github.com/chamvi/chamvi/issues/407)) ([c760125](https://github.com/chamvi/chamvi/commit/c760125bfa07949d276addf4c3fda9c02dbf0b87))
* **chat:** bind in-chat approval answers to the delivering account ([#422](https://github.com/chamvi/chamvi/issues/422)) ([5931459](https://github.com/chamvi/chamvi/commit/59314599955294fadb1dd90f3c35b922e3c175ad))
* check the destinations of stored connections ([#239](https://github.com/chamvi/chamvi/issues/239)) ([#397](https://github.com/chamvi/chamvi/issues/397)) ([a6fd51e](https://github.com/chamvi/chamvi/commit/a6fd51e962c3e06621646471849dc804bf411a37))
* compact long run histories and add prompt cache breakpoints ([#84](https://github.com/chamvi/chamvi/issues/84)) ([#396](https://github.com/chamvi/chamvi/issues/396)) ([ec8a0c9](https://github.com/chamvi/chamvi/commit/ec8a0c9832b5d36e5aa4bdca24513f5728cbc0d2))
* **core:** fence checkpoint writes and let tools record state before an approval ([#421](https://github.com/chamvi/chamvi/issues/421)) ([3f57d88](https://github.com/chamvi/chamvi/commit/3f57d88764b943b20ab9cb1264ff81920329ce22))
* **core:** support validup containers as state collections ([#448](https://github.com/chamvi/chamvi/issues/448)) ([f18ec85](https://github.com/chamvi/chamvi/commit/f18ec85ab18cd4c972a8939bc324df00108609a1))
* give the engine the one connection configuration service ([#423](https://github.com/chamvi/chamvi/issues/423)) ([7e8060c](https://github.com/chamvi/chamvi/commit/7e8060c1d61f1c5dce2afceb02741869c85639a8))
* **http:** serve runs as MCP tasks and events ([#431](https://github.com/chamvi/chamvi/issues/431)) ([07b983e](https://github.com/chamvi/chamvi/commit/07b983ec74c000f9f23f7bab5762310368515697))
* reset unreadable connections and follow chat bots in the dashboard ([#406](https://github.com/chamvi/chamvi/issues/406)) ([2dc9913](https://github.com/chamvi/chamvi/commit/2dc99136a5bc6b2cb5c3a22835a00653adbdee19))


### Bug Fixes

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438)) ([4b61d65](https://github.com/chamvi/chamvi/commit/4b61d65a873c7ea8f75411024e8d583f3ab40247))
* **deps:** bump the minorandpatch group across 1 directory with 24 updates ([#426](https://github.com/chamvi/chamvi/issues/426)) ([5792d83](https://github.com/chamvi/chamvi/commit/5792d8300bc3025dd5087ff811a347ac8a24cc5c))
* repair the build and adopt authup 1.0.0-beta.82 and baileys 7.3.0 ([#430](https://github.com/chamvi/chamvi/issues/430)) ([97f39c3](https://github.com/chamvi/chamvi/commit/97f39c3306eb091523f608555d24101636eccbcc))


### Code Refactoring

* deepen agent permissions, run settlement and the run wire types ([#394](https://github.com/chamvi/chamvi/issues/394)) ([fd63e89](https://github.com/chamvi/chamvi/commit/fd63e893ca8743ab50a3ffefc3bea5a5661e3826))
* **store-memory:** build the memory repositories on @repoly/memory ([#433](https://github.com/chamvi/chamvi/issues/433)) ([e89e594](https://github.com/chamvi/chamvi/commit/e89e594d49ca07b81cf08fcb8cebcdb8ffe7f8e8))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @chamvi/access bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
    * @chamvi/store bumped from ^0.14.1 to ^0.15.0
  * devDependencies
    * @chamvi/store-memory bumped from ^0.14.1 to ^0.15.0

## [0.14.1](https://github.com/chamvi/chamvi/compare/v0.14.0...v0.14.1) (2026-12-16)


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @chamvi/access bumped from ^0.14.0 to ^0.14.1
    * @chamvi/core-kit bumped from ^0.14.0 to ^0.14.1
    * @chamvi/errors bumped from ^0.14.0 to ^0.14.1
    * @chamvi/store bumped from ^0.14.0 to ^0.14.1
  * devDependencies
    * @chamvi/store-memory bumped from ^0.14.0 to ^0.14.1

## [0.14.0](https://github.com/chamvi/chamvi/compare/v0.13.0...v0.14.0) (2026-12-15)


### ⚠ BREAKING CHANGES

* adopt upstream features in core, store-db and the dashboard ([#371](https://github.com/chamvi/chamvi/issues/371))
* adopt upstream features in http, http-kit and chat-whatsapp ([#370](https://github.com/chamvi/chamvi/issues/370))
* **deps:** bump all dependencies, baileys 7.2.3 for GHSA-gr39-hf76-ppfv ([#367](https://github.com/chamvi/chamvi/issues/367))

### Features

* adopt upstream features in core, store-db and the dashboard ([#371](https://github.com/chamvi/chamvi/issues/371)) ([1085b40](https://github.com/chamvi/chamvi/commit/1085b40259c7dacabf788fe30791fe6634174b17))
* adopt upstream features in http, http-kit and chat-whatsapp ([#370](https://github.com/chamvi/chamvi/issues/370)) ([b1379e8](https://github.com/chamvi/chamvi/commit/b1379e8f3057cb3ea7f1b31d23a9be134acee811))


### Bug Fixes

* **deps:** bump all dependencies, baileys 7.2.3 for GHSA-gr39-hf76-ppfv ([#367](https://github.com/chamvi/chamvi/issues/367)) ([8d693f0](https://github.com/chamvi/chamvi/commit/8d693f05b69e0fc2f169bce373c258fd0840a10e))
* **deps:** bump the minorandpatch group with 9 updates ([#363](https://github.com/chamvi/chamvi/issues/363)) ([5579f0f](https://github.com/chamvi/chamvi/commit/5579f0f2678fb4786425345f1d63af1ec921a700))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @chamvi/access bumped from ^0.13.0 to ^0.14.0
    * @chamvi/core-kit bumped from ^0.13.0 to ^0.14.0
    * @chamvi/errors bumped from ^0.13.0 to ^0.14.0
    * @chamvi/store bumped from ^0.13.0 to ^0.14.0
  * devDependencies
    * @chamvi/store-memory bumped from ^0.13.0 to ^0.14.0

## [0.13.0](https://github.com/chamvi/chamvi/compare/v0.12.0...v0.13.0) (2026-12-09)


### ⚠ BREAKING CHANGES

* **deps:** bump all dependencies and adopt their features ([#344](https://github.com/chamvi/chamvi/issues/344))
* **http-kit:** encode path segments and end every method with request options ([#327](https://github.com/chamvi/chamvi/issues/327))
* **core:** check run, state and connection permissions in core's services ([#326](https://github.com/chamvi/chamvi/issues/326))
* **store-db:** uuid v7 primary keys for steps, conversation items and lock tokens ([#324](https://github.com/chamvi/chamvi/issues/324))
* **core:** move the domain rules to @chamvi/core-kit ([#322](https://github.com/chamvi/chamvi/issues/322))
* add @chamvi/core-kit ([#321](https://github.com/chamvi/chamvi/issues/321))
* add @chamvi/errors ([#319](https://github.com/chamvi/chamvi/issues/319))

### Features

* add @chamvi/core-kit ([#321](https://github.com/chamvi/chamvi/issues/321)) ([f1df1cd](https://github.com/chamvi/chamvi/commit/f1df1cdac762082478aea30182cbbf9002e18da5))
* add @chamvi/errors ([#319](https://github.com/chamvi/chamvi/issues/319)) ([4eef92f](https://github.com/chamvi/chamvi/commit/4eef92f2501207a86e605431e19f55337dfcaac5))
* **core-kit:** validate request bodies with zod validators ([#323](https://github.com/chamvi/chamvi/issues/323)) ([cdc5246](https://github.com/chamvi/chamvi/commit/cdc52467f00eb5d1d0d058328d06b738b6a87579))
* **core:** add ActorContext, the system actor and AbstractEntityService ([#325](https://github.com/chamvi/chamvi/issues/325)) ([32383b8](https://github.com/chamvi/chamvi/commit/32383b858c9bc4d421160151cfa42c42c76dde97))
* **core:** check run, state and connection permissions in core's services ([#326](https://github.com/chamvi/chamvi/issues/326)) ([f70d918](https://github.com/chamvi/chamvi/commit/f70d91862643b789fa07cd99269166914b24376e))
* **http-kit:** encode path segments and end every method with request options ([#327](https://github.com/chamvi/chamvi/issues/327)) ([9e2dfec](https://github.com/chamvi/chamvi/commit/9e2dfeca1adf734ce19334de6627af84ad4c93e9))
* **store-db:** uuid v7 primary keys for steps, conversation items and lock tokens ([#324](https://github.com/chamvi/chamvi/issues/324)) ([9c20832](https://github.com/chamvi/chamvi/commit/9c20832eb8fe24006f9e463d75006353daed4994))


### Bug Fixes

* **deps:** bump all dependencies and adopt their features ([#344](https://github.com/chamvi/chamvi/issues/344)) ([227532c](https://github.com/chamvi/chamvi/commit/227532cec38447fe7d04f278032f782f4119c57b))


### Code Refactoring

* **core:** move the domain rules to @chamvi/core-kit ([#322](https://github.com/chamvi/chamvi/issues/322)) ([0ceb9ca](https://github.com/chamvi/chamvi/commit/0ceb9ca3c42bb2faf5757a0580ad11f415e590dd))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @chamvi/access bumped from ^0.12.0 to ^0.13.0
    * @chamvi/core-kit bumped from ^0.12.0 to ^0.13.0
    * @chamvi/errors bumped from ^0.12.0 to ^0.13.0
    * @chamvi/store bumped from ^0.12.0 to ^0.13.0
  * devDependencies
    * @chamvi/store-memory bumped from ^0.12.0 to ^0.13.0

## [0.12.0](https://github.com/chamvi/chamvi/compare/v0.11.0...v0.12.0) (2026-11-25)


### ⚠ BREAKING CHANGES

* name env variables after what they configure ([#310](https://github.com/chamvi/chamvi/issues/310))

### Features

* **chat:** transcribe voice messages ([#303](https://github.com/chamvi/chamvi/issues/303)) ([b929160](https://github.com/chamvi/chamvi/commit/b929160d2f5137e15076c13dda50ae6294896385))
* name env variables after what they configure ([#310](https://github.com/chamvi/chamvi/issues/310)) ([64628eb](https://github.com/chamvi/chamvi/commit/64628eb27c4543e8bad96c0318f769b3c6b67231))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @chamvi/access bumped from ^0.11.0 to ^0.12.0
    * @chamvi/store bumped from ^0.11.0 to ^0.12.0
  * devDependencies
    * @chamvi/store-memory bumped from ^0.11.0 to ^0.12.0

## [0.11.0](https://github.com/chamvi/chamvi/compare/v0.10.0...v0.11.0) (2026-11-25)


### ⚠ BREAKING CHANGES

* **deps:** bump authup, routup, rapiq, validup and adopt their features ([#287](https://github.com/chamvi/chamvi/issues/287))

### Features

* **chat:** answer approvals from chat replies ([#290](https://github.com/chamvi/chamvi/issues/290)) ([1b583b3](https://github.com/chamvi/chamvi/commit/1b583b3b6da4f769bf1fc69c9d8e865f29a9494f))


### Bug Fixes

* **deps:** bump authup, routup, rapiq, validup and adopt their features ([#287](https://github.com/chamvi/chamvi/issues/287)) ([98cac0e](https://github.com/chamvi/chamvi/commit/98cac0ec18811859ced7f07dee8307b22bc3891a))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @chamvi/access bumped from ^0.10.0 to ^0.11.0
    * @chamvi/store bumped from ^0.10.0 to ^0.11.0
  * devDependencies
    * @chamvi/store-memory bumped from ^0.10.0 to ^0.11.0

## [0.10.0](https://github.com/chamvi/chamvi/compare/v0.9.0...v0.10.0) (2026-11-20)


### ⚠ BREAKING CHANGES

* issue lock fencing tokens and harden knowledge passes ([#259](https://github.com/chamvi/chamvi/issues/259))
* identify connection rows by generation and refuse stale saves ([#243](https://github.com/chamvi/chamvi/issues/243))

### Features

* **core:** run remote agents as stand-in runs ([#250](https://github.com/chamvi/chamvi/issues/250)) ([4cfc60e](https://github.com/chamvi/chamvi/commit/4cfc60e7556afbc11622c5c907622a7564a33d4c))
* identify connection rows by generation and refuse stale saves ([#243](https://github.com/chamvi/chamvi/issues/243)) ([5f14b6c](https://github.com/chamvi/chamvi/commit/5f14b6c564227231fefe62eb154fbb2e69bffb22))
* issue lock fencing tokens and harden knowledge passes ([#259](https://github.com/chamvi/chamvi/issues/259)) ([52384cd](https://github.com/chamvi/chamvi/commit/52384cdb36e3029935e2b773dd0858993adf5056))


### Bug Fixes

* close engine, workspace manager, where-split and release scan edge cases ([#275](https://github.com/chamvi/chamvi/issues/275)) ([96f0b67](https://github.com/chamvi/chamvi/commit/96f0b67ab682f3a307c35fa6f55971fac926de81))
* **core:** cancel lost remote starts, validate peer views and fail refused polls ([#277](https://github.com/chamvi/chamvi/issues/277)) ([ee33360](https://github.com/chamvi/chamvi/commit/ee333605660b92d4c72befc9a223a2c91a21f67f))
* **deps:** bump the minorandpatch group across 1 directory with 34 updates ([#258](https://github.com/chamvi/chamvi/issues/258)) ([50866c4](https://github.com/chamvi/chamvi/commit/50866c4e5bab2152f8e6cf7c84ba80ca17833689))
* remote agent follow-ups and findOneBy bind limit splitting ([#276](https://github.com/chamvi/chamvi/issues/276)) ([dbdc213](https://github.com/chamvi/chamvi/commit/dbdc2138479ae1e04240f01d8f611515c7dec221))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @chamvi/access bumped from ^0.9.0 to ^0.10.0
    * @chamvi/store bumped from ^0.9.0 to ^0.10.0
  * devDependencies
    * @chamvi/store-memory bumped from ^0.9.0 to ^0.10.0

## [0.9.0](https://github.com/chamvi/chamvi/compare/v0.8.0...v0.9.0) (2026-11-18)


### ⚠ BREAKING CHANGES

* **core,http,app,knowledge,channel-cron,ui:** run background jobs as hubwire components and list their status ([#236](https://github.com/chamvi/chamvi/issues/236))
* IClock.now() returns epoch milliseconds (a number), not a Date. IClock.setTimeout(fn, ms) takes no options and returns ClockTimer { clear(), unref?() }; ClockTimerOptions is removed. Timers of systemClock hold the process unless unref() is called (chamvi's own timers unref). ControllableClock.now() returns milliseconds.
* IStore, createMemoryStore(), createDatabaseStore(), engine.store and describeRepositoryContract() are removed. An engine takes services, a custom store implements the ports of @chamvi/store, and a start with CHAMVI_MIGRATE=false refuses an unmigrated store.
* **access,core,http,app,ui-kit:** carry authup authorization snapshots and bound authup calls ([#214](https://github.com/chamvi/chamvi/issues/214))
* **access,core,http:** name a holder's binding list bindings ([#212](https://github.com/chamvi/chamvi/issues/212))
* **access,knowledge,http:** the knowledge permission names.
* **core,http:** permission names and the shape of `permissions` on principals, invokers, static tokens and the `oidc()` mapper.

### Features

* **access,core,http,app,ui-kit:** carry authup authorization snapshots and bound authup calls ([#214](https://github.com/chamvi/chamvi/issues/214)) ([9bb9619](https://github.com/chamvi/chamvi/commit/9bb961913855b0dca5298f21affda2acf774a0af))
* **access,knowledge,http:** static knowledge permissions and review follow-ups ([#209](https://github.com/chamvi/chamvi/issues/209)) ([ae17b2e](https://github.com/chamvi/chamvi/commit/ae17b2ea9e1ce1e7eed8b0132ae0bfc78fd67370))
* **access:** add the permission check over authup bindings ([#202](https://github.com/chamvi/chamvi/issues/202)) ([9304038](https://github.com/chamvi/chamvi/commit/930403896b0db5e7bc3c34b9230dabdefca7c17c))
* **core,http,app,knowledge,channel-cron,ui:** run background jobs as hubwire components and list their status ([#236](https://github.com/chamvi/chamvi/issues/236)) ([ac9cc0b](https://github.com/chamvi/chamvi/commit/ac9cc0b80d1ef1e065694caa4b0379a7f8b3c4ea))
* **core,http:** check static permissions with authup policies ([#203](https://github.com/chamvi/chamvi/issues/203)) ([f66a41f](https://github.com/chamvi/chamvi/commit/f66a41f08f6050024209ab307b0805b204ff9d93))
* **core,store-db:** store connection settings and sealed secrets ([#192](https://github.com/chamvi/chamvi/issues/192)) ([21ab44f](https://github.com/chamvi/chamvi/commit/21ab44f3b2034fb42ac515eb2d930826d1ce10ba))
* **http,tool-mail,tool-calendar:** add the connection config API ([#185](https://github.com/chamvi/chamvi/issues/185)) ([96b1222](https://github.com/chamvi/chamvi/commit/96b1222171ada44ab5b35b42edd2f0d406789448))
* **http,ui-kit:** test saved connections and show configuration state ([#193](https://github.com/chamvi/chamvi/issues/193)) ([18cd2dc](https://github.com/chamvi/chamvi/commit/18cd2dc6b65bb6ce4c74fecff3c4fb6a4ba26387))
* services over repository ports, and a database layer for apps ([0eb684e](https://github.com/chamvi/chamvi/commit/0eb684e8469dc49f740114aa57e55af797479f1b))
* **tool-files:** process run artifacts in memory ([#172](https://github.com/chamvi/chamvi/issues/172)) ([1dc2b29](https://github.com/chamvi/chamvi/commit/1dc2b2926ad15281ac82eed7b7a8d14a179dc810))
* **tool-utils:** add utility tools for time, dates and arithmetic ([#182](https://github.com/chamvi/chamvi/issues/182)) ([e071f4b](https://github.com/chamvi/chamvi/commit/e071f4b1d4aef7f4fd6122be7246b74aa03f91b5))


### Bug Fixes

* close the 0.9.0 release review findings ([#240](https://github.com/chamvi/chamvi/issues/240)) ([ab400cd](https://github.com/chamvi/chamvi/commit/ab400cd55d185bd294f8c6ccc734a789b09b3397))
* **core,http:** bind a dispatched run to the agent revision its check saw ([#213](https://github.com/chamvi/chamvi/issues/213)) ([2479f77](https://github.com/chamvi/chamvi/commit/2479f77a854b469002b65b128502e6001579582d))
* harden connection create, tests and static serving ([#201](https://github.com/chamvi/chamvi/issues/201)) ([7f1518f](https://github.com/chamvi/chamvi/commit/7f1518fb9a1e4485960e404a25547fc23531c3c8))
* keep env secrets from stored accounts and close audit findings ([#198](https://github.com/chamvi/chamvi/issues/198)) ([f717a57](https://github.com/chamvi/chamvi/commit/f717a57725b2b532b1c3e4746b5a3fbd4c49e197))


### Code Refactoring

* **access,core,http:** name a holder's binding list bindings ([#212](https://github.com/chamvi/chamvi/issues/212)) ([6e9bc29](https://github.com/chamvi/chamvi/commit/6e9bc296025967123e2fc55738e770db47a09c88))
* align IClock with hubwire's clock shape ([9f112db](https://github.com/chamvi/chamvi/commit/9f112db437a6b5060d56226a76a756c620c7aabe))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @chamvi/access bumped from ^0.8.0 to ^0.9.0
    * @chamvi/store bumped from ^0.8.0 to ^0.9.0
  * devDependencies
    * @chamvi/store-memory bumped from ^0.8.0 to ^0.9.0

## [0.8.0](https://github.com/chamvi/chamvi/compare/v0.7.3...v0.8.0) (2026-11-08)


### ⚠ BREAKING CHANGES

* use uuid v7 ids and one primary key per table ([#174](https://github.com/chamvi/chamvi/issues/174))

### Features

* **chat-whatsapp,http,app:** store-backed WhatsApp sessions and connection routes ([#166](https://github.com/chamvi/chamvi/issues/166)) ([ba03375](https://github.com/chamvi/chamvi/commit/ba0337575e2ba53af5306795f3b78c16e1f84679))
* **core,store-db:** add an encrypted, lease-fenced connection store ([#165](https://github.com/chamvi/chamvi/issues/165)) ([6c7ea55](https://github.com/chamvi/chamvi/commit/6c7ea55963dda044e06aa32964f3e0f813180d88))
* **ui:** pair WhatsApp connections in the dashboard ([#167](https://github.com/chamvi/chamvi/issues/167)) ([7e5191a](https://github.com/chamvi/chamvi/commit/7e5191aa96522022557f25303c3f59fa24cecad9))
* use uuid v7 ids and one primary key per table ([#174](https://github.com/chamvi/chamvi/issues/174)) ([20392bc](https://github.com/chamvi/chamvi/commit/20392bcf9c068383a81577d46fcd08369d206f25))

## [0.7.3](https://github.com/chamvi/chamvi/compare/v0.7.2...v0.7.3) (2026-11-05)


### Features

* run cron subscriptions inside a chat conversation ([#163](https://github.com/chamvi/chamvi/issues/163)) ([ca8a9ed](https://github.com/chamvi/chamvi/commit/ca8a9ede297d26e85cd5a4c04ae85c94573fe019))

## [0.7.2](https://github.com/chamvi/chamvi/compare/v0.7.1...v0.7.2) (2026-11-05)


### Features

* private agents readable only with agent:&lt;name&gt;:read ([#157](https://github.com/chamvi/chamvi/issues/157)) ([b0500ae](https://github.com/chamvi/chamvi/commit/b0500ae86e37e2fd78c3f4f48107a401ebe4bbda))


### Bug Fixes

* **deps:** bump minor and patch dependencies ([ea05be6](https://github.com/chamvi/chamvi/commit/ea05be6b3069e818d9c57c036186213d3ccff266))

## [0.7.1](https://github.com/chamvi/chamvi/compare/v0.7.0...v0.7.1) (2026-11-04)


### Features

* **core:** let code name a dispatched run's outbound source ([#152](https://github.com/chamvi/chamvi/issues/152)) ([5cb4172](https://github.com/chamvi/chamvi/commit/5cb41727da7d97d1700878d559db28881a4e0255))


### Bug Fixes

* **core:** refuse writes from tool work left running after its execution ended ([#145](https://github.com/chamvi/chamvi/issues/145)) ([2d94254](https://github.com/chamvi/chamvi/commit/2d94254f51abc8adc0531a1dc81b8545b7263104))

## [0.7.0](https://github.com/chamvi/chamvi/compare/v0.6.1...v0.7.0) (2026-11-04)


### ⚠ BREAKING CHANGES

* replace defineAgent with defineModelAgent ([#140](https://github.com/chamvi/chamvi/issues/140))
* **core:** generated dispatch tools and simple agents ([#136](https://github.com/chamvi/chamvi/issues/136))

### Features

* **core:** generated dispatch tools and simple agents ([#136](https://github.com/chamvi/chamvi/issues/136)) ([711ea7a](https://github.com/chamvi/chamvi/commit/711ea7abbe3126817222793d1f3a38edca30b95a))


### Code Refactoring

* replace defineAgent with defineModelAgent ([#140](https://github.com/chamvi/chamvi/issues/140)) ([96a0aa1](https://github.com/chamvi/chamvi/commit/96a0aa188da9af5f78ff65c41df0f0314e57418f))

## [0.6.1](https://github.com/chamvi/chamvi/compare/v0.6.0...v0.6.1) (2026-11-03)


### Bug Fixes

* **core:** refuse a key-holding child only when its caller waits for it ([#132](https://github.com/chamvi/chamvi/issues/132)) ([f6608a8](https://github.com/chamvi/chamvi/commit/f6608a883a16f067a65e7f16c9c298f12b8ab656))

## [0.6.0](https://github.com/chamvi/chamvi/compare/v0.5.1...v0.6.0) (2026-11-03)


### ⚠ BREAKING CHANGES

* **core:** awaited dispatch, cross-agent and deeper hand-offs, dispatch roles ([#130](https://github.com/chamvi/chamvi/issues/130))
* **core:** attach artifacts to approvals (keyed artifacts) ([#126](https://github.com/chamvi/chamvi/issues/126))

### Features

* **core:** attach artifacts to approvals (keyed artifacts) ([#126](https://github.com/chamvi/chamvi/issues/126)) ([94cf46b](https://github.com/chamvi/chamvi/commit/94cf46ba53ed714a2f8773ac6a5a5bd059cd1e00))
* **core:** awaited dispatch, cross-agent and deeper hand-offs, dispatch roles ([#130](https://github.com/chamvi/chamvi/issues/130)) ([562106c](https://github.com/chamvi/chamvi/commit/562106c09ed861d9ad12360110001f27aac29684))


### Bug Fixes

* **deps:** bump the minorandpatch group across 1 directory with 17 updates ([#127](https://github.com/chamvi/chamvi/issues/127)) ([2829a3b](https://github.com/chamvi/chamvi/commit/2829a3b756ba21e267fcc7f50883bc4ac81cee44))

## [0.5.1](https://github.com/chamvi/chamvi/compare/v0.5.0...v0.5.1) (2026-11-02)


### Features

* **app:** load agents from npm packages by name ([#121](https://github.com/chamvi/chamvi/issues/121)) ([1a1262f](https://github.com/chamvi/chamvi/commit/1a1262f1a4dbd5f0b561653c52c0b91937ca83db))

## [0.5.0](https://github.com/chamvi/chamvi/compare/v0.4.0...v0.5.0) (2026-11-02)


### ⚠ BREAKING CHANGES

* require node 26 and run ci on one version ([#113](https://github.com/chamvi/chamvi/issues/113))

### Features

* **core,app:** resolve embedding models ([#107](https://github.com/chamvi/chamvi/issues/107)) ([d0e56b4](https://github.com/chamvi/chamvi/commit/d0e56b46c814037b55117e7163fa482dbb49519b))


### Build System

* require node 26 and run ci on one version ([#113](https://github.com/chamvi/chamvi/issues/113)) ([0bf352f](https://github.com/chamvi/chamvi/commit/0bf352f63e3f13433396e6ba12ae3b667f8746e4))

## [0.4.0](https://github.com/chamvi/chamvi/compare/v0.3.1...v0.4.0) (2026-11-01)


### ⚠ BREAKING CHANGES

* **store-db,core:** migrations from the pre-release window are replaced by `ConversationsRunTaint1792713600000`, so recreate or reconcile development databases. Writes for unknown runs reject with `RunNotFoundError`. Upgrading from 0.3 needs downtime, as described in the upgrade guide.
* harden trust gates, github, sandbox and coding before 0.4 ([#104](https://github.com/chamvi/chamvi/issues/104))
* Node.js 22 is no longer supported. All packages require Node.js >=24.3.0.
* add durable conversation memory and composable repositories ([#96](https://github.com/chamvi/chamvi/issues/96))

### Features

* add agent execution caps and channel HTTP limit policies ([#93](https://github.com/chamvi/chamvi/issues/93)) ([422a9e9](https://github.com/chamvi/chamvi/commit/422a9e9d80a48b0b7b057de51b078c598da7423c))
* add durable conversation memory and composable repositories ([#96](https://github.com/chamvi/chamvi/issues/96)) ([a183f1c](https://github.com/chamvi/chamvi/commit/a183f1c723b573603ee50533dd4ff25fc2efcc20))
* gate untrusted runs and add allowlisted file proposals ([#101](https://github.com/chamvi/chamvi/issues/101)) ([d49d07f](https://github.com/chamvi/chamvi/commit/d49d07f7b3555100857207abe778ce238b2cfe49))
* **github:** add persistent per-message comment slots ([#103](https://github.com/chamvi/chamvi/issues/103)) ([437191c](https://github.com/chamvi/chamvi/commit/437191c5e9af548c6a4bd0250f004b3209b2e48d))
* **skills:** add verified agent skills and startup installation ([#94](https://github.com/chamvi/chamvi/issues/94)) ([2c44e21](https://github.com/chamvi/chamvi/commit/2c44e21b57a9263e40ecc10d514079f90aa4ec1f))


### Bug Fixes

* harden trust gates, github, sandbox and coding before 0.4 ([#104](https://github.com/chamvi/chamvi/issues/104)) ([1fccd8a](https://github.com/chamvi/chamvi/commit/1fccd8afcc4b122e875c47b0bcf45d65d4b9cd9a))
* **store-db,core:** bundle the 0.4 migrations and finish the release audit ([#105](https://github.com/chamvi/chamvi/issues/105)) ([d8c671a](https://github.com/chamvi/chamvi/commit/d8c671a0afc81d85b0bcf627206b0cf74f5cb580))


### Build System

* upgrade eslint config to 3.2.0 and require Node 24 ([00fa9b4](https://github.com/chamvi/chamvi/commit/00fa9b463c9e78ec783d3352c8ba8d16b7191758))

## [0.3.1](https://github.com/chamvi/chamvi/compare/v0.3.0...v0.3.1) (2026-10-27)


### Features

* **core:** approvals with options ([#65](https://github.com/chamvi/chamvi/issues/65)) ([994da69](https://github.com/chamvi/chamvi/commit/994da698399a0b3c08e7aa9d3d4a55f82ff23169))
* **core:** start runs of the same agent from a tool ([#64](https://github.com/chamvi/chamvi/issues/64)) ([083c385](https://github.com/chamvi/chamvi/commit/083c3852f1a0c494193e9e6ae36ca5739d1b275c))

## [0.3.0](https://github.com/chamvi/chamvi/compare/v0.2.1...v0.3.0) (2026-10-26)


### ⚠ BREAKING CHANGES

* **app:** replace doctor with start --check and make agent reloads visible ([#61](https://github.com/chamvi/chamvi/issues/61))
* **app:** resolve models through declared providers and add chamvi doctor ([#58](https://github.com/chamvi/chamvi/issues/58))
* **coding:** stateful shell, background jobs, full output, ripgrep search, glob and multi_edit ([#49](https://github.com/chamvi/chamvi/issues/49))

### Features

* **app:** replace doctor with start --check and make agent reloads visible ([#61](https://github.com/chamvi/chamvi/issues/61)) ([6c971ec](https://github.com/chamvi/chamvi/commit/6c971ec381b01895dc32f34902c1be52d4090f33))
* **app:** resolve models through declared providers and add chamvi doctor ([#58](https://github.com/chamvi/chamvi/issues/58)) ([04309b9](https://github.com/chamvi/chamvi/commit/04309b93b217c270639d0951eb1d5f00009d4ce0))
* **coding:** stateful shell, background jobs, full output, ripgrep search, glob and multi_edit ([#49](https://github.com/chamvi/chamvi/issues/49)) ([eef86ba](https://github.com/chamvi/chamvi/commit/eef86bafc35ee49651a5053cf64eb0ca70583853))
* **core:** add an engine model resolver and an optional agent model ([#57](https://github.com/chamvi/chamvi/issues/57)) ([d279e52](https://github.com/chamvi/chamvi/commit/d279e52834bc2f6b83edfac2d51b7cc84ea8bb29))

## [0.2.1](https://github.com/chamvi/chamvi/compare/v0.2.0...v0.2.1) (2026-10-25)

## [0.2.0](https://github.com/chamvi/chamvi/compare/core-v0.1.0...core-v0.2.0) (2026-10-25)


### ⚠ BREAKING CHANGES

* provider/model strings, entry-less apps and approvals without resume tokens ([#38](https://github.com/chamvi/chamvi/issues/38))
* replace triggers and notifiers with channels ([#36](https://github.com/chamvi/chamvi/issues/36))
* add agent folders and a live agent registry ([#34](https://github.com/chamvi/chamvi/issues/34))
* rename chamberu to chamvi ([#22](https://github.com/chamvi/chamvi/issues/22))
* rename RunEngine to Engine and read store, agents and clock from it ([#17](https://github.com/chamvi/chamvi/issues/17))
* **core:** `effectKey(input, ctx)` and `alreadyApplied(key, input, ctx)` receive the `ToolContext { run, state, artifacts }` instead of the `RunContext`: `ctx.runId` becomes `ctx.run.runId` (likewise `agent`, `trigger`, `signal`). `wrapToolsForRun(tools, ctx, store, allow?)` takes a `ToolContext`, and `createStateTools(schema)` drops its `state` parameter (the tools read `context.state`). `defineEffectTool` and `defineTool` require `execute`.
* **core:** stream model output, run attachments and structured output ([#11](https://github.com/chamvi/chamvi/issues/11))
* **http:** add http control api, webhooks, sse and mcp ([#10](https://github.com/chamvi/chamvi/issues/10))
* **core:** the @chamberu/core/testing entry is removed; ControllableClock and describeStoreContract move to @chamberu/test-kit. Store, Clock, Notifier and AgentState (and the Store parts) are renamed to IStore, IClock, INotifier and IAgentState. ValidationError carries the validup issues in `issues` instead of `validationIssues`.

### Features

* add @chamvi/app and @chamvi/cli ([#29](https://github.com/chamvi/chamvi/issues/29)) ([b6f618f](https://github.com/chamvi/chamvi/commit/b6f618f1fbefe76d7afa075d2e644bf1745c7c98))
* add agent folders and a live agent registry ([#34](https://github.com/chamvi/chamvi/issues/34)) ([fe96152](https://github.com/chamvi/chamvi/commit/fe9615226c3ca2af96457d9fa9ffa03dc46c20b2))
* add sandboxes, workspaces and coding tools ([#20](https://github.com/chamvi/chamvi/issues/20)) ([beb468e](https://github.com/chamvi/chamvi/commit/beb468e24ecbf968384445fa70e3f9d8dd26f3cf))
* add the github app connector ([#16](https://github.com/chamvi/chamvi/issues/16)) ([4de91e4](https://github.com/chamvi/chamvi/commit/4de91e45dd3ebb1cbedd576aec09e58b418c1115))
* add the openclaw and github notifiers ([#24](https://github.com/chamvi/chamvi/issues/24)) ([e6cbcb3](https://github.com/chamvi/chamvi/commit/e6cbcb36fd884b90337e3eba536b3691be0d6136))
* add the web ui ([#25](https://github.com/chamvi/chamvi/issues/25)) ([27d7642](https://github.com/chamvi/chamvi/commit/27d7642abb3faeefddde3153bc4a72f15c6afac6))
* **core:** add agent and trigger definitions ([bb824d4](https://github.com/chamvi/chamvi/commit/bb824d463c5987ba0d934f4af105733762ec2874))
* **core:** add agent state and state tools ([f49c6d5](https://github.com/chamvi/chamvi/commit/f49c6d5edda931c4c2d97f6dfd269705e9df9358))
* **core:** add approval pauses with signed resume tokens ([10db0bd](https://github.com/chamvi/chamvi/commit/10db0bdc9978424924738f9512d17b3c8f7c674c))
* **core:** add effect tools with reconciliation ([4a21332](https://github.com/chamvi/chamvi/commit/4a21332d31285ff4516ad094ae41687ae18fccf7))
* **core:** add recovery and graceful drain ([3ca1f99](https://github.com/chamvi/chamvi/commit/3ca1f99eeca9cdc8c9dfb85e7e95fdc79e9342d5))
* **core:** add run dispatch with idempotency and concurrency ([ca77998](https://github.com/chamvi/chamvi/commit/ca77998be128e11f72711779ec02097e1640988e))
* **core:** add store contract and memory store ([ad1e403](https://github.com/chamvi/chamvi/commit/ad1e403d33d9e1a6fc963a7d8ceafe22c210ba88))
* **core:** execute runs with step checkpoints and budgets ([46d62aa](https://github.com/chamvi/chamvi/commit/46d62aa52ec2d1fc1f06912ce472635f67e323d9))
* **core:** expose public api ([40c3292](https://github.com/chamvi/chamvi/commit/40c329232d5dbb4d747f85822558084fdf2eff8a))
* **core:** pass the run context to tool execute ([#13](https://github.com/chamvi/chamvi/issues/13)) ([cee3017](https://github.com/chamvi/chamvi/commit/cee30172c29852c7fed5b99810d522a4f10d1d1f))
* **core:** stream model output, run attachments and structured output ([#11](https://github.com/chamvi/chamvi/issues/11)) ([1b22d15](https://github.com/chamvi/chamvi/commit/1b22d156995de529ee0e5055eeb2f7c7836bce39))
* **http:** add http control api, webhooks, sse and mcp ([#10](https://github.com/chamvi/chamvi/issues/10)) ([a53cc31](https://github.com/chamvi/chamvi/commit/a53cc31958594718e60d7593f3e10b4a233f284e))
* provider/model strings, entry-less apps and approvals without resume tokens ([#38](https://github.com/chamvi/chamvi/issues/38)) ([9ce771e](https://github.com/chamvi/chamvi/commit/9ce771ed4255e667d5592e70239ef6f44f937afe))
* record the run invoker and restrict tools per invoker ([#12](https://github.com/chamvi/chamvi/issues/12)) ([a0326e7](https://github.com/chamvi/chamvi/commit/a0326e7111880882cff8a9772b99773f874cc1fb))
* rename chamberu to chamvi ([#22](https://github.com/chamvi/chamvi/issues/22)) ([8c049d9](https://github.com/chamvi/chamvi/commit/8c049d9861daa97640b2307f8481f06bab4cef9c))
* rename RunEngine to Engine and read store, agents and clock from it ([#17](https://github.com/chamvi/chamvi/issues/17)) ([bfdc437](https://github.com/chamvi/chamvi/commit/bfdc4370bc9655aa858518cc36fea2e759733232))
* replace triggers and notifiers with channels ([#36](https://github.com/chamvi/chamvi/issues/36)) ([78e8e7e](https://github.com/chamvi/chamvi/commit/78e8e7edc02e21da1dddec493887847eb4e61c7f))
* **scheduler:** add cron scheduler and runJob ([#9](https://github.com/chamvi/chamvi/issues/9)) ([ef235b4](https://github.com/chamvi/chamvi/commit/ef235b42403848efd6e9638055b82c1d3a0c7d55))


### Bug Fixes

* **core:** accept payload-typed triggers in agent definitions ([5944161](https://github.com/chamvi/chamvi/commit/5944161ab978cdaf7575eb842f2020ffb7c6ea7d))
* **core:** cancel runs executing on other replicas and runs caught mid-pause ([de01cd8](https://github.com/chamvi/chamvi/commit/de01cd80e19ce2c509f0ddb95d6cd6400775faf6))
* **core:** copy values in memory store and extend store contract ([9d10208](https://github.com/chamvi/chamvi/commit/9d102082a142c48f7d24a603c3c5870ab083bdcc))
* **core:** harden effect hashing, recording failures and key errors ([bc92a8c](https://github.com/chamvi/chamvi/commit/bc92a8c52dae10064a12d7006658df22425148f8))
* **core:** heal an idempotency key whose run was never created ([bb2e715](https://github.com/chamvi/chamvi/commit/bb2e715577f09ab33a5caa4567dfc648ab8132e0))
* **core:** keep interrupted runs blocking their concurrency key ([54b5e29](https://github.com/chamvi/chamvi/commit/54b5e299dfbd233a6aa35b59f9f016bde41ab1ed))
* **core:** keep resume tokens valid across crashes and honour approvals on the last step ([f76f199](https://github.com/chamvi/chamvi/commit/f76f19903c22a168aa033ca4e941948c9757c1d3))
* **core:** keep run transitions safe when lock release fails and poll restarts ([f6309b7](https://github.com/chamvi/chamvi/commit/f6309b74f00894700838e2070249b28a7da2716e))
* **core:** make keyed dispatch atomic across replicas and harden the queue ([20bccdd](https://github.com/chamvi/chamvi/commit/20bccdd3733feced8f13dfe7e1068a52a07a0361))
* **core:** persist a completed step when a drain aborts during its writes ([095fe1d](https://github.com/chamvi/chamvi/commit/095fe1d5c0eaf7707e67b0076f7c1daeb437a3fc))
* **core:** reject duplicate agent names and an empty resume secret ([a8142b0](https://github.com/chamvi/chamvi/commit/a8142b0846284e63e3b1f1d5abf9bd38a54a2454))
* **core:** retry undelivered approval notifications on every poll ([02509cc](https://github.com/chamvi/chamvi/commit/02509cc411ea6b795ecbec861c52ba14ff591015))
* **core:** stop abandoned executions from writing and feed tool errors back to the model ([e6e56ab](https://github.com/chamvi/chamvi/commit/e6e56ab14bc8a4d0c8169af5f3ad4b6a69b2724e))
* **deps:** bump the minorandpatch group across 1 directory with 4 updates ([#37](https://github.com/chamvi/chamvi/issues/37)) ([655adfc](https://github.com/chamvi/chamvi/commit/655adfcb7807d233a218fc62458f52e92dda0853))


### Code Refactoring

* **core:** organize modules as folders and prefix contract interfaces ([e23e155](https://github.com/chamvi/chamvi/commit/e23e1556b284d34d59c49a542ea9f6f1170b1434))
