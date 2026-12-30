# Design

The visual identity of the docs site, the logo and the README artwork. The source of truth for tokens is `packages/docs/src/.vitepress/theme/style.css` (`--ch-*` variables); this page records the decisions behind them so new pages, diagrams and assets stay consistent.

## Direction

"Cobalt": one saturated cobalt on near-neutral graphite. Light mode is the reference look (white page, cool grey hero), dark mode is graphite with a lighter cobalt. Cobalt is a signal colour (primary actions, the running status, links, the logo), not a fill for large areas; the neutrals carry almost no hue so the accent does all the work. The failed status is red (`#c1272d` / `#d23a3f`) and never a brand colour.

## Tokens

| Token | Light | Dark |
|---|---|---|
| Hero surface | `#f4f5f8` | `#0c0d10` |
| Fixed-dark surfaces (footer, code blocks) | `#0c0d10` | `#0c0d10` / `#08090b` (code) |
| Page | `#ffffff` | `#121418` |
| Ink | `#121419` | `#ececf0` |
| Muted ink | `#555b67` | `#9a9fab` |
| Line | `#e2e4ea` | `#25282f` |
| Chip | `#eef0f4` | `#1c1f25` |
| Accent (running status, chips) | `#2f55e4` | `#7f9cff` |
| Primary button (white text, 5.9:1) | `#2f55e4` | `#2f55e4` |
| Accent text (links, eyebrows) | `#2243c2` | `#a9bcff` |
| Logo cobalt / tint (`--ch-logo`, `--ch-logo-tint` in the UI) | `#4a6ff0` / `#dfe7ff` | same |
| Code ink / keyword / string / comment | `#e3e5ea` / `#8ea7ff` / `#e7c58c` / `#80858f` | same |

The logo cobalt `#4a6ff0` is lighter than the UI accent on purpose: it is never text, while the UI accent must carry white button text and chip labels. The dashboard's full token set (canvas, sunken, tints, the vuecs primary scale) is in `packages/ui-kit-theme/assets/css/styles/tokens.css`.

Keep text contrast at 4.5:1 or more; the primary button and code comment colours were chosen for that.

## Type and shape

- Display: **Geist** 600, letter-spacing -0.03em, hero line height 1.02 (hero, section headings, doc H1/H2, dashboard headings and figures).
- Body: **Geist**. Code and labels: **Geist Mono** (ligatures off in code samples).
- Both are self-hosted as variable fonts (`@fontsource-variable/geist`, `@fontsource-variable/geist-mono`) in the docs and the dashboard; no Google Fonts, and every weight is a real one (no faux bold).
- Corners: 4px radius everywhere, except square corners (0) for status chips and approval callouts, which read as "signed".

## Logo and artwork

- The logo is a seal hugging an ice lolly with a bite taken out. The animal is the approval seal taken literally (durable approvals); the lolly's three bands are the steps of a run, eaten from the top.
- The artwork has one set of colours for every scheme, so it carries no `prefers-color-scheme` block and needs no light and dark copy: the cobalt body reads on white and on graphite (npm shows the dark scheme on a white page). Body `#4a6ff0`, flippers `#3352c4`, belly and muzzle `#dfe7ff`, eyes `#121419`; the lolly is pink `#ff7fae`, cream `#ffdfae` and light cobalt `#8fa6f7` on a `#d9a066` stick. The bottom band is lighter than the flippers on purpose: in their colour the third step disappears.
- Pink and cream belong to the artwork only, never to UI, text or status.
- `logo-small.svg` is the mark for 32 px and below (the docs favicon, nav and footer `public/logo.svg`, the dashboard's `favicon.svg` and `BrandLogo.vue`): only the head, with the lolly in its mouth, since the full body blurs there. `logo-test-kit.svg` puts a check mark on the belly in place of the lolly; `logo-organisation.svg` is the seal on a full-bleed square.
- The SVGs share one geometry; edit them together, never one alone.
- `run-lifecycle.svg` is theme-aware through a `prefers-color-scheme` style block. The docs use fixed `run-lifecycle-light.svg` / `run-lifecycle-dark.svg` switched by the site's colour mode, because an SVG in an `<img>` follows the OS setting, not the site toggle.
- GitHub org avatar and repo social preview are PNG renders kept in `.github/assets/`: `avatar.png` (1000×1000, the seal on a solid graphite `#0c0d10` square), `avatar-light.png` (the seal on white), `avatar-transparent.png` (no background, the GitHub org picture) and `social-preview.png` (1280×640, graphite card with the seal, name, pitch and `chamvi.dev`). GitHub has no API for either, so upload them in the web UI (org settings, profile picture; repo settings, social preview) and regenerate them when the logo changes.

## Landing page

Sections in order: hero (eyebrow "Self-hosted agents", headline "Agents that keep the keys.", README pitch, typechecked `defineModelAgent` sample) → feature row → how a run flows (lifecycle diagram) → packages (shipped vs planned) → closing call to action → site-wide dark footer. The nav is transparent over the hero at the top of the page.

## Parked palettes

Cobalt is the brand (chosen 2026-11-20 from rendered previews against Petrol, Folio, Berry, Moss and Cobalt/Berry font mixes). Two earlier palettes stay switchable; status colours stay as they are in both (amber waiting, green completed, red failed).

- **Glacier**: the first brand, a light sky on deep navy, set in Instrument Sans and JetBrains Mono.
- **Violet**: plum-tinted neutrals with a vivid violet accent (chosen 2026-10-21 against Slate, Terminal and Ochre in the dashboard mockups).

Each lives in `.github/assets/palettes/<name>/`: `tokens.css` (the docs site's `--ch-*` values and the full `@chamvi/ui` token set, light and dark) and a copy of every SVG that carries a brand colour (`.github/assets/*.svg`, the docs copies as `docs-*.svg`, the dashboard favicon as `ui-favicon.svg`). `../recolor.py <repo> <palette> <out-dir>` regenerates the copies from the current Cobalt SVGs with its mapping; it fails on any colour it has no mapping for, so a new asset colour cannot slip through. Add the colour to every mapping when an SVG gains one.

| Cobalt | Glacier | Violet | Role |
|---|---|---|---|
| `#2f55e4` | `#1479b0` | `#7c3aed` | Accent and primary button |
| `#7f9cff` | `#9ad8f5` | `#a78bfa` | Dark accent |
| `#4a6ff0` / `#dfe7ff` | `#4db3e6` / `#ddf0fa` | `#8b5cf6` / `#eae2fd` | Logo body / tint |
| `#3352c4` / `#8fa6f7` | `#2b80b0` / `#93d0ef` | `#6636cc` / `#b9a2f9` | Logo flippers / bottom band |
| `#121419` / `#ececf0` | `#0b2233` / `#e2f0f8` | `#1a1523` / `#ece6f5` | Ink, light / dark |
| `#555b67` / `#9a9fab` | `#4a5e6d` / `#9db2c2` | `#5c546a` / `#a79db9` | Muted ink, light / dark |
| `#f4f5f8` / `#0c0d10` | `#eef5fa` / `#0a1620` | `#f2f0f6` / `#15111b` | Hero and fixed-dark surfaces |
| `#121418`, `#25282f` | `#0e1d28`, `#1e3242` | `#1c1724`, `#2e2639` | Dark page, line |
| `#e2e4ea` | `#dce6ee` | `#e5e0ed` | Light line |
| `#a3a8b3` / `#6b717d` | `#9bb0bf` / `#5f7a8c` | `#9a93a8` / `#7a7189` | Pending step pill, light / dark |

Switching means: replace the token values (docs `style.css`, the UI token file, the vuecs primary scale there), swap the `@fontsource-variable` packages and font names when the palette has its own type, copy the SVGs over the Cobalt originals, re-render `avatar.png`, `avatar-light.png` and `social-preview.png` from the new logo (GitHub has no API, upload by hand), update the code-block colours in `packages/docs/src/.vitepress/shiki-theme.ts`, the dark page ground the UI e2e smoke spec asserts and this page's token table, and park Cobalt here.
