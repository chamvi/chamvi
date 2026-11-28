<p align="center">
    <img src="https://raw.githubusercontent.com/chamvi/chamvi/master/.github/assets/logo.svg" alt="chamvi" width="96" height="96" />
</p>

<h1 align="center">@chamvi/ui-kit-theme</h1>

<p align="center">
    <b>The styles and vuecs theme the chamvi dashboard and its *-ui pages render with, built on Tailwind CSS v4.</b>
</p>

<p align="center">
    <a href="https://www.npmjs.com/package/@chamvi/ui-kit-theme"><img src="https://img.shields.io/npm/v/@chamvi/ui-kit-theme" alt="npm version" /></a>
    <a href="https://github.com/chamvi/chamvi/actions/workflows/ci.yml"><img src="https://github.com/chamvi/chamvi/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
    <a href="https://github.com/chamvi/chamvi/blob/master/packages/ui-kit-theme/LICENSE"><img src="https://img.shields.io/npm/l/@chamvi/ui-kit-theme" alt="License" /></a>
</p>

---

## Installation

```bash
npm install @chamvi/ui-kit-theme
```

## Usage

The theme factory stacks the dashboard's classes on `@vuecs/theme-tailwind`:

```ts
import vuecs from '@vuecs/core';
import uiKitTheme from '@chamvi/ui-kit-theme';

app.use(vuecs, { themes: [uiKitTheme()] });
```

The stylesheet ships raw under `assets/css/`, for the consumer's Tailwind to compile (it resolves the `tailwindcss` and `@vuecs/*` imports and generates the utilities the theme names):

```ts
import '@chamvi/ui-kit-theme/index.css';
```

Its first statement fixes the cascade layer order: `theme, vuecs, chamvi, base, components, utilities`. The `--ch-*` tokens live in `@layer chamvi`, so an app overrides them from `@layer base` or unlayered CSS. Import the kit stylesheet before any other `tailwindcss` import: an earlier Tailwind import fixes `base` ahead of `chamvi`, and a `:root` override in `@layer base` then loses to the kit's token.

## License

Made with 💚

Published under [Apache License 2.0](./LICENSE).
