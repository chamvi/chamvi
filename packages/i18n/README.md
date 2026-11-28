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

`@chamvi/ui-kit` installs these catalogs for the dashboard and its pages (`installTranslator()`), with the locale pinned to `en`.

## Catalogs

| Namespace (`TranslatorTranslationNamespace`) | Key enum | Holds |
|---|---|---|
| `chamviEntity` (`ENTITY`) | `TranslatorTranslationEntityKey` | Entity nouns as plural nodes (`Agent` / `Agents`) |
| `chamviField` (`FIELD`) | `TranslatorTranslationFieldKey` | Field labels |
| `chamviAction` (`ACTION`) | `TranslatorTranslationActionKey` | Button and link labels |
| `chamviCommon` (`COMMON`) | `TranslatorTranslationCommonKey` | Phrases shared across areas |
| `chamviApp` (`APP`) | `TranslatorTranslationAppKey` | The shell: navigation, the principal, the color mode |
| `chamviConnection` (`CONNECTION`) | `TranslatorTranslationConnectionKey` | The connection pages and their statuses |

Each locale authors one file per namespace, `src/catalogs/<locale>/<namespace>.ts`, exporting `TranslatorTranslation<Name><Language>` (`TranslatorTranslationConnectionEnglish`). Its type, `NamespaceTranslations<key union>`, makes a missing or an extra key a compile error. A value is a string or an ilingo plural node (`definePlural({ one, other })`). In a message, `{{name}}` is interpolated data and `{name}` a slot an `<ITranslateT>` fills with markup.

`LOCALES` lists the authored locales (English only), and `matchLocale()` narrows a BCP-47 tag (`en-US`) onto one of them, or gives `undefined`.

## Parity

`test/unit/parity.spec.ts` walks the assembled `CATALOGS` and checks that every authored locale has exactly the namespaces of the enum and, per namespace, exactly the keys of its key enum, each with a non-empty value. A new key goes into its enum and into every locale's file in the same change.

## License

Made with 💚

Published under [Apache License 2.0](./LICENSE).
