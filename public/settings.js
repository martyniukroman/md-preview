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
  var K_SCALE = 'mdpreview.fontScale';
  var SCALE_MIN = 0.8, SCALE_MAX = 1.6, SCALE_STEP = 0.1, SCALE_DEFAULT = 1;

  var theme = DEFAULT_THEME;
  var scale = SCALE_DEFAULT;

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

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initSettings);
  else initSettings();
})();
