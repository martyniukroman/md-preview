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
