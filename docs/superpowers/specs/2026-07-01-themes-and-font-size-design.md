# Design: Theme Selector & Font-Size Control

**Date:** 2026-07-01
**Status:** Approved (pending implementation plan)

## Overview

Add two user-facing preferences to md-preview:

1. **Font size** — a global scale the user can step up/down (buttons + keyboard shortcuts), applied to the whole app.
2. **Theme selector** — six predefined themes, each bundling a color scheme + font pairing, chosen from a visual picker where every option is rendered in its own theme's colors.

Both preferences are frontend-only, persist across files and sessions via `localStorage`, and are independent of each other. Both apply to the **whole app UI + preview** (sidebar, header, editor textarea, and rendered preview) so the app reads as one cohesive themed surface.

## Constraints (from the existing project)

- Zero-build, no `npm install`, no bundler. Node 22 serves static files from `public/`.
- **Offline** — cannot fetch web fonts or CSS from a CDN. Themes therefore pair with **system font stacks** already present on Windows/macOS; no new binary font assets in v1.
- All colors already route through CSS custom properties defined in `:root` in `public/styles.css`. This design builds on that pattern.
- No test harness exists; verification is manual, consistent with the project.

## Architecture (Approach B: base stylesheet + per-theme skin files)

Layout stays in one base stylesheet; each theme is a small "skin" file that overrides only the variables. The active skin and code palette are swapped by changing two `<link>` hrefs.

### Files

**`public/styles.css` (base — single source of layout truth)**
- Keeps all structure/layout rules, referencing `var(--bg)`, `var(--text)`, etc., as today.
- Font-family rules change from hard-coded stacks to `var(--font-body)` / `var(--font-mono)`.
- Hard-coded font *sizes* (`14px` body, `13px` editor, `12px` sidebar title, etc.) become scale-aware via a multiplier, e.g. `calc(14px * var(--font-scale, 1))`.
- Holds the **GitHub-Dark variable values as a safety fallback only** (in `:root`), so a failed/404 skin load degrades to the default look rather than an unstyled page. This is the one place base CSS carries color values.

**`public/themes/*.css` (six skin files — one per theme)**
Each is a small `:root { … }` block overriding the 10 color variables plus the two font variables. Example:
```css
/* themes/dracula.css */
:root {
  --bg:#282a36; --bg-elev:#21222c; --bg-hover:#343746;
  --text:#f8f8f2; --muted:#6272a4; --accent:#bd93f9;
  --accent-soft:rgba(189,147,249,.15); --border:#44475a;
  --danger:#ff5555; --warn:#f1fa8c;
  --font-body: system-ui, sans-serif;
  --font-mono: ui-monospace, Consolas, monospace;
}
```
Files: `github-dark.css`, `github-light.css`, `solarized-light.css`, `dracula.css`, `nord.css`, `sepia.css`.

**`public/hljs-dark.css` + `public/hljs-light.css` (two code palettes)**
The existing GitHub-Dark highlight CSS (currently `highlight-theme.min.css`) becomes `hljs-dark.css`; a new `hljs-light.css` (GitHub-Light palette) is added. Dark themes use the dark palette, light themes the light one.

**`public/theme-previews.css` (always loaded — powers the picker tiles)**
Because only the active theme's skin is loaded at a time, a picker tile cannot read a non-active theme's `:root` vars. This always-present file holds just the tile appearance per theme:
```css
.theme-tile--dracula { background:#282a36; color:#f8f8f2; --sw:#bd93f9; font-family:system-ui,sans-serif; }
.theme-tile--sepia   { background:#f4ecd8; color:#5b4636; --sw:#8a5a2b; font-family:Georgia,serif; }
/* …one line per theme… */
```
This intentionally mirrors ~3 colors per theme; **these tile swatches must be kept in sync with the skin files** if a palette changes. It is the deliberate, isolated trade-off for CSS-driven tiles under the single-swappable-`<link>` model.

### Swapping mechanism (`public/index.html`)

Two swappable `<link>` tags:
```html
<link id="hljs-css"  rel="stylesheet" href="/public/hljs-dark.css" />
<link id="theme-css" rel="stylesheet" href="/public/themes/github-dark.css" />
```
Switching theme = set `themeLink.href` and `hljsLink.href`. One theme + one palette loaded at a time. Files are tiny and served from localhost, so switching is effectively instant. Changes apply live, no page reload.

## The six themes

GitHub Dark is the **default**, preserving the current appearance for existing users.

| Theme | Mode | Feel | Reading font (`--font-body`) | Code palette |
|---|---|---|---|---|
| GitHub Dark *(default)* | dark | current look, neutral | system sans (`-apple-system, "Segoe UI", system-ui, sans-serif`) | dark |
| GitHub Light | light | clean, bright, familiar | system sans | light |
| Dracula | dark | vibrant purple/pink | system sans | dark |
| Nord | dark | cool, muted blue-grey | system sans | dark |
| Solarized Light | light | warm low-contrast | system sans | light |
| Sepia | light | paper / book-like | **serif** (`Georgia, "Times New Roman", serif`) | light |

Code/editor everywhere uses a monospace stack (`ui-monospace, "Cascadia Code", Consolas, monospace`). Sepia's serif reading font is the primary visible "font changes with theme" cue; other themes keep the crisp system sans. Vendoring `.woff2` files locally for more typographic distinction is a possible future extension, out of scope for v1.

Representative palettes (bg / text / accent — remaining variables follow each scheme's standard values):
- GitHub Dark: `#0d1117` / `#c9d1d9` / `#58a6ff` (unchanged)
- GitHub Light: `#ffffff` / `#1f2328` / `#0969da`
- Dracula: `#282a36` / `#f8f8f2` / `#bd93f9`
- Nord: `#2e3440` / `#d8dee9` / `#88c0d0`
- Solarized Light: `#fdf6e3` / `#657b83` / `#268bd2`
- Sepia: `#f4ecd8` / `#5b4636` / `#8a5a2b`

Color-dependent details (dirty-dot warn color, danger/toast border, blockquote/table borders, accent-soft active row) all read from the same variables, so they recolor automatically per theme.

## Settings UI & interactions

### Placement — gear popover

A single `⚙` button is added to `#header-actions` (left of Edit/Save, so those stay put). It toggles a small popover anchored under the button. The popover closes on outside-click and `Escape`. Keyboard shortcuts (below) work whether or not the popover is open.

### Theme picker — tile grid

Inside the popover, a compact grid of six **tiles**, one per theme (not a native `<select>`, whose option colors can't be reliably styled). Each tile is a mini self-portrait of its theme:
- Tile background = theme `--bg`; theme name in theme `--text`; a small accent swatch/dot using the theme accent (`--sw`); a tiny monospace "code" chip previewing accent + elevated surface; label rendered in the theme's `--font-body` (so Sepia shows serif on cream, Nord its cool blue-grey, Dracula its purple, etc.).
- The active theme's tile shows a highlight ring + checkmark.
- Clicking a tile applies and persists immediately.
- Tiles are `<button>`s in a `role="radiogroup"` (each `role="radio"`, `aria-checked`), keyboard-navigable.

Styling for the tiles comes from `theme-previews.css` (always loaded); the JS manifest stays pure UI data.

### Font-size stepper

Below the tile grid: `A−` / `A+` buttons with a live percentage readout.
- Backed by one `--font-scale` multiplier set as an inline style on `<html>`.
- Range **80%–160%**, step **10%**, default **100%**.
- Buttons disable at the min/max ends.
- Clicking the percentage readout resets to 100%.

### Keyboard shortcuts (global, alongside existing `Ctrl+S`)

- `Ctrl` + `=` / `Ctrl` + `+` → increase
- `Ctrl` + `−` → decrease
- `Ctrl` + `0` → reset to 100%

These call `preventDefault` so the browser's own page zoom is not triggered; app scaling and browser zoom stay independent.

### JS module boundary

A self-contained `settings` module (in `app.js` or a small new `public/settings.js`) with a narrow surface:
- `initSettings()` — build the popover contents, wire controls and shortcuts.
- `applyTheme(id)` — validate id, swap the two `<link>` hrefs, update tile selection, persist.
- `applyFontScale(n)` — clamp, set `--font-scale` on `<html>`, update readout/buttons, persist.

The module reads/writes `localStorage` and touches only the two `<link>`s, the `<html>` inline style, and its own header/popover controls. It does not entangle with the editor, preview, SSE, or upload logic.

The theme manifest (UI data only):
```js
const THEMES = [
  { id:'github-dark',    label:'GitHub Dark',    hljs:'dark'  },
  { id:'github-light',   label:'GitHub Light',   hljs:'light' },
  { id:'dracula',        label:'Dracula',        hljs:'dark'  },
  { id:'nord',           label:'Nord',           hljs:'dark'  },
  { id:'solarized-light',label:'Solarized Light',hljs:'light' },
  { id:'sepia',          label:'Sepia',          hljs:'light' },
];
```

## Persistence & no-flash bootstrap

Two independent `localStorage` keys, global to the app (not per-file):
- `mdpreview.theme` → e.g. `"dracula"`
- `mdpreview.fontScale` → e.g. `"1.2"`

A ~8-line inline `<script>` at the top of `<head>` in `index.html` runs before the body paints:
1. Read both keys (fall back to `github-dark` / `1`).
2. Validate the theme id against the known set; unknown/corrupt → default (and rewrite the clean value).
3. Set `theme-css` + `hljs-css` hrefs and the `--font-scale` inline style on `<html>` immediately.

This guarantees the correct theme/size on first paint — no flash of the default theme. The `settings` module in `app.js` then wires the popover controls to the same apply/persist functions.

## Edge cases

- **Corrupt / missing / unknown localStorage value** → fall back to defaults; rewrite a clean value.
- **Font scale out of range** (hand-edited storage) → clamp to 80%–160%.
- **`localStorage` unavailable** (e.g. privacy mode) → settings work in memory for the session; no persistence, no crash.
- **Missing / 404 skin file** → base `styles.css` GitHub-Dark fallback variables keep the app styled.
- **Editor readability** → editor textarea restyles with the theme (per the whole-app choice); the monospace stack + scale keep it legible on every theme.

## Testing (manual)

- Switch through all six themes; confirm sidebar, header, editor, preview, code blocks, blockquotes, tables, toast, and dirty-dot all recolor coherently.
- Verify light themes get the light code palette and dark themes the dark one.
- Confirm each picker tile renders in its own theme's colors/font, active tile shows ring + check, keyboard navigation works.
- Step font size to both extremes; confirm buttons disable at ends and `Ctrl +/−/0` work and don't trigger browser zoom.
- Reload the page → theme + size persist with no flash.
- Corrupt each `localStorage` value → app recovers to defaults.
- Regression: live-reload/SSE, image rendering, and save still behave.

## Out of scope (v1)

- Vendored web-font files (`.woff2`) for per-theme typographic distinction.
- Per-file or per-folder theme overrides.
- Custom/user-defined themes or a color editor.
- Syncing preferences across machines (localStorage is per-browser).
