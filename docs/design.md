---
title: md-preview — design spec
date: 2026-05-11
status: approved (pending final user spec review)
---

# md-preview — design spec

A single-folder, install-free Windows markdown previewer and simple editor. Right-click a `.md` file in Windows Explorer (or via Cursor → *Reveal in File Explorer*) and pick **Open in Markdown Preview** to open a dark-themed two-pane browser view of the markdown file and its sibling files.

## Goals

- Zero compile, zero `npm install`. Just `node preview.js <path>`.
- Right-click integration on Windows for `.md` files and folder backgrounds.
- Recursive directory scan on startup; tree of `.md` files in the left pane.
- Rendered markdown in the right pane, dark mode only.
- A simple in-place editor with save-to-disk and live preview.
- Image rendering for paths resolved inside the scan root.
- Drag-drop and clipboard-paste of images into the editor.

## Non-goals (v1)

- Light mode or custom themes.
- Mermaid diagrams, KaTeX math, footnote plugins, table-of-contents generation.
- Editor syntax highlighting or autocomplete (the textarea is plain).
- Image resize / crop / format conversion on upload.
- Auto-cleanup of orphaned images when references are removed.
- Multi-window sync.
- A Cursor / VSCode sidebar-extension version (deliberate follow-up project).

## Architecture

Two processes:

- `preview.js` — single Node 22+ script that scans the directory, serves a tiny HTTP API on `127.0.0.1` at an ephemeral port, watches files, and auto-opens the default browser.
- The browser — a static SPA shell loaded from `public/`, which calls the API to render the tree, fetch markdown, save edits, upload images, and listens to a Server-Sent Events stream for live updates.

No build step. No bundler. All third-party libraries are vendored as static `.min.js` files inside `public/` so the app works offline and without npm.

### Folder layout

```
md-preview/
├── preview.js                  # CLI + HTTP server + dir scan + file watcher + SSE
├── preview.cmd                 # `node "%~dp0preview.js" "%~1"` — what the registry invokes
├── public/
│   ├── index.html              # Two-pane shell
│   ├── app.js                  # Tree, fetch, render, editor, drag-drop, SSE listener
│   ├── styles.css              # Dark mode only
│   ├── marked.min.js           # Vendored markdown parser
│   └── highlight.min.js        # Vendored code highlighting
├── register.cmd                # Generates and imports the .reg with the correct absolute path
├── unregister.cmd              # Removes both context-menu entries
├── docs/
│   └── design.md               # This file
└── README.md                   # How to install, run, uninstall
```

### Runtime flow

1. Windows registry entry runs `preview.cmd "C:\some\path"` (file or folder).
2. `preview.cmd` invokes `node "%~dp0preview.js" "%~1"`.
3. `preview.js`:
   - **File arg** → scan root is the file's parent directory; that file is initially selected.
   - **Folder arg** → scan root is that folder; no file initially selected.
   - **No arg** → scan root is `cwd`.
   - Recursively walks for `.md` / `.markdown` files, skipping `node_modules`, `.git`, `bin`, `obj`, `dist`, `build`.
   - Binds an HTTP server to `127.0.0.1` at port `0` (OS assigns ephemeral port).
   - Starts an `fs.watch` (recursive, persistent) on the scan root, debounced 100ms.
   - Auto-launches the default browser to `http://127.0.0.1:<port>/?file=<initial-rel-path>`.
4. Browser loads `public/index.html` + vendored libs, then talks to the API.

### HTTP API

All paths are relative to the scan root. The server normalizes every incoming `path` parameter via `path.resolve(scanRoot, path)` and rejects anything that does not start with `scanRoot + path.sep`.

| Method | Path                                                          | Purpose                                                                                                       |
|--------|---------------------------------------------------------------|---------------------------------------------------------------------------------------------------------------|
| GET    | `/`                                                           | Serves `public/index.html`.                                                                                   |
| GET    | `/public/*`                                                   | Serves static SPA assets.                                                                                     |
| GET    | `/api/tree`                                                   | JSON tree of `.md` files under the scan root. Folders without any `.md` descendant are omitted.               |
| GET    | `/api/file?path=<rel>`                                        | Raw markdown content (`text/markdown; charset=utf-8`). 404 if missing, 403 if outside scan root.              |
| PUT    | `/api/file?path=<rel>`                                        | Writes UTF-8 markdown body atomically (`<file>.tmp` → rename). 403 if outside scan root or not writable.      |
| GET    | `/api/asset?path=<rel>`                                       | Serves an image binary with correct `Content-Type`. ETag = `<mtime-ms>-<size>`, `Cache-Control: no-cache`.    |
| POST   | `/api/upload?targetMd=<rel-md>&filename=<sanitized>`          | Saves an uploaded image next to the target markdown file, returning `{ "relPath": "<final-name>" }`.          |
| GET    | `/api/events`                                                 | Server-Sent Events stream. Event `file-changed` data is `{"path":"<rel>"}`; `tree-changed` data is `{}`.      |

`/api/asset` also serves videos (`.mp4`, `.m4v`, `.mov`, `.webm`, `.ogv`). These are streamed with HTTP range support (`206`, or `416` for an out-of-bounds range) and no ETag. The client rewrites relative video links to this endpoint and plays them in a `<dialog>`.

Allowed image mime types for `/api/asset` and `/api/upload`: `image/png`, `image/jpeg`, `image/gif`, `image/webp`, `image/svg+xml`, `image/bmp`. Upload size cap: 10 MB; over that → `413 Payload Too Large`.

### Filename sanitization (uploads)

- Strip directory separators (`\` and `/`).
- Strip `..` segments.
- Restrict to `[A-Za-z0-9._-]`; replace runs of disallowed characters with `-`.
- If the result is empty or has no extension, fall back to `image-<YYYYMMDD-HHMMSS>.<ext-from-mime>`.
- Collision: append `-2`, `-3`, … to the stem until the path is free.

### File watching

`fs.watch(scanRoot, { recursive: true })` with a 100ms debounce:

- If the changed path is currently open in the editor with **no** unsaved changes → reload silently, push `file-changed` over SSE.
- If the changed path is open **with** unsaved changes → push `file-changed`; client shows the *"File changed on disk — Reload / Keep my edits"* banner.
- If `.md` files appear or disappear → push `tree-changed`; client re-fetches the tree.

## UI

```
┌─────────────────┬─────────────────────────────────────────────────────────┐
│  scan root      │  foo.md                      [Edit ●]  [Save]           │
│  /notes/        │                                                         │
├─────────────────┼─────────────────────────────────────────────────────────┤
│                 │                                                         │
│  ▾ notes/       │      (read-only preview, full width)                    │
│      foo.md ●   │                                                         │
│      bar.md     │                                                         │
│  ▾ specs/       │                                                         │
│      api.md     │                                                         │
│                 │                                                         │
└─────────────────┴─────────────────────────────────────────────────────────┘
```

Edit mode splits the right pane vertically — textarea on the left half, live-rendered preview on the right half:

```
┌─────────────────┬───────────────────────────┬─────────────────────────────┐
│  tree           │   textarea                │   live preview               │
│                 │   (monospace, word-wrap)  │   (250ms debounce)           │
│                 │                           │                              │
│                 │   drag-drop overlay       │                              │
│                 │   appears on dragenter:   │                              │
│                 │   "Drop image to insert"  │                              │
└─────────────────┴───────────────────────────┴─────────────────────────────┘
```

- **Left pane** (~280px): collapsible tree, `.md` leaves only, selected file highlighted. Title shows the scan-root path.
- **Right pane header**: filename + dirty dot (●) + **Edit** toggle + **Save** button (`Ctrl+S`).
- **Dark theme**: GitHub-dark-inspired palette — `#0d1117` background, `#c9d1d9` text, `#58a6ff` links.
- **Code blocks**: `highlight.js` syntax highlighting in the preview pane only (not in the editor).
- **Images**: after `marked` produces HTML, the client walks `<img>` tags. Relative `src` values are rewritten to `/api/asset?path=<resolved>`, where resolution is done against the open markdown file's directory. Absolute `http(s)://` URLs and `data:` URIs pass through. Paths that resolve outside the scan root are replaced with an inline `<span>` placeholder rendering *"⚠ image outside scan root: <original-src>"* in muted text, so the user can see what's missing and why.

### Editor behavior

- Plain `<textarea>` with `font-family: ui-monospace`. No CodeMirror / Monaco — the moment the textarea actually hurts is the moment we consider swapping it.
- Live preview re-renders 250ms after the last keystroke.
- **Save** (`Ctrl+S` or button) → `PUT /api/file` with the textarea contents → atomic write → dirty flag cleared.
- **External change while dirty** → non-blocking banner: *"File changed on disk. [Reload from disk] [Keep my edits]"*. Never silently overwrite either side.
- **Exit edit mode** with unsaved changes → confirm.
- **Read-only file** (detected server-side via `fs.access(path, fs.constants.W_OK)`, surfaced as a `writable: false` flag on the file response) → Edit toggle is disabled with a tooltip explaining why.

### Drag-drop & paste images

- **Drag over textarea** → dashed accent overlay reading *"Drop image to insert"*.
- **Drop** → `POST /api/upload?targetMd=<current-md>&filename=<original-sanitized>` with the file bytes → on success, insert `![<stem>](<relPath>)` at the current cursor position. Editor becomes dirty. Live preview re-renders.
- **Paste** (`Ctrl+V` in the textarea) → if clipboard has image data, intercept and upload as `pasted-<YYYYMMDD-HHMMSS>.<ext>`; otherwise fall through to normal text paste.
- **Multi-file drop** → uploads run in parallel; references are appended one per line as each upload completes.
- **Failure** (size cap, disallowed type, write error) → toast with the reason; no changes to the textarea.

Images live next to the markdown file. The .md is *not* saved automatically after a drop — the user controls when to persist with `Ctrl+S`. Orphaned images (if the user undoes the reference and never saves a new one) stay on disk; manual cleanup.

## Windows context-menu integration

`register.cmd` generates a `.reg` file in `%TEMP%`, fills in the absolute path to the local `preview.cmd`, imports it with `reg import`, then deletes the temp file. It adds two entries under `HKEY_CURRENT_USER` (no admin elevation required):

- `Software\Classes\SystemFileAssociations\.md\shell\MdPreview` — for `.md` files. Default value: `Open in Markdown Preview`. `command` subkey: `"<full-path-to>\preview.cmd" "%1"`.
- `Software\Classes\Directory\Background\shell\MdPreview` — for the background of a folder (right-click in empty space). Same command, passing `%V` (the folder path).

`unregister.cmd` removes both keys with `reg delete`.

From inside Cursor: right-click the file → *Reveal in File Explorer* → right-click in Explorer → **Open in Markdown Preview**. Two clicks more than a native extension. The sidebar-extension version is a deliberate follow-up.

## Security

- Server binds to `127.0.0.1` only. Never `0.0.0.0`.
- Every path parameter is resolved and verified to live under the scan root. Path-traversal attempts return `403`.
- Upload `Content-Type` is validated against the allow-list before bytes are written.
- SVGs are served via `<img src>`, which sandboxes scripts. SVG content is not inlined into the DOM.
- The HTTP server accepts requests only from `localhost` / loopback (origin not validated beyond that — this is a single-user local tool, not a service).

## Testing strategy

Manual smoke tests for v1; no automated suite yet (will revisit once we feel the pain).

Checklist before declaring v1 done:

1. `node preview.js <some-folder>` opens the browser, tree appears, files render.
2. `node preview.js <some-file.md>` selects that file in the tree on load.
3. `node preview.js` with no arg uses `cwd`.
4. Code blocks highlight in preview.
5. Relative `<img>` paths render; out-of-root paths show the placeholder.
6. Toggle Edit → textarea appears, live preview updates on type, Save persists to disk.
7. Editing a file externally while it's open updates the preview when clean / shows the banner when dirty.
8. Drag-drop a PNG and a JPG into the editor → both saved with correct names, references inserted at cursor.
9. Paste an image from the clipboard → saved as `pasted-<timestamp>.png`, reference inserted.
10. Multi-file drop → all upload, references appear in completion order.
11. Filename collision → second drop becomes `screenshot-2.png`.
12. `register.cmd` writes a working `.reg`, double-click installs both context menu entries, right-clicking a `.md` file or a folder background launches the app.
13. `uninstall-context-menu.reg` cleans both entries.
