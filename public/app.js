(function () {
  'use strict';

  const state = {
    scanRoot: '',
    initialFile: null,
    currentFile: null,
    tree: null,
    collapsed: new Set(),
    editing: false,
    dirty: false,
    currentContent: '',
    currentWritable: false,
  };

  const $ = (id) => document.getElementById(id);

  // ---- Tree ----

  function makeNode(node) {
    const li = document.createElement('li');
    if (node.type === 'dir') {
      const span = document.createElement('span');
      span.className = 'dir';
      span.textContent = '▾ ' + node.name;
      span.addEventListener('click', () => {
        const collapsed = li.classList.toggle('collapsed');
        span.textContent = (collapsed ? '▸ ' : '▾ ') + node.name;
        if (collapsed) state.collapsed.add(node.path); else state.collapsed.delete(node.path);
      });
      li.appendChild(span);
      const ul = document.createElement('ul');
      for (const child of node.children) ul.appendChild(makeNode(child));
      li.appendChild(ul);
      if (state.collapsed.has(node.path)) {
        li.classList.add('collapsed');
        span.textContent = '▸ ' + node.name;
      }
    } else {
      const span = document.createElement('span');
      span.className = 'file';
      span.dataset.path = node.path;
      span.textContent = node.name;
      span.addEventListener('click', () => selectFile(node.path));
      li.appendChild(span);
    }
    return li;
  }

  async function loadTree() {
    const r = await fetch('/api/tree');
    state.tree = await r.json();
    const root = $('tree');
    root.innerHTML = '';
    const ul = document.createElement('ul');
    for (const child of state.tree.children) ul.appendChild(makeNode(child));
    root.appendChild(ul);
    highlightCurrent();
  }

  function highlightCurrent() {
    document.querySelectorAll('#tree .file').forEach((el) => {
      el.classList.toggle('active', el.dataset.path === state.currentFile);
    });
  }

  // ---- Markdown rendering ----

  marked.setOptions({
    gfm: true,
    breaks: false,
  });

  function rewriteImages(rootEl, mdRelPath) {
    const mdDir = mdRelPath.includes('/') ? mdRelPath.slice(0, mdRelPath.lastIndexOf('/') + 1) : '';
    rootEl.querySelectorAll('img').forEach((img) => {
      const src = img.getAttribute('src') || '';
      if (/^(https?:|data:)/i.test(src)) return; // pass-through
      // Resolve relative to the markdown file's directory.
      const joined = (mdDir + src).split('/');
      const stack = [];
      for (const seg of joined) {
        if (seg === '' || seg === '.') continue;
        if (seg === '..') {
          if (stack.length === 0) { stack.push('..'); break; } // escapes scan root
          stack.pop();
        } else stack.push(seg);
      }
      if (stack[0] === '..') {
        const span = document.createElement('span');
        span.className = 'img-missing';
        span.textContent = `⚠ image outside scan root: ${src}`;
        img.replaceWith(span);
        return;
      }
      img.src = '/api/asset?path=' + encodeURIComponent(stack.join('/'));
      img.loading = 'lazy';
    });
  }

  // ---- Video links ----

  // Keep in sync with VIDEO_MIME in preview.js.
  const VIDEO_EXT = /\.(mp4|m4v|mov|webm|ogv)$/i;

  // Points relative links to video files at the asset endpoint and plays them in
  // an overlay. Ctrl/middle-click still opens the video in its own tab.
  function rewriteVideoLinks(rootEl, mdRelPath) {
    const mdDir = mdRelPath.slice(0, mdRelPath.lastIndexOf('/') + 1);
    rootEl.querySelectorAll('a[href]').forEach((a) => {
      const href = a.getAttribute('href');
      if (/^([a-z][a-z0-9+.-]*:|\/|#)/i.test(href)) return; // absolute or in-page
      let rel;
      try { rel = decodeURIComponent(href.replace(/[?#].*$/, '')); } catch { return; }
      if (!VIDEO_EXT.test(rel)) return;
      // The server resolves ".." and rejects anything outside the scan root.
      a.href = '/api/asset?path=' + encodeURIComponent(mdDir + rel);
      a.addEventListener('click', (e) => {
        if (e.ctrlKey || e.shiftKey || e.metaKey || e.altKey) return;
        e.preventDefault();
        openVideo(a.href, a.textContent);
      });
    });
  }

  function openVideo(src, title) {
    $('video-title').textContent = title;
    const player = $('video-player');
    player.src = src;
    $('video-dialog').showModal();
    player.play().catch(() => { /* autoplay blocked: the controls still work */ });
  }

  $('video-player').addEventListener('error', () => {
    if (!$('video-dialog').open) return;
    $('video-dialog').close(); // the toast would be hidden behind the dialog
    showToast('Could not play this video', true);
  });
  $('video-close').addEventListener('click', () => $('video-dialog').close());
  $('video-dialog').addEventListener('click', (e) => {
    if (e.target === $('video-dialog')) $('video-dialog').close(); // backdrop
  });
  $('video-dialog').addEventListener('close', () => {
    // 'close' fires a frame late, by which time another video may be open.
    if ($('video-dialog').open) return;
    const player = $('video-player');
    player.pause();
    player.removeAttribute('src');
    player.load(); // drops the connection so the file isn't held open
  });

  function renderMarkdown(md, mdRelPath) {
    const html = marked.parse(md);
    const preview = $('preview');
    preview.innerHTML = html;
    preview.querySelectorAll('pre code').forEach((block) => {
      try { hljs.highlightElement(block); } catch (_) { /* unknown lang */ }
    });
    rewriteImages(preview, mdRelPath || '');
    rewriteVideoLinks(preview, mdRelPath || '');
  }

  // ---- File selection ----

  async function selectFile(p) {
    if (state.dirty && !confirm('You have unsaved changes. Discard and switch files?')) return;
    state.currentFile = p;
    state.dirty = false;
    state.editing = false;
    $('editor-wrap').hidden = true;
    $('content').classList.remove('editing');
    $('edit-toggle').textContent = 'Edit';
    highlightCurrent();
    history.replaceState(null, '', '?file=' + encodeURIComponent(p));
    const preview = $('preview');
    preview.classList.add('loading');
    const r = await fetch('/api/file?path=' + encodeURIComponent(p));
    if (!r.ok) {
      preview.textContent = `Failed to load: ${r.status} ${r.statusText}`;
      preview.classList.remove('loading');
      return;
    }
    const data = await r.json();
    state.currentContent = data.content;
    state.currentWritable = data.writable;
    renderMarkdown(data.content, p);
    preview.classList.remove('loading');
    $('edit-toggle').disabled = !data.writable;
    $('edit-toggle').title = data.writable ? '' : 'File is read-only';
    refreshDirtyUi();
  }

  // ---- SSE / live reload ----

  function connectSse() {
    const es = new EventSource('/api/events');
    es.addEventListener('file-changed', (ev) => {
      const data = JSON.parse(ev.data);
      if (!state.currentFile) return;
      if (data.path === state.currentFile) {
        if (state.editing && state.dirty) {
          showConflictBanner();
        } else {
          reloadCurrent();
        }
      } else {
        // The change is to some other file (e.g. an image used by the open markdown).
        // Force a re-render so img ETags refresh — but only if not editing.
        if (!state.editing) reloadCurrent();
      }
    });
    es.addEventListener('tree-changed', () => loadTree());
    es.onerror = () => {
      // Auto-reconnect handled by EventSource; nothing to do.
    };
  }

  async function reloadCurrent() {
    if (!state.currentFile) return;
    const r = await fetch('/api/file?path=' + encodeURIComponent(state.currentFile));
    if (!r.ok) return;
    const data = await r.json();
    state.currentContent = data.content;
    state.currentWritable = data.writable;
    renderMarkdown(data.content, state.currentFile);
    if (state.editing && !state.dirty) {
      $('editor').value = data.content;
    }
  }

  function showConflictBanner() {
    const banner = $('conflict-banner');
    banner.innerHTML = '';
    banner.append('File changed on disk.');
    const reload = document.createElement('button');
    reload.textContent = 'Reload from disk';
    reload.addEventListener('click', () => { state.dirty = false; reloadCurrent(); banner.hidden = true; refreshDirtyUi(); });
    banner.appendChild(reload);
    const keep = document.createElement('button');
    keep.textContent = 'Keep my edits';
    keep.addEventListener('click', () => { banner.hidden = true; });
    banner.appendChild(keep);
    banner.hidden = false;
  }

  // ---- Editor ----

  let livePreviewTimer = null;

  function setEditing(on) {
    state.editing = on;
    $('content').classList.toggle('editing', on);
    $('editor-wrap').hidden = !on;
    $('edit-toggle').textContent = on ? 'Done' : 'Edit';
    if (on) {
      $('editor').value = state.currentContent;
      $('editor').focus();
    }
  }

  function refreshDirtyUi() {
    const dot = state.dirty ? ' ●' : '';
    const base = state.currentFile || '(no file selected)';
    $('current-file').textContent = base + dot;
    $('save-btn').disabled = !state.dirty || !state.currentWritable;
    document.querySelectorAll('#tree .file').forEach((el) => {
      el.classList.toggle('dirty', el.dataset.path === state.currentFile && state.dirty);
    });
  }

  function onEditorInput() {
    state.dirty = $('editor').value !== state.currentContent;
    refreshDirtyUi();
    clearTimeout(livePreviewTimer);
    livePreviewTimer = setTimeout(() => {
      renderMarkdown($('editor').value, state.currentFile);
    }, 250);
  }

  async function saveCurrent() {
    if (!state.currentFile || !state.dirty) return;
    const body = $('editor').value;
    const r = await fetch('/api/file?path=' + encodeURIComponent(state.currentFile), {
      method: 'PUT',
      headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
      body,
    });
    if (!r.ok) {
      showToast('Save failed: ' + r.status + ' ' + r.statusText, true);
      return;
    }
    state.currentContent = body;
    state.dirty = false;
    refreshDirtyUi();
    showToast('Saved');
  }

  function attemptToggleEdit() {
    if (state.editing && state.dirty) {
      if (!confirm('You have unsaved changes. Discard?')) return;
      state.dirty = false;
      $('editor').value = state.currentContent;
      renderMarkdown(state.currentContent, state.currentFile);
      refreshDirtyUi();
    }
    setEditing(!state.editing);
  }

  // ---- Toast ----

  let toastTimer = null;
  function showToast(msg, isError) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.toggle('error', !!isError);
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 2500);
  }

  // ---- Uploads (drag-drop + paste) ----

  const ALLOWED_UPLOAD_TYPES = new Set([
    'image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/svg+xml', 'image/bmp',
  ]);

  function insertAtCursor(ta, text) {
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    ta.value = ta.value.slice(0, start) + text + ta.value.slice(end);
    const caret = start + text.length;
    ta.setSelectionRange(caret, caret);
    ta.dispatchEvent(new Event('input'));
  }

  async function uploadOne(file, filenameOverride) {
    if (!ALLOWED_UPLOAD_TYPES.has(file.type)) {
      showToast(`Skipped ${file.name}: unsupported type ${file.type}`, true);
      return null;
    }
    if (file.size > 10 * 1024 * 1024) {
      showToast(`Skipped ${file.name}: exceeds 10 MB`, true);
      return null;
    }
    const filename = filenameOverride || file.name;
    const qs = `targetMd=${encodeURIComponent(state.currentFile)}&filename=${encodeURIComponent(filename)}`;
    const r = await fetch('/api/upload?' + qs, {
      method: 'POST',
      headers: { 'Content-Type': file.type },
      body: file,
    });
    if (!r.ok) {
      showToast(`Upload failed: ${r.status} ${r.statusText}`, true);
      return null;
    }
    const data = await r.json();
    return data.relPath;
  }

  function attachDragDrop() {
    const ta = $('editor');
    const overlay = $('drop-overlay');
    const wrap = $('editor-wrap');
    let dragDepth = 0;
    const isFileDrag = (e) => e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files');
    window.addEventListener('dragenter', (e) => {
      if (!isFileDrag(e)) return;
      e.preventDefault();
      dragDepth++;
      if (state.editing && state.currentFile) overlay.hidden = false;
    });
    window.addEventListener('dragover', (e) => {
      if (!isFileDrag(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = state.editing && state.currentFile ? 'copy' : 'none';
    });
    window.addEventListener('dragleave', (e) => {
      if (!isFileDrag(e)) return;
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) overlay.hidden = true;
    });
    wrap.addEventListener('drop', async (e) => {
      e.preventDefault();
      dragDepth = 0;
      overlay.hidden = true;
      if (!state.editing || !state.currentFile) return;
      const files = Array.from(e.dataTransfer.files || []);
      if (files.length === 0) return;
      // Upload in parallel, insert each reference as it lands.
      await Promise.all(files.map(async (f) => {
        const rel = await uploadOne(f);
        if (rel) {
          const stem = rel.replace(/\.[^.]+$/, '');
          insertAtCursor(ta, `\n![${stem}](${rel})\n`);
        }
      }));
    });
    // Catch drops outside the editor so the browser doesn't navigate to the file.
    window.addEventListener('drop', (e) => {
      e.preventDefault();
      dragDepth = 0;
      overlay.hidden = true;
    });
    ta.addEventListener('paste', async (e) => {
      if (!state.editing || !state.currentFile) return;
      const items = Array.from(e.clipboardData?.items || []);
      const imageItems = items.filter((it) => it.kind === 'file' && it.type.startsWith('image/'));
      if (imageItems.length === 0) return; // let normal text paste happen
      e.preventDefault();
      await Promise.all(imageItems.map(async (it) => {
        const file = it.getAsFile();
        if (!file) return;
        const ext = '.' + (file.type.split('/')[1] || 'png').replace('svg+xml', 'svg');
        const ts = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+/, '').replace('T', '-');
        const filename = `pasted-${ts}${ext}`;
        const rel = await uploadOne(file, filename);
        if (rel) {
          const stem = rel.replace(/\.[^.]+$/, '');
          insertAtCursor(ta, `\n![${stem}](${rel})\n`);
        }
      }));
    });
  }

  // ---- Init ----

  async function init() {
    const r = await fetch('/api/initial');
    const data = await r.json();
    state.scanRoot = data.scanRoot;
    state.initialFile = data.initialFile;
    $('sidebar-title').textContent = state.scanRoot;
    await loadTree();
    const params = new URLSearchParams(location.search);
    const wanted = params.get('file') || state.initialFile;
    if (wanted) selectFile(wanted);
    attachDragDrop();
    connectSse();
  }

  init().catch((err) => {
    $('current-file').textContent = 'init failed: ' + err.message;
  });

  $('edit-toggle').addEventListener('click', attemptToggleEdit);
  $('save-btn').addEventListener('click', saveCurrent);
  $('editor').addEventListener('input', onEditorInput);
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.key.toLowerCase() === 's') {
      e.preventDefault();
      saveCurrent();
    }
  });
  window.addEventListener('beforeunload', (e) => {
    if (state.dirty) { e.preventDefault(); e.returnValue = ''; }
  });
})();
