# md-preview

A single-folder Windows markdown previewer and simple editor. No compile step, no `npm install`. Run with the Node 22+ that's already on your machine.

## Install

1. Place the `md-preview` folder somewhere stable on disk (e.g., `C:\md-preview`).
2. Make sure Node 22+ is on `PATH`:

   ```powershell
   node --version
   ```

3. Install the Windows context-menu entries (current user only — no admin required):

   ```powershell
   & "C:\md-preview\register.cmd"
   ```

## Use

- **From Windows Explorer**: right-click any `.md` / `.markdown` file → **Open in Markdown Preview**. Or right-click the empty area inside a folder → same item to open that folder as the scan root.
- **From Cursor**: right-click the file in the sidebar → **Reveal in File Explorer** → right-click → **Open in Markdown Preview**.
- **From a terminal** (for debugging — shows server logs): `node C:\md-preview\preview.js <path-to-file-or-folder>`. With no argument it uses the current directory.

When launched via the right-click menu, the Node process runs hidden (no console window). It opens your default browser to `http://127.0.0.1:<random-port>/` and **auto-shuts-down** about 5 seconds after the last browser tab is closed. If the browser never connects within 30 seconds of startup, the server exits on its own.

### Editor

- Click **Edit** in the header to enter edit mode. The right pane splits into textarea (left) and live preview (right).
- Save with `Ctrl+S` or the Save button. Writes are atomic.
- Drag-drop or paste images directly into the textarea. They're saved next to the markdown file, and a `![alt](filename)` reference is inserted at the cursor. Image size cap: 10 MB; allowed types: PNG, JPG, GIF, WEBP, SVG, BMP.

### Themes & font size

- Click the **⚙** button in the header to open settings.
- **Theme:** pick from six themes (GitHub Dark, GitHub Light, Dracula, Nord, Solarized Light, Sepia). Each tile previews its own colors and font. The choice applies to the whole app instantly.
- **Font size:** use **A−** / **A+** (or `Ctrl` `+` / `Ctrl` `-`), 80%–160%. Click the percentage (or `Ctrl` `0`) to reset to 100%.
- Both preferences are saved in your browser (`localStorage`) and restored on the next launch. They're independent of each other and apply to every file.

### Image rendering rules

- Relative paths resolve against the open markdown file's directory.
- Images must live inside the scan root. References that resolve outside show a placeholder.
- Absolute `http(s)://` and `data:` URLs pass through untouched.

### Video links

- Click a relative link to a video (e.g. `[Part 1](<videos/part 1.mp4>)`) to play it in the page, with seeking. `Ctrl`+click opens it in its own tab.
- Supported files: MP4, M4V, MOV, WEBM, OGV. Playback depends on the codecs your browser supports.
- Like images, videos must live inside the scan root.

## Uninstall

```powershell
& "C:\md-preview\unregister.cmd"
```

Then delete the folder if you want to remove the app entirely.

## Troubleshooting

- **"Open in Markdown Preview" doesn't appear**: re-run `register.cmd`. Confirm the file extension is `.md` or `.markdown`. Restart Explorer (`taskkill /f /im explorer.exe && start explorer.exe`) if it persists.
- **Browser doesn't auto-open**: copy the `http://127.0.0.1:<port>/` URL from the terminal and open it manually.
- **Port conflict**: the server uses an ephemeral port (OS-chosen), so collisions shouldn't happen. If they do, kill any stale Node processes and re-launch.
- **Live reload misses a change**: `fs.watch` recursive on Windows can occasionally drop events on very busy trees. Reload the browser tab.

## Layout

```
md-preview/
├── preview.js              # The server (HTTP + SSE + file watcher + auto-shutdown)
├── launch.vbs              # Hidden-window launcher used by the registry entry
├── preview.cmd             # Terminal launcher (for debugging — keeps the console visible)
├── public/                 # SPA assets, vendored libraries
├── register.cmd            # Install Windows context-menu entries (points at launch.vbs)
├── unregister.cmd          # Remove them
├── docs/design.md          # Design spec
└── README.md               # This file
```
