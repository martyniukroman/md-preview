#!/usr/bin/env node
'use strict';

const http = require('http');
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const url = require('url');
const { exec } = require('child_process');
const { pipeline } = require('stream');

// -------- Resolve scan root & initial file from CLI args --------

const arg = process.argv[2];
let scanRoot;
let initialFile = null;

(function resolveCliArgs() {
  if (!arg) {
    scanRoot = process.cwd();
    return;
  }
  const abs = path.resolve(arg);
  let stat;
  try { stat = fs.statSync(abs); }
  catch { console.error(`md-preview: path not found: ${abs}`); process.exit(1); }
  if (stat.isDirectory()) {
    scanRoot = abs;
  } else {
    scanRoot = path.dirname(abs);
    initialFile = path.basename(abs);
  }
})();

console.log(`md-preview scan root: ${scanRoot}`);
if (initialFile) console.log(`md-preview initial file: ${initialFile}`);

// -------- Path helpers --------

const SCAN_ROOT_WITH_SEP = scanRoot + path.sep;

function resolveInRoot(rel) {
  // Accept forward or back slashes from the client; normalize to OS.
  const normalized = rel.replace(/\//g, path.sep);
  const abs = path.resolve(scanRoot, normalized);
  if (abs !== scanRoot && !abs.startsWith(SCAN_ROOT_WITH_SEP)) {
    const err = new Error('Path escapes scan root');
    err.code = 'EPATHESCAPE';
    throw err;
  }
  return abs;
}

function toClientPath(abs) {
  return path.relative(scanRoot, abs).split(path.sep).join('/');
}

// -------- Directory scan --------

const SKIP_DIRS = new Set(['node_modules', '.git', 'bin', 'obj', 'dist', 'build', '.next', '.cache']);
const MD_EXTS = new Set(['.md', '.markdown']);

async function buildTree(absDir) {
  let entries;
  try { entries = await fsp.readdir(absDir, { withFileTypes: true }); }
  catch { return null; }

  const children = [];
  for (const e of entries) {
    if (e.name.startsWith('.') && e.name !== '.md' && e.name !== '.markdown') {
      if (SKIP_DIRS.has(e.name)) continue;
      // Hide other dot-files/dot-dirs by default.
      continue;
    }
    if (e.isDirectory()) {
      if (SKIP_DIRS.has(e.name)) continue;
      const childAbs = path.join(absDir, e.name);
      const sub = await buildTree(childAbs);
      if (sub && sub.children.length > 0) {
        children.push({
          type: 'dir',
          name: e.name,
          path: toClientPath(childAbs),
          children: sub.children,
        });
      }
    } else if (e.isFile()) {
      const ext = path.extname(e.name).toLowerCase();
      if (!MD_EXTS.has(ext)) continue;
      const fileAbs = path.join(absDir, e.name);
      children.push({
        type: 'file',
        name: e.name,
        path: toClientPath(fileAbs),
      });
    }
  }
  children.sort((a, b) => {
    if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
  return { children };
}

// -------- Static file mime --------

const STATIC_MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css':  'text/css; charset=utf-8',
  '.js':   'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg':  'image/svg+xml',
};

const IMAGE_MIME = {
  '.png':  'image/png',
  '.jpg':  'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif':  'image/gif',
  '.webp': 'image/webp',
  '.svg':  'image/svg+xml',
  '.bmp':  'image/bmp',
};
const ALLOWED_IMAGE_TYPES = new Set(Object.values(IMAGE_MIME));

// Keep in sync with VIDEO_EXT in public/app.js.
const VIDEO_MIME = {
  '.mp4':  'video/mp4',
  '.m4v':  'video/mp4',
  '.mov':  'video/quicktime',
  '.webm': 'video/webm',
  '.ogv':  'video/ogg',
};

// -------- Upload sanitization --------

function extFromMime(mime) {
  for (const [ext, m] of Object.entries(IMAGE_MIME)) if (m === mime) return ext;
  return '.bin';
}

function sanitizeFilename(name, mime) {
  let s = (name || '').toString();
  s = s.replace(/[\\/]/g, '');                 // strip separators
  s = s.replace(/\.\.+/g, '');                 // strip .. runs
  s = s.replace(/[^A-Za-z0-9._-]+/g, '-');     // restrict alphabet
  s = s.replace(/^-+|-+$/g, '');                // trim leading/trailing dashes
  // Use a simple split on the last '.' rather than path.parse, which has
  // platform-dependent behaviour for names like '.png' (dotfile on POSIX vs
  // extension-only on Windows).
  const dotIdx = s.lastIndexOf('.');
  const stem = dotIdx > 0 ? s.slice(0, dotIdx) : (dotIdx === -1 ? s : '');
  const ext  = dotIdx > 0 ? s.slice(dotIdx) : (dotIdx === -1 ? extFromMime(mime) : extFromMime(mime));
  if (!stem) {
    const ts = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+/, '').replace('T', '-');
    return `image-${ts}${ext}`;
  }
  return `${stem}${ext}`;
}

async function dedupPath(absDir, baseName) {
  const dotIdx = baseName.lastIndexOf('.');
  const stem = dotIdx > 0 ? baseName.slice(0, dotIdx) : baseName;
  const ext  = dotIdx > 0 ? baseName.slice(dotIdx) : '';
  let candidate = baseName;
  let i = 2;
  while (true) {
    try { await fsp.access(path.join(absDir, candidate)); }
    catch { return candidate; }
    candidate = `${stem}-${i}${ext}`;
    i++;
  }
}

async function serveStatic(req, res, relUnderPublic) {
  const safe = relUnderPublic.replace(/[/\\]+/g, '/').replace(/^\/+/, '');
  if (safe.includes('..')) { res.writeHead(403).end('Forbidden'); return; }
  const abs = path.join(__dirname, 'public', safe);
  try {
    const data = await fsp.readFile(abs);
    const ext = path.extname(abs).toLowerCase();
    res.writeHead(200, { 'Content-Type': STATIC_MIME[ext] || 'application/octet-stream' });
    res.end(data);
  } catch {
    res.writeHead(404).end('Not Found');
  }
}

// -------- Video streaming --------

// Parses a single-range "Range" header. Returns null when the header is absent or
// not a form we support (serve the whole file), or { start, end } inclusive.
// An out-of-bounds range comes back as { invalid: true }.
function parseRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec((header || '').trim());
  if (!m || (!m[1] && !m[2])) return null;
  let start, end;
  if (!m[1]) {                                  // "bytes=-N": last N bytes
    const n = Number(m[2]);
    if (n === 0) return { invalid: true };
    start = Math.max(0, size - n);
    end = size - 1;
  } else {
    start = Number(m[1]);
    if (m[2] && Number(m[2]) < start) return null;
    end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  }
  return start >= size ? { invalid: true } : { start, end };
}

// Streams rather than buffering, since videos can be gigabytes. Range support is
// what lets the browser seek.
async function serveVideo(req, res, abs, mime) {
  let stat;
  try { stat = await fsp.stat(abs); }
  catch (e) {
    res.writeHead(e.code === 'ENOENT' ? 404 : 500).end(e.code === 'ENOENT' ? 'Not Found' : 'Server error');
    return;
  }
  if (!stat.isFile()) { res.writeHead(404).end('Not Found'); return; }

  const range = parseRange(req.headers.range, stat.size);
  if (range && range.invalid) {
    res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` }).end();
    return;
  }
  const headers = {
    'Content-Type': mime,
    'Cache-Control': 'no-cache',
    'Accept-Ranges': 'bytes',
    'Content-Length': range ? range.end - range.start + 1 : stat.size,
  };
  if (range) headers['Content-Range'] = `bytes ${range.start}-${range.end}/${stat.size}`;
  res.writeHead(range ? 206 : 200, headers);
  if (stat.size === 0) { res.end(); return; }
  // Seeking or closing the player aborts the request; pipeline closes the file.
  pipeline(fs.createReadStream(abs, range || {}), res, () => {});
}

// -------- HTTP routing --------

const server = http.createServer(async (req, res) => {
  try {
    const u = url.parse(req.url, true);
    const pathname = decodeURIComponent(u.pathname || '/');

    if (req.method === 'GET' && pathname === '/') {
      return serveStatic(req, res, 'index.html');
    }
    if (req.method === 'GET' && pathname.startsWith('/public/')) {
      return serveStatic(req, res, pathname.slice('/public/'.length));
    }
    if (req.method === 'GET' && pathname === '/api/initial') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({
        scanRoot,
        initialFile,
      }));
    }

    if (req.method === 'GET' && pathname === '/api/tree') {
      const tree = await buildTree(scanRoot);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify(tree || { children: [] }));
    }

    if (req.method === 'GET' && pathname === '/api/file') {
      const rel = (u.query.path || '').toString();
      if (!rel) { res.writeHead(400).end('Missing path'); return; }
      let abs;
      try { abs = resolveInRoot(rel); }
      catch { res.writeHead(403).end('Forbidden'); return; }
      let content, writable = false;
      try {
        content = await fsp.readFile(abs, 'utf8');
      } catch (e) {
        res.writeHead(e.code === 'ENOENT' ? 404 : 500).end(e.code === 'ENOENT' ? 'Not Found' : 'Server error');
        return;
      }
      try { await fsp.access(abs, fs.constants.W_OK); writable = true; } catch { writable = false; }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ path: rel, content, writable }));
    }

    if (req.method === 'GET' && pathname === '/api/asset') {
      const rel = (u.query.path || '').toString();
      if (!rel) { res.writeHead(400).end('Missing path'); return; }
      let abs;
      try { abs = resolveInRoot(rel); }
      catch { res.writeHead(403).end('Forbidden'); return; }
      const ext = path.extname(abs).toLowerCase();
      if (VIDEO_MIME[ext]) return serveVideo(req, res, abs, VIDEO_MIME[ext]);
      const mime = IMAGE_MIME[ext];
      if (!mime) { res.writeHead(415).end('Unsupported Media Type'); return; }
      let stat, data;
      try {
        stat = await fsp.stat(abs);
        data = await fsp.readFile(abs);
      } catch (e) {
        res.writeHead(e.code === 'ENOENT' ? 404 : 500).end(e.code === 'ENOENT' ? 'Not Found' : 'Server error');
        return;
      }
      const etag = `"${stat.mtimeMs}-${stat.size}"`;
      if (req.headers['if-none-match'] === etag) { res.writeHead(304).end(); return; }
      res.writeHead(200, {
        'Content-Type': mime,
        'Cache-Control': 'no-cache',
        'ETag': etag,
        'Content-Length': data.length,
      });
      return res.end(data);
    }

    if (req.method === 'PUT' && pathname === '/api/file') {
      const rel = (u.query.path || '').toString();
      if (!rel) { res.writeHead(400).end('Missing path'); return; }
      let abs;
      try { abs = resolveInRoot(rel); }
      catch { res.writeHead(403).end('Forbidden'); return; }
      // Refuse to create new files via PUT — only edit existing ones.
      try { await fsp.access(abs, fs.constants.W_OK); }
      catch { res.writeHead(403).end('Not writable'); return; }
      const chunks = [];
      let total = 0;
      const MAX = 20 * 1024 * 1024; // 20 MB safety cap on markdown body
      req.on('data', (c) => {
        total += c.length;
        if (total > MAX) {
          req.destroy();
          if (!res.headersSent) res.writeHead(413).end('Payload Too Large');
          return;
        }
        chunks.push(c);
      });
      req.on('end', async () => {
        try {
          const body = Buffer.concat(chunks).toString('utf8');
          const tmp = abs + '.tmp';
          await fsp.writeFile(tmp, body, 'utf8');
          await fsp.rename(tmp, abs);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true }));
        } catch (e) {
          if (!res.headersSent) res.writeHead(500).end('Server error: ' + e.message);
        }
      });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/upload') {
      const targetMd = (u.query.targetMd || '').toString();
      const rawName  = (u.query.filename || '').toString();
      const mime = (req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      if (!ALLOWED_IMAGE_TYPES.has(mime)) { res.writeHead(415).end('Unsupported Media Type'); return; }
      if (!targetMd) { res.writeHead(400).end('Missing targetMd'); return; }
      let targetAbs;
      try { targetAbs = resolveInRoot(targetMd); }
      catch { res.writeHead(403).end('Forbidden'); return; }
      const targetDir = path.dirname(targetAbs);
      const cleanName = sanitizeFilename(rawName, mime);
      const finalName = await dedupPath(targetDir, cleanName);
      const finalAbs  = path.join(targetDir, finalName);
      // Confirm the final destination still lives under scan root.
      try { resolveInRoot(toClientPath(finalAbs)); }
      catch { res.writeHead(403).end('Forbidden'); return; }
      const MAX = 10 * 1024 * 1024;
      const chunks = [];
      let total = 0;
      let aborted = false;
      req.on('data', (c) => {
        if (aborted) return;
        total += c.length;
        if (total > MAX) {
          aborted = true;
          req.destroy();
          if (!res.headersSent) res.writeHead(413).end('Payload Too Large');
          return;
        }
        chunks.push(c);
      });
      req.on('end', async () => {
        if (aborted) return;
        try {
          const buf = Buffer.concat(chunks);
          const tmp = finalAbs + '.tmp';
          await fsp.writeFile(tmp, buf);
          await fsp.rename(tmp, finalAbs);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ relPath: finalName }));
        } catch (e) {
          if (!res.headersSent) res.writeHead(500).end('Server error: ' + e.message);
        }
      });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/events') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        'Connection': 'keep-alive',
      });
      res.write(':connected\n\n');
      sseClients.add(res);
      everHadClient = true;
      cancelShutdown();
      const keepalive = setInterval(() => {
        try { res.write(':keepalive\n\n'); } catch { /* ignore */ }
      }, 30000);
      req.on('close', () => {
        clearInterval(keepalive);
        sseClients.delete(res);
        scheduleShutdownIfIdle();
      });
      return; // don't fall through
    }

    res.writeHead(404).end('Not Found');
  } catch (err) {
    console.error('Request error:', err);
    if (!res.headersSent) res.writeHead(500).end('Server error');
  }
});

// -------- SSE clients --------

const sseClients = new Set();

function broadcast(event, payload) {
  const msg = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of sseClients) {
    try { res.write(msg); } catch { /* will be cleaned up on close */ }
  }
}

// -------- Auto-shutdown when browser closes --------

let everHadClient = false;
let shutdownTimer = null;
const SHUTDOWN_GRACE_MS = 5000;   // grace for tab reload
const STARTUP_TIMEOUT_MS = 30000; // give the browser this long to ever connect

function cancelShutdown() {
  if (shutdownTimer) { clearTimeout(shutdownTimer); shutdownTimer = null; }
}

function scheduleShutdownIfIdle() {
  if (sseClients.size > 0 || shutdownTimer) return;
  shutdownTimer = setTimeout(() => {
    if (sseClients.size === 0) {
      console.log('md-preview: no clients, shutting down.');
      process.exit(0);
    }
  }, SHUTDOWN_GRACE_MS);
}

setTimeout(() => {
  if (!everHadClient) {
    console.log('md-preview: no client connected within startup timeout, shutting down.');
    process.exit(0);
  }
}, STARTUP_TIMEOUT_MS).unref();

// -------- File watcher --------

let watchTimer = null;
const pendingChanges = new Set();

function scheduleFlush() {
  if (watchTimer) return;
  watchTimer = setTimeout(() => {
    watchTimer = null;
    const changes = Array.from(pendingChanges);
    pendingChanges.clear();
    let treeChanged = false;
    for (const rel of changes) {
      const ext = path.extname(rel).toLowerCase();
      if (MD_EXTS.has(ext)) {
        // Check existence to know if it's an add/remove vs a content change.
        fs.access(path.resolve(scanRoot, rel), (err) => {
          if (err) {
            broadcast('tree-changed', {});
          } else {
            broadcast('file-changed', { path: rel.split(path.sep).join('/') });
          }
        });
      } else {
        // Non-md change (probably an image) → notify the file-changed channel; the
        // client will re-render the open file so embedded images refresh.
        broadcast('file-changed', { path: rel.split(path.sep).join('/') });
      }
      // Heuristic: if the file is missing now, the tree probably changed.
      try { fs.statSync(path.resolve(scanRoot, rel)); }
      catch { treeChanged = true; }
    }
    if (treeChanged) broadcast('tree-changed', {});
  }, 100);
}

try {
  fs.watch(scanRoot, { recursive: true, persistent: true }, (eventType, filename) => {
    if (!filename) return;
    // Skip noise inside SKIP_DIRS.
    const top = filename.split(path.sep)[0];
    if (SKIP_DIRS.has(top)) return;
    pendingChanges.add(filename);
    scheduleFlush();
  });
} catch (err) {
  console.warn('md-preview: recursive watch unavailable —', err.message);
}

// -------- Start + open browser --------

server.listen(0, '127.0.0.1', () => {
  const { port } = server.address();
  let target = `http://127.0.0.1:${port}/`;
  if (initialFile) target += `?file=${encodeURIComponent(initialFile)}`;
  console.log(`md-preview listening on ${target}`);
  exec(`cmd /c start "" "${target}"`);
});
