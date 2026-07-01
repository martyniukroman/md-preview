# Theme Selector & Font-Size Control — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a whole-app font-size control and a six-theme selector (with a visual tile picker) to the md-preview SPA, persisted in `localStorage`.

**Architecture:** Approach B — the base stylesheet (`styles.css`) owns all layout and references CSS variables; each theme is a small skin file (`public/themes/<id>.css`) that overrides only the color + font variables. The active skin and the matching syntax-highlight palette are swapped by changing two `<link>` hrefs. Font size is one `--font-scale` multiplier set as an inline style on `<html>`. A tiny inline `<head>` bootstrap applies saved preferences before first paint.

**Tech Stack:** Vanilla JS (ES5-compatible IIFE, no modules/bundler), plain CSS with custom properties, Node 22 static file server (`preview.js`, unchanged). No dependencies, no build step.

## Global Constraints

- **Zero-build, no `npm install`, no bundler.** All code is plain CSS / browser JS served statically from `public/`. Copy this constraint into every task.
- **Offline.** No web fonts, no CDN, no external URLs. Themes use system font stacks only.
- **No automated test harness exists in this project, and none is being added** (consistent with the codebase and the approved spec). Each task's "test cycle" is a **defined manual browser verification**: run the app, reload, and observe the stated expected result. This is intentional, not a placeholder.
- **Default theme is `github-dark`** — it must reproduce today's exact appearance so existing users see no change unless they choose another theme.
- **localStorage keys:** `mdpreview.theme` (a theme id string) and `mdpreview.fontScale` (a stringified number).
- **Font-scale range:** min `0.8`, max `1.6`, step `0.1`, default `1` (80%–160%).
- **Theme ids (exact):** `github-dark`, `github-light`, `dracula`, `nord`, `solarized-light`, `sepia`.

### How to run the app for verification (used by every task)

```bash
node preview.js docs
```
This serves the `docs/` folder (which contains markdown with code fences and tables — ideal for checking highlighting), opens your browser to `http://127.0.0.1:<port>/`, and auto-shuts-down ~5s after the tab closes. Editing files under `public/` does **not** trigger live-reload (the watcher only watches the scan root), so after each change **hard-reload the browser tab (Ctrl+Shift+R)** to bypass cache.

---

## File Structure

**Created:**
- `public/themes/github-dark.css` — default skin (mirrors current palette + fonts)
- `public/themes/github-light.css`
- `public/themes/dracula.css`
- `public/themes/nord.css`
- `public/themes/solarized-light.css`
- `public/themes/sepia.css`
- `public/hljs-light.css` — GitHub-Light syntax-highlight palette
- `public/theme-previews.css` — always-loaded per-theme tile colors (powers the picker)
- `public/settings.js` — the settings module (theme manifest, apply/persist, popover, tiles, font stepper, shortcuts)

**Renamed:**
- `public/highlight-theme.min.css` → `public/hljs-dark.css` (existing GitHub-Dark palette, unchanged content)

**Modified:**
- `public/styles.css` — variable-ize fonts + font-sizes; add `--font-body`/`--font-mono`/`--font-scale` fallbacks; add settings/popover/tile layout styles
- `public/index.html` — swap the highlight `<link>` for two swappable `<link>`s; add gear button + popover markup; add `<head>` bootstrap; load `settings.js`

**Unchanged:** `preview.js`, `app.js`, `marked.min.js`, `highlight.min.js`.

Task order leaves the app working and verifiable after each task: (1) behavior-preserving refactor + swap infra, (2) theme data files, (3) picker UI + theme wiring, (4) font-size wiring, (5) no-flash bootstrap + edge cases, (6) docs.

---

## Task 1: Base refactor + swap infrastructure + default skin

Behavior-preserving. After this task the app looks **identical** to today, but colors/fonts flow through swappable skins.

**Files:**
- Rename: `public/highlight-theme.min.css` → `public/hljs-dark.css`
- Create: `public/themes/github-dark.css`
- Modify: `public/styles.css` (`:root` block lines 1-12; `body` lines 16-22; `#current-file` line 57; `#editor` lines 112-125; `#sidebar-title` lines 32-37)
- Modify: `public/index.html` (head `<link>`s, lines 6-7)

**Interfaces:**
- Produces: two `<link>` elements with ids `hljs-css` and `theme-css`; the CSS variables `--font-body`, `--font-mono`, `--font-scale`; the skin file `public/themes/github-dark.css`.

- [ ] **Step 1: Rename the existing highlight palette**

```bash
git mv public/highlight-theme.min.css public/hljs-dark.css
```
(Content is unchanged — it already contains the shared `pre code.hljs{...}` display rules plus the GitHub-Dark colors.)

- [ ] **Step 2: Create the default skin `public/themes/github-dark.css`**

These values are copied verbatim from the current `:root` and font stacks so the default is pixel-identical.

```css
:root {
  --bg:#0d1117; --bg-elev:#161b22; --bg-hover:#1f2630;
  --text:#c9d1d9; --muted:#8b949e; --accent:#58a6ff;
  --accent-soft:rgba(88,166,255,.15); --border:#30363d;
  --danger:#f85149; --warn:#d29922;
  --font-body:-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;
  --font-mono:ui-monospace,SFMono-Regular,Consolas,monospace;
}
```

- [ ] **Step 3: In `public/styles.css`, add font/scale fallbacks to `:root`**

Replace the closing of the `:root` block (currently lines 10-12):

```css
  --border: #30363d;
  --danger: #f85149;
  --warn: #d29922;
}
```
with:
```css
  --border: #30363d;
  --danger: #f85149;
  --warn: #d29922;
  /* Fallbacks so the app stays styled if a skin fails to load. Skins override these. */
  --font-body: -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
  --font-mono: ui-monospace, SFMono-Regular, Consolas, monospace;
  --font-scale: 1;
}
```

- [ ] **Step 4: In `public/styles.css`, variable-ize `body` font (lines 16-22)**

Replace:
```css
body {
  background: var(--bg);
  color: var(--text);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
  font-size: 14px;
  line-height: 1.5;
}
```
with:
```css
body {
  background: var(--bg);
  color: var(--text);
  font-family: var(--font-body);
  font-size: calc(14px * var(--font-scale, 1));
  line-height: 1.5;
}
```

- [ ] **Step 5: In `public/styles.css`, variable-ize the remaining explicit fonts/sizes**

Replace `#current-file { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; }` (line 57) with:
```css
#current-file { font-family: var(--font-mono); }
```

In `#editor` (lines 112-125) replace these two declarations:
```css
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 13px;
```
with:
```css
  font-family: var(--font-mono);
  font-size: calc(13px * var(--font-scale, 1));
```

In `#sidebar-title` (lines 32-37) replace `font-size: 12px;` with:
```css
  font-size: calc(12px * var(--font-scale, 1));
```
(Leave `#drop-overlay`'s `16px` as-is — it is a transient overlay label, not reading content.)

- [ ] **Step 6: In `public/index.html`, swap the head `<link>`s (lines 6-7)**

Replace:
```html
<link rel="stylesheet" href="/public/highlight-theme.min.css" />
<link rel="stylesheet" href="/public/styles.css" />
```
with (note order: base first, then hljs, then theme skin last so the skin's `:root` wins):
```html
<link rel="stylesheet" href="/public/styles.css" />
<link id="hljs-css" rel="stylesheet" href="/public/hljs-dark.css" />
<link id="theme-css" rel="stylesheet" href="/public/themes/github-dark.css" />
```

- [ ] **Step 7: Verify the app is unchanged**

Run: `node preview.js docs`
In the browser, open `docs/design.md` (has headings, code fences, tables, blockquotes).
Expected: **identical** to before — dark GitHub theme, blue accents, code blocks syntax-highlighted (keywords red, strings light-blue), tables/blockquotes styled. No console errors (open DevTools → Console). Confirm `document.getElementById('theme-css')` and `document.getElementById('hljs-css')` both exist (type them in the console; each returns a `<link>`).

- [ ] **Step 8: Commit**

```bash
git add public/styles.css public/index.html public/hljs-dark.css public/themes/github-dark.css
git commit -m "refactor: route theme via swappable skin link + font-scale var"
```

---

## Task 2: Theme data files (5 skins + light code palette)

Adds the remaining themes as data. Verified by temporarily swapping the links from the DevTools console — no UI needed yet.

**Files:**
- Create: `public/themes/github-light.css`, `public/themes/dracula.css`, `public/themes/nord.css`, `public/themes/solarized-light.css`, `public/themes/sepia.css`
- Create: `public/hljs-light.css`

**Interfaces:**
- Produces: five skin files (same variable contract as `github-dark.css`) and `public/hljs-light.css` (defines `.hljs*` rules for a light background).

- [ ] **Step 1: Create `public/themes/github-light.css`**

```css
:root {
  --bg:#ffffff; --bg-elev:#f6f8fa; --bg-hover:#eaeef2;
  --text:#1f2328; --muted:#656d76; --accent:#0969da;
  --accent-soft:rgba(9,105,218,.12); --border:#d0d7de;
  --danger:#cf222e; --warn:#9a6700;
  --font-body:-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;
  --font-mono:ui-monospace,SFMono-Regular,Consolas,monospace;
}
```

- [ ] **Step 2: Create `public/themes/dracula.css`**

```css
:root {
  --bg:#282a36; --bg-elev:#21222c; --bg-hover:#343746;
  --text:#f8f8f2; --muted:#6272a4; --accent:#bd93f9;
  --accent-soft:rgba(189,147,249,.15); --border:#44475a;
  --danger:#ff5555; --warn:#f1fa8c;
  --font-body:system-ui,-apple-system,"Segoe UI",sans-serif;
  --font-mono:ui-monospace,SFMono-Regular,Consolas,monospace;
}
```

- [ ] **Step 3: Create `public/themes/nord.css`**

```css
:root {
  --bg:#2e3440; --bg-elev:#3b4252; --bg-hover:#434c5e;
  --text:#d8dee9; --muted:#7b88a1; --accent:#88c0d0;
  --accent-soft:rgba(136,192,208,.15); --border:#4c566a;
  --danger:#bf616a; --warn:#ebcb8b;
  --font-body:system-ui,-apple-system,"Segoe UI",sans-serif;
  --font-mono:ui-monospace,SFMono-Regular,Consolas,monospace;
}
```

- [ ] **Step 4: Create `public/themes/solarized-light.css`**

```css
:root {
  --bg:#fdf6e3; --bg-elev:#eee8d5; --bg-hover:#e3ddc8;
  --text:#586e75; --muted:#93a1a1; --accent:#268bd2;
  --accent-soft:rgba(38,139,210,.15); --border:#ded8c3;
  --danger:#dc322f; --warn:#b58900;
  --font-body:-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;
  --font-mono:ui-monospace,SFMono-Regular,Consolas,monospace;
}
```

- [ ] **Step 5: Create `public/themes/sepia.css`** (serif reading font — the visible "font changes" cue)

```css
:root {
  --bg:#f4ecd8; --bg-elev:#eae0c8; --bg-hover:#e2d7ba;
  --text:#5b4636; --muted:#8a7a66; --accent:#8a5a2b;
  --accent-soft:rgba(138,90,43,.15); --border:#ddcfb0;
  --danger:#a1362f; --warn:#8a6d00;
  --font-body:Georgia,"Times New Roman",serif;
  --font-mono:ui-monospace,SFMono-Regular,Consolas,monospace;
}
```

- [ ] **Step 6: Create `public/hljs-light.css`** (GitHub-Light palette; includes the same shared display rules as the dark palette so it works standalone)

```css
pre code.hljs{display:block;overflow-x:auto;padding:1em}
code.hljs{padding:3px 5px}
.hljs{color:#24292e;background:#fff}
.hljs-comment,.hljs-quote{color:#6a737d}
.hljs-keyword,.hljs-selector-tag,.hljs-subst{color:#d73a49}
.hljs-number,.hljs-literal,.hljs-variable,.hljs-template-variable,.hljs-tag .hljs-attr{color:#005cc5}
.hljs-doctag,.hljs-string{color:#032f62}
.hljs-title,.hljs-section,.hljs-selector-id{color:#6f42c1}
.hljs-type,.hljs-class .hljs-title{color:#22863a}
.hljs-tag,.hljs-name,.hljs-attribute{color:#22863a;font-weight:normal}
.hljs-regexp,.hljs-link{color:#032f62}
.hljs-symbol,.hljs-bullet{color:#e36209}
.hljs-built_in,.hljs-builtin-name{color:#005cc5}
.hljs-meta{color:#6a737d}
.hljs-deletion{background:#ffeef0}
.hljs-addition{background:#f0fff4}
.hljs-emphasis{font-style:italic}
.hljs-strong{font-weight:bold}
```

- [ ] **Step 7: Verify each theme via the console**

Run: `node preview.js docs`, open `docs/design.md`. Open DevTools → Console. For each theme, paste the matching line, hard-reload NOT needed (href swap is live), and observe:

```js
// dark themes -> hljs-dark
document.getElementById('theme-css').href='/public/themes/dracula.css'; document.getElementById('hljs-css').href='/public/hljs-dark.css';
document.getElementById('theme-css').href='/public/themes/nord.css';    document.getElementById('hljs-css').href='/public/hljs-dark.css';
// light themes -> hljs-light
document.getElementById('theme-css').href='/public/themes/github-light.css';    document.getElementById('hljs-css').href='/public/hljs-light.css';
document.getElementById('theme-css').href='/public/themes/solarized-light.css'; document.getElementById('hljs-css').href='/public/hljs-light.css';
document.getElementById('theme-css').href='/public/themes/sepia.css';           document.getElementById('hljs-css').href='/public/hljs-light.css';
```
Expected for each: the entire app (sidebar, header, preview) recolors to that scheme; text stays readable; code blocks legible (dark palette on dark themes, light palette on light themes); Sepia renders body text in a serif font on a cream background.

- [ ] **Step 8: Commit**

```bash
git add public/themes/ public/hljs-light.css
git commit -m "feat: add 5 theme skins + light code palette"
```

---

## Task 3: Theme picker UI (gear popover + tiles + wiring)

Adds the settings module and the visual tile picker. After this task the user can pick any theme; the choice persists across reloads (via JS on load — a brief flash of the default before the saved theme applies is expected until Task 5 adds the pre-paint bootstrap).

**Files:**
- Create: `public/theme-previews.css`
- Create: `public/settings.js`
- Modify: `public/index.html` (head: add `theme-previews.css` link; `#header-actions` span; end of body: load `settings.js`)
- Modify: `public/styles.css` (append settings/popover/tile layout styles)

**Interfaces:**
- Consumes: `#hljs-css`, `#theme-css` links and the theme ids from Tasks 1-2.
- Produces (in `settings.js`, all module-private except behavior): `THEMES` manifest `[{id,label,hljs}]`; `applyTheme(id)` → sets both link hrefs, updates tile selection, persists `mdpreview.theme`; `initSettings()`. Font functions are added in Task 4.
- Produces DOM ids: `settings-btn`, `settings-popover`, `theme-grid`; tile buttons `.theme-tile.theme-tile--<id>` with `data-theme`.

- [ ] **Step 1: Create `public/theme-previews.css`** (always loaded; each tile painted in its own theme's colors + font. `--sw` is the accent swatch color.)

```css
.theme-tile--github-dark    { background:#0d1117; color:#c9d1d9; --sw:#58a6ff; font-family:-apple-system,"Segoe UI",system-ui,sans-serif; }
.theme-tile--github-light   { background:#ffffff; color:#1f2328; --sw:#0969da; font-family:-apple-system,"Segoe UI",system-ui,sans-serif; }
.theme-tile--dracula        { background:#282a36; color:#f8f8f2; --sw:#bd93f9; font-family:system-ui,sans-serif; }
.theme-tile--nord           { background:#2e3440; color:#d8dee9; --sw:#88c0d0; font-family:system-ui,sans-serif; }
.theme-tile--solarized-light{ background:#fdf6e3; color:#586e75; --sw:#268bd2; font-family:system-ui,sans-serif; }
.theme-tile--sepia          { background:#f4ecd8; color:#5b4636; --sw:#8a5a2b; font-family:Georgia,"Times New Roman",serif; }
```

- [ ] **Step 2: In `public/index.html`, load `theme-previews.css` in the head**

After the `theme-css` link added in Task 1, add:
```html
<link rel="stylesheet" href="/public/theme-previews.css" />
```

- [ ] **Step 3: In `public/index.html`, add the gear button + popover to `#header-actions`**

Replace the `#header-actions` span (currently lines 18-21):
```html
      <span id="header-actions">
        <button id="edit-toggle" disabled>Edit</button>
        <button id="save-btn" disabled>Save</button>
      </span>
```
with:
```html
      <span id="header-actions">
        <button id="settings-btn" type="button" aria-haspopup="true" aria-expanded="false" title="Settings">⚙</button>
        <div id="settings-popover" hidden>
          <div class="settings-section">
            <div class="settings-label">Theme</div>
            <div id="theme-grid" role="radiogroup" aria-label="Theme"></div>
          </div>
        </div>
        <button id="edit-toggle" disabled>Edit</button>
        <button id="save-btn" disabled>Save</button>
      </span>
```

- [ ] **Step 4: In `public/index.html`, load `settings.js` after `app.js`**

Replace `<script src="/public/app.js"></script>` (line 36) with:
```html
<script src="/public/app.js"></script>
<script src="/public/settings.js"></script>
```

- [ ] **Step 5: Create `public/settings.js`** (theme logic; font logic added in Task 4)

```js
(function () {
  'use strict';

  var THEMES = [
    { id: 'github-dark',     label: 'GitHub Dark',     hljs: 'dark'  },
    { id: 'github-light',    label: 'GitHub Light',    hljs: 'light' },
    { id: 'dracula',         label: 'Dracula',         hljs: 'dark'  },
    { id: 'nord',            label: 'Nord',            hljs: 'dark'  },
    { id: 'solarized-light', label: 'Solarized Light', hljs: 'light' },
    { id: 'sepia',           label: 'Sepia',           hljs: 'light' }
  ];
  var THEME_IDS = new Set(THEMES.map(function (t) { return t.id; }));
  var DEFAULT_THEME = 'github-dark';
  var K_THEME = 'mdpreview.theme';

  var theme = DEFAULT_THEME;

  var $ = function (id) { return document.getElementById(id); };

  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

  function normalizeTheme(id) { return THEME_IDS.has(id) ? id : DEFAULT_THEME; }
  function hljsFor(id) {
    for (var i = 0; i < THEMES.length; i++) if (THEMES[i].id === id) return THEMES[i].hljs;
    return 'dark';
  }

  function applyTheme(id) {
    theme = normalizeTheme(id);
    $('theme-css').href = '/public/themes/' + theme + '.css';
    $('hljs-css').href = '/public/hljs-' + hljsFor(theme) + '.css';
    lsSet(K_THEME, theme);
    updateTileSelection(theme);
  }

  function buildTiles() {
    var grid = $('theme-grid');
    grid.innerHTML = '';
    THEMES.forEach(function (t) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'theme-tile theme-tile--' + t.id;
      btn.dataset.theme = t.id;
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', 'false');
      var name = document.createElement('span');
      name.className = 'theme-tile-name';
      name.textContent = t.label;
      var chip = document.createElement('span');
      chip.className = 'theme-tile-chip';
      btn.appendChild(name);
      btn.appendChild(chip);
      btn.addEventListener('click', function () { applyTheme(t.id); });
      grid.appendChild(btn);
    });
  }

  function updateTileSelection(id) {
    var tiles = document.querySelectorAll('#theme-grid .theme-tile');
    for (var i = 0; i < tiles.length; i++) {
      var on = tiles[i].dataset.theme === id;
      tiles[i].classList.toggle('selected', on);
      tiles[i].setAttribute('aria-checked', on ? 'true' : 'false');
    }
  }

  function openPopover() { $('settings-popover').hidden = false; $('settings-btn').setAttribute('aria-expanded', 'true'); }
  function closePopover() { $('settings-popover').hidden = true; $('settings-btn').setAttribute('aria-expanded', 'false'); }

  function initSettings() {
    buildTiles();
    // Apply the saved theme (Task 5 will also apply it pre-paint to avoid a flash).
    applyTheme(lsGet(K_THEME));

    $('settings-btn').addEventListener('click', function (e) {
      e.stopPropagation();
      if ($('settings-popover').hidden) openPopover(); else closePopover();
    });
    $('settings-popover').addEventListener('click', function (e) { e.stopPropagation(); });
    document.addEventListener('click', closePopover);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closePopover(); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initSettings);
  else initSettings();
})();
```

- [ ] **Step 6: In `public/styles.css`, append settings/popover/tile layout styles**

Add at the end of the file:
```css
/* ---- Settings (gear popover + theme tiles) ---- */
#header-actions { position: relative; }
#settings-btn { font-size: 15px; line-height: 1; }
#settings-popover {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  z-index: 20;
  width: 260px;
  background: var(--bg-elev);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 12px;
  box-shadow: 0 6px 20px rgba(0,0,0,0.4);
  display: flex;
  flex-direction: column;
  gap: 14px;
}
#settings-popover[hidden] { display: none; }
.settings-label { font-size: 11px; text-transform: uppercase; letter-spacing: .04em; color: var(--muted); margin-bottom: 8px; }
#theme-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.theme-tile {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: 6px;
  cursor: pointer;
  font-size: 12px;
}
.theme-tile-chip { width: 12px; height: 12px; border-radius: 50%; background: var(--sw, #888); flex: none; }
.theme-tile.selected { outline: 2px solid var(--accent); outline-offset: 1px; }
.theme-tile.selected .theme-tile-name::after { content: " ✓"; }
```

- [ ] **Step 7: Verify the theme picker**

Run: `node preview.js docs`, open `docs/design.md`, hard-reload (Ctrl+Shift+R).
Expected:
1. A ⚙ button sits in the header left of Edit/Save. Clicking it opens a popover with a 2×3 grid of theme tiles.
2. Each tile is painted in its own theme (GitHub Dark tile is dark w/ blue dot; Sepia tile is cream + serif label; Nord tile blue-grey; Dracula purple dot; etc.).
3. Clicking a tile recolors the whole app (sidebar + header + preview) and marks that tile selected (ring + ✓).
4. Clicking outside the popover, or pressing Escape, closes it.
5. Pick "Dracula", reload the tab → Dracula is still applied and its tile is selected (a brief default-theme flash before it applies is expected for now).
6. No console errors.

- [ ] **Step 8: Commit**

```bash
git add public/index.html public/styles.css public/theme-previews.css public/settings.js
git commit -m "feat: theme picker with per-theme visual tiles in a gear popover"
```

---

## Task 4: Font-size control (stepper + keyboard shortcuts)

Adds the font-size section to the popover and wires it to `--font-scale`. The scale-aware CSS was added in Task 1, so this task only introduces the control and persistence.

**Files:**
- Modify: `public/index.html` (add font section inside `#settings-popover`)
- Modify: `public/settings.js` (add scale constants/state, `applyFontScale`, `clampScale`, `updateScaleUi`, wire buttons + shortcuts; replace `initSettings`)
- Modify: `public/styles.css` (append `#font-controls` styles)

**Interfaces:**
- Consumes: `#settings-popover` from Task 3; `--font-scale` CSS var from Task 1.
- Produces DOM ids: `font-dec`, `font-readout`, `font-inc`. Produces in `settings.js`: `applyFontScale(n)` → clamps to [0.8,1.6] on a 0.1 grid, sets `--font-scale` inline on `<html>`, persists `mdpreview.fontScale`, updates the readout + button disabled state.

- [ ] **Step 1: In `public/index.html`, add the font section to the popover**

Inside `#settings-popover`, after the theme `.settings-section` div (added in Task 3), add a second section:
```html
          <div class="settings-section">
            <div class="settings-label">Font size</div>
            <div id="font-controls">
              <button id="font-dec" type="button" aria-label="Decrease font size">A&minus;</button>
              <span id="font-readout" role="button" tabindex="0" title="Reset to 100%">100%</span>
              <button id="font-inc" type="button" aria-label="Increase font size">A+</button>
            </div>
          </div>
```

- [ ] **Step 2: In `public/settings.js`, add scale constants + state**

After the line `var K_THEME = 'mdpreview.theme';` add:
```js
  var K_SCALE = 'mdpreview.fontScale';
  var SCALE_MIN = 0.8, SCALE_MAX = 1.6, SCALE_STEP = 0.1, SCALE_DEFAULT = 1;
```
After the line `var theme = DEFAULT_THEME;` add:
```js
  var scale = SCALE_DEFAULT;
```

- [ ] **Step 3: In `public/settings.js`, add the scale functions**

After the `applyTheme` function, add:
```js
  function clampScale(n) {
    n = Number(n);
    if (!isFinite(n)) return SCALE_DEFAULT;
    n = Math.round(n * 10) / 10;                 // snap to a 0.1 grid
    return Math.min(SCALE_MAX, Math.max(SCALE_MIN, n));
  }

  function applyFontScale(n) {
    scale = clampScale(n);
    document.documentElement.style.setProperty('--font-scale', String(scale));
    lsSet(K_SCALE, String(scale));
    updateScaleUi(scale);
  }

  function updateScaleUi(n) {
    $('font-readout').textContent = Math.round(n * 100) + '%';
    $('font-dec').disabled = n <= SCALE_MIN + 1e-9;
    $('font-inc').disabled = n >= SCALE_MAX - 1e-9;
  }
```

- [ ] **Step 4: In `public/settings.js`, replace `initSettings` to wire the font controls + shortcuts**

Replace the entire `initSettings` function with:
```js
  function initSettings() {
    buildTiles();
    applyTheme(lsGet(K_THEME));
    // Reflect the saved scale (Task 5 applies it pre-paint; here we sync the UI + memory).
    applyFontScale(lsGet(K_SCALE));

    $('settings-btn').addEventListener('click', function (e) {
      e.stopPropagation();
      if ($('settings-popover').hidden) openPopover(); else closePopover();
    });
    $('settings-popover').addEventListener('click', function (e) { e.stopPropagation(); });
    document.addEventListener('click', closePopover);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closePopover(); });

    $('font-dec').addEventListener('click', function () { applyFontScale(scale - SCALE_STEP); });
    $('font-inc').addEventListener('click', function () { applyFontScale(scale + SCALE_STEP); });
    var resetScale = function () { applyFontScale(SCALE_DEFAULT); };
    $('font-readout').addEventListener('click', resetScale);
    $('font-readout').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); resetScale(); }
    });

    window.addEventListener('keydown', function (e) {
      if (!e.ctrlKey) return;
      if (e.key === '=' || e.key === '+') { e.preventDefault(); applyFontScale(scale + SCALE_STEP); }
      else if (e.key === '-') { e.preventDefault(); applyFontScale(scale - SCALE_STEP); }
      else if (e.key === '0') { e.preventDefault(); applyFontScale(SCALE_DEFAULT); }
    });
  }
```
(The existing `Ctrl+S` handler in `app.js` is a separate listener and is unaffected.)

- [ ] **Step 5: In `public/styles.css`, append `#font-controls` styles**

Add at the end of the file:
```css
#font-controls { display: flex; align-items: center; gap: 10px; }
#font-controls button {
  background: transparent;
  color: var(--text);
  border: 1px solid var(--border);
  border-radius: 4px;
  padding: 4px 10px;
  cursor: pointer;
  min-width: 34px;
}
#font-controls button:hover:not(:disabled) { background: var(--bg-hover); }
#font-controls button:disabled { opacity: .5; cursor: not-allowed; }
#font-readout { min-width: 44px; text-align: center; color: var(--muted); cursor: pointer; user-select: none; }
```

- [ ] **Step 6: Verify the font-size control**

Run: `node preview.js docs`, open `docs/design.md`, hard-reload (Ctrl+Shift+R), open the ⚙ popover.
Expected:
1. A "Font size" section shows `A−  100%  A+`.
2. Clicking `A+` grows all app text (sidebar, header, preview, and editor when open); the readout climbs 110%, 120%… `A+` disables at 160%.
3. Clicking `A−` shrinks text; disables at 80%.
4. Clicking the `100%`/readout resets to 100%.
5. `Ctrl` `+`/`=` grows, `Ctrl` `-` shrinks, `Ctrl` `0` resets — and none of these trigger the browser's own zoom.
6. Set 130%, reload → still 130% (readout and text both). Theme and font size are independent (changing theme keeps the scale, and vice-versa).
7. No console errors.

- [ ] **Step 7: Commit**

```bash
git add public/index.html public/settings.js public/styles.css
git commit -m "feat: font-size stepper with keyboard shortcuts, persisted"
```

---

## Task 5: No-flash bootstrap + edge-case hardening

Applies saved preferences before first paint (removing the flash) and makes corrupt/missing/out-of-range/unavailable storage degrade gracefully.

**Files:**
- Modify: `public/index.html` (add an inline bootstrap `<script>` in `<head>`, immediately after the `theme-css`/`theme-previews.css` links)

**Interfaces:**
- Consumes: `#hljs-css`, `#theme-css`; the `mdpreview.theme` / `mdpreview.fontScale` keys.
- Produces: correct `href`s + `--font-scale` set on `<html>` before the body renders. The bootstrap is intentionally standalone (it runs before `settings.js` loads), so it inlines its own minimal valid-theme set and light-theme set — a deliberate, documented duplication of the manifest.

- [ ] **Step 1: In `public/index.html`, add the pre-paint bootstrap in `<head>`**

Immediately **after** the three stylesheet links + the `theme-previews.css` link (i.e. after `theme-css` and `theme-previews.css`, before `</head>`), add:
```html
<script>
(function () {
  var VALID = { 'github-dark':1, 'github-light':1, 'dracula':1, 'nord':1, 'solarized-light':1, 'sepia':1 };
  var LIGHT = { 'github-light':1, 'solarized-light':1, 'sepia':1 };
  var t = 'github-dark', s = 1;
  try {
    var st = localStorage.getItem('mdpreview.theme');
    if (VALID[st]) t = st;
    var ss = parseFloat(localStorage.getItem('mdpreview.fontScale'));
    if (isFinite(ss)) s = Math.min(1.6, Math.max(0.8, Math.round(ss * 10) / 10));
  } catch (e) { /* storage unavailable: fall back to defaults */ }
  document.documentElement.style.setProperty('--font-scale', String(s));
  var hljs = document.getElementById('hljs-css');
  var theme = document.getElementById('theme-css');
  if (hljs)  hljs.href  = '/public/hljs-' + (LIGHT[t] ? 'light' : 'dark') + '.css';
  if (theme) theme.href = '/public/themes/' + t + '.css';
})();
</script>
```
This runs synchronously in `<head>` after the link elements exist and before the body paints, so the correct skin/palette/scale are in effect on first paint. (The `settings.js` `initSettings` still runs later to sync the popover UI and in-memory state; its `applyTheme`/`applyFontScale` calls are idempotent with what the bootstrap set.)

- [ ] **Step 2: Verify no-flash + persistence**

Run: `node preview.js docs`. In the popover pick **Dracula** and set **130%**. Hard-reload (Ctrl+Shift+R) several times.
Expected: the page comes up **directly** in Dracula at 130% with no visible flash of the default GitHub-Dark/100% first. The popover shows Dracula selected and "130%".

- [ ] **Step 3: Verify corrupt / out-of-range / unknown storage recovers**

In DevTools Console run each, then hard-reload, and observe:
```js
localStorage.setItem('mdpreview.theme','not-a-theme'); localStorage.setItem('mdpreview.fontScale','oops');
// reload -> app comes up as github-dark @ 100%, no error
localStorage.setItem('mdpreview.fontScale','9');
// reload -> clamped to 160%
localStorage.setItem('mdpreview.fontScale','0.1');
// reload -> clamped to 80%
localStorage.removeItem('mdpreview.theme'); localStorage.removeItem('mdpreview.fontScale');
// reload -> defaults, no error
```
Expected: every case renders a valid theme + in-range scale with no console errors. (After a reload following an invalid value, changing any setting rewrites clean values via `applyTheme`/`applyFontScale`.)

- [ ] **Step 4: Verify storage-unavailable does not crash** (simulates privacy mode)

In DevTools Console, before interacting, run:
```js
Object.defineProperty(window, 'localStorage', { get: function(){ throw new Error('blocked'); } });
```
Then click a theme tile and step the font size.
Expected: theming and font size still work for the session (no persistence); no uncaught errors. (Reload to restore normal `localStorage`.)

- [ ] **Step 5: Commit**

```bash
git add public/index.html
git commit -m "feat: pre-paint settings bootstrap + corrupt-storage hardening"
```

---

## Task 6: Documentation

**Files:**
- Modify: `README.md` (add a short subsection under "Use")

**Interfaces:** none.

- [ ] **Step 1: Add a "Themes & font size" subsection to `README.md`**

After the `### Editor` subsection (ends around line 32), add:
```markdown
### Themes & font size

- Click the **⚙** button in the header to open settings.
- **Theme:** pick from six themes (GitHub Dark, GitHub Light, Dracula, Nord, Solarized Light, Sepia). Each tile previews its own colors and font. The choice applies to the whole app instantly.
- **Font size:** use **A−** / **A+** (or `Ctrl` `+` / `Ctrl` `-`), 80%–160%. Click the percentage (or `Ctrl` `0`) to reset to 100%.
- Both preferences are saved in your browser (`localStorage`) and restored on the next launch. They're independent of each other and apply to every file.
```

- [ ] **Step 2: Verify docs render**

Run: `node preview.js .`, open `README.md` in the preview.
Expected: the new subsection renders correctly (heading, bullets, inline `code`), no broken markdown.

- [ ] **Step 3: Commit**

```bash
git add README.md
git commit -m "docs: document theme selector and font-size control"
```

---

## Regression check (after Task 5, before Task 6)

Confirm the pre-existing features still work under a non-default theme:
- Pick a light theme (e.g. Solarized Light) and open a file; **Edit** → the editor textarea uses the theme colors + scaled monospace font and stays legible.
- Type in the editor → live preview updates; the dirty-dot (●) shows in the theme's warn color.
- Drag-drop / paste an image → still uploads and inserts a reference.
- Save (`Ctrl+S`) → toast appears; save works.
- Edit a watched `.md` on disk → SSE live-reload still refreshes the preview.

---

## Self-Review (performed against the spec)

**Spec coverage:**
- Whole-app scope (sidebar/header/editor/preview) → Task 1 variable-izes fonts/sizes app-wide; skins set app-wide vars. ✓
- Six named themes + GitHub-Dark default → Tasks 1-2. ✓
- Auto light/dark code palette → `hljs-dark`/`hljs-light` + `hljs` field in manifest + bootstrap `LIGHT` set (Tasks 1,2,3,5). ✓
- Approach B (base + per-theme skins, swapped `<link>`) → Task 1 infra, Task 2 data. ✓
- Font-size multiplier, 80–160%/step 10/default 100, buttons + `Ctrl +/-/0`, readout reset → Task 4. ✓
- Gear popover with visual tiles (each in its own theme), radiogroup a11y → Task 3. ✓
- `theme-previews.css` always-loaded (single-swappable-link constraint) → Task 3. ✓
- Two localStorage keys, independent, global → Tasks 3-4. ✓
- No-flash `<head>` bootstrap + validation/clamp → Task 5. ✓
- Edge cases (corrupt/missing/unknown/out-of-range/unavailable, 404 skin fallback, editor readability) → Task 1 fallback `:root`, Task 5 hardening + verifications. ✓
- Manual testing matrix (all six themes, light/dark code, extremes, persistence, corruption, regression) → per-task verifications + regression section. ✓
- Docs → Task 6. ✓
- Out-of-scope items (vendored fonts, per-file themes, custom themes, cross-machine sync) → not implemented. ✓

**Placeholder scan:** no TBD/TODO; every code step contains full code; verifications state exact commands + expected observations. ✓

**Type/name consistency:** `applyTheme`, `applyFontScale`, `clampScale`, `updateScaleUi`, `updateTileSelection`, `buildTiles`, `initSettings`, ids (`settings-btn`, `settings-popover`, `theme-grid`, `font-dec`, `font-readout`, `font-inc`, `hljs-css`, `theme-css`), keys (`mdpreview.theme`, `mdpreview.fontScale`), and scale constants are used identically across Tasks 3-5. Bootstrap's inline `VALID`/`LIGHT` sets match the `THEMES` manifest's ids and `hljs` fields. ✓
