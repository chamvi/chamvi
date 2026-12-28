:robot: I have created a release *beep* *boop*
---


<details><summary>0.15.0</summary>

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


###   BREAKING CHANGES

* `@authup/*` peers need `1.0.0-beta.83`; `createSessionCookies()` of `@chamvi/ui-kit` takes no `cookiePath`, and `SessionCookieOptions` is removed.
* repair the build and adopt authup 1.0.0-beta.82 and baileys 7.3.0 ([#430](https://github.com/chamvi/chamvi/issues/430))

### Features

* adopt authup 1.0.0-beta.83 ([#447](https://github.com/chamvi/chamvi/issues/447)) ([3897b0d](https://github.com/chamvi/chamvi/commit/3897b0da2f81e05825f31dee869dd405888bdfff))


### Bug Fixes

* repair the build and adopt authup 1.0.0-beta.82 and baileys 7.3.0 ([#430](https://github.com/chamvi/chamvi/issues/430)) ([97f39c3](https://github.com/chamvi/chamvi/commit/97f39c3306eb091523f608555d24101636eccbcc))
</details>

<details><summary>0.15.0</summary>

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


###   BREAKING CHANGES

* `@authup/*` peers need `1.0.0-beta.83`; `createSessionCookies()` of `@chamvi/ui-kit` takes no `cookiePath`, and `SessionCookieOptions` is removed.
* adopt features of hubwire, orkos and nodemailer ([#442](https://github.com/chamvi/chamvi/issues/442))
* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438))
* repair the build and adopt authup 1.0.0-beta.82 and baileys 7.3.0 ([#430](https://github.com/chamvi/chamvi/issues/430))
* refuse cron "?" that fires daily, bump imapflow and typeorm-extension ([#425](https://github.com/chamvi/chamvi/issues/425))
* give the engine the one connection configuration service ([#423](https://github.com/chamvi/chamvi/issues/423))
* reset unreadable connections and follow chat bots in the dashboard ([#406](https://github.com/chamvi/chamvi/issues/406))

### Features

* adopt authup 1.0.0-beta.83 ([#447](https://github.com/chamvi/chamvi/issues/447)) ([3897b0d](https://github.com/chamvi/chamvi/commit/3897b0da2f81e05825f31dee869dd405888bdfff))
* apply stored connection changes to mail, calendar and GitHub without a restart ([#398](https://github.com/chamvi/chamvi/issues/398)) ([d19d88e](https://github.com/chamvi/chamvi/commit/d19d88e8603a84db0bc2bcb70035aac74a918b4d))
* **app:** read the app config through a confinity schema ([#390](https://github.com/chamvi/chamvi/issues/390)) ([b42c9ef](https://github.com/chamvi/chamvi/commit/b42c9ef67f1ee2e9675809876d53d812c7f220aa))
* **chat-telegram-ui:** add the Telegram dashboard page ([#407](https://github.com/chamvi/chamvi/issues/407)) ([c760125](https://github.com/chamvi/chamvi/commit/c760125bfa07949d276addf4c3fda9c02dbf0b87))
* check the destinations of stored connections ([#239](https://github.com/chamvi/chamvi/issues/239)) ([#397](https://github.com/chamvi/chamvi/issues/397)) ([a6fd51e](https://github.com/chamvi/chamvi/commit/a6fd51e962c3e06621646471849dc804bf411a37))
* compact long run histories and add prompt cache breakpoints ([#84](https://github.com/chamvi/chamvi/issues/84)) ([#396](https://github.com/chamvi/chamvi/issues/396)) ([ec8a0c9](https://github.com/chamvi/chamvi/commit/ec8a0c9832b5d36e5aa4bdca24513f5728cbc0d2))
* give the engine the one connection configuration service ([#423](https://github.com/chamvi/chamvi/issues/423)) ([7e8060c](https://github.com/chamvi/chamvi/commit/7e8060c1d61f1c5dce2afceb02741869c85639a8))
* **http:** document the request body limits with trapi 3 and TypeScript 7 ([#435](https://github.com/chamvi/chamvi/issues/435)) ([bbfb7ac](https://github.com/chamvi/chamvi/commit/bbfb7ac9aa615dd290a36e4871ee91f281c6c102))
* reset unreadable connections and follow chat bots in the dashboard ([#406](https://github.com/chamvi/chamvi/issues/406)) ([2dc9913](https://github.com/chamvi/chamvi/commit/2dc99136a5bc6b2cb5c3a22835a00653adbdee19))


### Bug Fixes

* adopt features of hubwire, orkos and nodemailer ([#442](https://github.com/chamvi/chamvi/issues/442)) ([8ce2387](https://github.com/chamvi/chamvi/commit/8ce2387561d9f41f907e192dc6423fa74f730d0f))
* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438)) ([4b61d65](https://github.com/chamvi/chamvi/commit/4b61d65a873c7ea8f75411024e8d583f3ab40247))
* **deps:** bump the minorandpatch group across 1 directory with 24 updates ([#426](https://github.com/chamvi/chamvi/issues/426)) ([5792d83](https://github.com/chamvi/chamvi/commit/5792d8300bc3025dd5087ff811a347ac8a24cc5c))
* refuse cron "?" that fires daily, bump imapflow and typeorm-extension ([#425](https://github.com/chamvi/chamvi/issues/425)) ([a2ace0d](https://github.com/chamvi/chamvi/commit/a2ace0d9dcab1017263ec1c6570c3c316300b798))
* repair the build and adopt authup 1.0.0-beta.82 and baileys 7.3.0 ([#430](https://github.com/chamvi/chamvi/issues/430)) ([97f39c3](https://github.com/chamvi/chamvi/commit/97f39c3306eb091523f608555d24101636eccbcc))
* **store-db:** abort transactions through typeorm-extension's runInTransaction ([#427](https://github.com/chamvi/chamvi/issues/427)) ([22b8b8d](https://github.com/chamvi/chamvi/commit/22b8b8d86025b8093e1be36fc38d9499c58069b7))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @chamvi/access bumped from ^0.14.1 to ^0.15.0
    * @chamvi/channel-cron bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
    * @chamvi/http bumped from ^0.14.1 to ^0.15.0
    * @chamvi/store bumped from ^0.14.1 to ^0.15.0
    * @chamvi/store-db bumped from ^0.14.1 to ^0.15.0
    * @chamvi/store-memory bumped from ^0.14.1 to ^0.15.0
  * devDependencies
    * @chamvi/test-kit bumped from ^0.14.1 to ^0.15.0
</details>

<details><summary>0.15.0</summary>

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


###   BREAKING CHANGES

* adopt features of hubwire, orkos and nodemailer ([#442](https://github.com/chamvi/chamvi/issues/442))
* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438))
* refuse cron "?" that fires daily, bump imapflow and typeorm-extension ([#425](https://github.com/chamvi/chamvi/issues/425))
* adopt playwright, imapflow, skills, rapiq and cron-parser features ([#424](https://github.com/chamvi/chamvi/issues/424))

### Features

* adopt playwright, imapflow, skills, rapiq and cron-parser features ([#424](https://github.com/chamvi/chamvi/issues/424)) ([6380e37](https://github.com/chamvi/chamvi/commit/6380e37fc5b96cfb077eba2d873e3d9cea613584))


### Bug Fixes

* adopt features of hubwire, orkos and nodemailer ([#442](https://github.com/chamvi/chamvi/issues/442)) ([8ce2387](https://github.com/chamvi/chamvi/commit/8ce2387561d9f41f907e192dc6423fa74f730d0f))
* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438)) ([4b61d65](https://github.com/chamvi/chamvi/commit/4b61d65a873c7ea8f75411024e8d583f3ab40247))
* **deps:** bump cron-parser from 5.11.0 to 5.12.0 in the minorandpatch group across 1 directory ([#432](https://github.com/chamvi/chamvi/issues/432)) ([c963d79](https://github.com/chamvi/chamvi/commit/c963d79fca7721bc0fec1dae83b8e56e86fdde5c))
* **deps:** bump the minorandpatch group across 1 directory with 24 updates ([#426](https://github.com/chamvi/chamvi/issues/426)) ([5792d83](https://github.com/chamvi/chamvi/commit/5792d8300bc3025dd5087ff811a347ac8a24cc5c))
* **deps:** bump the minorandpatch group with 2 updates ([#393](https://github.com/chamvi/chamvi/issues/393)) ([02d5a54](https://github.com/chamvi/chamvi/commit/02d5a5449f25b9aa65563c87f6c3486ac1ff016d))
* refuse cron "?" that fires daily, bump imapflow and typeorm-extension ([#425](https://github.com/chamvi/chamvi/issues/425)) ([a2ace0d](https://github.com/chamvi/chamvi/commit/a2ace0d9dcab1017263ec1c6570c3c316300b798))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
    * @chamvi/store-memory bumped from ^0.14.1 to ^0.15.0
    * @chamvi/test-kit bumped from ^0.14.1 to ^0.15.0
  * peerDependencies
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
</details>

<details><summary>0.15.0</summary>

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


###   BREAKING CHANGES

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438))

### Bug Fixes

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438)) ([4b61d65](https://github.com/chamvi/chamvi/commit/4b61d65a873c7ea8f75411024e8d583f3ab40247))
* **deps:** bump the minorandpatch group across 1 directory with 24 updates ([#426](https://github.com/chamvi/chamvi/issues/426)) ([5792d83](https://github.com/chamvi/chamvi/commit/5792d8300bc3025dd5087ff811a347ac8a24cc5c))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/app bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
    * @chamvi/store-memory bumped from ^0.14.1 to ^0.15.0
    * @chamvi/test-kit bumped from ^0.14.1 to ^0.15.0
  * peerDependencies
    * @chamvi/app bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
</details>

<details><summary>0.15.0</summary>

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


###   BREAKING CHANGES

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438))
* **chat:** bind in-chat approval answers to the delivering account ([#422](https://github.com/chamvi/chamvi/issues/422))
* deepen agent permissions, run settlement and the run wire types ([#394](https://github.com/chamvi/chamvi/issues/394))

### Features

* apply stored chat connection changes without a restart ([#399](https://github.com/chamvi/chamvi/issues/399)) ([bb70213](https://github.com/chamvi/chamvi/commit/bb702132c650f97ec7f8b070e26fb0f74f0fbbec))
* **chat-telegram-ui:** add the Telegram dashboard page ([#407](https://github.com/chamvi/chamvi/issues/407)) ([c760125](https://github.com/chamvi/chamvi/commit/c760125bfa07949d276addf4c3fda9c02dbf0b87))
* **chat-telegram:** add a Telegram bot as a chat channel ([#405](https://github.com/chamvi/chamvi/issues/405)) ([9121f18](https://github.com/chamvi/chamvi/commit/9121f184e2e1740926b1be92b8aae112a59df3f4))
* **chat:** bind in-chat approval answers to the delivering account ([#422](https://github.com/chamvi/chamvi/issues/422)) ([5931459](https://github.com/chamvi/chamvi/commit/59314599955294fadb1dd90f3c35b922e3c175ad))


### Bug Fixes

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438)) ([4b61d65](https://github.com/chamvi/chamvi/commit/4b61d65a873c7ea8f75411024e8d583f3ab40247))
* **deps:** bump the minorandpatch group across 1 directory with 24 updates ([#426](https://github.com/chamvi/chamvi/issues/426)) ([5792d83](https://github.com/chamvi/chamvi/commit/5792d8300bc3025dd5087ff811a347ac8a24cc5c))


### Code Refactoring

* deepen agent permissions, run settlement and the run wire types ([#394](https://github.com/chamvi/chamvi/issues/394)) ([fd63e89](https://github.com/chamvi/chamvi/commit/fd63e893ca8743ab50a3ffefc3bea5a5661e3826))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/app bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
    * @chamvi/http bumped from ^0.14.1 to ^0.15.0
    * @chamvi/store-memory bumped from ^0.14.1 to ^0.15.0
    * @chamvi/test-kit bumped from ^0.14.1 to ^0.15.0
  * peerDependencies
    * @chamvi/app bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
    * @chamvi/http bumped from ^0.14.1 to ^0.15.0
</details>

<details><summary>0.15.0</summary>

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


###   BREAKING CHANGES

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438))
* give the engine the one connection configuration service ([#423](https://github.com/chamvi/chamvi/issues/423))
* **chat:** bind in-chat approval answers to the delivering account ([#422](https://github.com/chamvi/chamvi/issues/422))
* reset unreadable connections and follow chat bots in the dashboard ([#406](https://github.com/chamvi/chamvi/issues/406))

### Features

* apply stored chat connection changes without a restart ([#399](https://github.com/chamvi/chamvi/issues/399)) ([bb70213](https://github.com/chamvi/chamvi/commit/bb702132c650f97ec7f8b070e26fb0f74f0fbbec))
* **chat:** bind in-chat approval answers to the delivering account ([#422](https://github.com/chamvi/chamvi/issues/422)) ([5931459](https://github.com/chamvi/chamvi/commit/59314599955294fadb1dd90f3c35b922e3c175ad))
* check the destinations of stored connections ([#239](https://github.com/chamvi/chamvi/issues/239)) ([#397](https://github.com/chamvi/chamvi/issues/397)) ([a6fd51e](https://github.com/chamvi/chamvi/commit/a6fd51e962c3e06621646471849dc804bf411a37))
* give the engine the one connection configuration service ([#423](https://github.com/chamvi/chamvi/issues/423)) ([7e8060c](https://github.com/chamvi/chamvi/commit/7e8060c1d61f1c5dce2afceb02741869c85639a8))
* reset unreadable connections and follow chat bots in the dashboard ([#406](https://github.com/chamvi/chamvi/issues/406)) ([2dc9913](https://github.com/chamvi/chamvi/commit/2dc99136a5bc6b2cb5c3a22835a00653adbdee19))


### Bug Fixes

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438)) ([4b61d65](https://github.com/chamvi/chamvi/commit/4b61d65a873c7ea8f75411024e8d583f3ab40247))
* **deps:** bump the minorandpatch group across 1 directory with 24 updates ([#426](https://github.com/chamvi/chamvi/issues/426)) ([5792d83](https://github.com/chamvi/chamvi/commit/5792d8300bc3025dd5087ff811a347ac8a24cc5c))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/app bumped from ^0.14.1 to ^0.15.0
    * @chamvi/channel-cron bumped from ^0.14.1 to ^0.15.0
    * @chamvi/chat bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
    * @chamvi/store-memory bumped from ^0.14.1 to ^0.15.0
    * @chamvi/test-kit bumped from ^0.14.1 to ^0.15.0
  * peerDependencies
    * @chamvi/app bumped from ^0.14.1 to ^0.15.0
    * @chamvi/chat bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
</details>

<details><summary>0.15.0</summary>

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


###   BREAKING CHANGES

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438))
* reset unreadable connections and follow chat bots in the dashboard ([#406](https://github.com/chamvi/chamvi/issues/406))

### Features

* apply stored chat connection changes without a restart ([#399](https://github.com/chamvi/chamvi/issues/399)) ([bb70213](https://github.com/chamvi/chamvi/commit/bb702132c650f97ec7f8b070e26fb0f74f0fbbec))
* apply stored connection changes to mail, calendar and GitHub without a restart ([#398](https://github.com/chamvi/chamvi/issues/398)) ([d19d88e](https://github.com/chamvi/chamvi/commit/d19d88e8603a84db0bc2bcb70035aac74a918b4d))
* **chat-telegram-ui:** add the Telegram dashboard page ([#407](https://github.com/chamvi/chamvi/issues/407)) ([c760125](https://github.com/chamvi/chamvi/commit/c760125bfa07949d276addf4c3fda9c02dbf0b87))
* **http:** document the request body limits with trapi 3 and TypeScript 7 ([#435](https://github.com/chamvi/chamvi/issues/435)) ([bbfb7ac](https://github.com/chamvi/chamvi/commit/bbfb7ac9aa615dd290a36e4871ee91f281c6c102))
* reset unreadable connections and follow chat bots in the dashboard ([#406](https://github.com/chamvi/chamvi/issues/406)) ([2dc9913](https://github.com/chamvi/chamvi/commit/2dc99136a5bc6b2cb5c3a22835a00653adbdee19))


### Bug Fixes

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438)) ([4b61d65](https://github.com/chamvi/chamvi/commit/4b61d65a873c7ea8f75411024e8d583f3ab40247))
* **deps:** bump the minorandpatch group across 1 directory with 24 updates ([#426](https://github.com/chamvi/chamvi/issues/426)) ([5792d83](https://github.com/chamvi/chamvi/commit/5792d8300bc3025dd5087ff811a347ac8a24cc5c))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/app bumped from ^0.14.1 to ^0.15.0
    * @chamvi/chat bumped from ^0.14.1 to ^0.15.0
    * @chamvi/chat-discord bumped from ^0.14.1 to ^0.15.0
    * @chamvi/http-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/ui-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/ui-kit-theme bumped from ^0.14.1 to ^0.15.0
  * peerDependencies
    * @chamvi/app bumped from ^0.14.1 to ^0.15.0
</details>

<details><summary>0.15.0</summary>

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


###   BREAKING CHANGES

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438))
* give the engine the one connection configuration service ([#423](https://github.com/chamvi/chamvi/issues/423))
* **chat:** bind in-chat approval answers to the delivering account ([#422](https://github.com/chamvi/chamvi/issues/422))
* reset unreadable connections and follow chat bots in the dashboard ([#406](https://github.com/chamvi/chamvi/issues/406))

### Features

* **chat-telegram-ui:** add the Telegram dashboard page ([#407](https://github.com/chamvi/chamvi/issues/407)) ([c760125](https://github.com/chamvi/chamvi/commit/c760125bfa07949d276addf4c3fda9c02dbf0b87))
* **chat-telegram:** add a Telegram bot as a chat channel ([#405](https://github.com/chamvi/chamvi/issues/405)) ([9121f18](https://github.com/chamvi/chamvi/commit/9121f184e2e1740926b1be92b8aae112a59df3f4))
* **chat:** bind in-chat approval answers to the delivering account ([#422](https://github.com/chamvi/chamvi/issues/422)) ([5931459](https://github.com/chamvi/chamvi/commit/59314599955294fadb1dd90f3c35b922e3c175ad))
* give the engine the one connection configuration service ([#423](https://github.com/chamvi/chamvi/issues/423)) ([7e8060c](https://github.com/chamvi/chamvi/commit/7e8060c1d61f1c5dce2afceb02741869c85639a8))
* reset unreadable connections and follow chat bots in the dashboard ([#406](https://github.com/chamvi/chamvi/issues/406)) ([2dc9913](https://github.com/chamvi/chamvi/commit/2dc99136a5bc6b2cb5c3a22835a00653adbdee19))


### Bug Fixes

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438)) ([4b61d65](https://github.com/chamvi/chamvi/commit/4b61d65a873c7ea8f75411024e8d583f3ab40247))
* **deps:** bump the minorandpatch group across 1 directory with 24 updates ([#426](https://github.com/chamvi/chamvi/issues/426)) ([5792d83](https://github.com/chamvi/chamvi/commit/5792d8300bc3025dd5087ff811a347ac8a24cc5c))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/app bumped from ^0.14.1 to ^0.15.0
    * @chamvi/chat bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
    * @chamvi/store-memory bumped from ^0.14.1 to ^0.15.0
    * @chamvi/test-kit bumped from ^0.14.1 to ^0.15.0
  * peerDependencies
    * @chamvi/app bumped from ^0.14.1 to ^0.15.0
    * @chamvi/chat bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
</details>

<details><summary>0.15.0</summary>

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


###   BREAKING CHANGES

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438))
* adopt playwright, imapflow, skills, rapiq and cron-parser features ([#424](https://github.com/chamvi/chamvi/issues/424))
* **chat:** bind in-chat approval answers to the delivering account ([#422](https://github.com/chamvi/chamvi/issues/422))

### Features

* adopt playwright, imapflow, skills, rapiq and cron-parser features ([#424](https://github.com/chamvi/chamvi/issues/424)) ([6380e37](https://github.com/chamvi/chamvi/commit/6380e37fc5b96cfb077eba2d873e3d9cea613584))
* **chat-telegram-ui:** add the Telegram dashboard page ([#407](https://github.com/chamvi/chamvi/issues/407)) ([c760125](https://github.com/chamvi/chamvi/commit/c760125bfa07949d276addf4c3fda9c02dbf0b87))
* **chat:** bind in-chat approval answers to the delivering account ([#422](https://github.com/chamvi/chamvi/issues/422)) ([5931459](https://github.com/chamvi/chamvi/commit/59314599955294fadb1dd90f3c35b922e3c175ad))
* **http:** document the request body limits with trapi 3 and TypeScript 7 ([#435](https://github.com/chamvi/chamvi/issues/435)) ([bbfb7ac](https://github.com/chamvi/chamvi/commit/bbfb7ac9aa615dd290a36e4871ee91f281c6c102))


### Bug Fixes

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438)) ([4b61d65](https://github.com/chamvi/chamvi/commit/4b61d65a873c7ea8f75411024e8d583f3ab40247))
* **deps:** bump the minorandpatch group across 1 directory with 24 updates ([#426](https://github.com/chamvi/chamvi/issues/426)) ([5792d83](https://github.com/chamvi/chamvi/commit/5792d8300bc3025dd5087ff811a347ac8a24cc5c))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/app bumped from ^0.14.1 to ^0.15.0
    * @chamvi/chat bumped from ^0.14.1 to ^0.15.0
    * @chamvi/chat-telegram bumped from ^0.14.1 to ^0.15.0
    * @chamvi/http-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/i18n bumped from ^0.14.1 to ^0.15.0
    * @chamvi/ui bumped from ^0.14.1 to ^0.15.0
    * @chamvi/ui-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/ui-kit-theme bumped from ^0.14.1 to ^0.15.0
  * peerDependencies
    * @chamvi/app bumped from ^0.14.1 to ^0.15.0
</details>

<details><summary>0.15.0</summary>

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


###   BREAKING CHANGES

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438))
* repair the build and adopt authup 1.0.0-beta.82 and baileys 7.3.0 ([#430](https://github.com/chamvi/chamvi/issues/430))
* refuse cron "?" that fires daily, bump imapflow and typeorm-extension ([#425](https://github.com/chamvi/chamvi/issues/425))
* give the engine the one connection configuration service ([#423](https://github.com/chamvi/chamvi/issues/423))
* **chat:** bind in-chat approval answers to the delivering account ([#422](https://github.com/chamvi/chamvi/issues/422))
* reset unreadable connections and follow chat bots in the dashboard ([#406](https://github.com/chamvi/chamvi/issues/406))

### Features

* apply stored chat connection changes without a restart ([#399](https://github.com/chamvi/chamvi/issues/399)) ([bb70213](https://github.com/chamvi/chamvi/commit/bb702132c650f97ec7f8b070e26fb0f74f0fbbec))
* **chat-telegram-ui:** add the Telegram dashboard page ([#407](https://github.com/chamvi/chamvi/issues/407)) ([c760125](https://github.com/chamvi/chamvi/commit/c760125bfa07949d276addf4c3fda9c02dbf0b87))
* **chat:** bind in-chat approval answers to the delivering account ([#422](https://github.com/chamvi/chamvi/issues/422)) ([5931459](https://github.com/chamvi/chamvi/commit/59314599955294fadb1dd90f3c35b922e3c175ad))
* give the engine the one connection configuration service ([#423](https://github.com/chamvi/chamvi/issues/423)) ([7e8060c](https://github.com/chamvi/chamvi/commit/7e8060c1d61f1c5dce2afceb02741869c85639a8))
* reset unreadable connections and follow chat bots in the dashboard ([#406](https://github.com/chamvi/chamvi/issues/406)) ([2dc9913](https://github.com/chamvi/chamvi/commit/2dc99136a5bc6b2cb5c3a22835a00653adbdee19))


### Bug Fixes

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438)) ([4b61d65](https://github.com/chamvi/chamvi/commit/4b61d65a873c7ea8f75411024e8d583f3ab40247))
* **deps:** bump the minorandpatch group across 1 directory with 24 updates ([#426](https://github.com/chamvi/chamvi/issues/426)) ([5792d83](https://github.com/chamvi/chamvi/commit/5792d8300bc3025dd5087ff811a347ac8a24cc5c))
* refuse cron "?" that fires daily, bump imapflow and typeorm-extension ([#425](https://github.com/chamvi/chamvi/issues/425)) ([a2ace0d](https://github.com/chamvi/chamvi/commit/a2ace0d9dcab1017263ec1c6570c3c316300b798))
* repair the build and adopt authup 1.0.0-beta.82 and baileys 7.3.0 ([#430](https://github.com/chamvi/chamvi/issues/430)) ([97f39c3](https://github.com/chamvi/chamvi/commit/97f39c3306eb091523f608555d24101636eccbcc))
* **store-db:** abort transactions through typeorm-extension's runInTransaction ([#427](https://github.com/chamvi/chamvi/issues/427)) ([22b8b8d](https://github.com/chamvi/chamvi/commit/22b8b8d86025b8093e1be36fc38d9499c58069b7))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/app bumped from ^0.14.1 to ^0.15.0
    * @chamvi/chat bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
    * @chamvi/store-db bumped from ^0.14.1 to ^0.15.0
    * @chamvi/store-memory bumped from ^0.14.1 to ^0.15.0
    * @chamvi/test-kit bumped from ^0.14.1 to ^0.15.0
  * peerDependencies
    * @chamvi/app bumped from ^0.14.1 to ^0.15.0
    * @chamvi/chat bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
</details>

<details><summary>0.15.0</summary>

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


###   BREAKING CHANGES

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438))
* adopt playwright, imapflow, skills, rapiq and cron-parser features ([#424](https://github.com/chamvi/chamvi/issues/424))
* **chat:** bind in-chat approval answers to the delivering account ([#422](https://github.com/chamvi/chamvi/issues/422))

### Features

* adopt playwright, imapflow, skills, rapiq and cron-parser features ([#424](https://github.com/chamvi/chamvi/issues/424)) ([6380e37](https://github.com/chamvi/chamvi/commit/6380e37fc5b96cfb077eba2d873e3d9cea613584))
* apply stored chat connection changes without a restart ([#399](https://github.com/chamvi/chamvi/issues/399)) ([bb70213](https://github.com/chamvi/chamvi/commit/bb702132c650f97ec7f8b070e26fb0f74f0fbbec))
* **chat-telegram-ui:** add the Telegram dashboard page ([#407](https://github.com/chamvi/chamvi/issues/407)) ([c760125](https://github.com/chamvi/chamvi/commit/c760125bfa07949d276addf4c3fda9c02dbf0b87))
* **chat:** bind in-chat approval answers to the delivering account ([#422](https://github.com/chamvi/chamvi/issues/422)) ([5931459](https://github.com/chamvi/chamvi/commit/59314599955294fadb1dd90f3c35b922e3c175ad))
* **http:** document the request body limits with trapi 3 and TypeScript 7 ([#435](https://github.com/chamvi/chamvi/issues/435)) ([bbfb7ac](https://github.com/chamvi/chamvi/commit/bbfb7ac9aa615dd290a36e4871ee91f281c6c102))


### Bug Fixes

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438)) ([4b61d65](https://github.com/chamvi/chamvi/commit/4b61d65a873c7ea8f75411024e8d583f3ab40247))
* **deps:** bump the minorandpatch group across 1 directory with 24 updates ([#426](https://github.com/chamvi/chamvi/issues/426)) ([5792d83](https://github.com/chamvi/chamvi/commit/5792d8300bc3025dd5087ff811a347ac8a24cc5c))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/app bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/http bumped from ^0.14.1 to ^0.15.0
    * @chamvi/http-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/i18n bumped from ^0.14.1 to ^0.15.0
    * @chamvi/ui bumped from ^0.14.1 to ^0.15.0
    * @chamvi/ui-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/ui-kit-theme bumped from ^0.14.1 to ^0.15.0
  * peerDependencies
    * @chamvi/app bumped from ^0.14.1 to ^0.15.0
</details>

<details><summary>0.15.0</summary>

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


###   BREAKING CHANGES

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438))

### Features

* **http:** document the request body limits with trapi 3 and TypeScript 7 ([#435](https://github.com/chamvi/chamvi/issues/435)) ([bbfb7ac](https://github.com/chamvi/chamvi/commit/bbfb7ac9aa615dd290a36e4871ee91f281c6c102))


### Bug Fixes

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438)) ([4b61d65](https://github.com/chamvi/chamvi/commit/4b61d65a873c7ea8f75411024e8d583f3ab40247))
* **deps:** bump the minorandpatch group across 1 directory with 24 updates ([#426](https://github.com/chamvi/chamvi/issues/426)) ([5792d83](https://github.com/chamvi/chamvi/commit/5792d8300bc3025dd5087ff811a347ac8a24cc5c))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @chamvi/store-db bumped from ^0.14.1 to ^0.15.0
  * devDependencies
    * @chamvi/app bumped from ^0.14.1 to ^0.15.0
    * @chamvi/github bumped from ^0.14.1 to ^0.15.0
    * @chamvi/test-kit bumped from ^0.14.1 to ^0.15.0
  * peerDependencies
    * @chamvi/app bumped from ^0.14.1 to ^0.15.0
</details>

<details><summary>0.15.0</summary>

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


###   BREAKING CHANGES

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438))

### Bug Fixes

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438)) ([4b61d65](https://github.com/chamvi/chamvi/commit/4b61d65a873c7ea8f75411024e8d583f3ab40247))
* **deps:** bump the minorandpatch group across 1 directory with 24 updates ([#426](https://github.com/chamvi/chamvi/issues/426)) ([5792d83](https://github.com/chamvi/chamvi/commit/5792d8300bc3025dd5087ff811a347ac8a24cc5c))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
    * @chamvi/sandbox bumped from ^0.14.1 to ^0.15.0
    * @chamvi/sandbox-local bumped from ^0.14.1 to ^0.15.0
    * @chamvi/test-kit bumped from ^0.14.1 to ^0.15.0
  * peerDependencies
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
    * @chamvi/sandbox bumped from ^0.14.1 to ^0.15.0
</details>

<details><summary>0.15.0</summary>

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


###   BREAKING CHANGES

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
</details>

<details><summary>0.15.0</summary>

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


###   BREAKING CHANGES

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
</details>

<details><summary>0.15.0</summary>

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


### Features

* check the destinations of stored connections ([#239](https://github.com/chamvi/chamvi/issues/239)) ([#397](https://github.com/chamvi/chamvi/issues/397)) ([a6fd51e](https://github.com/chamvi/chamvi/commit/a6fd51e962c3e06621646471849dc804bf411a37))


### Bug Fixes

* ensure consistent version for release ([1f0935a](https://github.com/chamvi/chamvi/commit/1f0935a24fbb4f1534c86c1c1873d9cd0bcea3c3))
</details>

<details><summary>0.15.0</summary>

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


###   BREAKING CHANGES

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438))
* give the engine the one connection configuration service ([#423](https://github.com/chamvi/chamvi/issues/423))
* reset unreadable connections and follow chat bots in the dashboard ([#406](https://github.com/chamvi/chamvi/issues/406))

### Features

* apply stored chat connection changes without a restart ([#399](https://github.com/chamvi/chamvi/issues/399)) ([bb70213](https://github.com/chamvi/chamvi/commit/bb702132c650f97ec7f8b070e26fb0f74f0fbbec))
* apply stored connection changes to mail, calendar and GitHub without a restart ([#398](https://github.com/chamvi/chamvi/issues/398)) ([d19d88e](https://github.com/chamvi/chamvi/commit/d19d88e8603a84db0bc2bcb70035aac74a918b4d))
* check the destinations of stored connections ([#239](https://github.com/chamvi/chamvi/issues/239)) ([#397](https://github.com/chamvi/chamvi/issues/397)) ([a6fd51e](https://github.com/chamvi/chamvi/commit/a6fd51e962c3e06621646471849dc804bf411a37))
* give the engine the one connection configuration service ([#423](https://github.com/chamvi/chamvi/issues/423)) ([7e8060c](https://github.com/chamvi/chamvi/commit/7e8060c1d61f1c5dce2afceb02741869c85639a8))
* reset unreadable connections and follow chat bots in the dashboard ([#406](https://github.com/chamvi/chamvi/issues/406)) ([2dc9913](https://github.com/chamvi/chamvi/commit/2dc99136a5bc6b2cb5c3a22835a00653adbdee19))


### Bug Fixes

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438)) ([4b61d65](https://github.com/chamvi/chamvi/commit/4b61d65a873c7ea8f75411024e8d583f3ab40247))
* **deps:** bump the minorandpatch group across 1 directory with 24 updates ([#426](https://github.com/chamvi/chamvi/issues/426)) ([5792d83](https://github.com/chamvi/chamvi/commit/5792d8300bc3025dd5087ff811a347ac8a24cc5c))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/app bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
    * @chamvi/http bumped from ^0.14.1 to ^0.15.0
    * @chamvi/store-memory bumped from ^0.14.1 to ^0.15.0
    * @chamvi/test-kit bumped from ^0.14.1 to ^0.15.0
  * peerDependencies
    * @chamvi/app bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
    * @chamvi/http bumped from ^0.14.1 to ^0.15.0
</details>

<details><summary>0.15.0</summary>

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


###   BREAKING CHANGES

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438))

### Features

* **chat-telegram-ui:** add the Telegram dashboard page ([#407](https://github.com/chamvi/chamvi/issues/407)) ([c760125](https://github.com/chamvi/chamvi/commit/c760125bfa07949d276addf4c3fda9c02dbf0b87))
* **http:** document the request body limits with trapi 3 and TypeScript 7 ([#435](https://github.com/chamvi/chamvi/issues/435)) ([bbfb7ac](https://github.com/chamvi/chamvi/commit/bbfb7ac9aa615dd290a36e4871ee91f281c6c102))


### Bug Fixes

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438)) ([4b61d65](https://github.com/chamvi/chamvi/commit/4b61d65a873c7ea8f75411024e8d583f3ab40247))
* **deps:** bump the minorandpatch group across 1 directory with 24 updates ([#426](https://github.com/chamvi/chamvi/issues/426)) ([5792d83](https://github.com/chamvi/chamvi/commit/5792d8300bc3025dd5087ff811a347ac8a24cc5c))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/app bumped from ^0.14.1 to ^0.15.0
    * @chamvi/github bumped from ^0.14.1 to ^0.15.0
    * @chamvi/http-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/ui-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/ui-kit-theme bumped from ^0.14.1 to ^0.15.0
  * peerDependencies
    * @chamvi/app bumped from ^0.14.1 to ^0.15.0
</details>

<details><summary>0.15.0</summary>

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


###   BREAKING CHANGES

* `@authup/*` peers need `1.0.0-beta.83`; `createSessionCookies()` of `@chamvi/ui-kit` takes no `cookiePath`, and `SessionCookieOptions` is removed.
* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438))
* repair the build and adopt authup 1.0.0-beta.82 and baileys 7.3.0 ([#430](https://github.com/chamvi/chamvi/issues/430))
* adopt playwright, imapflow, skills, rapiq and cron-parser features ([#424](https://github.com/chamvi/chamvi/issues/424))
* give the engine the one connection configuration service ([#423](https://github.com/chamvi/chamvi/issues/423))
* **core:** fence checkpoint writes and let tools record state before an approval ([#421](https://github.com/chamvi/chamvi/issues/421))
* reset unreadable connections and follow chat bots in the dashboard ([#406](https://github.com/chamvi/chamvi/issues/406))
* deepen agent permissions, run settlement and the run wire types ([#394](https://github.com/chamvi/chamvi/issues/394))

### Features

* adopt authup 1.0.0-beta.83 ([#447](https://github.com/chamvi/chamvi/issues/447)) ([3897b0d](https://github.com/chamvi/chamvi/commit/3897b0da2f81e05825f31dee869dd405888bdfff))
* adopt playwright, imapflow, skills, rapiq and cron-parser features ([#424](https://github.com/chamvi/chamvi/issues/424)) ([6380e37](https://github.com/chamvi/chamvi/commit/6380e37fc5b96cfb077eba2d873e3d9cea613584))
* apply stored connection changes to mail, calendar and GitHub without a restart ([#398](https://github.com/chamvi/chamvi/issues/398)) ([d19d88e](https://github.com/chamvi/chamvi/commit/d19d88e8603a84db0bc2bcb70035aac74a918b4d))
* compact long run histories and add prompt cache breakpoints ([#84](https://github.com/chamvi/chamvi/issues/84)) ([#396](https://github.com/chamvi/chamvi/issues/396)) ([ec8a0c9](https://github.com/chamvi/chamvi/commit/ec8a0c9832b5d36e5aa4bdca24513f5728cbc0d2))
* **core:** fence checkpoint writes and let tools record state before an approval ([#421](https://github.com/chamvi/chamvi/issues/421)) ([3f57d88](https://github.com/chamvi/chamvi/commit/3f57d88764b943b20ab9cb1264ff81920329ce22))
* **core:** support validup containers as state collections ([#448](https://github.com/chamvi/chamvi/issues/448)) ([f18ec85](https://github.com/chamvi/chamvi/commit/f18ec85ab18cd4c972a8939bc324df00108609a1))
* give the engine the one connection configuration service ([#423](https://github.com/chamvi/chamvi/issues/423)) ([7e8060c](https://github.com/chamvi/chamvi/commit/7e8060c1d61f1c5dce2afceb02741869c85639a8))
* **http:** document the request body limits with trapi 3 and TypeScript 7 ([#435](https://github.com/chamvi/chamvi/issues/435)) ([bbfb7ac](https://github.com/chamvi/chamvi/commit/bbfb7ac9aa615dd290a36e4871ee91f281c6c102))
* **http:** serve runs as MCP tasks and events ([#431](https://github.com/chamvi/chamvi/issues/431)) ([07b983e](https://github.com/chamvi/chamvi/commit/07b983ec74c000f9f23f7bab5762310368515697))
* reset unreadable connections and follow chat bots in the dashboard ([#406](https://github.com/chamvi/chamvi/issues/406)) ([2dc9913](https://github.com/chamvi/chamvi/commit/2dc99136a5bc6b2cb5c3a22835a00653adbdee19))


### Bug Fixes

* **deps:** bump @routup/body to 4.4.2 and @routup/decorators to 5.7.1 ([#437](https://github.com/chamvi/chamvi/issues/437)) ([46b9190](https://github.com/chamvi/chamvi/commit/46b9190b336f103946198d0695675a5938db282b))
* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438)) ([4b61d65](https://github.com/chamvi/chamvi/commit/4b61d65a873c7ea8f75411024e8d583f3ab40247))
* **deps:** bump cron-parser from 5.11.0 to 5.12.0 in the minorandpatch group across 1 directory ([#432](https://github.com/chamvi/chamvi/issues/432)) ([c963d79](https://github.com/chamvi/chamvi/commit/c963d79fca7721bc0fec1dae83b8e56e86fdde5c))
* **deps:** bump the minorandpatch group across 1 directory with 24 updates ([#426](https://github.com/chamvi/chamvi/issues/426)) ([5792d83](https://github.com/chamvi/chamvi/commit/5792d8300bc3025dd5087ff811a347ac8a24cc5c))
* **deps:** bump the minorandpatch group with 2 updates ([#393](https://github.com/chamvi/chamvi/issues/393)) ([02d5a54](https://github.com/chamvi/chamvi/commit/02d5a5449f25b9aa65563c87f6c3486ac1ff016d))
* **deps:** bump the minorandpatch group with 4 updates ([#385](https://github.com/chamvi/chamvi/issues/385)) ([0db6c92](https://github.com/chamvi/chamvi/commit/0db6c92ff586268fdc5882ad58a370638a546a87))
* repair the build and adopt authup 1.0.0-beta.82 and baileys 7.3.0 ([#430](https://github.com/chamvi/chamvi/issues/430)) ([97f39c3](https://github.com/chamvi/chamvi/commit/97f39c3306eb091523f608555d24101636eccbcc))


### Code Refactoring

* deepen agent permissions, run settlement and the run wire types ([#394](https://github.com/chamvi/chamvi/issues/394)) ([fd63e89](https://github.com/chamvi/chamvi/commit/fd63e893ca8743ab50a3ffefc3bea5a5661e3826))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @chamvi/access bumped from ^0.14.1 to ^0.15.0
  * devDependencies
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
    * @chamvi/store-memory bumped from ^0.14.1 to ^0.15.0
    * @chamvi/test-kit bumped from ^0.14.1 to ^0.15.0
  * peerDependencies
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
</details>

<details><summary>0.15.0</summary>

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


###   BREAKING CHANGES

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
</details>

<details><summary>0.15.0</summary>

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


###   BREAKING CHANGES

* reset unreadable connections and follow chat bots in the dashboard ([#406](https://github.com/chamvi/chamvi/issues/406))

### Features

* apply stored chat connection changes without a restart ([#399](https://github.com/chamvi/chamvi/issues/399)) ([bb70213](https://github.com/chamvi/chamvi/commit/bb702132c650f97ec7f8b070e26fb0f74f0fbbec))
* apply stored connection changes to mail, calendar and GitHub without a restart ([#398](https://github.com/chamvi/chamvi/issues/398)) ([d19d88e](https://github.com/chamvi/chamvi/commit/d19d88e8603a84db0bc2bcb70035aac74a918b4d))
* **chat-telegram-ui:** add the Telegram dashboard page ([#407](https://github.com/chamvi/chamvi/issues/407)) ([c760125](https://github.com/chamvi/chamvi/commit/c760125bfa07949d276addf4c3fda9c02dbf0b87))
* compact long run histories and add prompt cache breakpoints ([#84](https://github.com/chamvi/chamvi/issues/84)) ([#396](https://github.com/chamvi/chamvi/issues/396)) ([ec8a0c9](https://github.com/chamvi/chamvi/commit/ec8a0c9832b5d36e5aa4bdca24513f5728cbc0d2))
* reset unreadable connections and follow chat bots in the dashboard ([#406](https://github.com/chamvi/chamvi/issues/406)) ([2dc9913](https://github.com/chamvi/chamvi/commit/2dc99136a5bc6b2cb5c3a22835a00653adbdee19))
</details>

<details><summary>0.15.0</summary>

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


###   BREAKING CHANGES

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438))
* **store-memory:** build the memory repositories on @repoly/memory ([#433](https://github.com/chamvi/chamvi/issues/433))

### Bug Fixes

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438)) ([4b61d65](https://github.com/chamvi/chamvi/commit/4b61d65a873c7ea8f75411024e8d583f3ab40247))
* **deps:** bump the minorandpatch group across 1 directory with 24 updates ([#426](https://github.com/chamvi/chamvi/issues/426)) ([5792d83](https://github.com/chamvi/chamvi/commit/5792d8300bc3025dd5087ff811a347ac8a24cc5c))


### Code Refactoring

* **store-memory:** build the memory repositories on @repoly/memory ([#433](https://github.com/chamvi/chamvi/issues/433)) ([e89e594](https://github.com/chamvi/chamvi/commit/e89e594d49ca07b81cf08fcb8cebcdb8ffe7f8e8))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @chamvi/access bumped from ^0.14.1 to ^0.15.0
    * @chamvi/store bumped from ^0.14.1 to ^0.15.0
    * @chamvi/store-memory bumped from ^0.14.1 to ^0.15.0
  * devDependencies
    * @chamvi/app bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
    * @chamvi/http bumped from ^0.14.1 to ^0.15.0
    * @chamvi/test-kit bumped from ^0.14.1 to ^0.15.0
  * peerDependencies
    * @chamvi/app bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
    * @chamvi/http bumped from ^0.14.1 to ^0.15.0
</details>

<details><summary>0.15.0</summary>

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


###   BREAKING CHANGES

* deepen agent permissions, run settlement and the run wire types ([#394](https://github.com/chamvi/chamvi/issues/394))

### Code Refactoring

* deepen agent permissions, run settlement and the run wire types ([#394](https://github.com/chamvi/chamvi/issues/394)) ([fd63e89](https://github.com/chamvi/chamvi/commit/fd63e893ca8743ab50a3ffefc3bea5a5661e3826))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @chamvi/http-kit bumped from ^0.14.1 to ^0.15.0
  * devDependencies
    * @chamvi/app bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
    * @chamvi/test-kit bumped from ^0.14.1 to ^0.15.0
  * peerDependencies
    * @chamvi/app bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
</details>

<details><summary>0.15.0</summary>

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


###   BREAKING CHANGES

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438))

### Features

* apply stored connection changes to mail, calendar and GitHub without a restart ([#398](https://github.com/chamvi/chamvi/issues/398)) ([d19d88e](https://github.com/chamvi/chamvi/commit/d19d88e8603a84db0bc2bcb70035aac74a918b4d))


### Bug Fixes

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438)) ([4b61d65](https://github.com/chamvi/chamvi/commit/4b61d65a873c7ea8f75411024e8d583f3ab40247))
* **deps:** bump the minorandpatch group across 1 directory with 24 updates ([#426](https://github.com/chamvi/chamvi/issues/426)) ([5792d83](https://github.com/chamvi/chamvi/commit/5792d8300bc3025dd5087ff811a347ac8a24cc5c))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/app bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
    * @chamvi/store-memory bumped from ^0.14.1 to ^0.15.0
  * peerDependencies
    * @chamvi/app bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
</details>

<details><summary>0.15.0</summary>

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


###   BREAKING CHANGES

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438))

### Bug Fixes

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438)) ([4b61d65](https://github.com/chamvi/chamvi/commit/4b61d65a873c7ea8f75411024e8d583f3ab40247))
* **deps:** bump the minorandpatch group across 1 directory with 24 updates ([#426](https://github.com/chamvi/chamvi/issues/426)) ([5792d83](https://github.com/chamvi/chamvi/commit/5792d8300bc3025dd5087ff811a347ac8a24cc5c))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/coding bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
    * @chamvi/sandbox bumped from ^0.14.1 to ^0.15.0
    * @chamvi/test-kit bumped from ^0.14.1 to ^0.15.0
  * peerDependencies
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
    * @chamvi/sandbox bumped from ^0.14.1 to ^0.15.0
</details>

<details><summary>0.15.0</summary>

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


### Bug Fixes

* ensure consistent version for release ([1f0935a](https://github.com/chamvi/chamvi/commit/1f0935a24fbb4f1534c86c1c1873d9cd0bcea3c3))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
    * @chamvi/sandbox bumped from ^0.14.1 to ^0.15.0
    * @chamvi/test-kit bumped from ^0.14.1 to ^0.15.0
  * peerDependencies
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
    * @chamvi/sandbox bumped from ^0.14.1 to ^0.15.0
</details>

<details><summary>0.15.0</summary>

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


### Bug Fixes

* ensure consistent version for release ([1f0935a](https://github.com/chamvi/chamvi/commit/1f0935a24fbb4f1534c86c1c1873d9cd0bcea3c3))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
    * @chamvi/sandbox bumped from ^0.14.1 to ^0.15.0
    * @chamvi/test-kit bumped from ^0.14.1 to ^0.15.0
  * peerDependencies
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
    * @chamvi/sandbox bumped from ^0.14.1 to ^0.15.0
</details>

<details><summary>0.15.0</summary>

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


###   BREAKING CHANGES

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438))
* adopt playwright, imapflow, skills, rapiq and cron-parser features ([#424](https://github.com/chamvi/chamvi/issues/424))

### Features

* adopt playwright, imapflow, skills, rapiq and cron-parser features ([#424](https://github.com/chamvi/chamvi/issues/424)) ([6380e37](https://github.com/chamvi/chamvi/commit/6380e37fc5b96cfb077eba2d873e3d9cea613584))
* compact long run histories and add prompt cache breakpoints ([#84](https://github.com/chamvi/chamvi/issues/84)) ([#396](https://github.com/chamvi/chamvi/issues/396)) ([ec8a0c9](https://github.com/chamvi/chamvi/commit/ec8a0c9832b5d36e5aa4bdca24513f5728cbc0d2))


### Bug Fixes

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438)) ([4b61d65](https://github.com/chamvi/chamvi/commit/4b61d65a873c7ea8f75411024e8d583f3ab40247))
* **deps:** bump the minorandpatch group across 1 directory with 24 updates ([#426](https://github.com/chamvi/chamvi/issues/426)) ([5792d83](https://github.com/chamvi/chamvi/commit/5792d8300bc3025dd5087ff811a347ac8a24cc5c))
* **deps:** bump the minorandpatch group with 2 updates ([#393](https://github.com/chamvi/chamvi/issues/393)) ([02d5a54](https://github.com/chamvi/chamvi/commit/02d5a5449f25b9aa65563c87f6c3486ac1ff016d))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/app bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
    * @chamvi/store-memory bumped from ^0.14.1 to ^0.15.0
    * @chamvi/test-kit bumped from ^0.14.1 to ^0.15.0
  * peerDependencies
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
</details>

<details><summary>0.15.0</summary>

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


###   BREAKING CHANGES

* **core:** fence checkpoint writes and let tools record state before an approval ([#421](https://github.com/chamvi/chamvi/issues/421))

### Features

* **core:** fence checkpoint writes and let tools record state before an approval ([#421](https://github.com/chamvi/chamvi/issues/421)) ([3f57d88](https://github.com/chamvi/chamvi/commit/3f57d88764b943b20ab9cb1264ff81920329ce22))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @chamvi/core-kit bumped from ^0.14.1 to ^0.15.0
</details>

<details><summary>0.15.0</summary>

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


###   BREAKING CHANGES

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438))
* repair the build and adopt authup 1.0.0-beta.82 and baileys 7.3.0 ([#430](https://github.com/chamvi/chamvi/issues/430))
* refuse cron "?" that fires daily, bump imapflow and typeorm-extension ([#425](https://github.com/chamvi/chamvi/issues/425))
* adopt playwright, imapflow, skills, rapiq and cron-parser features ([#424](https://github.com/chamvi/chamvi/issues/424))
* **core:** fence checkpoint writes and let tools record state before an approval ([#421](https://github.com/chamvi/chamvi/issues/421))
* reset unreadable connections and follow chat bots in the dashboard ([#406](https://github.com/chamvi/chamvi/issues/406))

### Features

* adopt playwright, imapflow, skills, rapiq and cron-parser features ([#424](https://github.com/chamvi/chamvi/issues/424)) ([6380e37](https://github.com/chamvi/chamvi/commit/6380e37fc5b96cfb077eba2d873e3d9cea613584))
* compact long run histories and add prompt cache breakpoints ([#84](https://github.com/chamvi/chamvi/issues/84)) ([#396](https://github.com/chamvi/chamvi/issues/396)) ([ec8a0c9](https://github.com/chamvi/chamvi/commit/ec8a0c9832b5d36e5aa4bdca24513f5728cbc0d2))
* **core:** fence checkpoint writes and let tools record state before an approval ([#421](https://github.com/chamvi/chamvi/issues/421)) ([3f57d88](https://github.com/chamvi/chamvi/commit/3f57d88764b943b20ab9cb1264ff81920329ce22))
* reset unreadable connections and follow chat bots in the dashboard ([#406](https://github.com/chamvi/chamvi/issues/406)) ([2dc9913](https://github.com/chamvi/chamvi/commit/2dc99136a5bc6b2cb5c3a22835a00653adbdee19))


### Bug Fixes

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438)) ([4b61d65](https://github.com/chamvi/chamvi/commit/4b61d65a873c7ea8f75411024e8d583f3ab40247))
* **deps:** bump the minorandpatch group across 1 directory with 24 updates ([#426](https://github.com/chamvi/chamvi/issues/426)) ([5792d83](https://github.com/chamvi/chamvi/commit/5792d8300bc3025dd5087ff811a347ac8a24cc5c))
* refuse cron "?" that fires daily, bump imapflow and typeorm-extension ([#425](https://github.com/chamvi/chamvi/issues/425)) ([a2ace0d](https://github.com/chamvi/chamvi/commit/a2ace0d9dcab1017263ec1c6570c3c316300b798))
* repair the build and adopt authup 1.0.0-beta.82 and baileys 7.3.0 ([#430](https://github.com/chamvi/chamvi/issues/430)) ([97f39c3](https://github.com/chamvi/chamvi/commit/97f39c3306eb091523f608555d24101636eccbcc))
* **store-db:** abort transactions through typeorm-extension's runInTransaction ([#427](https://github.com/chamvi/chamvi/issues/427)) ([22b8b8d](https://github.com/chamvi/chamvi/commit/22b8b8d86025b8093e1be36fc38d9499c58069b7))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @chamvi/core-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
    * @chamvi/store bumped from ^0.14.1 to ^0.15.0
  * devDependencies
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/store-memory bumped from ^0.14.1 to ^0.15.0
    * @chamvi/test-kit bumped from ^0.14.1 to ^0.15.0
</details>

<details><summary>0.15.0</summary>

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


###   BREAKING CHANGES

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438))
* refuse cron "?" that fires daily, bump imapflow and typeorm-extension ([#425](https://github.com/chamvi/chamvi/issues/425))

### Bug Fixes

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438)) ([4b61d65](https://github.com/chamvi/chamvi/commit/4b61d65a873c7ea8f75411024e8d583f3ab40247))
* **deps:** bump the minorandpatch group across 1 directory with 24 updates ([#426](https://github.com/chamvi/chamvi/issues/426)) ([5792d83](https://github.com/chamvi/chamvi/commit/5792d8300bc3025dd5087ff811a347ac8a24cc5c))
* refuse cron "?" that fires daily, bump imapflow and typeorm-extension ([#425](https://github.com/chamvi/chamvi/issues/425)) ([a2ace0d](https://github.com/chamvi/chamvi/commit/a2ace0d9dcab1017263ec1c6570c3c316300b798))
* **store-db:** abort transactions through typeorm-extension's runInTransaction ([#427](https://github.com/chamvi/chamvi/issues/427)) ([22b8b8d](https://github.com/chamvi/chamvi/commit/22b8b8d86025b8093e1be36fc38d9499c58069b7))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/app bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/knowledge bumped from ^0.14.1 to ^0.15.0
    * @chamvi/store bumped from ^0.14.1 to ^0.15.0
    * @chamvi/store-db bumped from ^0.14.1 to ^0.15.0
    * @chamvi/test-kit bumped from ^0.14.1 to ^0.15.0
  * peerDependencies
    * @chamvi/app bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/knowledge bumped from ^0.14.1 to ^0.15.0
    * @chamvi/store bumped from ^0.14.1 to ^0.15.0
    * @chamvi/store-db bumped from ^0.14.1 to ^0.15.0
</details>

<details><summary>0.15.0</summary>

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


###   BREAKING CHANGES

* **store-memory:** build the memory repositories on @repoly/memory ([#433](https://github.com/chamvi/chamvi/issues/433))
* repair the build and adopt authup 1.0.0-beta.82 and baileys 7.3.0 ([#430](https://github.com/chamvi/chamvi/issues/430))
* adopt playwright, imapflow, skills, rapiq and cron-parser features ([#424](https://github.com/chamvi/chamvi/issues/424))
* **core:** fence checkpoint writes and let tools record state before an approval ([#421](https://github.com/chamvi/chamvi/issues/421))

### Features

* adopt playwright, imapflow, skills, rapiq and cron-parser features ([#424](https://github.com/chamvi/chamvi/issues/424)) ([6380e37](https://github.com/chamvi/chamvi/commit/6380e37fc5b96cfb077eba2d873e3d9cea613584))
* **core:** fence checkpoint writes and let tools record state before an approval ([#421](https://github.com/chamvi/chamvi/issues/421)) ([3f57d88](https://github.com/chamvi/chamvi/commit/3f57d88764b943b20ab9cb1264ff81920329ce22))


### Bug Fixes

* repair the build and adopt authup 1.0.0-beta.82 and baileys 7.3.0 ([#430](https://github.com/chamvi/chamvi/issues/430)) ([97f39c3](https://github.com/chamvi/chamvi/commit/97f39c3306eb091523f608555d24101636eccbcc))


### Code Refactoring

* **store-memory:** build the memory repositories on @repoly/memory ([#433](https://github.com/chamvi/chamvi/issues/433)) ([e89e594](https://github.com/chamvi/chamvi/commit/e89e594d49ca07b81cf08fcb8cebcdb8ffe7f8e8))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @chamvi/core-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
    * @chamvi/store bumped from ^0.14.1 to ^0.15.0
</details>

<details><summary>0.15.0</summary>

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


###   BREAKING CHANGES

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438))
* repair the build and adopt authup 1.0.0-beta.82 and baileys 7.3.0 ([#430](https://github.com/chamvi/chamvi/issues/430))
* adopt playwright, imapflow, skills, rapiq and cron-parser features ([#424](https://github.com/chamvi/chamvi/issues/424))
* give the engine the one connection configuration service ([#423](https://github.com/chamvi/chamvi/issues/423))
* **chat:** bind in-chat approval answers to the delivering account ([#422](https://github.com/chamvi/chamvi/issues/422))
* **core:** fence checkpoint writes and let tools record state before an approval ([#421](https://github.com/chamvi/chamvi/issues/421))

### Features

* adopt playwright, imapflow, skills, rapiq and cron-parser features ([#424](https://github.com/chamvi/chamvi/issues/424)) ([6380e37](https://github.com/chamvi/chamvi/commit/6380e37fc5b96cfb077eba2d873e3d9cea613584))
* **chat:** bind in-chat approval answers to the delivering account ([#422](https://github.com/chamvi/chamvi/issues/422)) ([5931459](https://github.com/chamvi/chamvi/commit/59314599955294fadb1dd90f3c35b922e3c175ad))
* check the destinations of stored connections ([#239](https://github.com/chamvi/chamvi/issues/239)) ([#397](https://github.com/chamvi/chamvi/issues/397)) ([a6fd51e](https://github.com/chamvi/chamvi/commit/a6fd51e962c3e06621646471849dc804bf411a37))
* compact long run histories and add prompt cache breakpoints ([#84](https://github.com/chamvi/chamvi/issues/84)) ([#396](https://github.com/chamvi/chamvi/issues/396)) ([ec8a0c9](https://github.com/chamvi/chamvi/commit/ec8a0c9832b5d36e5aa4bdca24513f5728cbc0d2))
* **core:** fence checkpoint writes and let tools record state before an approval ([#421](https://github.com/chamvi/chamvi/issues/421)) ([3f57d88](https://github.com/chamvi/chamvi/commit/3f57d88764b943b20ab9cb1264ff81920329ce22))
* give the engine the one connection configuration service ([#423](https://github.com/chamvi/chamvi/issues/423)) ([7e8060c](https://github.com/chamvi/chamvi/commit/7e8060c1d61f1c5dce2afceb02741869c85639a8))


### Bug Fixes

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438)) ([4b61d65](https://github.com/chamvi/chamvi/commit/4b61d65a873c7ea8f75411024e8d583f3ab40247))
* **deps:** bump the minorandpatch group across 1 directory with 24 updates ([#426](https://github.com/chamvi/chamvi/issues/426)) ([5792d83](https://github.com/chamvi/chamvi/commit/5792d8300bc3025dd5087ff811a347ac8a24cc5c))
* repair the build and adopt authup 1.0.0-beta.82 and baileys 7.3.0 ([#430](https://github.com/chamvi/chamvi/issues/430)) ([97f39c3](https://github.com/chamvi/chamvi/commit/97f39c3306eb091523f608555d24101636eccbcc))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @chamvi/core-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/store bumped from ^0.14.1 to ^0.15.0
    * @chamvi/store-memory bumped from ^0.14.1 to ^0.15.0
  * devDependencies
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
  * peerDependencies
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
</details>

<details><summary>0.15.0</summary>

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


###   BREAKING CHANGES

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438))
* give the engine the one connection configuration service ([#423](https://github.com/chamvi/chamvi/issues/423))
* **core:** fence checkpoint writes and let tools record state before an approval ([#421](https://github.com/chamvi/chamvi/issues/421))
* reset unreadable connections and follow chat bots in the dashboard ([#406](https://github.com/chamvi/chamvi/issues/406))

### Features

* apply stored chat connection changes without a restart ([#399](https://github.com/chamvi/chamvi/issues/399)) ([bb70213](https://github.com/chamvi/chamvi/commit/bb702132c650f97ec7f8b070e26fb0f74f0fbbec))
* apply stored connection changes to mail, calendar and GitHub without a restart ([#398](https://github.com/chamvi/chamvi/issues/398)) ([d19d88e](https://github.com/chamvi/chamvi/commit/d19d88e8603a84db0bc2bcb70035aac74a918b4d))
* check the destinations of stored connections ([#239](https://github.com/chamvi/chamvi/issues/239)) ([#397](https://github.com/chamvi/chamvi/issues/397)) ([a6fd51e](https://github.com/chamvi/chamvi/commit/a6fd51e962c3e06621646471849dc804bf411a37))
* **core:** fence checkpoint writes and let tools record state before an approval ([#421](https://github.com/chamvi/chamvi/issues/421)) ([3f57d88](https://github.com/chamvi/chamvi/commit/3f57d88764b943b20ab9cb1264ff81920329ce22))
* give the engine the one connection configuration service ([#423](https://github.com/chamvi/chamvi/issues/423)) ([7e8060c](https://github.com/chamvi/chamvi/commit/7e8060c1d61f1c5dce2afceb02741869c85639a8))
* reset unreadable connections and follow chat bots in the dashboard ([#406](https://github.com/chamvi/chamvi/issues/406)) ([2dc9913](https://github.com/chamvi/chamvi/commit/2dc99136a5bc6b2cb5c3a22835a00653adbdee19))


### Bug Fixes

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438)) ([4b61d65](https://github.com/chamvi/chamvi/commit/4b61d65a873c7ea8f75411024e8d583f3ab40247))
* **deps:** bump the minorandpatch group across 1 directory with 24 updates ([#426](https://github.com/chamvi/chamvi/issues/426)) ([5792d83](https://github.com/chamvi/chamvi/commit/5792d8300bc3025dd5087ff811a347ac8a24cc5c))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/app bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
    * @chamvi/http bumped from ^0.14.1 to ^0.15.0
    * @chamvi/store-memory bumped from ^0.14.1 to ^0.15.0
    * @chamvi/test-kit bumped from ^0.14.1 to ^0.15.0
  * peerDependencies
    * @chamvi/app bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
</details>

<details><summary>0.15.0</summary>

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


###   BREAKING CHANGES

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438))

### Features

* apply stored connection changes to mail, calendar and GitHub without a restart ([#398](https://github.com/chamvi/chamvi/issues/398)) ([d19d88e](https://github.com/chamvi/chamvi/commit/d19d88e8603a84db0bc2bcb70035aac74a918b4d))
* **chat-telegram-ui:** add the Telegram dashboard page ([#407](https://github.com/chamvi/chamvi/issues/407)) ([c760125](https://github.com/chamvi/chamvi/commit/c760125bfa07949d276addf4c3fda9c02dbf0b87))
* **http:** document the request body limits with trapi 3 and TypeScript 7 ([#435](https://github.com/chamvi/chamvi/issues/435)) ([bbfb7ac](https://github.com/chamvi/chamvi/commit/bbfb7ac9aa615dd290a36e4871ee91f281c6c102))


### Bug Fixes

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438)) ([4b61d65](https://github.com/chamvi/chamvi/commit/4b61d65a873c7ea8f75411024e8d583f3ab40247))
* **deps:** bump the minorandpatch group across 1 directory with 24 updates ([#426](https://github.com/chamvi/chamvi/issues/426)) ([5792d83](https://github.com/chamvi/chamvi/commit/5792d8300bc3025dd5087ff811a347ac8a24cc5c))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/app bumped from ^0.14.1 to ^0.15.0
    * @chamvi/http-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/tool-calendar bumped from ^0.14.1 to ^0.15.0
    * @chamvi/ui-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/ui-kit-theme bumped from ^0.14.1 to ^0.15.0
  * peerDependencies
    * @chamvi/app bumped from ^0.14.1 to ^0.15.0
</details>

<details><summary>0.15.0</summary>

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


###   BREAKING CHANGES

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438))

### Bug Fixes

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438)) ([4b61d65](https://github.com/chamvi/chamvi/commit/4b61d65a873c7ea8f75411024e8d583f3ab40247))
* **deps:** bump the minorandpatch group across 1 directory with 24 updates ([#426](https://github.com/chamvi/chamvi/issues/426)) ([5792d83](https://github.com/chamvi/chamvi/commit/5792d8300bc3025dd5087ff811a347ac8a24cc5c))
* **deps:** bump the minorandpatch group with 4 updates ([#385](https://github.com/chamvi/chamvi/issues/385)) ([0db6c92](https://github.com/chamvi/chamvi/commit/0db6c92ff586268fdc5882ad58a370638a546a87))
* **tool-files:** run each command in its own process ([#434](https://github.com/chamvi/chamvi/issues/434)) ([d5c5e60](https://github.com/chamvi/chamvi/commit/d5c5e6061f69cb887e9942b68efc8982d0fe393f))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
    * @chamvi/test-kit bumped from ^0.14.1 to ^0.15.0
  * peerDependencies
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
</details>

<details><summary>0.15.0</summary>

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


###   BREAKING CHANGES

* adopt features of hubwire, orkos and nodemailer ([#442](https://github.com/chamvi/chamvi/issues/442))
* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438))
* refuse cron "?" that fires daily, bump imapflow and typeorm-extension ([#425](https://github.com/chamvi/chamvi/issues/425))
* adopt playwright, imapflow, skills, rapiq and cron-parser features ([#424](https://github.com/chamvi/chamvi/issues/424))
* give the engine the one connection configuration service ([#423](https://github.com/chamvi/chamvi/issues/423))
* **chat:** bind in-chat approval answers to the delivering account ([#422](https://github.com/chamvi/chamvi/issues/422))
* **core:** fence checkpoint writes and let tools record state before an approval ([#421](https://github.com/chamvi/chamvi/issues/421))
* reset unreadable connections and follow chat bots in the dashboard ([#406](https://github.com/chamvi/chamvi/issues/406))

### Features

* adopt playwright, imapflow, skills, rapiq and cron-parser features ([#424](https://github.com/chamvi/chamvi/issues/424)) ([6380e37](https://github.com/chamvi/chamvi/commit/6380e37fc5b96cfb077eba2d873e3d9cea613584))
* apply stored chat connection changes without a restart ([#399](https://github.com/chamvi/chamvi/issues/399)) ([bb70213](https://github.com/chamvi/chamvi/commit/bb702132c650f97ec7f8b070e26fb0f74f0fbbec))
* apply stored connection changes to mail, calendar and GitHub without a restart ([#398](https://github.com/chamvi/chamvi/issues/398)) ([d19d88e](https://github.com/chamvi/chamvi/commit/d19d88e8603a84db0bc2bcb70035aac74a918b4d))
* **chat:** bind in-chat approval answers to the delivering account ([#422](https://github.com/chamvi/chamvi/issues/422)) ([5931459](https://github.com/chamvi/chamvi/commit/59314599955294fadb1dd90f3c35b922e3c175ad))
* check the destinations of stored connections ([#239](https://github.com/chamvi/chamvi/issues/239)) ([#397](https://github.com/chamvi/chamvi/issues/397)) ([a6fd51e](https://github.com/chamvi/chamvi/commit/a6fd51e962c3e06621646471849dc804bf411a37))
* **core:** fence checkpoint writes and let tools record state before an approval ([#421](https://github.com/chamvi/chamvi/issues/421)) ([3f57d88](https://github.com/chamvi/chamvi/commit/3f57d88764b943b20ab9cb1264ff81920329ce22))
* give the engine the one connection configuration service ([#423](https://github.com/chamvi/chamvi/issues/423)) ([7e8060c](https://github.com/chamvi/chamvi/commit/7e8060c1d61f1c5dce2afceb02741869c85639a8))
* reset unreadable connections and follow chat bots in the dashboard ([#406](https://github.com/chamvi/chamvi/issues/406)) ([2dc9913](https://github.com/chamvi/chamvi/commit/2dc99136a5bc6b2cb5c3a22835a00653adbdee19))


### Bug Fixes

* adopt features of hubwire, orkos and nodemailer ([#442](https://github.com/chamvi/chamvi/issues/442)) ([8ce2387](https://github.com/chamvi/chamvi/commit/8ce2387561d9f41f907e192dc6423fa74f730d0f))
* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438)) ([4b61d65](https://github.com/chamvi/chamvi/commit/4b61d65a873c7ea8f75411024e8d583f3ab40247))
* **deps:** bump the minorandpatch group across 1 directory with 24 updates ([#426](https://github.com/chamvi/chamvi/issues/426)) ([5792d83](https://github.com/chamvi/chamvi/commit/5792d8300bc3025dd5087ff811a347ac8a24cc5c))
* **deps:** bump the minorandpatch group with 3 updates ([#391](https://github.com/chamvi/chamvi/issues/391)) ([b37cc3e](https://github.com/chamvi/chamvi/commit/b37cc3e42bb902352ba4671898c3175fbd4ab539))
* refuse cron "?" that fires daily, bump imapflow and typeorm-extension ([#425](https://github.com/chamvi/chamvi/issues/425)) ([a2ace0d](https://github.com/chamvi/chamvi/commit/a2ace0d9dcab1017263ec1c6570c3c316300b798))
* **tool-mail:** refuse unreadable recipients before the approval ([#446](https://github.com/chamvi/chamvi/issues/446)) ([69821ae](https://github.com/chamvi/chamvi/commit/69821aeb54dd466013071732aafbd5a95547cd67))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/app bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
    * @chamvi/http bumped from ^0.14.1 to ^0.15.0
    * @chamvi/store-memory bumped from ^0.14.1 to ^0.15.0
    * @chamvi/test-kit bumped from ^0.14.1 to ^0.15.0
  * peerDependencies
    * @chamvi/app bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
</details>

<details><summary>0.15.0</summary>

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


###   BREAKING CHANGES

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438))
* adopt playwright, imapflow, skills, rapiq and cron-parser features ([#424](https://github.com/chamvi/chamvi/issues/424))

### Features

* adopt playwright, imapflow, skills, rapiq and cron-parser features ([#424](https://github.com/chamvi/chamvi/issues/424)) ([6380e37](https://github.com/chamvi/chamvi/commit/6380e37fc5b96cfb077eba2d873e3d9cea613584))
* apply stored connection changes to mail, calendar and GitHub without a restart ([#398](https://github.com/chamvi/chamvi/issues/398)) ([d19d88e](https://github.com/chamvi/chamvi/commit/d19d88e8603a84db0bc2bcb70035aac74a918b4d))
* **chat-telegram-ui:** add the Telegram dashboard page ([#407](https://github.com/chamvi/chamvi/issues/407)) ([c760125](https://github.com/chamvi/chamvi/commit/c760125bfa07949d276addf4c3fda9c02dbf0b87))
* **http:** document the request body limits with trapi 3 and TypeScript 7 ([#435](https://github.com/chamvi/chamvi/issues/435)) ([bbfb7ac](https://github.com/chamvi/chamvi/commit/bbfb7ac9aa615dd290a36e4871ee91f281c6c102))


### Bug Fixes

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438)) ([4b61d65](https://github.com/chamvi/chamvi/commit/4b61d65a873c7ea8f75411024e8d583f3ab40247))
* **deps:** bump the minorandpatch group across 1 directory with 24 updates ([#426](https://github.com/chamvi/chamvi/issues/426)) ([5792d83](https://github.com/chamvi/chamvi/commit/5792d8300bc3025dd5087ff811a347ac8a24cc5c))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/app bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/http bumped from ^0.14.1 to ^0.15.0
    * @chamvi/http-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/tool-mail bumped from ^0.14.1 to ^0.15.0
    * @chamvi/ui bumped from ^0.14.1 to ^0.15.0
    * @chamvi/ui-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/ui-kit-theme bumped from ^0.14.1 to ^0.15.0
  * peerDependencies
    * @chamvi/app bumped from ^0.14.1 to ^0.15.0
</details>

<details><summary>0.15.0</summary>

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


###   BREAKING CHANGES

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438))

### Bug Fixes

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438)) ([4b61d65](https://github.com/chamvi/chamvi/commit/4b61d65a873c7ea8f75411024e8d583f3ab40247))
* **deps:** bump the minorandpatch group across 1 directory with 24 updates ([#426](https://github.com/chamvi/chamvi/issues/426)) ([5792d83](https://github.com/chamvi/chamvi/commit/5792d8300bc3025dd5087ff811a347ac8a24cc5c))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
    * @chamvi/store-memory bumped from ^0.14.1 to ^0.15.0
    * @chamvi/test-kit bumped from ^0.14.1 to ^0.15.0
  * peerDependencies
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/core-kit bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
</details>

<details><summary>0.15.0</summary>

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


###   BREAKING CHANGES

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438))
* adopt playwright, imapflow, skills, rapiq and cron-parser features ([#424](https://github.com/chamvi/chamvi/issues/424))

### Features

* adopt playwright, imapflow, skills, rapiq and cron-parser features ([#424](https://github.com/chamvi/chamvi/issues/424)) ([6380e37](https://github.com/chamvi/chamvi/commit/6380e37fc5b96cfb077eba2d873e3d9cea613584))
* check the destinations of stored connections ([#239](https://github.com/chamvi/chamvi/issues/239)) ([#397](https://github.com/chamvi/chamvi/issues/397)) ([a6fd51e](https://github.com/chamvi/chamvi/commit/a6fd51e962c3e06621646471849dc804bf411a37))


### Bug Fixes

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438)) ([4b61d65](https://github.com/chamvi/chamvi/commit/4b61d65a873c7ea8f75411024e8d583f3ab40247))
* **deps:** bump the minorandpatch group across 1 directory with 24 updates ([#426](https://github.com/chamvi/chamvi/issues/426)) ([5792d83](https://github.com/chamvi/chamvi/commit/5792d8300bc3025dd5087ff811a347ac8a24cc5c))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
    * @chamvi/http bumped from ^0.14.1 to ^0.15.0
    * @chamvi/test-kit bumped from ^0.14.1 to ^0.15.0
  * peerDependencies
    * @chamvi/core bumped from ^0.14.1 to ^0.15.0
    * @chamvi/errors bumped from ^0.14.1 to ^0.15.0
</details>

<details><summary>0.15.0</summary>

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


###   BREAKING CHANGES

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
</details>

<details><summary>0.15.0</summary>

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


###   BREAKING CHANGES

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
</details>

<details><summary>0.15.0</summary>

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


###   BREAKING CHANGES

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438))

### Features

* apply stored chat connection changes without a restart ([#399](https://github.com/chamvi/chamvi/issues/399)) ([bb70213](https://github.com/chamvi/chamvi/commit/bb702132c650f97ec7f8b070e26fb0f74f0fbbec))
* compact long run histories and add prompt cache breakpoints ([#84](https://github.com/chamvi/chamvi/issues/84)) ([#396](https://github.com/chamvi/chamvi/issues/396)) ([ec8a0c9](https://github.com/chamvi/chamvi/commit/ec8a0c9832b5d36e5aa4bdca24513f5728cbc0d2))


### Bug Fixes

* **deps:** bump all dependencies, baileys 7.3.1 and nodemailer 11 ([#438](https://github.com/chamvi/chamvi/issues/438)) ([4b61d65](https://github.com/chamvi/chamvi/commit/4b61d65a873c7ea8f75411024e8d583f3ab40247))
* **deps:** bump the minorandpatch group across 1 directory with 24 updates ([#426](https://github.com/chamvi/chamvi/issues/426)) ([5792d83](https://github.com/chamvi/chamvi/commit/5792d8300bc3025dd5087ff811a347ac8a24cc5c))
</details>

<details><summary>0.15.0</summary>

## [0.15.0](https://github.com/chamvi/chamvi/compare/v0.14.1...v0.15.0) (2026-12-28)


###   BREAKING CHANGES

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
</details>

---
This PR was generated with [Release Please](https://github.com/googleapis/release-please). See [documentation](https://github.com/googleapis/release-please#release-please).