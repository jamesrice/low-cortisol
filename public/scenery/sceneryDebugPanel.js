/**
 * Collapsible Real-Time Visual & Physics Debugging Panel for Scenery.
 *
 * Loaded dynamically ONLY in local Vite dev (`npm run dev`) or when `?debug=1` is passed,
 * ensuring zero bundle/DOM/CPU impact on production users.
 */

import {
  BUILTIN_SCENERY_PRESETS,
  FACTORY_SCENERY_CONFIG,
  parseImportedPresetJson,
  sanitizeSingleLandscapeConfig,
  SCENERY_PARAMETER_GROUPS,
  serializeLockedConfigBlock,
} from './sceneryConfig.js';
import { SCENERY_SETTINGS, SETTING_IDS } from './sceneryLogic.js';

const STORAGE_PRESETS_KEY = 'low_cortisol_scenery_presets_v1';

function loadSavedPresets() {
  try {
    const raw = window.localStorage.getItem(STORAGE_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeSavedPresets(list) {
  try {
    window.localStorage.setItem(STORAGE_PRESETS_KEY, JSON.stringify(list));
  } catch {}
}

function injectDebugStyles() {
  if (document.getElementById('scenery-debug-styles')) return;
  const style = document.createElement('style');
  style.id = 'scenery-debug-styles';
  style.textContent = `
    body.vcam-clean #scenery-debug-panel,
    body.vcam-clean #scenery-ab-curtain,
    #scenery-debug-panel.is-hidden {
      display: none !important;
    }

    #scenery-debug-panel {
      position: fixed;
      top: 60px;
      right: 16px;
      z-index: 35;
      width: min(352px, calc(100vw - 32px));
      max-height: calc(100vh - 76px);
      display: flex;
      flex-direction: column;
      border-radius: 14px;
      background: rgba(12, 15, 16, 0.88);
      border: 1px solid rgba(232, 196, 104, 0.28);
      backdrop-filter: blur(22px);
      -webkit-backdrop-filter: blur(22px);
      box-shadow: 0 22px 54px rgba(0, 0, 0, 0.62);
      color: rgba(250, 246, 236, 0.95);
      font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Roboto, sans-serif;
      font-size: 12px;
      overflow: hidden;
      user-select: none;
    }

    #scenery-debug-panel.is-collapsed {
      max-height: none;
      width: auto;
      min-width: 248px;
    }

    #scenery-debug-panel.is-collapsed .dbg-body {
      display: none;
    }

    .dbg-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding: 8px 10px;
      background: rgba(255, 255, 255, 0.04);
      border-bottom: 1px solid rgba(232, 196, 104, 0.16);
      flex-shrink: 0;
    }

    #scenery-debug-panel.is-collapsed .dbg-header {
      border-bottom: none;
    }

    .dbg-title-btn {
      appearance: none;
      border: none;
      background: transparent;
      color: #e8c468;
      font-size: 12.5px;
      font-weight: 700;
      letter-spacing: 0.03em;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 6px;
      border-radius: 7px;
      cursor: pointer;
    }

    .dbg-title-btn:hover {
      background: rgba(232, 196, 104, 0.12);
    }

    .dbg-header-actions {
      display: flex;
      align-items: center;
      gap: 5px;
    }

    .dbg-chip-btn {
      appearance: none;
      border: 1px solid rgba(232, 196, 104, 0.28);
      background: rgba(255, 255, 255, 0.06);
      color: rgba(250, 246, 236, 0.92);
      border-radius: 7px;
      padding: 4px 8px;
      font-size: 11.5px;
      font-weight: 600;
      cursor: pointer;
      transition: background 0.14s ease, border-color 0.14s ease, color 0.14s ease;
      white-space: nowrap;
    }

    .dbg-chip-btn:hover {
      border-color: rgba(232, 196, 104, 0.65);
      background: rgba(232, 196, 104, 0.14);
    }

    .dbg-chip-btn.is-active {
      background: #e8c468;
      border-color: #e8c468;
      color: #171205;
    }

    .dbg-chip-btn.is-before {
      background: #f59e0b;
      border-color: #fbbf24;
      color: #171003;
    }

    .dbg-body {
      display: flex;
      flex-direction: column;
      min-height: 0;
      flex: 1;
    }

    .dbg-toolbar {
      display: flex;
      flex-direction: column;
      gap: 7px;
      padding: 10px 11px;
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      background: rgba(0, 0, 0, 0.22);
      flex-shrink: 0;
    }

    .dbg-biome-tabs {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 4px;
      padding: 3px;
      border-radius: 9px;
      background: rgba(255, 255, 255, 0.05);
    }

    .dbg-biome-tab {
      appearance: none;
      border: none;
      background: transparent;
      color: rgba(214, 206, 188, 0.78);
      font-size: 11.5px;
      font-weight: 600;
      padding: 5px 4px;
      border-radius: 6px;
      cursor: pointer;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .dbg-biome-tab:hover {
      color: #fff;
    }

    .dbg-biome-tab.is-active {
      background: rgba(232, 196, 104, 0.22);
      color: #e8c468;
    }

    .dbg-row {
      display: flex;
      align-items: center;
      gap: 5px;
    }

    .dbg-select,
    .dbg-text-input {
      flex: 1;
      min-width: 0;
      background: rgba(255, 255, 255, 0.07);
      border: 1px solid rgba(255, 255, 255, 0.16);
      border-radius: 7px;
      color: #faf6ec;
      font-size: 12px;
      padding: 5px 8px;
      outline: none;
    }

    .dbg-select:focus,
    .dbg-text-input:focus {
      border-color: #e8c468;
    }

    .dbg-select option,
    .dbg-select optgroup {
      background: #141819;
      color: #faf6ec;
    }

    .dbg-btn-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 5px;
    }

    .dbg-btn {
      appearance: none;
      border: 1px solid rgba(255, 255, 255, 0.14);
      background: rgba(255, 255, 255, 0.05);
      color: rgba(250, 246, 236, 0.92);
      border-radius: 7px;
      padding: 5px 6px;
      font-size: 11.5px;
      font-weight: 500;
      cursor: pointer;
      text-align: center;
      white-space: nowrap;
      transition: background 0.14s ease, border-color 0.14s ease;
    }

    .dbg-btn:hover {
      background: rgba(232, 196, 104, 0.14);
      border-color: rgba(232, 196, 104, 0.5);
    }

    .dbg-btn.is-primary {
      background: rgba(232, 196, 104, 0.20);
      border-color: rgba(232, 196, 104, 0.55);
      color: #f7dc88;
      font-weight: 600;
    }

    .dbg-btn.is-primary:hover {
      background: rgba(232, 196, 104, 0.32);
    }

    .dbg-save-drawer {
      display: none;
      gap: 5px;
      align-items: center;
    }

    .dbg-save-drawer.is-open {
      display: flex;
    }

    .dbg-scroll {
      overflow-y: auto;
      overscroll-contain: contain;
      padding: 6px 10px 12px;
      display: flex;
      flex-direction: column;
      gap: 6px;
      flex: 1;
      min-height: 0;
    }

    details.dbg-section {
      flex-shrink: 0;
      border: 1px solid rgba(255, 255, 255, 0.09);
      border-radius: 10px;
      background: rgba(255, 255, 255, 0.025);
      overflow: hidden;
    }

    details.dbg-section > summary {
      list-style: none;
      cursor: pointer;
      padding: 7px 9px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 12px;
      font-weight: 700;
      color: #e8c468;
      background: rgba(255, 255, 255, 0.03);
    }

    details.dbg-section > summary::-webkit-details-marker {
      display: none;
    }

    .dbg-sec-left {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }

    .dbg-caret {
      display: inline-block;
      transition: transform 0.15s ease;
      font-size: 11.5px;
      color: rgba(232, 196, 104, 0.8);
    }

    details.dbg-section[open] .dbg-caret {
      transform: rotate(90deg);
    }

    .dbg-sec-right {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }

    .dbg-diff-badge {
      font-size: 11.5px;
      font-weight: 600;
      color: #fbbf24;
      display: none;
    }

    .dbg-diff-badge.is-visible {
      display: inline;
    }

    .dbg-sec-reset {
      appearance: none;
      border: 1px solid rgba(255, 255, 255, 0.14);
      background: rgba(255, 255, 255, 0.05);
      color: rgba(226, 218, 200, 0.82);
      border-radius: 5px;
      padding: 2px 6px;
      font-size: 11.5px;
      cursor: pointer;
    }

    .dbg-sec-reset:hover {
      color: #fff;
      border-color: #e8c468;
    }

    .dbg-controls-list {
      padding: 8px 9px 10px;
      display: flex;
      flex-direction: column;
      gap: 8px;
      border-top: 1px solid rgba(255, 255, 255, 0.06);
    }

    .dbg-ctrl-item {
      display: flex;
      flex-direction: column;
      gap: 3px;
    }

    .dbg-ctrl-item.is-hidden {
      display: none;
    }

    .dbg-ctrl-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }

    .dbg-ctrl-label {
      font-size: 12px;
      color: rgba(242, 236, 224, 0.90);
    }

    .dbg-ctrl-item.is-modified .dbg-ctrl-label {
      color: #f7dc88;
      font-weight: 600;
    }

    .dbg-range-wrap {
      display: grid;
      grid-template-columns: 1fr 62px;
      align-items: center;
      gap: 7px;
    }

    .dbg-range {
      width: 100%;
      accent-color: #e8c468;
      cursor: pointer;
      margin: 0;
    }

    .dbg-num {
      width: 100%;
      background: rgba(0, 0, 0, 0.36);
      border: 1px solid rgba(255, 255, 255, 0.14);
      border-radius: 5px;
      color: #faf6ec;
      font-size: 11.5px;
      font-variant-numeric: tabular-nums;
      padding: 3px 5px;
      text-align: right;
    }

    .dbg-bool-row,
    .dbg-color-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .dbg-checkbox {
      width: 16px;
      height: 16px;
      accent-color: #e8c468;
      cursor: pointer;
    }

    .dbg-color-pick-wrap {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }

    .dbg-color-input {
      appearance: none;
      width: 28px;
      height: 22px;
      border: 1px solid rgba(255, 255, 255, 0.24);
      border-radius: 5px;
      padding: 0;
      background: transparent;
      cursor: pointer;
    }

    .dbg-hex-text {
      font-size: 11.5px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      color: rgba(226, 218, 200, 0.85);
    }

    .dbg-footer {
      padding: 7px 11px;
      border-top: 1px solid rgba(255, 255, 255, 0.08);
      background: rgba(0, 0, 0, 0.26);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 11.5px;
      color: rgba(212, 204, 184, 0.72);
      flex-shrink: 0;
    }

    /* Interactive Split-Screen Before | After Curtain */
    #scenery-ab-curtain {
      position: fixed;
      inset: 0;
      z-index: 18;
      pointer-events: none;
      display: none;
    }

    #scenery-ab-curtain.is-visible {
      display: block;
    }

    .ab-divider-line {
      position: absolute;
      top: 0;
      bottom: 0;
      width: 2px;
      background: rgba(255, 248, 224, 0.9);
      box-shadow: 0 0 14px rgba(0, 0, 0, 0.75);
      transform: translateX(-1px);
      pointer-events: auto;
      cursor: ew-resize;
    }

    .ab-handle {
      position: absolute;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      width: 36px;
      height: 36px;
      border-radius: 50%;
      background: rgba(16, 18, 18, 0.88);
      border: 1.5px solid #e8c468;
      color: #e8c468;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 13px;
      font-weight: 700;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.55);
    }

    .ab-side-tag {
      position: absolute;
      top: 72px;
      white-space: nowrap;
      padding: 5px 10px;
      border-radius: 999px;
      background: rgba(12, 15, 16, 0.78);
      border: 1px solid rgba(232, 196, 104, 0.35);
      backdrop-filter: blur(10px);
      font-size: 11.5px;
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: #faf6ec;
    }

    .ab-tag-before {
      right: 14px;
      color: #fbbf24;
    }

    .ab-tag-after {
      left: 14px;
      color: #e8c468;
    }
  `;
  document.head.appendChild(style);
}

export function mountSceneryDebugPanel(bridge) {
  injectDebugStyles();

  const {
    getSetting,
    setSetting,
    getLiveConfigMap,
    getBeforeConfigMap,
    getFactoryConfigMap,
    getCompareState,
    setCompareMode,
    setSplitRatio,
    pinCurrentAsBefore,
    onConfigMutated,
    onVisibilityChange,
    startVisible = true,
    canWriteConfigToDisk,
    showPhrase,
  } = bridge;

  let visible = Boolean(startVisible);
  let collapsed = false;
  let savedPresets = loadSavedPresets();
  const controlBindings = new Map(); // key -> { itemEl, sync(), groupId }
  const sectionBadges = new Map(); // groupId -> badgeEl

  // 1. Create Split-Screen Before/After Curtain Overlay
  const curtainEl = document.createElement('div');
  curtainEl.id = 'scenery-ab-curtain';
  curtainEl.innerHTML = `
    <div class="ab-divider-line" id="ab-divider-line" role="slider" aria-label="Before and After split wipe" tabindex="0">
      <span class="ab-side-tag ab-tag-before">Before</span>
      <div class="ab-handle">⇄</div>
      <span class="ab-side-tag ab-tag-after">After</span>
    </div>
  `;
  document.body.appendChild(curtainEl);
  const dividerLine = curtainEl.querySelector('#ab-divider-line');

  let draggingSplit = false;
  dividerLine.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    draggingSplit = true;
    try {
      dividerLine.setPointerCapture(e.pointerId);
    } catch {}
  });
  window.addEventListener('pointermove', (e) => {
    if (!draggingSplit) return;
    const ratio = e.clientX / Math.max(1, window.innerWidth);
    setSplitRatio(ratio);
    syncCompareUi();
  });
  window.addEventListener('pointerup', () => {
    draggingSplit = false;
  });

  // 2. Create Main Collapsible Visual Tuner Panel
  const panel = document.createElement('aside');
  panel.id = 'scenery-debug-panel';
  panel.setAttribute('aria-label', 'Scenery Real-Time Visual Debug Panel');

  panel.innerHTML = `
    <div class="dbg-header">
      <button type="button" class="dbg-title-btn" id="dbg-collapse-btn" aria-expanded="true" title="Toggle Visual Tuner (\`)">
        <span id="dbg-collapse-icon">▾</span>
        <span>Visual Tuner</span>
      </button>
      <div class="dbg-header-actions">
        <button type="button" class="dbg-chip-btn" id="dbg-btn-ab" title="One-click Before / After toggle">
          ⇄ After
        </button>
        <button type="button" class="dbg-chip-btn" id="dbg-btn-split" title="Side-by-side Before | After split wipe">
          ◧ Split
        </button>
        <button type="button" class="dbg-chip-btn" id="dbg-btn-close" title="Hide Visual Tuner (\`)" aria-label="Hide Visual Tuner">
          ✕
        </button>
      </div>
    </div>

    <div class="dbg-body">
      <div class="dbg-toolbar">
        <div class="dbg-biome-tabs" role="tablist" aria-label="Active Scenery Landscape">
          ${SETTING_IDS.map(
            (id) =>
              `<button type="button" class="dbg-biome-tab" data-biome="${id}">${SCENERY_SETTINGS[id].label}</button>`
          ).join('')}
        </div>

        <div class="dbg-row">
          <select id="dbg-preset-select" class="dbg-select" aria-label="Parameter Presets"></select>
          <button type="button" class="dbg-btn" id="dbg-btn-save-open" title="Save current look as named preset">Save</button>
          <button type="button" class="dbg-btn" id="dbg-btn-delete-preset" title="Delete selected custom preset" style="display:none">Del</button>
        </div>

        <div class="dbg-save-drawer" id="dbg-save-drawer">
          <input type="text" id="dbg-preset-name" class="dbg-text-input" placeholder="Preset name (e.g. Golden Dusk)…" maxlength="40" />
          <button type="button" class="dbg-btn is-primary" id="dbg-btn-save-confirm">Store</button>
        </div>

        <div class="dbg-btn-grid">
          <button type="button" class="dbg-btn" id="dbg-btn-pin" title="Snapshot current look as the 'Before' baseline">Pin Before</button>
          <button type="button" class="dbg-btn" id="dbg-btn-import" title="Import JSON parameter preset">Import</button>
          <button type="button" class="dbg-btn" id="dbg-btn-export" title="Export JSON parameter preset">Export</button>
          <button type="button" class="dbg-btn" id="dbg-btn-reset" title="Restore factory defaults with one click">Defaults</button>
        </div>

        <div class="dbg-row">
          <input type="search" id="dbg-filter-input" class="dbg-text-input" placeholder="Filter 68 visual & physics parameters…" aria-label="Filter parameters" />
          <button type="button" class="dbg-btn is-primary" id="dbg-btn-lock" title="Lock satisfactory parameters into project configuration (sceneryConfig.js)">
            Lock Config
          </button>
        </div>

        <input type="file" id="dbg-file-input" accept=".json,application/json" style="display:none" />
      </div>

      <div class="dbg-scroll" id="dbg-scroll"></div>

      <div class="dbg-footer">
        <span id="dbg-status-label">68 live uniforms · 0ms reload</span>
        <span>Press <strong>\`</strong> to collapse</span>
      </div>
    </div>
  `;

  document.body.appendChild(panel);

  const collapseBtn = panel.querySelector('#dbg-collapse-btn');
  const collapseIcon = panel.querySelector('#dbg-collapse-icon');
  const btnAb = panel.querySelector('#dbg-btn-ab');
  const btnSplit = panel.querySelector('#dbg-btn-split');
  const btnClose = panel.querySelector('#dbg-btn-close');
  const presetSelect = panel.querySelector('#dbg-preset-select');
  const btnSaveOpen = panel.querySelector('#dbg-btn-save-open');
  const btnDeletePreset = panel.querySelector('#dbg-btn-delete-preset');
  const saveDrawer = panel.querySelector('#dbg-save-drawer');
  const presetNameInput = panel.querySelector('#dbg-preset-name');
  const btnSaveConfirm = panel.querySelector('#dbg-btn-save-confirm');
  const btnPin = panel.querySelector('#dbg-btn-pin');
  const btnImport = panel.querySelector('#dbg-btn-import');
  const btnExport = panel.querySelector('#dbg-btn-export');
  const btnReset = panel.querySelector('#dbg-btn-reset');
  const btnLock = panel.querySelector('#dbg-btn-lock');
  const filterInput = panel.querySelector('#dbg-filter-input');
  const fileInput = panel.querySelector('#dbg-file-input');
  const scrollContainer = panel.querySelector('#dbg-scroll');
  const statusLabel = panel.querySelector('#dbg-status-label');
  const biomeTabs = Array.from(panel.querySelectorAll('.dbg-biome-tab'));

  // Build all 8 collapsible functional modules & controls
  SCENERY_PARAMETER_GROUPS.forEach((group, groupIndex) => {
    const details = document.createElement('details');
    details.className = 'dbg-section';
    if (groupIndex < 2) details.open = true;

    const summary = document.createElement('summary');
    summary.innerHTML = `
      <span class="dbg-sec-left">
        <span class="dbg-caret">▸</span>
        <span>${group.label}</span>
      </span>
      <span class="dbg-sec-right">
        <span class="dbg-diff-badge" data-badge="${group.id}"></span>
        <button type="button" class="dbg-sec-reset" title="Reset ${group.label} to defaults">↺</button>
      </span>
    `;

    const secResetBtn = summary.querySelector('.dbg-sec-reset');
    const diffBadge = summary.querySelector('.dbg-diff-badge');
    sectionBadges.set(group.id, diffBadge);

    secResetBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const settingId = getSetting();
      const factory = getFactoryConfigMap()[settingId];
      const live = getLiveConfigMap()[settingId];
      for (const ctrl of group.controls) {
        live[ctrl.key] = factory[ctrl.key];
      }
      if (getCompareState().mode === 'before') setCompareMode('after');
      onConfigMutated(null);
      syncAll();
      showPhrase(`Reset ${group.label} to factory defaults`, 2.0);
    });

    const listEl = document.createElement('div');
    listEl.className = 'dbg-controls-list';

    for (const ctrl of group.controls) {
      const itemEl = document.createElement('div');
      itemEl.className = 'dbg-ctrl-item';
      itemEl.dataset.search = `${group.label} ${ctrl.label} ${ctrl.key}`.toLowerCase();

      let syncFn = () => {};

      if (ctrl.type === 'range') {
        const decimals =
          ctrl.step >= 1 ? 0 : ctrl.step >= 0.1 ? 1 : 2;
        itemEl.innerHTML = `
          <div class="dbg-ctrl-head">
            <span class="dbg-ctrl-label">${ctrl.label}</span>
          </div>
          <div class="dbg-range-wrap">
            <input type="range" class="dbg-range" min="${ctrl.min}" max="${ctrl.max}" step="${ctrl.step}" aria-label="${ctrl.label}" />
            <input type="number" class="dbg-num" min="${ctrl.min}" max="${ctrl.max}" step="${ctrl.step}" aria-label="${ctrl.label} value" />
          </div>
        `;
        const rangeEl = itemEl.querySelector('.dbg-range');
        const numEl = itemEl.querySelector('.dbg-num');

        const applyVal = (raw) => {
          const parsed = Number.parseFloat(raw);
          if (!Number.isFinite(parsed)) return;
          const clamped = Math.max(ctrl.min, Math.min(ctrl.max, parsed));
          getLiveConfigMap()[getSetting()][ctrl.key] = clamped;
          rangeEl.value = String(clamped);
          numEl.value = clamped.toFixed(decimals);
          if (getCompareState().mode === 'before') {
            setCompareMode('after');
            syncCompareUi();
          }
          onConfigMutated(ctrl.key);
          updateDiffBadges();
        };

        rangeEl.addEventListener('input', () => applyVal(rangeEl.value));
        numEl.addEventListener('change', () => applyVal(numEl.value));

        syncFn = () => {
          const val = getLiveConfigMap()[getSetting()][ctrl.key];
          if (typeof val === 'number') {
            rangeEl.value = String(val);
            numEl.value = val.toFixed(decimals);
          }
        };
      } else if (ctrl.type === 'boolean') {
        itemEl.innerHTML = `
          <label class="dbg-bool-row">
            <span class="dbg-ctrl-label">${ctrl.label}</span>
            <input type="checkbox" class="dbg-checkbox" />
          </label>
        `;
        const chk = itemEl.querySelector('.dbg-checkbox');
        chk.addEventListener('change', () => {
          getLiveConfigMap()[getSetting()][ctrl.key] = chk.checked;
          if (getCompareState().mode === 'before') {
            setCompareMode('after');
            syncCompareUi();
          }
          onConfigMutated(ctrl.key);
          updateDiffBadges();
        });
        syncFn = () => {
          chk.checked = Boolean(getLiveConfigMap()[getSetting()][ctrl.key]);
        };
      } else if (ctrl.type === 'color') {
        itemEl.innerHTML = `
          <div class="dbg-color-row">
            <span class="dbg-ctrl-label">${ctrl.label}</span>
            <span class="dbg-color-pick-wrap">
              <span class="dbg-hex-text">#ffffff</span>
              <input type="color" class="dbg-color-input" aria-label="${ctrl.label}" />
            </span>
          </div>
        `;
        const colIn = itemEl.querySelector('.dbg-color-input');
        const hexTxt = itemEl.querySelector('.dbg-hex-text');
        colIn.addEventListener('input', () => {
          const hex = colIn.value.toLowerCase();
          getLiveConfigMap()[getSetting()][ctrl.key] = hex;
          hexTxt.textContent = hex;
          if (getCompareState().mode === 'before') {
            setCompareMode('after');
            syncCompareUi();
          }
          onConfigMutated(ctrl.key);
          updateDiffBadges();
        });
        syncFn = () => {
          const hex = String(getLiveConfigMap()[getSetting()][ctrl.key] || '#ffffff');
          colIn.value = hex;
          hexTxt.textContent = hex;
        };
      }

      controlBindings.set(ctrl.key, { itemEl, sync: syncFn, groupId: group.id });
      listEl.appendChild(itemEl);
    }

    details.appendChild(summary);
    details.appendChild(listEl);
    scrollContainer.appendChild(details);
  });

  function rebuildPresetDropdown(selectedValue = 'builtin:locked-project') {
    presetSelect.innerHTML = '';

    const builtinGroup = document.createElement('optgroup');
    builtinGroup.label = 'Curated Presets';
    for (const p of BUILTIN_SCENERY_PRESETS) {
      const opt = document.createElement('option');
      opt.value = `builtin:${p.id}`;
      opt.textContent = p.name;
      builtinGroup.appendChild(opt);
    }
    presetSelect.appendChild(builtinGroup);

    if (savedPresets.length > 0) {
      const userGroup = document.createElement('optgroup');
      userGroup.label = 'Saved Presets';
      savedPresets.forEach((sp, idx) => {
        const opt = document.createElement('option');
        opt.value = `saved:${idx}`;
        opt.textContent = sp.name;
        userGroup.appendChild(opt);
      });
      presetSelect.appendChild(userGroup);
    }

    if (Array.from(presetSelect.options).some((o) => o.value === selectedValue)) {
      presetSelect.value = selectedValue;
    }
    btnDeletePreset.style.display = presetSelect.value.startsWith('saved:') ? 'inline-block' : 'none';
  }

  function updateDiffBadges() {
    const settingId = getSetting();
    const live = getLiveConfigMap()[settingId];
    const before = getBeforeConfigMap()[settingId];
    const counts = new Map();
    let totalDiffs = 0;

    for (const [key, binding] of controlBindings.entries()) {
      const a = live[key];
      const b = before[key];
      const diff = typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) > 1e-4 : a !== b;
      binding.itemEl.classList.toggle('is-modified', diff);
      if (diff) {
        totalDiffs++;
        counts.set(binding.groupId, (counts.get(binding.groupId) || 0) + 1);
      }
    }

    for (const [gid, badgeEl] of sectionBadges.entries()) {
      const n = counts.get(gid) || 0;
      badgeEl.textContent = n > 0 ? `${n} Δ` : '';
      badgeEl.classList.toggle('is-visible', n > 0);
    }

    statusLabel.textContent =
      totalDiffs > 0
        ? `${totalDiffs} modified vs Before`
        : 'Matches Before baseline';
  }

  function syncCompareUi() {
    const cs = getCompareState();
    const isBefore = cs.mode === 'before';
    const isSplit = cs.mode === 'split';

    btnAb.textContent = isBefore ? '⇄ Before' : '⇄ After';
    btnAb.classList.toggle('is-before', isBefore);
    btnAb.classList.toggle('is-active', !isBefore && !isSplit);

    btnSplit.classList.toggle('is-active', isSplit);
    curtainEl.classList.toggle('is-visible', isSplit);
    if (isSplit) {
      dividerLine.style.left = `${(cs.splitRatio * 100).toFixed(2)}%`;
    }
  }

  function syncAll() {
    const activeSetting = getSetting();
    for (const tab of biomeTabs) {
      tab.classList.toggle('is-active', tab.dataset.biome === activeSetting);
    }
    for (const binding of controlBindings.values()) {
      binding.sync();
    }
    syncCompareUi();
    updateDiffBadges();
  }

  function syncControl(key) {
    const b = controlBindings.get(key);
    if (b) b.sync();
    updateDiffBadges();
  }

  // Collapse / Expand
  function setVisible(next) {
    visible = Boolean(next);
    panel.classList.toggle('is-hidden', !visible);
    if (!visible && getCompareState().mode === 'split') {
      setCompareMode('after');
      syncCompareUi();
    }
    onVisibilityChange?.(visible);
  }

  function setCollapsed(next) {
    collapsed = Boolean(next);
    panel.classList.toggle('is-collapsed', collapsed);
    collapseBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    collapseIcon.textContent = collapsed ? '▸' : '▾';
  }

  panel.classList.toggle('is-hidden', !visible);
  collapseBtn.addEventListener('click', () => setCollapsed(!collapsed));
  btnClose.addEventListener('click', () => setVisible(false));

  window.addEventListener('keydown', (e) => {
    if (
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLTextAreaElement ||
      e.target instanceof HTMLSelectElement
    ) {
      return;
    }
    if (e.key === '`') {
      e.preventDefault();
      if (!visible) {
        setVisible(true);
        setCollapsed(false);
      } else {
        setVisible(false);
      }
    }
  });

  // Biome Tabs
  for (const tab of biomeTabs) {
    tab.addEventListener('click', () => {
      const target = tab.dataset.biome;
      if (target && target !== getSetting()) {
        setSetting(target);
      }
    });
  }

  // One-Click Before / After Toggle
  btnAb.addEventListener('click', () => {
    const cur = getCompareState().mode;
    const next = cur === 'before' ? 'after' : 'before';
    setCompareMode(next);
    syncCompareUi();
    showPhrase(
      next === 'before'
        ? 'Viewing BEFORE baseline · Click again to return to After'
        : 'Viewing AFTER (live tuned parameters)',
      2.2
    );
  });

  // Side-by-Side Split-Screen Wipe Toggle
  btnSplit.addEventListener('click', () => {
    const cur = getCompareState().mode;
    const next = cur === 'split' ? 'after' : 'split';
    setCompareMode(next);
    syncCompareUi();
    showPhrase(
      next === 'split'
        ? 'Split comparison active · Drag center handle (Left = Before, Right = After)'
        : 'Split comparison off',
      2.6
    );
  });

  // Pin Current as Before Baseline
  btnPin.addEventListener('click', () => {
    pinCurrentAsBefore();
    updateDiffBadges();
    showPhrase('Pinned current look as new Before baseline', 2.2);
  });

  // Preset Switching
  presetSelect.addEventListener('change', () => {
    const val = presetSelect.value;
    btnDeletePreset.style.display = val.startsWith('saved:') ? 'inline-block' : 'none';
    const settingId = getSetting();
    const liveMap = getLiveConfigMap();

    if (val.startsWith('builtin:')) {
      const id = val.slice('builtin:'.length);
      const preset = BUILTIN_SCENERY_PRESETS.find((p) => p.id === id);
      if (!preset) return;
      const base = getFactoryConfigMap()[settingId];
      liveMap[settingId] = sanitizeSingleLandscapeConfig(
        settingId,
        { ...base, ...preset.patches },
        FACTORY_SCENERY_CONFIG
      );
      if (getCompareState().mode === 'before') setCompareMode('after');
      onConfigMutated(null);
      syncAll();
      showPhrase(`Preset applied · ${preset.name}`, 2.2);
    } else if (val.startsWith('saved:')) {
      const idx = Number.parseInt(val.slice('saved:'.length), 10);
      const saved = savedPresets[idx];
      if (!saved) return;
      const res = parseImportedPresetJson(saved, settingId, liveMap);
      for (const k of SETTING_IDS) {
        liveMap[k] = res.configMap[k];
      }
      if (getCompareState().mode === 'before') setCompareMode('after');
      onConfigMutated(null);
      syncAll();
      showPhrase(`Loaded saved preset · ${saved.name}`, 2.2);
    }
  });

  // Save Custom Preset to localStorage
  btnSaveOpen.addEventListener('click', () => {
    saveDrawer.classList.toggle('is-open');
    if (saveDrawer.classList.contains('is-open')) {
      presetNameInput.value = `${SCENERY_SETTINGS[getSetting()].label} Custom ${savedPresets.length + 1}`;
      presetNameInput.focus();
      presetNameInput.select();
    }
  });

  function commitSavePreset() {
    const name = (presetNameInput.value || '').trim() || `Preset ${savedPresets.length + 1}`;
    const liveMap = getLiveConfigMap();
    const record = {
      name,
      savedAt: new Date().toISOString(),
      landscapes: {
        camas: { ...liveMap.camas },
        sawtooth: { ...liveMap.sawtooth },
        serenity: { ...liveMap.serenity },
      },
    };
    savedPresets.push(record);
    writeSavedPresets(savedPresets);
    saveDrawer.classList.remove('is-open');
    rebuildPresetDropdown(`saved:${savedPresets.length - 1}`);
    showPhrase(`Saved preset "${name}"`, 2.2);
  }

  btnSaveConfirm.addEventListener('click', commitSavePreset);
  presetNameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitSavePreset();
    } else if (e.key === 'Escape') {
      saveDrawer.classList.remove('is-open');
    }
  });

  btnDeletePreset.addEventListener('click', () => {
    if (!presetSelect.value.startsWith('saved:')) return;
    const idx = Number.parseInt(presetSelect.value.slice('saved:'.length), 10);
    const removed = savedPresets.splice(idx, 1);
    writeSavedPresets(savedPresets);
    rebuildPresetDropdown('builtin:locked-project');
    if (removed[0]) showPhrase(`Deleted preset "${removed[0].name}"`, 2.0);
  });

  // Export JSON
  btnExport.addEventListener('click', () => {
    const settingId = getSetting();
    const liveMap = getLiveConfigMap();
    const payload = {
      schema: 'low-cortisol-scenery-preset/v1',
      name: `${SCENERY_SETTINGS[settingId].label} Tuned`,
      exportedAt: new Date().toISOString(),
      activeLandscape: settingId,
      params: { ...liveMap[settingId] },
      landscapes: {
        camas: { ...liveMap.camas },
        sawtooth: { ...liveMap.sawtooth },
        serenity: { ...liveMap.serenity },
      },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `scenery-preset-${settingId}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    showPhrase(`Exported scenery-preset-${settingId}.json`, 2.4);
  });

  // Import JSON
  btnImport.addEventListener('click', () => {
    fileInput.value = '';
    fileInput.click();
  });

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      const liveMap = getLiveConfigMap();
      const res = parseImportedPresetJson(text, getSetting(), liveMap);
      for (const k of SETTING_IDS) {
        liveMap[k] = res.configMap[k];
      }
      if (getCompareState().mode === 'before') setCompareMode('after');
      onConfigMutated(null);
      syncAll();
      showPhrase(`Imported preset · ${res.name}`, 2.6);
    } catch {
      showPhrase('Invalid preset JSON file', 2.8);
    }
  });

  // One-Click Restore Factory Defaults (snapshots current into Before first so you can compare!)
  btnReset.addEventListener('click', () => {
    pinCurrentAsBefore();
    const settingId = getSetting();
    const factory = getFactoryConfigMap()[settingId];
    getLiveConfigMap()[settingId] = { ...factory };
    if (getCompareState().mode === 'before') setCompareMode('after');
    rebuildPresetDropdown('builtin:locked-project');
    onConfigMutated(null);
    syncAll();
    showPhrase('Restored factory defaults (previous look pinned to Before)', 2.8);
  });

  // Search / Filter Controls
  filterInput.addEventListener('input', () => {
    const q = filterInput.value.trim().toLowerCase();
    for (const binding of controlBindings.values()) {
      const match = !q || binding.itemEl.dataset.search.includes(q);
      binding.itemEl.classList.toggle('is-hidden', !match);
    }
    if (q) {
      for (const sec of scrollContainer.querySelectorAll('details.dbg-section')) {
        const hasVisible = sec.querySelector('.dbg-ctrl-item:not(.is-hidden)');
        sec.open = Boolean(hasVisible);
      }
    }
  });

  // Lock Satisfactory Parameters into Project Configuration (`public/scenery/sceneryConfig.js`)
  btnLock.addEventListener('click', async () => {
    const liveMap = getLiveConfigMap();
    if (canWriteConfigToDisk) {
      try {
        const res = await fetch('/__scenery/lock-config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ landscapes: liveMap }),
        });
        if (res.ok) {
          pinCurrentAsBefore();
          updateDiffBadges();
          showPhrase('Locked parameters into public/scenery/sceneryConfig.js!', 3.2);
          return;
        }
      } catch {}
    }

    // Offline / static fallback: copy exact `LOCKED_SCENERY_CONFIG` JS block to clipboard
    const codeBlock = serializeLockedConfigBlock(liveMap);
    try {
      await navigator.clipboard.writeText(codeBlock);
      pinCurrentAsBefore();
      updateDiffBadges();
      showPhrase('Copied LOCKED_SCENERY_CONFIG block to clipboard for sceneryConfig.js', 3.2);
    } catch {
      showPhrase('Exported JSON — paste into LOCKED_SCENERY_CONFIG in sceneryConfig.js', 3.2);
    }
  });

  rebuildPresetDropdown('builtin:locked-project');
  syncAll();

  return {
    syncAll,
    syncControl,
    setCollapsed,
    setVisible,
    isVisible: () => visible,
  };
}
