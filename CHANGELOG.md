# Changelog

## [0.16.0](https://github.com/chamvi/chamvi/compare/v0.15.0...v0.16.0) (2026-12-31)


### ⚠ BREAKING CHANGES

* change the models and limits of agents at runtime ([#477](https://github.com/chamvi/chamvi/issues/477))

### Features

* add chamvi connections rewrap and fix the leftovers of the roadmap ([#476](https://github.com/chamvi/chamvi/issues/476)) ([49531ae](https://github.com/chamvi/chamvi/commit/49531ae038eb4666b43f2f70d50245f7ad010a99)), refs [#200](https://github.com/chamvi/chamvi/issues/200) [#470](https://github.com/chamvi/chamvi/issues/470) [#471](https://github.com/chamvi/chamvi/issues/471) [#472](https://github.com/chamvi/chamvi/issues/472) [#473](https://github.com/chamvi/chamvi/issues/473) [#474](https://github.com/chamvi/chamvi/issues/474)
* change the models and limits of agents at runtime ([#477](https://github.com/chamvi/chamvi/issues/477)) ([1a9d216](https://github.com/chamvi/chamvi/commit/1a9d216bc80a0675ee7f0bfe606b10ceaef443a0)), refs [#200](https://github.com/chamvi/chamvi/issues/200)
* **core:** survive stalled, invalid and overflowing model calls ([#462](https://github.com/chamvi/chamvi/issues/462)) ([d64884f](https://github.com/chamvi/chamvi/commit/d64884f27bd8edd90a275ab2709765537336d52f))
* **ui:** replace the logo with the seal ([dc92c88](https://github.com/chamvi/chamvi/commit/dc92c881a262b4e6b336ad10dc2a77f5904b50d0))
* **ui:** show and change the models and limits of agents in the dashboard ([#478](https://github.com/chamvi/chamvi/issues/478)) ([941b39f](https://github.com/chamvi/chamvi/commit/941b39fe2e2cccf2737955a79b545289eaa71ee6)), refs [#200](https://github.com/chamvi/chamvi/issues/200)


### Bug Fixes

* **chat-whatsapp:** keep reconnecting after a longer outage ([#458](https://github.com/chamvi/chamvi/issues/458)) ([cc18fa0](https://github.com/chamvi/chamvi/commit/cc18fa01f1b8c7fc04e9ef7153069e3065d788dc))
* **chat:** keep retrying a failed session store and Discord login ([#460](https://github.com/chamvi/chamvi/issues/460)) ([8f88a6e](https://github.com/chamvi/chamvi/commit/8f88a6e6b173839a354637c0139524d3f0f61838))
* **core,github:** limit crash recovery and defuse proposal text ([#461](https://github.com/chamvi/chamvi/issues/461)) ([4ec5849](https://github.com/chamvi/chamvi/commit/4ec5849ca9a3beeedb47d545da455b2e333b121f))
* **core:** cover the check of a stored answer with the run's timeout ([#466](https://github.com/chamvi/chamvi/issues/466)) ([dec5b71](https://github.com/chamvi/chamvi/commit/dec5b7181ce17cd57c068c81a5009646f40e057d))
* **core:** settle a stored final answer instead of repeating its model call ([#464](https://github.com/chamvi/chamvi/issues/464)) ([905622f](https://github.com/chamvi/chamvi/commit/905622fb430f9be3ea05a963244080ffec8dd794))
* **deps:** update the vuecs packages ([#479](https://github.com/chamvi/chamvi/issues/479)) ([d42444b](https://github.com/chamvi/chamvi/commit/d42444be2a0d1c41ad7055d55ed2badaf194c8d2))
* limit file interpreter processes and report the time of every cron run ([#475](https://github.com/chamvi/chamvi/issues/475)) ([3593bde](https://github.com/chamvi/chamvi/commit/3593bde893de41f3dfb5bb6ce53d982636b7be7b))
* **store-db:** run the store migrations in the schema of the data source ([#468](https://github.com/chamvi/chamvi/issues/468)) ([275df34](https://github.com/chamvi/chamvi/commit/275df3425078ae664cc95e44c59012f66ca427fa))

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


### ⚠ BREAKING CHANGES

* `@authup/*` peers need `1.0.0-beta.83`; `createSessionCookies()` of `@chamvi/ui-kit` takes no `cookiePath`, and `SessionCookieOptions` is removed.
* adopt features of hubwire, orkos and nodemailer ([#442](https://github.com/chamvi/chamvi/issues/442))
* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438))
* **store-memory:** build the memory repositories on @repoly/memory ([#433](https://github.com/chamvi/chamvi/issues/433))
* repair the build and adopt authup 1.0.0-beta.82 and baileys 7.3.0 ([#430](https://github.com/chamvi/chamvi/issues/430))
* refuse cron "?" that fires daily, bump imapflow and typeorm-extension ([#425](https://github.com/chamvi/chamvi/issues/425))
* adopt playwright, imapflow, skills, rapiq and cron-parser features ([#424](https://github.com/chamvi/chamvi/issues/424))
* give the engine the one connection configuration service ([#423](https://github.com/chamvi/chamvi/issues/423))
* **chat:** bind in-chat approval answers to the delivering account ([#422](https://github.com/chamvi/chamvi/issues/422))
* **core:** fence checkpoint writes and let tools record state before an approval ([#421](https://github.com/chamvi/chamvi/issues/421))
* reset unreadable connections and follow chat bots in the dashboard ([#406](https://github.com/chamvi/chamvi/issues/406))
* deepen agent permissions, run settlement and the run wire types ([#394](https://github.com/chamvi/chamvi/issues/394))

### Features

* adopt authup 1.0.0-beta.83 ([#447](https://github.com/chamvi/chamvi/issues/447)) ([3897b0d](https://github.com/chamvi/chamvi/commit/3897b0da2f81e05825f31dee869dd405888bdfff))
* adopt playwright, imapflow, skills, rapiq and cron-parser features ([#424](https://github.com/chamvi/chamvi/issues/424)) ([6380e37](https://github.com/chamvi/chamvi/commit/6380e37fc5b96cfb077eba2d873e3d9cea613584))
* apply stored chat connection changes without a restart ([#399](https://github.com/chamvi/chamvi/issues/399)) ([bb70213](https://github.com/chamvi/chamvi/commit/bb702132c650f97ec7f8b070e26fb0f74f0fbbec))
* apply stored connection changes to mail, calendar and GitHub without a restart ([#398](https://github.com/chamvi/chamvi/issues/398)) ([d19d88e](https://github.com/chamvi/chamvi/commit/d19d88e8603a84db0bc2bcb70035aac74a918b4d))
* **app:** read the app config through a confinity schema ([#390](https://github.com/chamvi/chamvi/issues/390)) ([b42c9ef](https://github.com/chamvi/chamvi/commit/b42c9ef67f1ee2e9675809876d53d812c7f220aa))
* **chat-telegram-ui:** add the Telegram dashboard page ([#407](https://github.com/chamvi/chamvi/issues/407)) ([c760125](https://github.com/chamvi/chamvi/commit/c760125bfa07949d276addf4c3fda9c02dbf0b87))
* **chat-telegram:** add a Telegram bot as a chat channel ([#405](https://github.com/chamvi/chamvi/issues/405)) ([9121f18](https://github.com/chamvi/chamvi/commit/9121f184e2e1740926b1be92b8aae112a59df3f4))
* **chat:** bind in-chat approval answers to the delivering account ([#422](https://github.com/chamvi/chamvi/issues/422)) ([5931459](https://github.com/chamvi/chamvi/commit/59314599955294fadb1dd90f3c35b922e3c175ad))
* check the destinations of stored connections ([#239](https://github.com/chamvi/chamvi/issues/239)) ([#397](https://github.com/chamvi/chamvi/issues/397)) ([a6fd51e](https://github.com/chamvi/chamvi/commit/a6fd51e962c3e06621646471849dc804bf411a37))
* compact long run histories and add prompt cache breakpoints ([#84](https://github.com/chamvi/chamvi/issues/84)) ([#396](https://github.com/chamvi/chamvi/issues/396)) ([ec8a0c9](https://github.com/chamvi/chamvi/commit/ec8a0c9832b5d36e5aa4bdca24513f5728cbc0d2))
* **core:** fence checkpoint writes and let tools record state before an approval ([#421](https://github.com/chamvi/chamvi/issues/421)) ([3f57d88](https://github.com/chamvi/chamvi/commit/3f57d88764b943b20ab9cb1264ff81920329ce22))
* **core:** support validup containers as state collections ([#448](https://github.com/chamvi/chamvi/issues/448)) ([f18ec85](https://github.com/chamvi/chamvi/commit/f18ec85ab18cd4c972a8939bc324df00108609a1))
* give the engine the one connection configuration service ([#423](https://github.com/chamvi/chamvi/issues/423)) ([7e8060c](https://github.com/chamvi/chamvi/commit/7e8060c1d61f1c5dce2afceb02741869c85639a8))
* **http:** document the request body limits with trapi 3 and TypeScript 7 ([#435](https://github.com/chamvi/chamvi/issues/435)) ([bbfb7ac](https://github.com/chamvi/chamvi/commit/bbfb7ac9aa615dd290a36e4871ee91f281c6c102))
* **http:** serve runs as MCP tasks and events ([#431](https://github.com/chamvi/chamvi/issues/431)) ([07b983e](https://github.com/chamvi/chamvi/commit/07b983ec74c000f9f23f7bab5762310368515697))
* reset unreadable connections and follow chat bots in the dashboard ([#406](https://github.com/chamvi/chamvi/issues/406)) ([2dc9913](https://github.com/chamvi/chamvi/commit/2dc99136a5bc6b2cb5c3a22835a00653adbdee19))


### Bug Fixes

* adopt features of hubwire, orkos and nodemailer ([#442](https://github.com/chamvi/chamvi/issues/442)) ([8ce2387](https://github.com/chamvi/chamvi/commit/8ce2387561d9f41f907e192dc6423fa74f730d0f))
* **deps:** bump @routup/body to 4.4.2 and @routup/decorators to 5.7.1 ([#437](https://github.com/chamvi/chamvi/issues/437)) ([46b9190](https://github.com/chamvi/chamvi/commit/46b9190b336f103946198d0695675a5938db282b))
* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438)) ([4b61d65](https://github.com/chamvi/chamvi/commit/4b61d65a873c7ea8f75411024e8d583f3ab40247))
* **deps:** bump cron-parser from 5.11.0 to 5.12.0 in the minorandpatch group across 1 directory ([#432](https://github.com/chamvi/chamvi/issues/432)) ([c963d79](https://github.com/chamvi/chamvi/commit/c963d79fca7721bc0fec1dae83b8e56e86fdde5c))
* **deps:** bump the minorandpatch group across 1 directory with 24 updates ([#426](https://github.com/chamvi/chamvi/issues/426)) ([5792d83](https://github.com/chamvi/chamvi/commit/5792d8300bc3025dd5087ff811a347ac8a24cc5c))
* **deps:** bump the minorandpatch group with 2 updates ([#393](https://github.com/chamvi/chamvi/issues/393)) ([02d5a54](https://github.com/chamvi/chamvi/commit/02d5a5449f25b9aa65563c87f6c3486ac1ff016d))
* **deps:** bump the minorandpatch group with 3 updates ([#391](https://github.com/chamvi/chamvi/issues/391)) ([b37cc3e](https://github.com/chamvi/chamvi/commit/b37cc3e42bb902352ba4671898c3175fbd4ab539))
* **deps:** bump the minorandpatch group with 4 updates ([#385](https://github.com/chamvi/chamvi/issues/385)) ([0db6c92](https://github.com/chamvi/chamvi/commit/0db6c92ff586268fdc5882ad58a370638a546a87))
* ensure consistent version for release ([1f0935a](https://github.com/chamvi/chamvi/commit/1f0935a24fbb4f1534c86c1c1873d9cd0bcea3c3))
* refuse cron "?" that fires daily, bump imapflow and typeorm-extension ([#425](https://github.com/chamvi/chamvi/issues/425)) ([a2ace0d](https://github.com/chamvi/chamvi/commit/a2ace0d9dcab1017263ec1c6570c3c316300b798))
* repair the build and adopt authup 1.0.0-beta.82 and baileys 7.3.0 ([#430](https://github.com/chamvi/chamvi/issues/430)) ([97f39c3](https://github.com/chamvi/chamvi/commit/97f39c3306eb091523f608555d24101636eccbcc))
* **store-db:** abort transactions through typeorm-extension's runInTransaction ([#427](https://github.com/chamvi/chamvi/issues/427)) ([22b8b8d](https://github.com/chamvi/chamvi/commit/22b8b8d86025b8093e1be36fc38d9499c58069b7))
* **tool-files:** run each command in its own process ([#434](https://github.com/chamvi/chamvi/issues/434)) ([d5c5e60](https://github.com/chamvi/chamvi/commit/d5c5e6061f69cb887e9942b68efc8982d0fe393f))
* **tool-mail:** refuse unreadable recipients before the approval ([#446](https://github.com/chamvi/chamvi/issues/446)) ([69821ae](https://github.com/chamvi/chamvi/commit/69821aeb54dd466013071732aafbd5a95547cd67))


### Code Refactoring

* deepen agent permissions, run settlement and the run wire types ([#394](https://github.com/chamvi/chamvi/issues/394)) ([fd63e89](https://github.com/chamvi/chamvi/commit/fd63e893ca8743ab50a3ffefc3bea5a5661e3826))
* **store-memory:** build the memory repositories on @repoly/memory ([#433](https://github.com/chamvi/chamvi/issues/433)) ([e89e594](https://github.com/chamvi/chamvi/commit/e89e594d49ca07b81cf08fcb8cebcdb8ffe7f8e8))

## [0.14.1](https://github.com/chamvi/chamvi/compare/v0.14.0...v0.14.1) (2026-12-16)


### Bug Fixes

* never resend a mail on an unreadable answer, adopt validup and authup features ([#376](https://github.com/chamvi/chamvi/issues/376)) ([7cba4f1](https://github.com/chamvi/chamvi/commit/7cba4f1f3d23b0b6c0c80fc143bc96d835c9ac8a))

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
* ensure consistent version for release ([5531876](https://github.com/chamvi/chamvi/commit/55318769a821eccd9e503482b2c5cdcef27c6787))

## [0.13.0](https://github.com/chamvi/chamvi/compare/v0.12.0...v0.13.0) (2026-12-09)


### ⚠ BREAKING CHANGES

* **deps:** bump all dependencies and adopt their features ([#344](https://github.com/chamvi/chamvi/issues/344))
* **http:** adopt rapiq and routup features ([#339](https://github.com/chamvi/chamvi/issues/339))
* **ui-kit-theme:** prefix the structural classes with ch- ([#330](https://github.com/chamvi/chamvi/issues/330))
* add @chamvi/ui-kit-theme ([#329](https://github.com/chamvi/chamvi/issues/329))
* **http-kit:** encode path segments and end every method with request options ([#327](https://github.com/chamvi/chamvi/issues/327))
* **core:** check run, state and connection permissions in core's services ([#326](https://github.com/chamvi/chamvi/issues/326))
* **store-db:** uuid v7 primary keys for steps, conversation items and lock tokens ([#324](https://github.com/chamvi/chamvi/issues/324))
* **core:** move the domain rules to @chamvi/core-kit ([#322](https://github.com/chamvi/chamvi/issues/322))
* add @chamvi/core-kit ([#321](https://github.com/chamvi/chamvi/issues/321))
* add @chamvi/errors ([#319](https://github.com/chamvi/chamvi/issues/319))

### Features

* add @chamvi/core-kit ([#321](https://github.com/chamvi/chamvi/issues/321)) ([f1df1cd](https://github.com/chamvi/chamvi/commit/f1df1cdac762082478aea30182cbbf9002e18da5))
* add @chamvi/errors ([#319](https://github.com/chamvi/chamvi/issues/319)) ([4eef92f](https://github.com/chamvi/chamvi/commit/4eef92f2501207a86e605431e19f55337dfcaac5))
* add @chamvi/ui-kit-theme ([#329](https://github.com/chamvi/chamvi/issues/329)) ([e705c22](https://github.com/chamvi/chamvi/commit/e705c22f1e214f1be3d09afc10baad28295963fc))
* **core-kit:** validate request bodies with zod validators ([#323](https://github.com/chamvi/chamvi/issues/323)) ([cdc5246](https://github.com/chamvi/chamvi/commit/cdc52467f00eb5d1d0d058328d06b738b6a87579))
* **core:** add ActorContext, the system actor and AbstractEntityService ([#325](https://github.com/chamvi/chamvi/issues/325)) ([32383b8](https://github.com/chamvi/chamvi/commit/32383b858c9bc4d421160151cfa42c42c76dde97))
* **core:** check run, state and connection permissions in core's services ([#326](https://github.com/chamvi/chamvi/issues/326)) ([f70d918](https://github.com/chamvi/chamvi/commit/f70d91862643b789fa07cd99269166914b24376e))
* **http-kit:** encode path segments and end every method with request options ([#327](https://github.com/chamvi/chamvi/issues/327)) ([9e2dfec](https://github.com/chamvi/chamvi/commit/9e2dfeca1adf734ce19334de6627af84ad4c93e9))
* **http:** adopt rapiq and routup features ([#339](https://github.com/chamvi/chamvi/issues/339)) ([6bfdc98](https://github.com/chamvi/chamvi/commit/6bfdc98fb732d1aeec13933289894167aac63053))
* **i18n:** add @chamvi/i18n and read the kit strings through ilingo ([#332](https://github.com/chamvi/chamvi/issues/332)) ([d1250d4](https://github.com/chamvi/chamvi/commit/d1250d4624932ffb5b176113cea640f23c249fb3))
* **store-db:** uuid v7 primary keys for steps, conversation items and lock tokens ([#324](https://github.com/chamvi/chamvi/issues/324)) ([9c20832](https://github.com/chamvi/chamvi/commit/9c20832eb8fe24006f9e463d75006353daed4994))


### Bug Fixes

* adopt vuecs components and hapic's origin-bound bearer hook ([#345](https://github.com/chamvi/chamvi/issues/345)) ([f2b8ff2](https://github.com/chamvi/chamvi/commit/f2b8ff20802d9706b5751faaa1d7e61cd26659c2))
* **chat-whatsapp:** bump baileys to 7.2.0 and look up the WhatsApp Web version ([#343](https://github.com/chamvi/chamvi/issues/343)) ([e2f490e](https://github.com/chamvi/chamvi/commit/e2f490e51426dc7149abcbdedc452bf44077d2ab))
* **deps:** bump all dependencies and adopt their features ([#344](https://github.com/chamvi/chamvi/issues/344)) ([227532c](https://github.com/chamvi/chamvi/commit/227532cec38447fe7d04f278032f782f4119c57b))
* ensure consistent version for release ([c106f82](https://github.com/chamvi/chamvi/commit/c106f820f233d311e2ec983c0d40af045514b894))
* release @chamvi/i18n with the linked version ([c87b722](https://github.com/chamvi/chamvi/commit/c87b722257592205cbd3e6ba1d541cf7391be7e7))


### Code Refactoring

* **core:** move the domain rules to @chamvi/core-kit ([#322](https://github.com/chamvi/chamvi/issues/322)) ([0ceb9ca](https://github.com/chamvi/chamvi/commit/0ceb9ca3c42bb2faf5757a0580ad11f415e590dd))
* **ui-kit-theme:** prefix the structural classes with ch- ([#330](https://github.com/chamvi/chamvi/issues/330)) ([a34d3b7](https://github.com/chamvi/chamvi/commit/a34d3b7de6c492e25ddda8598f0e3745c8d36165))

## [0.12.0](https://github.com/chamvi/chamvi/compare/v0.11.0...v0.12.0) (2026-11-25)


### ⚠ BREAKING CHANGES

* name env variables after what they configure ([#310](https://github.com/chamvi/chamvi/issues/310))

### Features

* **chat:** transcribe voice messages ([#303](https://github.com/chamvi/chamvi/issues/303)) ([b929160](https://github.com/chamvi/chamvi/commit/b929160d2f5137e15076c13dda50ae6294896385))
* name env variables after what they configure ([#310](https://github.com/chamvi/chamvi/issues/310)) ([64628eb](https://github.com/chamvi/chamvi/commit/64628eb27c4543e8bad96c0318f769b3c6b67231))


### Bug Fixes

* ensure consistent version for release ([#311](https://github.com/chamvi/chamvi/issues/311)) ([f723e3a](https://github.com/chamvi/chamvi/commit/f723e3ac146a4895efa2f7cbf1f17cec4d51eee3))

## [0.11.0](https://github.com/chamvi/chamvi/compare/v0.10.0...v0.11.0) (2026-11-25)


### ⚠ BREAKING CHANGES

* own the chamvi permissions by the realm or the dashboard client ([#288](https://github.com/chamvi/chamvi/issues/288))
* **deps:** bump authup, routup, rapiq, validup and adopt their features ([#287](https://github.com/chamvi/chamvi/issues/287))

### Features

* adopt authup and vuecs features and filter runs by date ([#298](https://github.com/chamvi/chamvi/issues/298)) ([76c1b42](https://github.com/chamvi/chamvi/commit/76c1b42faf75fb1f9a7fb0be56ccf36bef848bda))
* **chat:** answer approvals from chat replies ([#290](https://github.com/chamvi/chamvi/issues/290)) ([1b583b3](https://github.com/chamvi/chamvi/commit/1b583b3b6da4f769bf1fc69c9d8e865f29a9494f))
* own the chamvi permissions by the realm or the dashboard client ([#288](https://github.com/chamvi/chamvi/issues/288)) ([813c5d3](https://github.com/chamvi/chamvi/commit/813c5d3946b49ff1437ef4dbc8a63b440d2b4e7c))
* **store:** add the limit use aggregate for tool rate limits ([#291](https://github.com/chamvi/chamvi/issues/291)) ([15ac793](https://github.com/chamvi/chamvi/commit/15ac7930918f4b1e3a9fcc8adf1c164b8755e237))


### Bug Fixes

* **deps:** bump authup, routup, rapiq, validup and adopt their features ([#287](https://github.com/chamvi/chamvi/issues/287)) ([98cac0e](https://github.com/chamvi/chamvi/commit/98cac0ec18811859ced7f07dee8307b22bc3891a))
* **deps:** bump the minorandpatch group across 1 directory with 4 updates ([#279](https://github.com/chamvi/chamvi/issues/279)) ([02cce84](https://github.com/chamvi/chamvi/commit/02cce84e56cedec3ffe38b5c19ea806c3e6065a1))
* **deps:** bump the minorandpatch group with 2 updates ([#283](https://github.com/chamvi/chamvi/issues/283)) ([30b851e](https://github.com/chamvi/chamvi/commit/30b851edd5a778066700d0319df12a4fb4ad3024))
* ensure consistent version for release ([#300](https://github.com/chamvi/chamvi/issues/300)) ([4538d02](https://github.com/chamvi/chamvi/commit/4538d0250bb5baa5f72b29b7a4e5caeef63e9bd5))

## [0.10.0](https://github.com/chamvi/chamvi/compare/v0.9.0...v0.10.0) (2026-11-20)


### ⚠ BREAKING CHANGES

* issue lock fencing tokens and harden knowledge passes ([#259](https://github.com/chamvi/chamvi/issues/259))
* **knowledge:** fence pass writes and move storage onto a knowledge service ([#247](https://github.com/chamvi/chamvi/issues/247))
* identify connection rows by generation and refuse stale saves ([#243](https://github.com/chamvi/chamvi/issues/243))

### Features

* **app:** export TypedToken, and create the knowledge repository token with it ([6e1c1fc](https://github.com/chamvi/chamvi/commit/6e1c1fc1f5518128e9df54a0e3ab6ed3f4d6f527))
* **core:** run remote agents as stand-in runs ([#250](https://github.com/chamvi/chamvi/issues/250)) ([4cfc60e](https://github.com/chamvi/chamvi/commit/4cfc60e7556afbc11622c5c907622a7564a33d4c))
* identify connection rows by generation and refuse stale saves ([#243](https://github.com/chamvi/chamvi/issues/243)) ([5f14b6c](https://github.com/chamvi/chamvi/commit/5f14b6c564227231fefe62eb154fbb2e69bffb22))
* issue lock fencing tokens and harden knowledge passes ([#259](https://github.com/chamvi/chamvi/issues/259)) ([52384cd](https://github.com/chamvi/chamvi/commit/52384cdb36e3029935e2b773dd0858993adf5056))
* **knowledge:** fence pass writes and move storage onto a knowledge service ([#247](https://github.com/chamvi/chamvi/issues/247)) ([e711cfa](https://github.com/chamvi/chamvi/commit/e711cfa0fc0c6948d5df4f6205f99d4e3a237cfb))
* **peer:** connect chamvi apps as peers ([#251](https://github.com/chamvi/chamvi/issues/251)) ([98d539b](https://github.com/chamvi/chamvi/commit/98d539b6d598ddb631406c3c7f441430a6a74abe))
* **store-db-vector:** add a pgvector knowledge store ([#248](https://github.com/chamvi/chamvi/issues/248)) ([1604a6e](https://github.com/chamvi/chamvi/commit/1604a6e8248cc5b252487a6a78205c9b43f26846))
* switch the brand to the Cobalt palette and Geist ([396a5ca](https://github.com/chamvi/chamvi/commit/396a5caa1dcc428d1eecd68a763077c23dc3d3bd))


### Bug Fixes

* **app:** read the schema-behind code without loading typeorm ([8dfe883](https://github.com/chamvi/chamvi/commit/8dfe8833a94a48b8f157e965ac59dc4224117573))
* close engine, workspace manager, where-split and release scan edge cases ([#275](https://github.com/chamvi/chamvi/issues/275)) ([96f0b67](https://github.com/chamvi/chamvi/commit/96f0b67ab682f3a307c35fa6f55971fac926de81))
* **core:** cancel lost remote starts, validate peer views and fail refused polls ([#277](https://github.com/chamvi/chamvi/issues/277)) ([ee33360](https://github.com/chamvi/chamvi/commit/ee333605660b92d4c72befc9a223a2c91a21f67f))
* **deps:** bump authup to 1.0.0-beta.76 ([#244](https://github.com/chamvi/chamvi/issues/244)) ([4a04438](https://github.com/chamvi/chamvi/commit/4a04438a9cda88bfbd37ae07ad5eedc3f566b25f))
* **deps:** bump the minorandpatch group across 1 directory with 34 updates ([#258](https://github.com/chamvi/chamvi/issues/258)) ([50866c4](https://github.com/chamvi/chamvi/commit/50866c4e5bab2152f8e6cf7c84ba80ca17833689))
* **deps:** bump typeorm-extension to ^4.6.0 and use its error and row-lock helpers ([7a6023b](https://github.com/chamvi/chamvi/commit/7a6023b2c2e1ec86060f29b58c2dffdd77d327d7))
* ensure consistent version for release ([ec80aa1](https://github.com/chamvi/chamvi/commit/ec80aa1f1f20007eedc780702f07a0fa4ec0b171))
* remote agent follow-ups and findOneBy bind limit splitting ([#276](https://github.com/chamvi/chamvi/issues/276)) ([dbdc213](https://github.com/chamvi/chamvi/commit/dbdc2138479ae1e04240f01d8f611515c7dec221))

## [0.9.0](https://github.com/chamvi/chamvi/compare/v0.8.0...v0.9.0) (2026-11-18)


### ⚠ BREAKING CHANGES

* **http-kit,ui-kit,ui:** move the API client into @chamvi/http-kit ([#237](https://github.com/chamvi/chamvi/issues/237))
* **core,http,app,knowledge,channel-cron,ui:** run background jobs as hubwire components and list their status ([#236](https://github.com/chamvi/chamvi/issues/236))
* IClock.now() returns epoch milliseconds (a number), not a Date. IClock.setTimeout(fn, ms) takes no options and returns ClockTimer { clear(), unref?() }; ClockTimerOptions is removed. Timers of systemClock hold the process unless unref() is called (chamvi's own timers unref). ControllableClock.now() returns milliseconds.
* IStore, createMemoryStore(), createDatabaseStore(), engine.store and describeRepositoryContract() are removed. An engine takes services, a custom store implements the ports of @chamvi/store, and a start with CHAMVI_MIGRATE=false refuses an unmigrated store.
* **cli:** load decorated TypeScript entries ([#225](https://github.com/chamvi/chamvi/issues/225))
* **http:** generate and serve an OpenAPI document ([#222](https://github.com/chamvi/chamvi/issues/222))
* **http:** serve the REST API from controllers over services ([#220](https://github.com/chamvi/chamvi/issues/220))
* **http,ui-kit,ui:** answer dashboard permission checks on the server ([#217](https://github.com/chamvi/chamvi/issues/217))
* **access,core,http,app,ui-kit:** carry authup authorization snapshots and bound authup calls ([#214](https://github.com/chamvi/chamvi/issues/214))
* **access,core,http:** name a holder's binding list bindings ([#212](https://github.com/chamvi/chamvi/issues/212))
* **access,knowledge,http:** the knowledge permission names.
* **ui:** gate the dashboard with permission bindings ([#205](https://github.com/chamvi/chamvi/issues/205))
* **app,ui-kit:** the token format in `CHAMVI_TOKENS` and `chamvi.json`.
* **core,http:** permission names and the shape of `permissions` on principals, invokers, static tokens and the `oidc()` mapper.
* **github-ui,chat-discord-ui,chat-whatsapp-ui:** an app using `whatsappModule()` must add `chatWhatsappUiModule()` to pair or re-pair.
* **github,chat-discord:** the GitHub module id is `chamvi:github:<name>`, so `GITHUB_MODULE_NAME` is no longer a module id, and missing GitHub env no longer throws at the factory.

### Features

* **access,core,http,app,ui-kit:** carry authup authorization snapshots and bound authup calls ([#214](https://github.com/chamvi/chamvi/issues/214)) ([9bb9619](https://github.com/chamvi/chamvi/commit/9bb961913855b0dca5298f21affda2acf774a0af))
* **access,knowledge,http:** static knowledge permissions and review follow-ups ([#209](https://github.com/chamvi/chamvi/issues/209)) ([ae17b2e](https://github.com/chamvi/chamvi/commit/ae17b2ea9e1ce1e7eed8b0132ae0bfc78fd67370))
* **access:** add the permission check over authup bindings ([#202](https://github.com/chamvi/chamvi/issues/202)) ([9304038](https://github.com/chamvi/chamvi/commit/930403896b0db5e7bc3c34b9230dabdefca7c17c))
* **app,ui-kit:** configure tokens as permission bindings ([#204](https://github.com/chamvi/chamvi/issues/204)) ([b715aa5](https://github.com/chamvi/chamvi/commit/b715aa55588097506ba062a4fb9d89999ced5400))
* **cli:** load decorated TypeScript entries ([#225](https://github.com/chamvi/chamvi/issues/225)) ([27556d7](https://github.com/chamvi/chamvi/commit/27556d7256d068480387b87e8de2dbaed29550a0))
* **core,http,app,knowledge,channel-cron,ui:** run background jobs as hubwire components and list their status ([#236](https://github.com/chamvi/chamvi/issues/236)) ([ac9cc0b](https://github.com/chamvi/chamvi/commit/ac9cc0b80d1ef1e065694caa4b0379a7f8b3c4ea))
* **core,http:** check static permissions with authup policies ([#203](https://github.com/chamvi/chamvi/issues/203)) ([f66a41f](https://github.com/chamvi/chamvi/commit/f66a41f08f6050024209ab307b0805b204ff9d93))
* **core,store-db:** store connection settings and sealed secrets ([#192](https://github.com/chamvi/chamvi/issues/192)) ([21ab44f](https://github.com/chamvi/chamvi/commit/21ab44f3b2034fb42ac515eb2d930826d1ce10ba))
* **github-ui,chat-discord-ui,chat-whatsapp-ui:** add provider pages ([#191](https://github.com/chamvi/chamvi/issues/191)) ([be7f7c0](https://github.com/chamvi/chamvi/commit/be7f7c0c2dda8efc2a6af1abd68f407c2316c202))
* **github,chat-discord:** configure GitHub and Discord from the store ([#186](https://github.com/chamvi/chamvi/issues/186)) ([0639e06](https://github.com/chamvi/chamvi/commit/0639e065eb7d8482b4607fda7f8ade3fa034a1cb))
* **http-kit,ui-kit,ui:** move the API client into @chamvi/http-kit ([#237](https://github.com/chamvi/chamvi/issues/237)) ([3b4054a](https://github.com/chamvi/chamvi/commit/3b4054a090144d6e4c43cbc5d06061735eeee275))
* **http,app:** let an app's modules contribute controllers ([#226](https://github.com/chamvi/chamvi/issues/226)) ([40c22ba](https://github.com/chamvi/chamvi/commit/40c22ba5f150ad0a3af05c55c65963f827d7bc63))
* **http,tool-mail,tool-calendar:** add the connection config API ([#185](https://github.com/chamvi/chamvi/issues/185)) ([96b1222](https://github.com/chamvi/chamvi/commit/96b1222171ada44ab5b35b42edd2f0d406789448))
* **http,ui-kit,ui:** answer dashboard permission checks on the server ([#217](https://github.com/chamvi/chamvi/issues/217)) ([708791a](https://github.com/chamvi/chamvi/commit/708791ac34ef3d51fd92f34dc7716fc9cbcebbc2))
* **http,ui-kit:** test saved connections and show configuration state ([#193](https://github.com/chamvi/chamvi/issues/193)) ([18cd2dc](https://github.com/chamvi/chamvi/commit/18cd2dc6b65bb6ce4c74fecff3c4fb6a4ba26387))
* **http:** generate and serve an OpenAPI document ([#222](https://github.com/chamvi/chamvi/issues/222)) ([0d0fc35](https://github.com/chamvi/chamvi/commit/0d0fc3515da029944b0f0584e6b4dcbfb4f4f896))
* **http:** read controller routes from @routup/decorators ([#229](https://github.com/chamvi/chamvi/issues/229)) ([91f361e](https://github.com/chamvi/chamvi/commit/91f361edc2e3f980fef37452e2e9661b6477e767))
* services over repository ports, and a database layer for apps ([0eb684e](https://github.com/chamvi/chamvi/commit/0eb684e8469dc49f740114aa57e55af797479f1b))
* **tool-files:** process run artifacts in memory ([#172](https://github.com/chamvi/chamvi/issues/172)) ([1dc2b29](https://github.com/chamvi/chamvi/commit/1dc2b2926ad15281ac82eed7b7a8d14a179dc810))
* **tool-mail-ui,tool-calendar-ui:** add the mail and calendar pages ([#190](https://github.com/chamvi/chamvi/issues/190)) ([5d43bb9](https://github.com/chamvi/chamvi/commit/5d43bb9442f3735c130489220391c1f3cd14dc5d))
* **tool-utils:** add utility tools for time, dates and arithmetic ([#182](https://github.com/chamvi/chamvi/issues/182)) ([e071f4b](https://github.com/chamvi/chamvi/commit/e071f4b1d4aef7f4fd6122be7246b74aa03f91b5))
* **ui,ui-kit:** add the package sidebar and provider page serving ([#189](https://github.com/chamvi/chamvi/issues/189)) ([cafc140](https://github.com/chamvi/chamvi/commit/cafc1408a48bc9376e3dc3fbaecb693ecae8e191))
* **ui:** gate the dashboard with permission bindings ([#205](https://github.com/chamvi/chamvi/issues/205)) ([3611193](https://github.com/chamvi/chamvi/commit/361119317a7e9eff10a05c3cad997c7163285654))


### Bug Fixes

* **chat-whatsapp:** keep libsignal's session logs out of the console ([#216](https://github.com/chamvi/chamvi/issues/216)) ([730e75c](https://github.com/chamvi/chamvi/commit/730e75c6762fce3929646ea8d34474eafadace58))
* close the 0.9.0 release review findings ([#240](https://github.com/chamvi/chamvi/issues/240)) ([ab400cd](https://github.com/chamvi/chamvi/commit/ab400cd55d185bd294f8c6ccc734a789b09b3397))
* **core,http:** bind a dispatched run to the agent revision its check saw ([#213](https://github.com/chamvi/chamvi/issues/213)) ([2479f77](https://github.com/chamvi/chamvi/commit/2479f77a854b469002b65b128502e6001579582d))
* **deps:** bump authup packages to 1.0.0-beta.74 ([1d7d6bd](https://github.com/chamvi/chamvi/commit/1d7d6bd7c00f759efb70513e42894d205ce3090e))
* **deps:** bump the minorandpatch group with 2 updates ([#194](https://github.com/chamvi/chamvi/issues/194)) ([b40ef2a](https://github.com/chamvi/chamvi/commit/b40ef2a018c01209b010805053cf9b730e3b43a7))
* harden connection create, tests and static serving ([#201](https://github.com/chamvi/chamvi/issues/201)) ([7f1518f](https://github.com/chamvi/chamvi/commit/7f1518fb9a1e4485960e404a25547fc23531c3c8))
* **http:** adopt routup decorators 5.1, body 4.1, swagger-ui 5, trapi 2.3 ([#224](https://github.com/chamvi/chamvi/issues/224)) ([556e569](https://github.com/chamvi/chamvi/commit/556e569207610bf2d9317ab830b3d2e5ab6f76bd))
* **http:** send the recommended policy of @routup/swagger-ui 5.1 ([3c179e8](https://github.com/chamvi/chamvi/commit/3c179e84551ba4c0b9c5dcae10c336c00744ede0))
* keep env secrets from stored accounts and close audit findings ([#198](https://github.com/chamvi/chamvi/issues/198)) ([f717a57](https://github.com/chamvi/chamvi/commit/f717a57725b2b532b1c3e4746b5a3fbd4c49e197))
* **store-memory:** match a list condition with a set lookup ([07c9149](https://github.com/chamvi/chamvi/commit/07c9149326bc222abf28dc4b14a1fe1fd0599908))
* **ui-kit:** fail a request the API does not answer in time ([#219](https://github.com/chamvi/chamvi/issues/219)) ([eb3ec8c](https://github.com/chamvi/chamvi/commit/eb3ec8c3500b8fcd44069c8b9ef745e559e5afc5))


### Code Refactoring

* **access,core,http:** name a holder's binding list bindings ([#212](https://github.com/chamvi/chamvi/issues/212)) ([6e9bc29](https://github.com/chamvi/chamvi/commit/6e9bc296025967123e2fc55738e770db47a09c88))
* align IClock with hubwire's clock shape ([9f112db](https://github.com/chamvi/chamvi/commit/9f112db437a6b5060d56226a76a756c620c7aabe))
* **http:** serve the REST API from controllers over services ([#220](https://github.com/chamvi/chamvi/issues/220)) ([1c86ed0](https://github.com/chamvi/chamvi/commit/1c86ed0d4727022977d5bcca0a6c48f0d4230196))

## [0.8.0](https://github.com/chamvi/chamvi/compare/v0.7.3...v0.8.0) (2026-11-08)


### ⚠ BREAKING CHANGES

* use uuid v7 ids and one primary key per table ([#174](https://github.com/chamvi/chamvi/issues/174))

### Features

* **chat-whatsapp,http,app:** store-backed WhatsApp sessions and connection routes ([#166](https://github.com/chamvi/chamvi/issues/166)) ([ba03375](https://github.com/chamvi/chamvi/commit/ba0337575e2ba53af5306795f3b78c16e1f84679))
* **core,store-db:** add an encrypted, lease-fenced connection store ([#165](https://github.com/chamvi/chamvi/issues/165)) ([6c7ea55](https://github.com/chamvi/chamvi/commit/6c7ea55963dda044e06aa32964f3e0f813180d88))
* **ui:** pair WhatsApp connections in the dashboard ([#167](https://github.com/chamvi/chamvi/issues/167)) ([7e5191a](https://github.com/chamvi/chamvi/commit/7e5191aa96522022557f25303c3f59fa24cecad9))
* use uuid v7 ids and one primary key per table ([#174](https://github.com/chamvi/chamvi/issues/174)) ([20392bc](https://github.com/chamvi/chamvi/commit/20392bcf9c068383a81577d46fcd08369d206f25))


### Bug Fixes

* distinguish uuid v7 run ids and document the 0.8 upgrade ([#176](https://github.com/chamvi/chamvi/issues/176)) ([bd15f1b](https://github.com/chamvi/chamvi/commit/bd15f1be483dcddcfe7bdada5993e8c0cf3f51ec))
* ensure consistent version for release ([#178](https://github.com/chamvi/chamvi/issues/178)) ([98faf1a](https://github.com/chamvi/chamvi/commit/98faf1ad1e7b388509c1e81b31fef9070e50f939))

## [0.7.3](https://github.com/chamvi/chamvi/compare/v0.7.2...v0.7.3) (2026-11-05)


### Features

* run cron subscriptions inside a chat conversation ([#163](https://github.com/chamvi/chamvi/issues/163)) ([ca8a9ed](https://github.com/chamvi/chamvi/commit/ca8a9ede297d26e85cd5a4c04ae85c94573fe019))

## [0.7.2](https://github.com/chamvi/chamvi/compare/v0.7.1...v0.7.2) (2026-11-05)


### Features

* private agents readable only with agent:&lt;name&gt;:read ([#157](https://github.com/chamvi/chamvi/issues/157)) ([b0500ae](https://github.com/chamvi/chamvi/commit/b0500ae86e37e2fd78c3f4f48107a401ebe4bbda))
* **sandbox:** suspend the workspaces of long-waiting runs ([#161](https://github.com/chamvi/chamvi/issues/161)) ([f0abd3e](https://github.com/chamvi/chamvi/commit/f0abd3e292562d07d316c89fb61b1602dc36afe3))
* **tool-calendar:** add read-only CalDAV calendar tools ([#159](https://github.com/chamvi/chamvi/issues/159)) ([a4f1ced](https://github.com/chamvi/chamvi/commit/a4f1ced2d54570dc04b06eadad289e1009fdbb13))
* **tool-mail:** add read-only IMAP mail tools ([#158](https://github.com/chamvi/chamvi/issues/158)) ([b545dd4](https://github.com/chamvi/chamvi/commit/b545dd4f83eaf8b60532d4b74e59bee1a855bb32))


### Bug Fixes

* **deps:** bump minor and patch dependencies ([ea05be6](https://github.com/chamvi/chamvi/commit/ea05be6b3069e818d9c57c036186213d3ccff266))
* **ui:** add the logo as favicon ([#153](https://github.com/chamvi/chamvi/issues/153)) ([ceb2de6](https://github.com/chamvi/chamvi/commit/ceb2de6a332307caba7f8e0046c5171c3a37a6e2))

## [0.7.1](https://github.com/chamvi/chamvi/compare/v0.7.0...v0.7.1) (2026-11-04)


### Features

* **core:** let code name a dispatched run's outbound source ([#152](https://github.com/chamvi/chamvi/issues/152)) ([5cb4172](https://github.com/chamvi/chamvi/commit/5cb41727da7d97d1700878d559db28881a4e0255))
* **github:** address check events of one pull request ([#151](https://github.com/chamvi/chamvi/issues/151)) ([be859e3](https://github.com/chamvi/chamvi/commit/be859e357989ab22f0e95c2260912daa947f3ea3))
* switch the brand to Glacier and the seal logo ([#149](https://github.com/chamvi/chamvi/issues/149)) ([6b79ede](https://github.com/chamvi/chamvi/commit/6b79ede3f5ab2b02b1dfee58ab4e6143e144b02c))


### Bug Fixes

* **core:** refuse writes from tool work left running after its execution ended ([#145](https://github.com/chamvi/chamvi/issues/145)) ([2d94254](https://github.com/chamvi/chamvi/commit/2d94254f51abc8adc0531a1dc81b8545b7263104))
* **deps:** bump the minorandpatch group across 1 directory with 3 updates ([#143](https://github.com/chamvi/chamvi/issues/143)) ([4da222f](https://github.com/chamvi/chamvi/commit/4da222f5a2acc4aa1ca400d18dc01f159596fdc0))
* **ui:** keep the authup session across a reload ([#150](https://github.com/chamvi/chamvi/issues/150)) ([0736e55](https://github.com/chamvi/chamvi/commit/0736e55c2b78268f818a8ad693eec6235fbb5be3))
* **ui:** pass the authup cookie path in the kit's normalized form ([5f96c67](https://github.com/chamvi/chamvi/commit/5f96c67dfb5d93042e872546905c3ef189d6c66b))

## [0.7.0](https://github.com/chamvi/chamvi/compare/v0.6.1...v0.7.0) (2026-11-04)


### ⚠ BREAKING CHANGES

* replace defineAgent with defineModelAgent ([#140](https://github.com/chamvi/chamvi/issues/140))
* **core:** generated dispatch tools and simple agents ([#136](https://github.com/chamvi/chamvi/issues/136))

### Features

* **chat-discord:** add the Discord chat channel ([#135](https://github.com/chamvi/chamvi/issues/135)) ([e2f8694](https://github.com/chamvi/chamvi/commit/e2f8694421a3641a9b7d1b4dc64d7df25bf9ab07))
* **core:** generated dispatch tools and simple agents ([#136](https://github.com/chamvi/chamvi/issues/136)) ([711ea7a](https://github.com/chamvi/chamvi/commit/711ea7abbe3126817222793d1f3a38edca30b95a))


### Bug Fixes

* ensure consistent version for release ([#141](https://github.com/chamvi/chamvi/issues/141)) ([a8ca715](https://github.com/chamvi/chamvi/commit/a8ca715dd19fed6a9ed83d9827a0a02791a22565))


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
* ensure consistent version for release ([4210928](https://github.com/chamvi/chamvi/commit/42109287c9fbc5863138bc9c29120ab356de0663))

## [0.5.1](https://github.com/chamvi/chamvi/compare/v0.5.0...v0.5.1) (2026-11-02)


### Features

* **app:** load agents from npm packages by name ([#121](https://github.com/chamvi/chamvi/issues/121)) ([1a1262f](https://github.com/chamvi/chamvi/commit/1a1262f1a4dbd5f0b561653c52c0b91937ca83db))
* **knowledge,http:** resync and managed collections ([#119](https://github.com/chamvi/chamvi/issues/119)) ([efd485b](https://github.com/chamvi/chamvi/commit/efd485bb401c39fd95f11852713d2f8cc11a8cdc))

## [0.5.0](https://github.com/chamvi/chamvi/compare/v0.4.0...v0.5.0) (2026-11-02)


### ⚠ BREAKING CHANGES

* require node 26 and run ci on one version ([#113](https://github.com/chamvi/chamvi/issues/113))

### Features

* **chat:** add Chat SDK channels and WhatsApp Web ([#109](https://github.com/chamvi/chamvi/issues/109)) ([a0b5507](https://github.com/chamvi/chamvi/commit/a0b5507f24a8401f657c4cb571a25504bbe81ef2))
* **core,app:** resolve embedding models ([#107](https://github.com/chamvi/chamvi/issues/107)) ([d0e56b4](https://github.com/chamvi/chamvi/commit/d0e56b46c814037b55117e7163fa482dbb49519b))
* **knowledge:** add @chamvi/knowledge ([#108](https://github.com/chamvi/chamvi/issues/108)) ([3415eb7](https://github.com/chamvi/chamvi/commit/3415eb7d2fcafbd127d999a16b596099b1da14cb))


### Build System

* require node 26 and run ci on one version ([#113](https://github.com/chamvi/chamvi/issues/113)) ([0bf352f](https://github.com/chamvi/chamvi/commit/0bf352f63e3f13433396e6ba12ae3b667f8746e4))

## [0.4.0](https://github.com/chamvi/chamvi/compare/v0.3.1...v0.4.0) (2026-11-01)


### ⚠ BREAKING CHANGES

* **store-db,core:** migrations from the pre-release window are replaced by `ConversationsRunTaint1792713600000`, so recreate or reconcile development databases. Writes for unknown runs reject with `RunNotFoundError`. Upgrading from 0.3 needs downtime, as described in the upgrade guide.
* harden trust gates, github, sandbox and coding before 0.4 ([#104](https://github.com/chamvi/chamvi/issues/104))
* Node.js 22 is no longer supported. All packages require Node.js >=24.3.0.
* add durable conversation memory and composable repositories ([#96](https://github.com/chamvi/chamvi/issues/96))
* **sandbox:** use bash-first workspace credentials ([#87](https://github.com/chamvi/chamvi/issues/87))

### Features

* add agent execution caps and channel HTTP limit policies ([#93](https://github.com/chamvi/chamvi/issues/93)) ([422a9e9](https://github.com/chamvi/chamvi/commit/422a9e9d80a48b0b7b057de51b078c598da7423c))
* add durable conversation memory and composable repositories ([#96](https://github.com/chamvi/chamvi/issues/96)) ([a183f1c](https://github.com/chamvi/chamvi/commit/a183f1c723b573603ee50533dd4ff25fc2efcc20))
* gate untrusted runs and add allowlisted file proposals ([#101](https://github.com/chamvi/chamvi/issues/101)) ([d49d07f](https://github.com/chamvi/chamvi/commit/d49d07f7b3555100857207abe778ce238b2cfe49))
* **github:** add persistent per-message comment slots ([#103](https://github.com/chamvi/chamvi/issues/103)) ([437191c](https://github.com/chamvi/chamvi/commit/437191c5e9af548c6a4bd0250f004b3209b2e48d))
* load scoped repository instructions ([#95](https://github.com/chamvi/chamvi/issues/95)) ([5d93bbb](https://github.com/chamvi/chamvi/commit/5d93bbba451f0af9af9809540cfacf8496fd4108))
* **skills:** add verified agent skills and startup installation ([#94](https://github.com/chamvi/chamvi/issues/94)) ([2c44e21](https://github.com/chamvi/chamvi/commit/2c44e21b57a9263e40ecc10d514079f90aa4ec1f))


### Bug Fixes

* **deps:** bump authup to 1.0.0-beta.72, vuecs, ilingo, vueuse 15, nx 24 and @types/node 26 ([0582ff2](https://github.com/chamvi/chamvi/commit/0582ff263dc48d7d339dbccf51d4fc7c68bb744f))
* harden trust gates, github, sandbox and coding before 0.4 ([#104](https://github.com/chamvi/chamvi/issues/104)) ([1fccd8a](https://github.com/chamvi/chamvi/commit/1fccd8afcc4b122e875c47b0bcf45d65d4b9cd9a))
* **release:** align linked workspace release candidates ([#89](https://github.com/chamvi/chamvi/issues/89)) ([68484af](https://github.com/chamvi/chamvi/commit/68484af53538ad465a16651b74e2c8ca0bb5b6ce)), closes [#74](https://github.com/chamvi/chamvi/issues/74) [#75](https://github.com/chamvi/chamvi/issues/75)
* **sandbox:** use bash-first workspace credentials ([#87](https://github.com/chamvi/chamvi/issues/87)) ([1731c74](https://github.com/chamvi/chamvi/commit/1731c74ebe8f876bb8c3749df8643e588a1111cc))
* **store-db,core:** bundle the 0.4 migrations and finish the release audit ([#105](https://github.com/chamvi/chamvi/issues/105)) ([d8c671a](https://github.com/chamvi/chamvi/commit/d8c671a0afc81d85b0bcf627206b0cf74f5cb580))


### Build System

* upgrade eslint config to 3.2.0 and require Node 24 ([00fa9b4](https://github.com/chamvi/chamvi/commit/00fa9b463c9e78ec783d3352c8ba8d16b7191758))

## [0.3.1](https://github.com/chamvi/chamvi/compare/v0.3.0...v0.3.1) (2026-10-27)


### Features

* **core:** approvals with options ([#65](https://github.com/chamvi/chamvi/issues/65)) ([994da69](https://github.com/chamvi/chamvi/commit/994da698399a0b3c08e7aa9d3d4a55f82ff23169))
* **core:** start runs of the same agent from a tool ([#64](https://github.com/chamvi/chamvi/issues/64)) ([083c385](https://github.com/chamvi/chamvi/commit/083c3852f1a0c494193e9e6ae36ca5739d1b275c))
* **github:** pull request tools and per-repository installations ([#66](https://github.com/chamvi/chamvi/issues/66)) ([1a87a3a](https://github.com/chamvi/chamvi/commit/1a87a3a68942aab59f7fe70d52b85b68756f6263))


### Bug Fixes

* **deps:** bump @modelcontextprotocol/server from 2.3.1 to 2.4.0 in the minorandpatch group ([#62](https://github.com/chamvi/chamvi/issues/62)) ([2c2d9db](https://github.com/chamvi/chamvi/commit/2c2d9db795fb23374280150151957ab691a76531))
* ensure consistent version for release ([#67](https://github.com/chamvi/chamvi/issues/67)) ([c08d0fb](https://github.com/chamvi/chamvi/commit/c08d0fbf89c5083f750ed5c966513aad79bbabe6))

## [0.3.0](https://github.com/chamvi/chamvi/compare/v0.2.1...v0.3.0) (2026-10-26)


### ⚠ BREAKING CHANGES

* **app:** replace doctor with start --check and make agent reloads visible ([#61](https://github.com/chamvi/chamvi/issues/61))
* **sandbox:** safe workspace defaults and credential redaction fixes ([#60](https://github.com/chamvi/chamvi/issues/60))
* **app:** resolve models through declared providers and add chamvi doctor ([#58](https://github.com/chamvi/chamvi/issues/58))
* **coding:** stateful shell, background jobs, full output, ripgrep search, glob and multi_edit ([#49](https://github.com/chamvi/chamvi/issues/49))
* **sandbox:** root workspaces, any image, a shared package cache and sandbox-dev ([#48](https://github.com/chamvi/chamvi/issues/48))
* **sandbox:** find workspaces again across approvals, restarts and replicas ([#47](https://github.com/chamvi/chamvi/issues/47))

### Features

* **app:** replace doctor with start --check and make agent reloads visible ([#61](https://github.com/chamvi/chamvi/issues/61)) ([6c971ec](https://github.com/chamvi/chamvi/commit/6c971ec381b01895dc32f34902c1be52d4090f33))
* **app:** resolve models through declared providers and add chamvi doctor ([#58](https://github.com/chamvi/chamvi/issues/58)) ([04309b9](https://github.com/chamvi/chamvi/commit/04309b93b217c270639d0951eb1d5f00009d4ce0))
* **coding:** stateful shell, background jobs, full output, ripgrep search, glob and multi_edit ([#49](https://github.com/chamvi/chamvi/issues/49)) ([eef86ba](https://github.com/chamvi/chamvi/commit/eef86bafc35ee49651a5053cf64eb0ca70583853))
* **core:** add an engine model resolver and an optional agent model ([#57](https://github.com/chamvi/chamvi/issues/57)) ([d279e52](https://github.com/chamvi/chamvi/commit/d279e52834bc2f6b83edfac2d51b7cc84ea8bb29))
* **sandbox:** find workspaces again across approvals, restarts and replicas ([#47](https://github.com/chamvi/chamvi/issues/47)) ([0f9bcb3](https://github.com/chamvi/chamvi/commit/0f9bcb3c0055be8730050365afb1693a1a3cc512))
* **sandbox:** full git checkouts, pluggable credentials and git tools with a push policy ([#50](https://github.com/chamvi/chamvi/issues/50)) ([9f457bb](https://github.com/chamvi/chamvi/commit/9f457bb7ca64be5e90ebafbe840e6698f156d6f1))
* **sandbox:** root workspaces, any image, a shared package cache and sandbox-dev ([#48](https://github.com/chamvi/chamvi/issues/48)) ([b7131c0](https://github.com/chamvi/chamvi/commit/b7131c0e58fe8c5e2e88bd34248f6208517d9159))
* **tool-web:** add a web_fetch tool and GitHub release tools ([#51](https://github.com/chamvi/chamvi/issues/51)) ([a1bfd62](https://github.com/chamvi/chamvi/commit/a1bfd629a66a36637ca3f195c87bff2b0fd5b9f4))


### Bug Fixes

* **sandbox:** safe workspace defaults and credential redaction fixes ([#60](https://github.com/chamvi/chamvi/issues/60)) ([ce751fc](https://github.com/chamvi/chamvi/commit/ce751fc3bafb639d3a8932f3f6e3ca57c2d60417))

## [0.2.1](https://github.com/chamvi/chamvi/compare/v0.2.0...v0.2.1) (2026-10-25)


### Bug Fixes

* **app:** mark the default provider as v4 so string models are not converted twice ([#41](https://github.com/chamvi/chamvi/issues/41)) ([5780984](https://github.com/chamvi/chamvi/commit/5780984f9ec66790af1bf2c5b3a7b4adff077039))
