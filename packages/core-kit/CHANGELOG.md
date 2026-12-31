# Changelog

## [0.16.0](https://github.com/chamvi/chamvi/compare/v0.15.0...v0.16.0) (2026-12-31)


### ⚠ BREAKING CHANGES

* change the models and limits of agents at runtime ([#477](https://github.com/chamvi/chamvi/issues/477))

### Features

* change the models and limits of agents at runtime ([#477](https://github.com/chamvi/chamvi/issues/477)) ([1a9d216](https://github.com/chamvi/chamvi/commit/1a9d216bc80a0675ee7f0bfe606b10ceaef443a0)), refs [#200](https://github.com/chamvi/chamvi/issues/200)
* **core:** survive stalled, invalid and overflowing model calls ([#462](https://github.com/chamvi/chamvi/issues/462)) ([d64884f](https://github.com/chamvi/chamvi/commit/d64884f27bd8edd90a275ab2709765537336d52f))
* **ui:** show and change the models and limits of agents in the dashboard ([#478](https://github.com/chamvi/chamvi/issues/478)) ([941b39f](https://github.com/chamvi/chamvi/commit/941b39fe2e2cccf2737955a79b545289eaa71ee6)), refs [#200](https://github.com/chamvi/chamvi/issues/200)


### Bug Fixes

* **core,github:** limit crash recovery and defuse proposal text ([#461](https://github.com/chamvi/chamvi/issues/461)) ([4ec5849](https://github.com/chamvi/chamvi/commit/4ec5849ca9a3beeedb47d545da455b2e333b121f))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @chamvi/access bumped from ^0.15.0 to ^0.16.0

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


### ⚠ BREAKING CHANGES

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438))
* give the engine the one connection configuration service ([#423](https://github.com/chamvi/chamvi/issues/423))
* **chat:** bind in-chat approval answers to the delivering account ([#422](https://github.com/chamvi/chamvi/issues/422))
* **core:** fence checkpoint writes and let tools record state before an approval ([#421](https://github.com/chamvi/chamvi/issues/421))
* reset unreadable connections and follow chat bots in the dashboard ([#406](https://github.com/chamvi/chamvi/issues/406))
* deepen agent permissions, run settlement and the run wire types ([#394](https://github.com/chamvi/chamvi/issues/394))

### Features

* apply stored connection changes to mail, calendar and GitHub without a restart ([#398](https://github.com/chamvi/chamvi/issues/398)) ([d19d88e](https://github.com/chamvi/chamvi/commit/d19d88e8603a84db0bc2bcb70035aac74a918b4d))
* **chat:** bind in-chat approval answers to the delivering account ([#422](https://github.com/chamvi/chamvi/issues/422)) ([5931459](https://github.com/chamvi/chamvi/commit/59314599955294fadb1dd90f3c35b922e3c175ad))
* compact long run histories and add prompt cache breakpoints ([#84](https://github.com/chamvi/chamvi/issues/84)) ([#396](https://github.com/chamvi/chamvi/issues/396)) ([ec8a0c9](https://github.com/chamvi/chamvi/commit/ec8a0c9832b5d36e5aa4bdca24513f5728cbc0d2))
* **core:** fence checkpoint writes and let tools record state before an approval ([#421](https://github.com/chamvi/chamvi/issues/421)) ([3f57d88](https://github.com/chamvi/chamvi/commit/3f57d88764b943b20ab9cb1264ff81920329ce22))
* **core:** support validup containers as state collections ([#448](https://github.com/chamvi/chamvi/issues/448)) ([f18ec85](https://github.com/chamvi/chamvi/commit/f18ec85ab18cd4c972a8939bc324df00108609a1))
* give the engine the one connection configuration service ([#423](https://github.com/chamvi/chamvi/issues/423)) ([7e8060c](https://github.com/chamvi/chamvi/commit/7e8060c1d61f1c5dce2afceb02741869c85639a8))
* **http:** document the request body limits with trapi 3 and TypeScript 7 ([#435](https://github.com/chamvi/chamvi/issues/435)) ([bbfb7ac](https://github.com/chamvi/chamvi/commit/bbfb7ac9aa615dd290a36e4871ee91f281c6c102))
* reset unreadable connections and follow chat bots in the dashboard ([#406](https://github.com/chamvi/chamvi/issues/406)) ([2dc9913](https://github.com/chamvi/chamvi/commit/2dc99136a5bc6b2cb5c3a22835a00653adbdee19))


### Bug Fixes

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438)) ([4b61d65](https://github.com/chamvi/chamvi/commit/4b61d65a873c7ea8f75411024e8d583f3ab40247))
* **deps:** bump the minorandpatch group across 1 directory with 24 updates ([#426](https://github.com/chamvi/chamvi/issues/426)) ([5792d83](https://github.com/chamvi/chamvi/commit/5792d8300bc3025dd5087ff811a347ac8a24cc5c))


### Code Refactoring

* deepen agent permissions, run settlement and the run wire types ([#394](https://github.com/chamvi/chamvi/issues/394)) ([fd63e89](https://github.com/chamvi/chamvi/commit/fd63e893ca8743ab50a3ffefc3bea5a5661e3826))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @chamvi/access bumped from ^0.14.1 to ^0.15.0

## [0.14.1](https://github.com/chamvi/chamvi/compare/v0.14.0...v0.14.1) (2026-12-16)


### Bug Fixes

* never resend a mail on an unreadable answer, adopt validup and authup features ([#376](https://github.com/chamvi/chamvi/issues/376)) ([7cba4f1](https://github.com/chamvi/chamvi/commit/7cba4f1f3d23b0b6c0c80fc143bc96d835c9ac8a))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @chamvi/access bumped from ^0.14.0 to ^0.14.1

## [0.14.0](https://github.com/chamvi/chamvi/compare/v0.13.0...v0.14.0) (2026-12-15)


### ⚠ BREAKING CHANGES

* **deps:** bump all dependencies, baileys 7.2.3 for GHSA-gr39-hf76-ppfv ([#367](https://github.com/chamvi/chamvi/issues/367))

### Bug Fixes

* **deps:** bump all dependencies, baileys 7.2.3 for GHSA-gr39-hf76-ppfv ([#367](https://github.com/chamvi/chamvi/issues/367)) ([8d693f0](https://github.com/chamvi/chamvi/commit/8d693f05b69e0fc2f169bce373c258fd0840a10e))
* **deps:** bump the minorandpatch group with 9 updates ([#363](https://github.com/chamvi/chamvi/issues/363)) ([5579f0f](https://github.com/chamvi/chamvi/commit/5579f0f2678fb4786425345f1d63af1ec921a700))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @chamvi/access bumped from ^0.13.0 to ^0.14.0

## [0.13.0](https://github.com/chamvi/chamvi/compare/v0.12.0...v0.13.0) (2026-12-09)


### ⚠ BREAKING CHANGES

* **deps:** bump all dependencies and adopt their features ([#344](https://github.com/chamvi/chamvi/issues/344))
* **store-db:** uuid v7 primary keys for steps, conversation items and lock tokens ([#324](https://github.com/chamvi/chamvi/issues/324))
* **core:** move the domain rules to @chamvi/core-kit ([#322](https://github.com/chamvi/chamvi/issues/322))
* add @chamvi/core-kit ([#321](https://github.com/chamvi/chamvi/issues/321))

### Features

* add @chamvi/core-kit ([#321](https://github.com/chamvi/chamvi/issues/321)) ([f1df1cd](https://github.com/chamvi/chamvi/commit/f1df1cdac762082478aea30182cbbf9002e18da5))
* **core-kit:** validate request bodies with zod validators ([#323](https://github.com/chamvi/chamvi/issues/323)) ([cdc5246](https://github.com/chamvi/chamvi/commit/cdc52467f00eb5d1d0d058328d06b738b6a87579))
* **store-db:** uuid v7 primary keys for steps, conversation items and lock tokens ([#324](https://github.com/chamvi/chamvi/issues/324)) ([9c20832](https://github.com/chamvi/chamvi/commit/9c20832eb8fe24006f9e463d75006353daed4994))


### Bug Fixes

* **deps:** bump all dependencies and adopt their features ([#344](https://github.com/chamvi/chamvi/issues/344)) ([227532c](https://github.com/chamvi/chamvi/commit/227532cec38447fe7d04f278032f782f4119c57b))


### Code Refactoring

* **core:** move the domain rules to @chamvi/core-kit ([#322](https://github.com/chamvi/chamvi/issues/322)) ([0ceb9ca](https://github.com/chamvi/chamvi/commit/0ceb9ca3c42bb2faf5757a0580ad11f415e590dd))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @chamvi/access bumped from ^0.12.0 to ^0.13.0
