import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.172.0/build/three.module.js';
import {
  cloneSceneryConfigMap,
  FACTORY_SCENERY_CONFIG,
  LOCKED_SCENERY_CONFIG,
  sanitizeSingleLandscapeConfig,
} from './sceneryConfig.js';
import {
  clamp,
  createSceneryState,
  generateSawtoothBoulders,
  getRiverChannel,
  sampleTerrainHeight,
  SCENERY_SETTINGS,
  SETTING_IDS,
  stepSceneryState,
  triggerChinookGust,
  triggerStoneSkip,
} from './sceneryLogic.js';
import {
  createAtmosphericParticles,
  createPrairieFloraSystem,
  createSawtoothPineForest,
} from './sceneryFlora.js';
import {
  createDistantMountainRange,
  createSawtoothGraniteRocks,
  createSceneryPostProcessor,
  createSceneryTerrain,
  createSceneryWater,
  createSharedSceneryUniforms,
  createVolumetricSkyDome,
  syncSharedUniforms,
} from './sceneryWorld.js';
import { createSceneryAudio } from './sceneryAudio.js';
import { createScenerySensors } from './scenerySensors.js';

const canvas = document.getElementById('scenery-canvas');
const handOverlay = document.getElementById('hand-overlay');
const btnAudio = document.getElementById('btn-audio');
const btnMic = document.getElementById('btn-mic');
const btnHands = document.getElementById('btn-hands');
const controlsPanel = document.getElementById('controls-panel');
const btnStandaloneControls = document.getElementById('btn-standalone-controls');
const phrasePill = document.getElementById('phrase-pill');

const settingButtons = {
  camas: document.getElementById('btn-set-camas'),
  sawtooth: document.getElementById('btn-set-sawtooth'),
  serenity: document.getElementById('btn-set-serenity'),
};

const rangeWind = document.getElementById('range-wind');
const valWind = document.getElementById('val-wind');
const rangeSun = document.getElementById('range-sun');
const valSun = document.getElementById('val-sun');
const rangeClouds = document.getElementById('range-clouds');
const valClouds = document.getElementById('val-clouds');
const rangeWarmth = document.getElementById('range-warmth');
const valWarmth = document.getElementById('val-warmth');

const btnGust = document.getElementById('btn-gust');
const btnSkip = document.getElementById('btn-skip');
const btnRecenter = document.getElementById('btn-recenter');
const btnOpenTuner = document.getElementById('btn-open-tuner');

// --- Embedded Controls Drawer & Clean VCam Bridge (SCENE_GUIDE.md) ---
let controlsOpen = false;
const urlParams = new URLSearchParams(window.location.search);
let vcamClean = urlParams.get('vcam') === '1' || urlParams.get('clean') === '1';
document.body.classList.toggle('vcam-clean', vcamClean);

if (window.self !== window.top) {
  document.body.classList.add('embedded');
}

function setControlsOpen(next) {
  controlsOpen = Boolean(next);
  if (controlsPanel) controlsPanel.classList.toggle('is-open', controlsOpen);
  if (btnStandaloneControls) btnStandaloneControls.classList.toggle('is-active', controlsOpen);
  if (window.self !== window.top) {
    window.parent.postMessage({ type: 'lc:controls-state', open: controlsOpen }, window.location.origin);
  }
}

btnStandaloneControls?.addEventListener('click', () => setControlsOpen(!controlsOpen));

let phraseTimer = null;
function showPhrase(text, durationSec = 3.2) {
  if (!phrasePill || !text || vcamClean) return;
  phrasePill.textContent = text;
  phrasePill.classList.add('is-visible');
  if (phraseTimer) window.clearTimeout(phraseTimer);
  phraseTimer = window.setTimeout(() => {
    phrasePill.classList.remove('is-visible');
    phraseTimer = null;
  }, durationSec * 1000);
}

// --- Read Optional URL Landscape Override (?setting=camas|sawtooth|serenity) ---
const rawSetting = (urlParams.get('setting') || '').trim().toLowerCase();
const initialSetting = SETTING_IDS.includes(rawSetting) ? rawSetting : 'camas';

// --- Live & Before-Snapshot Parameter Configurations ---
const liveConfigMap = cloneSceneryConfigMap(LOCKED_SCENERY_CONFIG);
const beforeConfigMap = cloneSceneryConfigMap(LOCKED_SCENERY_CONFIG);
const compareState = {
  mode: 'after', // 'after' | 'before' | 'split'
  splitRatio: 0.5,
};
let debugPanelApi = null;

// --- Renderer, Scene, Camera & Post-Processing Pipeline ---
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: false,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.NoToneMapping;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.12, 420);

const state = createSceneryState({ setting: initialSetting });
const sharedUniforms = createSharedSceneryUniforms();
const sawtoothBoulders = generateSawtoothBoulders(14);

const skyDome = createVolumetricSkyDome(sharedUniforms);
const mountains = createDistantMountainRange(sharedUniforms);
const terrain = createSceneryTerrain(sharedUniforms);
const water = createSceneryWater(sharedUniforms, sawtoothBoulders);
const graniteRocks = createSawtoothGraniteRocks(sharedUniforms, sawtoothBoulders);
const pineForest = createSawtoothPineForest(sharedUniforms, sawtoothBoulders);
const prairieFlora = createPrairieFloraSystem(sharedUniforms);
const atmosParticles = createAtmosphericParticles(sharedUniforms);
const postProcessor = createSceneryPostProcessor(renderer);

scene.add(skyDome.mesh);
scene.add(mountains.mesh);
scene.add(terrain.mesh);
scene.add(graniteRocks.group);
scene.add(pineForest.group);
scene.add(prairieFlora.mesh);
scene.add(water.mesh);
scene.add(atmosParticles.group);

const audio = createSceneryAudio();
const sensors = createScenerySensors(handOverlay);

function syncSlidersFromLiveConfig() {
  const cfg = liveConfigMap[state.setting];
  if (!cfg) return;
  state.baseWind = cfg.windSpeed;
  state.baseSun = cfg.sunElevation;
  state.baseClouds = cfg.cloudCover;
  state.baseWarmth = cfg.seasonWarmth;

  if (rangeWind) rangeWind.value = String(cfg.windSpeed);
  if (valWind) valWind.textContent = `${Math.round(cfg.windSpeed * 100)}%`;
  if (rangeSun) rangeSun.value = String(cfg.sunElevation);
  if (valSun) valSun.textContent = `${Math.round(cfg.sunElevation * 100)}%`;
  if (rangeClouds) rangeClouds.value = String(cfg.cloudCover);
  if (valClouds) valClouds.textContent = `${Math.round(cfg.cloudCover * 100)}%`;
  if (rangeWarmth) rangeWarmth.value = String(cfg.seasonWarmth);
  if (valWarmth) valWarmth.textContent = `${Math.round(cfg.seasonWarmth * 100)}%`;
}

function applySetting(settingId, announce = true) {
  const next = SCENERY_SETTINGS[settingId];
  if (!next) return;

  state.setting = next.id;
  const cfg = liveConfigMap[next.id];
  state.targetYaw = 0;
  state.targetPitch = cfg.lookPitchOffset ?? 0.12;
  state.targetZoom = 1.0;

  syncSlidersFromLiveConfig();

  mountains.rebuildForSetting(next.id);
  terrain.rebuildForSetting(next.id);
  water.rebuildForSetting(next.id);
  prairieFlora.populateForSetting(next.id, next.id === 'sawtooth' ? sawtoothBoulders : []);
  atmosParticles.syncRibbonHeights(next.id);

  graniteRocks.group.visible = Boolean(cfg.bouldersVisible);
  pineForest.group.visible = Boolean(cfg.pinesVisible);

  audio.setSetting(next.id);

  for (const id of SETTING_IDS) {
    settingButtons[id]?.classList.toggle('is-active', id === next.id);
  }

  if (btnSkip) {
    btnSkip.textContent = next.hasRiver || next.hasOcean ? 'Skip River Stone' : 'Send Prairie Gust';
  }

  debugPanelApi?.syncAll();

  if (announce) {
    showPhrase(next.phrase, 3.4);
  }
}

applySetting(state.setting, false);

// --- Sensory Dock & Controls Wiring ---
function syncAudioBtn() {
  if (!btnAudio) return;
  btnAudio.classList.toggle('is-active', audio.enabled);
  btnAudio.setAttribute('aria-pressed', audio.enabled ? 'true' : 'false');
}

function syncMicBtn() {
  if (!btnMic) return;
  btnMic.classList.toggle('is-active', sensors.micActive);
  btnMic.classList.toggle('is-loading', sensors.micLoading);
  btnMic.setAttribute('aria-pressed', sensors.micActive ? 'true' : 'false');
}

function syncHandsBtn() {
  if (!btnHands) return;
  btnHands.classList.toggle('is-active', sensors.camActive);
  btnHands.classList.toggle('is-loading', sensors.camLoading);
  btnHands.setAttribute('aria-pressed', sensors.camActive ? 'true' : 'false');
}

btnAudio?.addEventListener('click', () => {
  const on = audio.toggle();
  syncAudioBtn();
  const preset = SCENERY_SETTINGS[state.setting];
  showPhrase(on ? `Soundscape on · ${preset.label}` : 'Soundscape muted', 2.4);
});

btnMic?.addEventListener('click', async () => {
  if (sensors.micActive) {
    sensors.stopMic();
    syncMicBtn();
    showPhrase('Breath mic off', 2.0);
    return;
  }
  syncMicBtn();
  showPhrase('Listening for breath · Exhale steadily to roll gusts across the hills', 3.4);
  try {
    await sensors.startMic();
    syncMicBtn();
    showPhrase('Breath mic ready · Blow gently to sweep golden waves', 3.4);
  } catch (err) {
    syncMicBtn();
    showPhrase(
      err && err.name === 'NotAllowedError'
        ? 'Mic permission denied · Hold Space for Chinook gusts'
        : 'Could not start mic · Hold Space for Chinook gusts',
      3.4
    );
  }
});

btnHands?.addEventListener('click', async () => {
  if (sensors.camActive) {
    sensors.stopCamera();
    syncHandsBtn();
    showPhrase('Webcam hand tracking off', 2.0);
    return;
  }
  syncHandsBtn();
  showPhrase('Starting 2-hand webcam tracking…', 3.2);
  try {
    await sensors.startCamera();
    syncHandsBtn();
    showPhrase('Wave palms to part wheat & ripple water · Pinch to skip a stone', 3.8);
  } catch (err) {
    syncHandsBtn();
    showPhrase(
      err && err.name === 'NotAllowedError'
        ? 'Camera permission denied · Touch & mouse remain active'
        : 'Could not start webcam · Touch & mouse remain active',
      3.4
    );
  }
});

for (const id of SETTING_IDS) {
  settingButtons[id]?.addEventListener('click', () => applySetting(id, true));
}

rangeWind?.addEventListener('input', () => {
  const v = clamp(Number(rangeWind.value), 0.1, 1.6);
  liveConfigMap[state.setting].windSpeed = v;
  state.baseWind = v;
  if (valWind) valWind.textContent = `${Math.round(v * 100)}%`;
  debugPanelApi?.syncControl('windSpeed');
});

rangeSun?.addEventListener('input', () => {
  const v = clamp(Number(rangeSun.value), 0.06, 0.92);
  liveConfigMap[state.setting].sunElevation = v;
  state.baseSun = v;
  if (valSun) valSun.textContent = `${Math.round(v * 100)}%`;
  debugPanelApi?.syncControl('sunElevation');
});

rangeClouds?.addEventListener('input', () => {
  const v = clamp(Number(rangeClouds.value), 0.12, 0.94);
  liveConfigMap[state.setting].cloudCover = v;
  state.baseClouds = v;
  if (valClouds) valClouds.textContent = `${Math.round(v * 100)}%`;
  debugPanelApi?.syncControl('cloudCover');
});

rangeWarmth?.addEventListener('input', () => {
  const v = clamp(Number(rangeWarmth.value), 0.08, 1.0);
  liveConfigMap[state.setting].seasonWarmth = v;
  state.baseWarmth = v;
  if (valWarmth) valWarmth.textContent = `${Math.round(v * 100)}%`;
  debugPanelApi?.syncControl('seasonWarmth');
});

let manualGustHeld = false;
function setManualGust(down) {
  manualGustHeld = Boolean(down);
  btnGust?.classList.toggle('is-active', manualGustHeld);
  if (manualGustHeld) {
    const evs = triggerChinookGust(state, 1.05, 'manual');
    for (const ev of evs) audio.triggerEvent(ev);
  }
}

btnGust?.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  setManualGust(true);
});
window.addEventListener('pointerup', () => setManualGust(false));
window.addEventListener('pointercancel', () => setManualGust(false));

function runSkipOrGustAction(worldX = null, worldZ = null, labelPrefix = '') {
  const preset = SCENERY_SETTINGS[state.setting];
  if (preset.hasRiver) {
    const startZ = worldZ !== null ? clamp(worldZ, -18, 5.5) : 3.2;
    const { centerX } = getRiverChannel(startZ);
    const startX = worldX !== null ? worldX : centerX;
    const evs = triggerStoneSkip(state, startX, startZ, (Math.random() - 0.5) * 0.25, -1.0);
    for (const ev of evs) audio.triggerEvent(ev);
    showPhrase(`${labelPrefix}Skipping flat granite stone across the river…`, 2.4);
  } else if (preset.hasOcean && worldZ !== null && worldZ < -16) {
    const evs = triggerStoneSkip(state, worldX || 0, worldZ, 0, -1.0);
    for (const ev of evs) audio.triggerEvent(ev);
    showPhrase(`${labelPrefix}Ripples spreading across the coastal swell…`, 2.4);
  } else {
    const evs = triggerChinookGust(state, 1.1, 'button');
    for (const ev of evs) audio.triggerEvent(ev);
    showPhrase(`${labelPrefix}Chinook wind wave rolling across the hills…`, 2.4);
  }
}

btnSkip?.addEventListener('click', () => runSkipOrGustAction());

btnRecenter?.addEventListener('click', () => {
  state.targetYaw = 0;
  state.targetPitch = liveConfigMap[state.setting]?.lookPitchOffset ?? 0.12;
  state.targetZoom = 1.0;
  showPhrase('Horizon view recentered', 1.8);
});

window.addEventListener('keydown', (e) => {
  if (
    e.target instanceof HTMLInputElement ||
    e.target instanceof HTMLTextAreaElement ||
    e.target instanceof HTMLSelectElement
  ) {
    return;
  }
  if (e.code === 'Space') {
    e.preventDefault();
    if (!manualGustHeld) setManualGust(true);
  } else if (e.key === '1') {
    applySetting('camas', true);
  } else if (e.key === '2') {
    applySetting('sawtooth', true);
  } else if (e.key === '3') {
    applySetting('serenity', true);
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'Space') setManualGust(false);
});

// --- Analytical Ray-to-Landscape Projection ---
const raycaster = new THREE.Raycaster();
const ndcTmp = new THREE.Vector2();

function projectNdcToLandscape(ndcX, ndcY) {
  ndcTmp.set(ndcX, ndcY);
  raycaster.setFromCamera(ndcTmp, camera);
  const ro = raycaster.ray.origin;
  const rd = raycaster.ray.direction;

  const preset = SCENERY_SETTINGS[state.setting] || SCENERY_SETTINGS.camas;
  let prevT = 1.5;
  for (let i = 1; i <= 16; i++) {
    const t = 1.5 + i * i * 0.18;
    const px = ro.x + rd.x * t;
    const py = ro.y + rd.y * t;
    const pz = ro.z + rd.z * t;
    let surfY = sampleTerrainHeight(state.setting, px, pz);
    if (preset.hasRiver || preset.hasOcean) {
      surfY = Math.max(surfY, preset.waterLevel);
    }
    if (py <= surfY + 0.35) {
      const midT = (prevT + t) * 0.5;
      return {
        x: clamp(ro.x + rd.x * midT, -26, 26),
        z: clamp(ro.z + rd.z * midT, -38, 7.5),
      };
    }
    prevT = t;
  }

  return {
    x: clamp(ro.x + rd.x * 16.0, -20, 20),
    z: clamp(ro.z + rd.z * 16.0, -28, 4.0),
  };
}

// --- Pointer Brush, Camera Orbit, Pinch Zoom & Tap-to-Skip-Stone ---
const activePointers = new Map();
let pointerHoverActive = false;
let pointerWorld = { x: 0, z: -4, vx: 0, vz: 0, lastMs: performance.now() };
let parallaxTargetX = 0;
let parallaxTargetY = 0;

let dragPointerId = null;
let lastDragX = 0;
let lastDragY = 0;
let dragMovedDist = 0;
let lastPinchDist = null;

function updatePointerProjection(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const nx = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
  const ny = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
  parallaxTargetX = clamp(nx, -1, 1);
  parallaxTargetY = clamp(ny, -1, 1);

  const hit = projectNdcToLandscape(nx, ny);
  const now = performance.now();
  const dt = clamp((now - pointerWorld.lastMs) / 1000, 0.008, 0.15);
  pointerWorld.vx = pointerHoverActive ? clamp((hit.x - pointerWorld.x) / dt, -14, 14) : 0;
  pointerWorld.vz = pointerHoverActive ? clamp((hit.z - pointerWorld.z) / dt, -14, 14) : 0;
  pointerWorld.x = hit.x;
  pointerWorld.z = hit.z;
  pointerWorld.lastMs = now;
}

canvas.addEventListener('pointerdown', (e) => {
  try {
    canvas.setPointerCapture(e.pointerId);
  } catch {}
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  updatePointerProjection(e.clientX, e.clientY);
  pointerHoverActive = true;

  if (activePointers.size === 1) {
    dragPointerId = e.pointerId;
    lastDragX = e.clientX;
    lastDragY = e.clientY;
    dragMovedDist = 0;
    lastPinchDist = null;
    canvas.classList.add('is-dragging');
  } else if (activePointers.size === 2) {
    const pts = [...activePointers.values()];
    lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    dragPointerId = null;
    canvas.classList.remove('is-dragging');
  }
});

canvas.addEventListener('pointermove', (e) => {
  const rec = activePointers.get(e.pointerId);
  if (rec) {
    rec.x = e.clientX;
    rec.y = e.clientY;
  }

  updatePointerProjection(e.clientX, e.clientY);
  if (e.pointerType === 'mouse' || activePointers.size > 0) {
    pointerHoverActive = true;
  }

  if (activePointers.size === 2) {
    const pts = [...activePointers.values()];
    const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    if (lastPinchDist && dist > 12) {
      const ratio = lastPinchDist / dist;
      state.targetZoom = clamp(state.targetZoom * ratio, 0.65, 1.42);
    }
    lastPinchDist = dist;
    return;
  }

  if (dragPointerId === e.pointerId) {
    const dx = e.clientX - lastDragX;
    const dy = e.clientY - lastDragY;
    lastDragX = e.clientX;
    lastDragY = e.clientY;
    dragMovedDist += Math.hypot(dx, dy);

    state.targetYaw = clamp(state.targetYaw - dx * 0.0036, -0.85, 0.85);
    state.targetPitch = clamp(state.targetPitch + dy * 0.0026, -0.25, 0.50);
  }
});

function handlePointerEnd(e) {
  const wasSingle = dragPointerId === e.pointerId;
  activePointers.delete(e.pointerId);

  if (wasSingle && dragMovedDist < 10) {
    runSkipOrGustAction(pointerWorld.x, pointerWorld.z);
  }

  if (activePointers.size === 1) {
    const [remId, remPt] = activePointers.entries().next().value;
    dragPointerId = remId;
    lastDragX = remPt.x;
    lastDragY = remPt.y;
    dragMovedDist = 20;
    lastPinchDist = null;
  } else if (activePointers.size === 0) {
    dragPointerId = null;
    lastPinchDist = null;
    canvas.classList.remove('is-dragging');
    if (e.pointerType !== 'mouse') {
      pointerHoverActive = false;
    }
  }
}

canvas.addEventListener('pointerup', handlePointerEnd);
canvas.addEventListener('pointercancel', handlePointerEnd);
canvas.addEventListener('pointerleave', (e) => {
  if (e.pointerType === 'mouse' && activePointers.size === 0) {
    pointerHoverActive = false;
    parallaxTargetX = 0;
    parallaxTargetY = 0;
  }
});

canvas.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });
canvas.addEventListener('gesturechange', (e) => e.preventDefault(), { passive: false });
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    state.targetZoom = clamp(state.targetZoom + e.deltaY * 0.00055, 0.65, 1.42);
  },
  { passive: false }
);

// --- Parent Host Universal Input Bridge ---
let databotPacket = null;
let voiceFrame = null;

window.addEventListener('message', (ev) => {
  if (ev.origin !== window.location.origin) return;
  const data = ev.data;
  if (!data || typeof data !== 'object') return;

  if (data.type === 'lc:toggle-controls') {
    setControlsOpen(!controlsOpen);
  } else if (data.type === 'lc:vcam-mode') {
    vcamClean = Boolean(data.active);
    document.body.classList.toggle('vcam-clean', vcamClean);
  } else if (data.type === 'lc:stop-sensors') {
    voiceFrame = null;
    databotPacket = null;
    sensors.stopAll();
    audio.stop();
    syncMicBtn();
    syncHandsBtn();
    syncAudioBtn();
  } else if (data.type === 'lc:set-audio') {
    const want = Boolean(data.enabled);
    if (Boolean(audio.enabled) !== want && btnAudio) btnAudio.click();
  } else if (data.type === 'lc:set-webcam') {
    const want = Boolean(data.enabled);
    if (Boolean(sensors.camActive) !== want && !sensors.camLoading && btnHands) {
      btnHands.click();
    }
  } else if (data.type === 'lc:voice-frame') {
    voiceFrame = data.active ? data : null;
    if (data.active && data.puff) {
      runSkipOrGustAction(null, null, 'Breath cue · ');
    }
  } else if (data.type === 'lc:databot-mod') {
    if (!data.active) {
      databotPacket = null;
      return;
    }
    const vals = data.values && typeof data.values === 'object' ? data.values : {};
    databotPacket = {
      ...vals,
      rgbColor: Array.isArray(data.rgbColor) ? data.rgbColor : null,
      rgbStrength: typeof data.rgbStrength === 'number' ? data.rgbStrength : 0,
    };

    if (Array.isArray(data.triggers)) {
      for (const trig of data.triggers) {
        if (trig === 'gust') {
          runSkipOrGustAction(null, null, 'Databot · ');
        } else if (trig === 'biomeCycle') {
          const curIdx = SETTING_IDS.indexOf(state.setting);
          const step = data.spinDir === -1 ? -1 : 1;
          const nextIdx = (curIdx + step + SETTING_IDS.length) % SETTING_IDS.length;
          applySetting(SETTING_IDS[nextIdx], true);
        }
      }
    }
  }
});

window.addEventListener('pagehide', () => {
  sensors.stopAll();
  audio.stop();
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  postProcessor.setSize();
});

// --- Production-Safe Conditional Debug Panel Loader ---
// Never loads, parses, or mounts in production unless explicitly requested via `?debug=1`,
// while automatically activating during local Vite development (`npm run dev`).
async function initOptionalDebugPanel() {
  let parentHasDebug = false;
  try {
    if (window.self !== window.top && window.parent.location.origin === window.location.origin) {
      const parentParams = new URLSearchParams(window.parent.location.search);
      parentHasDebug = parentParams.has('debug');
    }
  } catch {}

  const explicitDebug = urlParams.has('debug') || parentHasDebug;
  let canWriteConfigToDisk = false;
  let shouldMount = explicitDebug;

  if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') {
    try {
      const res = await fetch('/__scenery/dev-status', { method: 'GET', cache: 'no-store' });
      if (res.ok) {
        const info = await res.json();
        if (info && info.dev === true) {
          shouldMount = true;
          canWriteConfigToDisk = Boolean(info.canWriteConfig);
        }
      }
    } catch {
      // Production preview server or static host: stay clean unless ?debug was explicitly passed
    }
  }

  if (!shouldMount) return;

  const { mountSceneryDebugPanel } = await import('./sceneryDebugPanel.js');
  debugPanelApi = mountSceneryDebugPanel({
    getSetting: () => state.setting,
    setSetting: (id) => applySetting(id, true),
    getLiveConfigMap: () => liveConfigMap,
    getBeforeConfigMap: () => beforeConfigMap,
    getFactoryConfigMap: () => FACTORY_SCENERY_CONFIG,
    getCompareState: () => compareState,
    setCompareMode: (mode) => {
      compareState.mode = mode;
    },
    setSplitRatio: (r) => {
      compareState.splitRatio = clamp(r, 0.05, 0.95);
    },
    pinCurrentAsBefore: () => {
      for (const id of SETTING_IDS) {
        beforeConfigMap[id] = sanitizeSingleLandscapeConfig(id, liveConfigMap[id], FACTORY_SCENERY_CONFIG);
      }
    },
    onConfigMutated: (changedKey) => {
      syncSlidersFromLiveConfig();
      if (changedKey === 'lookPitchOffset') {
        state.targetPitch = liveConfigMap[state.setting].lookPitchOffset;
      }
    },
    onVisibilityChange: (vis) => {
      btnOpenTuner?.classList.toggle('is-open', vis);
    },
    startVisible: explicitDebug,
    canWriteConfigToDisk,
    showPhrase,
  });

  if (btnOpenTuner) {
    btnOpenTuner.classList.add('is-available');
    btnOpenTuner.classList.toggle('is-open', explicitDebug);
    btnOpenTuner.addEventListener('click', () => {
      if (!debugPanelApi) return;
      const next = !debugPanelApi.isVisible();
      debugPanelApi.setVisible(next);
      if (next) debugPanelApi.setCollapsed(false);
    });
  }
}

void initOptionalDebugPanel();

// --- Camera & Scene Pass Evaluator (Supports Single Pass & Live Split-Screen A/B) ---
const camLookVec = new THREE.Vector3();

function applyCameraAndVisibilityForPass(params) {
  const preset = SCENERY_SETTINGS[state.setting] || SCENERY_SETTINGS.camas;
  const cfg = params || liveConfigMap[state.setting];

  const wantFov = clamp(cfg.fov ?? 44, 24, 75);
  if (Math.abs(camera.fov - wantFov) > 0.01) {
    camera.fov = wantFov;
    camera.updateProjectionMatrix();
  }

  const pScale = cfg.parallaxStrength ?? 1.0;
  const px = state.parallaxX * pScale;
  const py = state.parallaxY * pScale;

  const yaw = state.camYaw + px * 0.16;
  const pitch = state.camPitch + (cfg.lookPitchOffset - 0.12) - py * 0.065;
  const zoom = state.camZoom * (cfg.camDistanceScale ?? 1.0);

  const camX = preset.camBasePos.x + Math.sin(yaw) * 4.2 * zoom + px * 0.45;
  const camZ = preset.camBasePos.z * zoom + (Math.cos(yaw) - 1.0) * 2.5;
  const localGround = sampleTerrainHeight(state.setting, camX, camZ);
  const effWaterY = preset.waterLevel + (cfg.waterLevelOffset ?? 0);
  const minEyeHeight =
    (preset.hasRiver ? Math.max(localGround, effWaterY) : localGround) + 0.85;
  const camY = Math.max(
    minEyeHeight,
    preset.camBasePos.y * zoom + (cfg.camHeightOffset ?? 0) + pitch * 3.4
  );

  camera.position.set(camX, camY, camZ);

  const lookDist = 24.0;
  camLookVec.set(
    preset.camLookAt.x - Math.sin(yaw) * lookDist * 0.65,
    preset.camLookAt.y + pitch * 6.5,
    preset.camLookAt.z
  );
  camera.lookAt(camLookVec);

  graniteRocks.group.visible = Boolean(cfg.bouldersVisible);
  pineForest.group.visible = Boolean(cfg.pinesVisible);

  syncSharedUniforms(sharedUniforms, state, cfg);
  prairieFlora.update(state, cfg);
  water.update(state, cfg);
}

// --- Main 60 FPS Simulation & HDR Render Loop ---
let lastMs = performance.now();

function tick(nowMs) {
  window.requestAnimationFrame(tick);
  const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) / 1000));
  lastMs = nowMs;

  const handSnap = sensors.updateHands(nowMs, projectNdcToLandscape, vcamClean);

  const interactors = [];
  for (const h of handSnap.hands) {
    if (!h.active) continue;
    interactors.push({
      active: true,
      x: h.worldX,
      z: h.worldZ,
      vx: h.vx,
      vz: h.vz,
      radius: h.radius,
      strength: 0.95,
    });
    if (h.justPinched) {
      runSkipOrGustAction(h.worldX, h.worldZ, 'Hand pinch · ');
    }
  }

  if (pointerHoverActive) {
    interactors.push({
      active: true,
      x: pointerWorld.x,
      z: pointerWorld.z,
      vx: pointerWorld.vx,
      vz: pointerWorld.vz,
      radius: activePointers.size > 0 ? 2.4 : 1.85,
      strength: activePointers.size > 0 ? 0.92 : 0.62,
    });
    pointerWorld.vx *= Math.exp(-dt * 12);
    pointerWorld.vz *= Math.exp(-dt * 12);
  }

  const hostBreath = voiceFrame ? clamp(voiceFrame.breath || 0, 0, 1) : 0;
  const hostVoice = voiceFrame ? clamp(voiceFrame.level || 0, 0, 1) : 0;
  const breath = Math.max(sensors.breathWind, hostBreath);

  const activePhysicsCfg =
    compareState.mode === 'before'
      ? beforeConfigMap[state.setting]
      : liveConfigMap[state.setting];

  const { events } = stepSceneryState(state, dt, {
    breath,
    voiceLevel: hostVoice,
    manualGust: manualGustHeld,
    databot: databotPacket,
    tuning: activePhysicsCfg,
    interactors,
    parallaxX: handSnap.activeCount > 0 ? handSnap.meanNdcX * 0.55 : parallaxTargetX,
    parallaxY: handSnap.activeCount > 0 ? handSnap.meanNdcY * 0.45 : parallaxTargetY,
  });

  for (const ev of events) {
    audio.triggerEvent(ev);
  }
  audio.update(state);

  const wCss = window.innerWidth;
  const hCss = window.innerHeight;

  if (compareState.mode === 'split') {
    const splitX = Math.round(wCss * clamp(compareState.splitRatio, 0.05, 0.95));
    // Left side: BEFORE snapshot
    const beforeCfg = beforeConfigMap[state.setting];
    applyCameraAndVisibilityForPass(beforeCfg);
    postProcessor.render(scene, camera, sharedUniforms, state, beforeCfg, {
      x: 0,
      y: 0,
      w: splitX,
      h: hCss,
    });

    // Right side: AFTER (live tuned)
    const afterCfg = liveConfigMap[state.setting];
    applyCameraAndVisibilityForPass(afterCfg);
    postProcessor.render(scene, camera, sharedUniforms, state, afterCfg, {
      x: splitX,
      y: 0,
      w: Math.max(1, wCss - splitX),
      h: hCss,
    });
  } else {
    const passCfg =
      compareState.mode === 'before'
        ? beforeConfigMap[state.setting]
        : liveConfigMap[state.setting];
    applyCameraAndVisibilityForPass(passCfg);
    postProcessor.render(scene, camera, sharedUniforms, state, passCfg, null);
  }
}

window.requestAnimationFrame(tick);
