<p align="center">
    <img src="https://raw.githubusercontent.com/chamvi/chamvi/master/.github/assets/logo.svg" alt="chamvi" width="96" height="96" />
</p>

<h1 align="center">@chamvi/i18n</h1>

<p align="center">
    <b>chamvi's translation catalogs and locale registry, ready for an ilingo store.</b>
</p>

<p align="center">
    <a href="https://www.npmjs.com/package/@chamvi/i18n"><img src="https://img.shields.io/npm/v/@chamvi/i18n" alt="npm version" /></a>
    <a href="https://github.com/chamvi/chamvi/actions/workflows/ci.yml"><img src="https://github.com/chamvi/chamvi/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
    <a href="https://github.com/chamvi/chamvi/blob/master/packages/i18n/LICENSE"><img src="https://img.shields.io/npm/l/@chamvi/i18n" alt="License" /></a>
</p>

---

## Installation

```bash
npm install @chamvi/i18n
```

The package is framework-agnostic and depends only on `ilingo`.

## Usage

```ts
import { CATALOGS, DEFAULT_LOCALE } from '@chamvi/i18n';
import { Ilingo, MemoryStore } from 'ilingo';

const ilingo = new Ilingo({ store: new MemoryStore({ data: CATALOGS }), locale: DEFAULT_LOCALE });
```

`CATALOGS` holds one namespace per `TranslatorTranslationNamespace` member, each keyed by its `TranslatorTranslation<Name>Key` enum. `LOCALES` lists the authored locales (English only), and `matchLocale()` narrows a BCP-47 tag (`en-US`) onto one of them.

## License

Made with 💚

Published under [Apache License 2.0](./LICENSE).
