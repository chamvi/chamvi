# Changelog

## [0.16.0](https://github.com/chamvi/chamvi/compare/v0.15.0...v0.16.0) (2026-12-31)


### ⚠ BREAKING CHANGES

* change the models and limits of agents at runtime ([#477](https://github.com/chamvi/chamvi/issues/477))

### Features

* change the models and limits of agents at runtime ([#477](https://github.com/chamvi/chamvi/issues/477)) ([1a9d216](https://github.com/chamvi/chamvi/commit/1a9d216bc80a0675ee7f0bfe606b10ceaef443a0)), refs [#200](https://github.com/chamvi/chamvi/issues/200)


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/core-kit bumped from ^0.15.0 to ^0.16.0
  * peerDependencies
    * @chamvi/core-kit bumped from ^0.15.0 to ^0.16.0

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


### ⚠ BREAKING CHANGES

* repair the build and adopt authup 1.0.0-beta.82 and baileys 7.3.0 ([#430](https://github.com/chamvi/chamvi/issues/430))
* give the engine the one connection configuration service ([#423](https://github.com/chamvi/chamvi/issues/423))
* reset unreadable connections and follow chat bots in the dashboard ([#406](https://github.com/chamvi/chamvi/issues/406))
* deepen agent permissions, run settlement and the run wire types ([#394](https://github.com/chamvi/chamvi/issues/394))

### Features

* apply stored chat connection changes without a restart ([#399](https://github.com/chamvi/chamvi/issues/399)) ([bb70213](https://github.com/chamvi/chamvi/commit/bb702132c650f97ec7f8b070e26fb0f74f0fbbec))
* give the engine the one connection configuration service ([#423](https://github.com/chamvi/chamvi/issues/423)) ([7e8060c](https://github.com/chamvi/chamvi/commit/7e8060c1d61f1c5dce2afceb02741869c85639a8))
* reset unreadable connections and follow chat bots in the dashboard ([#406](https://github.com/chamvi/chamvi/issues/406)) ([2dc9913](https://github.com/chamvi/chamvi/commit/2dc99136a5bc6b2cb5c3a22835a00653adbdee19))


### Bug Fixes

* repair the build and adopt authup 1.0.0-beta.82 and baileys 7.3.0 ([#430](https://github.com/chamvi/chamvi/issues/430)) ([97f39c3](https://github.com/chamvi/chamvi/commit/97f39c3306eb091523f608555d24101636eccbcc))


### Code Refactoring

* deepen agent permissions, run settlement and the run wire types ([#394](https://github.com/chamvi/chamvi/issues/394)) ([fd63e89](https://github.com/chamvi/chamvi/commit/fd63e893ca8743ab50a3ffefc3bea5a5661e3826))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/core-kit bumped from ^0.14.1 to ^0.15.0
  * peerDependencies
    * @chamvi/core-kit bumped from ^0.14.1 to ^0.15.0

## [0.14.1](https://github.com/chamvi/chamvi/compare/v0.14.0...v0.14.1) (2026-12-16)


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/core-kit bumped from ^0.14.0 to ^0.14.1
  * peerDependencies
    * @chamvi/core-kit bumped from ^0.14.0 to ^0.14.1

## [0.14.0](https://github.com/chamvi/chamvi/compare/v0.13.0...v0.14.0) (2026-12-15)


### ⚠ BREAKING CHANGES

* adopt upstream features in http, http-kit and chat-whatsapp ([#370](https://github.com/chamvi/chamvi/issues/370))
* **deps:** bump all dependencies, baileys 7.2.3 for GHSA-gr39-hf76-ppfv ([#367](https://github.com/chamvi/chamvi/issues/367))

### Features

* adopt upstream features in http, http-kit and chat-whatsapp ([#370](https://github.com/chamvi/chamvi/issues/370)) ([b1379e8](https://github.com/chamvi/chamvi/commit/b1379e8f3057cb3ea7f1b31d23a9be134acee811))


### Bug Fixes

* **deps:** bump all dependencies, baileys 7.2.3 for GHSA-gr39-hf76-ppfv ([#367](https://github.com/chamvi/chamvi/issues/367)) ([8d693f0](https://github.com/chamvi/chamvi/commit/8d693f05b69e0fc2f169bce373c258fd0840a10e))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/core-kit bumped from ^0.13.0 to ^0.14.0
  * peerDependencies
    * @chamvi/core-kit bumped from ^0.13.0 to ^0.14.0

## [0.13.0](https://github.com/chamvi/chamvi/compare/v0.12.0...v0.13.0) (2026-12-09)


### ⚠ BREAKING CHANGES

* **deps:** bump all dependencies and adopt their features ([#344](https://github.com/chamvi/chamvi/issues/344))
* **http-kit:** encode path segments and end every method with request options ([#327](https://github.com/chamvi/chamvi/issues/327))
* add @chamvi/core-kit ([#321](https://github.com/chamvi/chamvi/issues/321))
* add @chamvi/errors ([#319](https://github.com/chamvi/chamvi/issues/319))

### Features

* add @chamvi/core-kit ([#321](https://github.com/chamvi/chamvi/issues/321)) ([f1df1cd](https://github.com/chamvi/chamvi/commit/f1df1cdac762082478aea30182cbbf9002e18da5))
* add @chamvi/errors ([#319](https://github.com/chamvi/chamvi/issues/319)) ([4eef92f](https://github.com/chamvi/chamvi/commit/4eef92f2501207a86e605431e19f55337dfcaac5))
* **http-kit:** encode path segments and end every method with request options ([#327](https://github.com/chamvi/chamvi/issues/327)) ([9e2dfec](https://github.com/chamvi/chamvi/commit/9e2dfeca1adf734ce19334de6627af84ad4c93e9))


### Bug Fixes

* adopt vuecs components and hapic's origin-bound bearer hook ([#345](https://github.com/chamvi/chamvi/issues/345)) ([f2b8ff2](https://github.com/chamvi/chamvi/commit/f2b8ff20802d9706b5751faaa1d7e61cd26659c2))
* **deps:** bump all dependencies and adopt their features ([#344](https://github.com/chamvi/chamvi/issues/344)) ([227532c](https://github.com/chamvi/chamvi/commit/227532cec38447fe7d04f278032f782f4119c57b))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/core-kit bumped from ^0.12.0 to ^0.13.0
  * peerDependencies
    * @chamvi/core-kit bumped from ^0.12.0 to ^0.13.0

## [0.12.0](https://github.com/chamvi/chamvi/compare/v0.11.0...v0.12.0) (2026-11-25)


### Bug Fixes

* ensure consistent version for release ([#311](https://github.com/chamvi/chamvi/issues/311)) ([f723e3a](https://github.com/chamvi/chamvi/commit/f723e3ac146a4895efa2f7cbf1f17cec4d51eee3))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/core bumped from ^0.11.0 to ^0.12.0
    * @chamvi/http bumped from ^0.11.0 to ^0.12.0
    * @chamvi/store bumped from ^0.11.0 to ^0.12.0
  * peerDependencies
    * @chamvi/core bumped from ^0.11.0 to ^0.12.0
    * @chamvi/http bumped from ^0.11.0 to ^0.12.0
    * @chamvi/store bumped from ^0.11.0 to ^0.12.0

## [0.11.0](https://github.com/chamvi/chamvi/compare/v0.10.0...v0.11.0) (2026-11-25)


### ⚠ BREAKING CHANGES

* **deps:** bump authup, routup, rapiq, validup and adopt their features ([#287](https://github.com/chamvi/chamvi/issues/287))

### Features

* adopt authup and vuecs features and filter runs by date ([#298](https://github.com/chamvi/chamvi/issues/298)) ([76c1b42](https://github.com/chamvi/chamvi/commit/76c1b42faf75fb1f9a7fb0be56ccf36bef848bda))


### Bug Fixes

* **deps:** bump authup, routup, rapiq, validup and adopt their features ([#287](https://github.com/chamvi/chamvi/issues/287)) ([98cac0e](https://github.com/chamvi/chamvi/commit/98cac0ec18811859ced7f07dee8307b22bc3891a))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/core bumped from ^0.10.0 to ^0.11.0
    * @chamvi/http bumped from ^0.10.0 to ^0.11.0
    * @chamvi/store bumped from ^0.10.0 to ^0.11.0
  * peerDependencies
    * @chamvi/core bumped from ^0.10.0 to ^0.11.0
    * @chamvi/http bumped from ^0.10.0 to ^0.11.0
    * @chamvi/store bumped from ^0.10.0 to ^0.11.0

## [0.10.0](https://github.com/chamvi/chamvi/compare/v0.9.0...v0.10.0) (2026-11-20)


### Features

* **peer:** connect chamvi apps as peers ([#251](https://github.com/chamvi/chamvi/issues/251)) ([98d539b](https://github.com/chamvi/chamvi/commit/98d539b6d598ddb631406c3c7f441430a6a74abe))


### Bug Fixes

* **deps:** bump the minorandpatch group across 1 directory with 34 updates ([#258](https://github.com/chamvi/chamvi/issues/258)) ([50866c4](https://github.com/chamvi/chamvi/commit/50866c4e5bab2152f8e6cf7c84ba80ca17833689))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/core bumped from ^0.9.0 to ^0.10.0
    * @chamvi/http bumped from ^0.9.0 to ^0.10.0
    * @chamvi/store bumped from ^0.9.0 to ^0.10.0
  * peerDependencies
    * @chamvi/core bumped from ^0.9.0 to ^0.10.0
    * @chamvi/http bumped from ^0.9.0 to ^0.10.0
    * @chamvi/store bumped from ^0.9.0 to ^0.10.0

## [0.9.0](https://github.com/chamvi/chamvi/compare/v0.8.0...v0.9.0) (2026-11-18)


### ⚠ BREAKING CHANGES

* **http-kit,ui-kit,ui:** move the API client into @chamvi/http-kit ([#237](https://github.com/chamvi/chamvi/issues/237))

### Features

* **http-kit,ui-kit,ui:** move the API client into @chamvi/http-kit ([#237](https://github.com/chamvi/chamvi/issues/237)) ([3b4054a](https://github.com/chamvi/chamvi/commit/3b4054a090144d6e4c43cbc5d06061735eeee275))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/core bumped from ^0.8.0 to ^0.9.0
    * @chamvi/http bumped from ^0.8.0 to ^0.9.0
    * @chamvi/store bumped from ^0.8.0 to ^0.9.0
  * peerDependencies
    * @chamvi/core bumped from ^0.8.0 to ^0.9.0
    * @chamvi/http bumped from ^0.8.0 to ^0.9.0
    * @chamvi/store bumped from ^0.8.0 to ^0.9.0
