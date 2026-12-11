import {
  drawNeonGraphicToCanvas,
  enhanceMirrorDoodle,
  generateRevealGraphic,
  getSavedApiKey,
  getSavedModel,
  setSavedApiKey,
  setSavedModel,
} from './geminiGlass.js';
import { createMirrorAudio } from './mirrorAudio.js';
import { classifyHandBrush, DropletSystem, evaluateBreathFusion } from './mirrorLogic.js';
import { createMirrorRenderer } from './mirrorRenderer.js';
import { createMirrorSensors } from './mirrorSensors.js';

// Detect embedded host & Virtual Camera mode (?vcam=1)
const isEmbedded = window.self !== window.top;
if (isEmbedded) {
  document.body.classList.add('embedded');
}
const urlParams = new URLSearchParams(window.location.search);
let vcamClean = urlParams.get('vcam') === '1' || urlParams.get('clean') === '1';
if (vcamClean) {
  document.body.classList.add('vcam-clean');
}

// DOM Elements
const mirrorCanvas = document.getElementById('mirror-canvas');
const neonCanvas = document.getElementById('neon-overlay');
const sensorCanvas = document.getElementById('sensor-overlay');
const neonCtx = neonCanvas.getContext('2d');
const sensorCtx = sensorCanvas.getContext('2d');

const controlsPanel = document.getElementById('controls-panel');
const btnStandaloneControls = document.getElementById('btn-standalone-controls');
const btnCamera = document.getElementById('btn-camera');
const btnMic = document.getElementById('btn-mic');
const btnGemini = document.getElementById('btn-gemini');
const btnVcam = document.getElementById('btn-vcam');
const btnAudio = document.getElementById('btn-audio');

const btnBlowHold = document.getElementById('btn-blow-hold');
const btnClearFog = document.getElementById('btn-clear-fog');
const btnMirrorFlip = document.getElementById('btn-mirror-flip');
const btnPointerMode = document.getElementById('btn-pointer-mode');
const rangeSensitivity = document.getElementById('range-sensitivity');
const valSensitivity = document.getElementById('val-sensitivity');
const rangeEvap = document.getElementById('range-evap');
const valEvap = document.getElementById('val-evap');
const chkFaceGate = document.getElementById('chk-face-gate');
const chkGuides = document.getElementById('chk-guides');
const sensorStatusTag = document.getElementById('sensor-status-tag');

const selGeminiModel = document.getElementById('sel-gemini-model');
const inputGeminiKey = document.getElementById('input-gemini-key');
const btnEnhanceDoodle = document.getElementById('btn-enhance-doodle');
const btnClearNeon = document.getElementById('btn-clear-neon');
const inputRevealTopic = document.getElementById('input-reveal-topic');
const btnGenerateReveal = document.getElementById('btn-generate-reveal');
const geminiLatencyTag = document.getElementById('gemini-latency-tag');
const phrasePill = document.getElementById('phrase-pill');

// Core Subsystems
const renderer = createMirrorRenderer(mirrorCanvas);
const sensors = createMirrorSensors();
const audio = createMirrorAudio();
const droplets = new DropletSystem(64);

// Offscreen reveal canvas for behind-the-fog Wipe-to-Reveal graphics
const revealCanvas = document.createElement('canvas');
revealCanvas.width = 1280;
revealCanvas.height = 720;
const revealCtx = revealCanvas.getContext('2d');

// Interactive State
let controlsOpen = false;
let mirrorVideo = urlParams.get('mirror') !== '0';
let pointerTool = 'palm'; // 'palm' | 'doodle'
let sensitivity = 0.65;
let evapRate = 0.014;
let requireFaceGate = true;
let showGuides = true;

let spaceBlowHeld = false;
let uiBlowHeld = false;
let approxFogLevel = 0.55;
let dropletSpawnCooldown = 0;

// Hand state memory (per hand slot 0..1)
const prevHandStates = [null, null];
const activeDoodleStrokes = [];
let handDoodleStroke = null;
let peaceHoldSec = 0;
let peaceTriggered = false;

// Pointer state
const activePointers = new Map();
let pointerDoodleStroke = null;

// Neon Glass graphic state
let activeNeonGraphic = null;
let neonRevealProgress = 0;
let neonBusy = false;

// Restore saved Gemini preferences
selGeminiModel.value = getSavedModel();
inputGeminiKey.value = getSavedApiKey();

// Transient bottom-center phrase pill (auto-dismisses initial welcome cue on first wipe/breath)
let pillTimer = null;
let welcomeCueActive = false;
function dismissWelcomeCue() {
  if (!welcomeCueActive) return;
  welcomeCueActive = false;
  phrasePill.classList.remove('is-visible');
  if (pillTimer) {
    window.clearTimeout(pillTimer);
    pillTimer = null;
  }
}
function showPhrase(msg, durationMs = 2800, isWelcome = false) {
  if (vcamClean) return;
  welcomeCueActive = isWelcome;
  phrasePill.textContent = msg;
  phrasePill.classList.add('is-visible');
  if (pillTimer) window.clearTimeout(pillTimer);
  pillTimer = window.setTimeout(() => {
    phrasePill.classList.remove('is-visible');
    welcomeCueActive = false;
    pillTimer = null;
  }, durationMs);
}

function setControlsOpen(open) {
  controlsOpen = Boolean(open);
  controlsPanel.classList.toggle('is-open', controlsOpen);
  btnStandaloneControls?.classList.toggle('is-active', controlsOpen);
  if (isEmbedded) {
    window.parent.postMessage({ type: 'lc:controls-state', open: controlsOpen }, window.location.origin);
  }
}

function setVcamClean(next, notifyParent = true) {
  vcamClean = Boolean(next);
  document.body.classList.toggle('vcam-clean', vcamClean);
  btnVcam.classList.toggle('is-active', vcamClean);
  if (vcamClean && controlsOpen) {
    setControlsOpen(false);
  }
  if (notifyParent && isEmbedded) {
    window.parent.postMessage({ type: 'lc:vcam-mode', active: vcamClean }, window.location.origin);
  }
  if (!vcamClean) {
    showPhrase('Controls visible · Press V for clean OBS Virtual Camera mode', 2400);
  }
}

function updateMirrorFlipUi() {
  btnMirrorFlip.textContent = mirrorVideo ? 'Mirror: On' : 'Mirror: Meet';
  btnMirrorFlip.classList.toggle('is-active', mirrorVideo);
}
updateMirrorFlipUi();

function updateSensorStatusTag() {
  const parts = [];
  if (sensors.cameraActive) parts.push('Cam+Face+Hand');
  if (sensors.micActive) parts.push('Breath');
  sensorStatusTag.textContent = parts.length > 0 ? parts.join(' · ') : 'Touch / Mouse';
}

function resizeAll() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
  renderer.resize(w, h, dpr);

  const cw = Math.max(2, Math.round(w * dpr));
  const ch = Math.max(2, Math.round(h * dpr));
  if (neonCanvas.width !== cw || neonCanvas.height !== ch) {
    neonCanvas.width = cw;
    neonCanvas.height = ch;
  }
  if (sensorCanvas.width !== cw || sensorCanvas.height !== ch) {
    sensorCanvas.width = cw;
    sensorCanvas.height = ch;
  }
}
resizeAll();
window.addEventListener('resize', resizeAll);

// Seed a handful of organically scattered water beads on the initial cozy steamed mirror
const initialBeads = [
  [0.14, 0.19, 0.0072, 1.1],
  [0.29, 0.34, 0.0094, 0.7],
  [0.41, 0.15, 0.0081, 1.8],
  [0.58, 0.28, 0.0068, 2.3],
  [0.73, 0.17, 0.0098, 0.9],
  [0.84, 0.41, 0.0076, 1.6],
  [0.21, 0.62, 0.0065, 2.1],
  [0.67, 0.56, 0.0085, 1.4],
];
for (const [bx, by, br, bh] of initialBeads) {
  droplets.spawn(bx, by, br, bh);
}

// --- Sensor Toggles ---
async function handleToggleCamera() {
  if (sensors.cameraActive) {
    sensors.stopCamera();
    btnCamera.classList.remove('is-active', 'is-loading');
    updateSensorStatusTag();
    showPhrase('Camera & tracking stopped · Studio mirror restored', 2200);
    return;
  }
  btnCamera.classList.add('is-loading');
  showPhrase('Starting webcam, Face & Hand tracking…', 4200);
  try {
    await sensors.startCamera();
    btnCamera.classList.add('is-active');
    updateSensorStatusTag();
    showPhrase('Live! Blow on mic (or hold Space) to fog · Wipe with palm · Doodle with 1 finger', 4200);
  } catch (err) {
    const msg =
      err?.name === 'NotAllowedError'
        ? 'Camera permission denied · Mouse & touch still work'
        : 'Could not open webcam · Check permissions or OBS device lock';
    showPhrase(msg, 3600);
  } finally {
    btnCamera.classList.remove('is-loading');
  }
}

async function handleToggleMic() {
  if (sensors.micActive) {
    sensors.stopMic();
    btnMic.classList.remove('is-active', 'is-loading');
    updateSensorStatusTag();
    showPhrase('Breath microphone off', 1800);
    return;
  }
  btnMic.classList.add('is-loading');
  showPhrase('Calibrating breath mic (0.5s)…', 2400);
  try {
    await sensors.startMic();
    btnMic.classList.add('is-active');
    updateSensorStatusTag();
    showPhrase('Breath mic ready! Blow or huff toward the lens to steam up the glass', 3600);
  } catch (err) {
    const msg =
      err?.name === 'NotAllowedError'
        ? 'Microphone permission denied · Hold Space to fog instead'
        : 'Could not open microphone · Hold Space to fog';
    showPhrase(msg, 3400);
  } finally {
    btnMic.classList.remove('is-loading');
  }
}

function handleToggleAudio() {
  const on = audio.toggle();
  btnAudio.classList.toggle('is-active', on);
  showPhrase(on ? 'Tactile glass & breath SFX on' : 'Glass SFX muted', 1800);
}

// --- Phase 2: Gemini Neon Glass ---
async function handleEnhanceDoodle() {
  if (neonBusy) return;
  if (activeDoodleStrokes.length === 0) {
    showPhrase('Draw in the fog first (1 finger extended, or switch Mouse → Doodle)', 3200);
    return;
  }

  neonBusy = true;
  btnGemini.classList.add('is-loading');
  btnEnhanceDoodle.disabled = true;
  const apiKey = inputGeminiKey.value.trim();
  const model = selGeminiModel.value;
  showPhrase(apiKey ? `Gemini (${model}) reading your fog sketch…` : 'Tracing local Neon Ink preview…', 4000);

  try {
    const res = await enhanceMirrorDoodle({
      strokes: activeDoodleStrokes,
      sourceCanvas: mirrorCanvas,
      apiKey,
      model,
      mirrorOutput: !mirrorVideo,
    });
    if (res.graphic) {
      activeNeonGraphic = res.graphic;
      neonRevealProgress = 0;
      btnGemini.classList.add('is-neon');
      audio.playNeonChime();

      if (res.mode === 'gemini') {
        geminiLatencyTag.textContent = `${res.latencyMs}ms · ${res.modelUsed.replace('gemini-', '')}`;
        showPhrase(
          res.graphic.caption
            ? `✨ ${res.graphic.title} — ${res.graphic.caption}`
            : `✨ ${res.graphic.title || 'Neon Glass Ink'} (${res.latencyMs}ms)`,
          4200
        );
      } else {
        geminiLatencyTag.textContent = 'Local Preview';
        showPhrase('✨ Neon preview active · Paste a Gemini API key in Controls for AI sketch recognition', 4000);
      }
    }
  } catch (err) {
    showPhrase(`Gemini error: ${err?.message || 'Check API key & network'}`, 4400);
  } finally {
    neonBusy = false;
    btnGemini.classList.remove('is-loading');
    btnEnhanceDoodle.disabled = false;
  }
}

async function handleGenerateReveal() {
  const topic = inputRevealTopic.value.trim();
  if (!topic || neonBusy) {
    showPhrase('Enter a short topic first (e.g. "Q4 Growth +42%")', 2600);
    return;
  }

  neonBusy = true;
  btnGenerateReveal.disabled = true;
  const apiKey = inputGeminiKey.value.trim();
  const model = selGeminiModel.value;
  showPhrase(apiKey ? `Generating Wipe-to-Reveal card via ${model}…` : 'Building local Wipe-to-Reveal card…', 3800);

  try {
    const res = await generateRevealGraphic({ prompt: topic, apiKey, model });
    if (res?.graphic) {
      drawNeonGraphicToCanvas(revealCtx, res.graphic, revealCanvas.width, revealCanvas.height, 1.0, 0);
      renderer.setRevealCanvas(revealCanvas);
      // Steam up the glass so the reveal sits dramatically behind the fog!
      renderer.seedFog();
      approxFogLevel = 0.72;
      audio.playNeonChime();
      if (res.mode === 'gemini') {
        geminiLatencyTag.textContent = `${res.latencyMs}ms · reveal`;
      }
      showPhrase(`Hidden behind fog! Wipe the glass to reveal "${res.graphic.title || topic}"`, 4000);
    }
  } catch (err) {
    showPhrase(`Gemini reveal error: ${err?.message || 'Check API key'}`, 4200);
  } finally {
    neonBusy = false;
    btnGenerateReveal.disabled = false;
  }
}

function clearNeonAndReveal() {
  activeNeonGraphic = null;
  neonRevealProgress = 0;
  activeDoodleStrokes.length = 0;
  btnGemini.classList.remove('is-neon');
  neonCtx.clearRect(0, 0, neonCanvas.width, neonCanvas.height);
  renderer.setRevealCanvas(null);
  showPhrase('Neon Glass cleared', 1600);
}

// --- UI Event Wiring ---
btnStandaloneControls?.addEventListener('click', () => setControlsOpen(!controlsOpen));
btnCamera.addEventListener('click', () => void handleToggleCamera());
btnMic.addEventListener('click', () => void handleToggleMic());
btnGemini.addEventListener('click', () => void handleEnhanceDoodle());
btnVcam.addEventListener('click', () => setVcamClean(!vcamClean));
btnAudio.addEventListener('click', handleToggleAudio);

btnBlowHold.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  uiBlowHeld = true;
  btnBlowHold.classList.add('is-active');
});
const releaseUiBlow = () => {
  uiBlowHeld = false;
  btnBlowHold.classList.remove('is-active');
};
btnBlowHold.addEventListener('pointerup', releaseUiBlow);
btnBlowHold.addEventListener('pointerleave', releaseUiBlow);
btnBlowHold.addEventListener('pointercancel', releaseUiBlow);

btnClearFog.addEventListener('click', () => {
  renderer.clearFog();
  droplets.clear();
  approxFogLevel = 0;
  activeDoodleStrokes.length = 0;
  showPhrase('Glass wiped squeaky-clean', 1800);
});

btnMirrorFlip.addEventListener('click', () => {
  mirrorVideo = !mirrorVideo;
  updateMirrorFlipUi();
  showPhrase(
    mirrorVideo
      ? 'Mirror On (natural self-view)'
      : 'Meet Mode (un-mirrored output so audience reads drawings forward)',
    2800
  );
});

btnPointerMode.addEventListener('click', () => {
  pointerTool = pointerTool === 'palm' ? 'doodle' : 'palm';
  btnPointerMode.textContent = pointerTool === 'palm' ? 'Mouse: Palm' : 'Mouse: Doodle';
  btnPointerMode.classList.toggle('is-active', pointerTool === 'doodle');
  showPhrase(
    pointerTool === 'doodle'
      ? 'Mouse Doodle mode · Sketch on fog, then press G for Gemini Neon ✨'
      : 'Mouse Palm Wipe mode · Drag to wipe condensation',
    2600
  );
});

rangeSensitivity.addEventListener('input', () => {
  sensitivity = parseFloat(rangeSensitivity.value);
  valSensitivity.textContent = `${Math.round(sensitivity * 100)}%`;
});

rangeEvap.addEventListener('input', () => {
  evapRate = parseFloat(rangeEvap.value);
  valEvap.textContent = evapRate === 0 ? 'Frozen' : evapRate < 0.022 ? 'Slow' : evapRate < 0.042 ? 'Medium' : 'Fast';
});

chkFaceGate.addEventListener('change', () => {
  requireFaceGate = chkFaceGate.checked;
});
chkGuides.addEventListener('change', () => {
  showGuides = chkGuides.checked;
});

selGeminiModel.addEventListener('change', () => {
  const saved = setSavedModel(selGeminiModel.value);
  selGeminiModel.value = saved;
  showPhrase(`Gemini model set to ${saved}`, 2000);
});

inputGeminiKey.addEventListener('change', () => {
  setSavedApiKey(inputGeminiKey.value);
  if (inputGeminiKey.value.trim()) {
    showPhrase('Gemini API key saved locally in browser storage', 2200);
  }
});

btnEnhanceDoodle.addEventListener('click', () => void handleEnhanceDoodle());
btnClearNeon.addEventListener('click', clearNeonAndReveal);
btnGenerateReveal.addEventListener('click', () => void handleGenerateReveal());
inputRevealTopic.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    void handleGenerateReveal();
  }
});

// --- Pointer / Touch Interaction on the Mirror Glass ---
mirrorCanvas.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });
mirrorCanvas.addEventListener('gesturechange', (e) => e.preventDefault(), { passive: false });

mirrorCanvas.addEventListener('pointerdown', (e) => {
  mirrorCanvas.setPointerCapture(e.pointerId);
  const nx = e.clientX / Math.max(1, window.innerWidth);
  const ny = e.clientY / Math.max(1, window.innerHeight);
  activePointers.set(e.pointerId, {
    x: nx,
    y: ny,
    prevX: nx,
    prevY: ny,
    speed: 0,
    isDoodle: pointerTool === 'doodle' || e.shiftKey,
  });
  if (pointerTool === 'doodle' || e.shiftKey) {
    pointerDoodleStroke = [[nx, ny]];
    activeDoodleStrokes.push(pointerDoodleStroke);
    if (activeDoodleStrokes.length > 24) activeDoodleStrokes.shift();
  }
});

mirrorCanvas.addEventListener('pointermove', (e) => {
  const p = activePointers.get(e.pointerId);
  if (!p) return;
  const nx = e.clientX / Math.max(1, window.innerWidth);
  const ny = e.clientY / Math.max(1, window.innerHeight);
  p.x = nx;
  p.y = ny;
  if (p.isDoodle && pointerDoodleStroke) {
    const last = pointerDoodleStroke[pointerDoodleStroke.length - 1];
    if (!last || Math.hypot(nx - last[0], ny - last[1]) > 0.008) {
      pointerDoodleStroke.push([nx, ny]);
    }
  }
});

const endPointer = (e) => {
  activePointers.delete(e.pointerId);
  if (activePointers.size === 0) {
    pointerDoodleStroke = null;
  }
};
mirrorCanvas.addEventListener('pointerup', endPointer);
mirrorCanvas.addEventListener('pointercancel', endPointer);

// --- Presentation Keyboard Shortcuts ---
window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
    return;
  }
  if (e.code === 'Space') {
    e.preventDefault();
    spaceBlowHeld = true;
  } else if (e.key === 'c' || e.key === 'C') {
    renderer.clearFog();
    droplets.clear();
    approxFogLevel = 0;
    activeDoodleStrokes.length = 0;
    showPhrase('Mirror cleared', 1500);
  } else if (e.key === 'g' || e.key === 'G') {
    void handleEnhanceDoodle();
  } else if (e.key === 'x' || e.key === 'X') {
    clearNeonAndReveal();
  } else if (e.key === 'm' || e.key === 'M') {
    mirrorVideo = !mirrorVideo;
    updateMirrorFlipUi();
    showPhrase(mirrorVideo ? 'Mirror: On' : 'Mirror: Meet Output', 1800);
  } else if (e.key === 'v' || e.key === 'V') {
    setVcamClean(!vcamClean);
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'Space') {
    spaceBlowHeld = false;
  }
});

// --- Host Iframe Bridge (SCENE_GUIDE.md) ---
let databotMod = null;
let lastDatabotWipeX = null;
let voiceFrame = null;

window.addEventListener('message', (ev) => {
  if (ev.origin !== window.location.origin) return;
  const data = ev.data;
  if (!data || typeof data !== 'object') return;
  if (data.type === 'lc:toggle-controls') {
    if (vcamClean) setVcamClean(false, false);
    setControlsOpen(!controlsOpen);
  } else if (data.type === 'lc:stop-sensors') {
    voiceFrame = null;
    sensors.stopAll();
    audio.disable();
    btnCamera.classList.remove('is-active', 'is-loading');
    btnMic.classList.remove('is-active', 'is-loading');
    btnAudio.classList.remove('is-active');
    updateSensorStatusTag();
  } else if (data.type === 'lc:vcam-mode') {
    setVcamClean(Boolean(data.active), false);
  } else if (data.type === 'lc:set-audio') {
    const want = Boolean(data.enabled);
    if (btnAudio.classList.contains('is-active') !== want) handleToggleAudio();
  } else if (data.type === 'lc:set-webcam') {
    const want = Boolean(data.enabled);
    if (Boolean(sensors.cameraActive) !== want) void handleToggleCamera();
  } else if (data.type === 'lc:voice-frame') {
    voiceFrame = data.active ? data : null;
  } else if (data.type === 'lc:databot-mod') {
    if (!data.active) {
      databotMod = null;
      lastDatabotWipeX = null;
      if (rangeEvap) evapRate = Number(rangeEvap.value);
      return;
    }
    databotMod = data.values && typeof data.values === 'object' ? data.values : {};
    if (typeof databotMod.evap === 'number') {
      evapRate = Math.max(0, Math.min(0.06, databotMod.evap));
    }
    if (Array.isArray(data.triggers) && data.triggers.includes('clear')) {
      renderer.clearFog();
      droplets.clear();
      approxFogLevel = 0;
      activeDoodleStrokes.length = 0;
      showPhrase('Mirror cleared · Databot', 1500);
    }
  }
});

window.addEventListener('pagehide', () => {
  sensors.stopAll();
  audio.disable();
  renderer.dispose();
});

// --- Subtle Gossamer Hand/Mouth Tracking Reticle (hidden in OBS vcam-clean mode) ---
function renderSensorGuides(face, handInfos, breath) {
  const w = sensorCanvas.width;
  const h = sensorCanvas.height;
  sensorCtx.clearRect(0, 0, w, h);
  if (!showGuides || vcamClean) return;

  // Breath plume origin ring when face is detected & blowing
  if (face?.present && (breath.blowing || sensors.micActive)) {
    const mx = breath.originX * w;
    const my = breath.originY * h;
    sensorCtx.save();
    sensorCtx.beginPath();
    sensorCtx.arc(mx, my, breath.blowing ? 18 + breath.intensity * 26 : 9, 0, Math.PI * 2);
    sensorCtx.strokeStyle = breath.blowing
      ? `rgba(82, 227, 255, ${0.42 + breath.intensity * 0.4})`
      : 'rgba(180, 220, 255, 0.2)';
    sensorCtx.lineWidth = breath.blowing ? 2.2 : 1.2;
    sensorCtx.stroke();
    sensorCtx.restore();
  }

  // Hand wipe / doodle brush cursor
  for (const info of handInfos) {
    if (!info || info.mode === 'fist') continue;
    const x = info.primary.x * w;
    const y = info.primary.y * h;
    sensorCtx.save();
    if (info.mode === 'doodle') {
      // Crisp neon fingertip pen ring
      sensorCtx.beginPath();
      sensorCtx.arc(x, y, 12, 0, Math.PI * 2);
      sensorCtx.strokeStyle = 'rgba(82, 227, 255, 0.85)';
      sensorCtx.lineWidth = 2;
      sensorCtx.stroke();
      sensorCtx.beginPath();
      sensorCtx.arc(x, y, 3, 0, Math.PI * 2);
      sensorCtx.fillStyle = '#ffffff';
      sensorCtx.fill();
    } else if (info.mode === 'palm') {
      // Soft gossamer squeegee aura
      const r = Math.max(26, info.palmScale * w * 0.42);
      sensorCtx.beginPath();
      sensorCtx.arc(x, y, r, 0, Math.PI * 2);
      sensorCtx.strokeStyle = 'rgba(210, 238, 255, 0.32)';
      sensorCtx.setLineDash([6, 6]);
      sensorCtx.lineWidth = 1.6;
      sensorCtx.stroke();
    } else if (info.mode === 'peace') {
      // Peace sign charging ring for hands-free Gemini Neon ✨!
      const prog = Math.min(1, peaceHoldSec / 0.75);
      sensorCtx.beginPath();
      sensorCtx.arc(x, y, 28, -Math.PI / 2, -Math.PI / 2 + prog * Math.PI * 2);
      sensorCtx.strokeStyle = '#ff5ad6';
      sensorCtx.lineWidth = 3.2;
      sensorCtx.stroke();
    }
    sensorCtx.restore();
  }
}

// --- 60fps Main Simulation & Render Loop ---
let lastMs = performance.now();

function tick(nowMs) {
  window.requestAnimationFrame(tick);

  const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) / 1000));
  lastMs = nowMs;
  const timeSec = nowMs * 0.001;

  const vpW = window.innerWidth;
  const vpH = window.innerHeight;

  // 1. Update Face + Hand MediaPipe vision on new webcam frames
  const { face, hands } = sensors.updateVision(nowMs, vpW, vpH, mirrorVideo);

  // 2. Evaluate 3-sensor Breath Fusion (optionally blended with Databot humidity/CO2 fog)
  const breath = evaluateBreathFusion({
    audio: sensors.latestAudio,
    face,
    sensitivity,
    manualBlow: spaceBlowHeld || uiBlowHeld,
    requireFaceGate,
  });

  if (databotMod && typeof databotMod.fog === 'number' && databotMod.fog > 0.08) {
    breath.blowing = true;
    breath.intensity = Math.max(breath.intensity, Math.min(1, databotMod.fog));
    breath.radius = Math.max(breath.radius, 0.28 + databotMod.fog * 0.22);
    if (!face?.present) {
      breath.originX = 0.5;
      breath.originY = 0.52;
    }
  }
  if (voiceFrame && voiceFrame.active && voiceFrame.breath > 0.14) {
    breath.blowing = true;
    breath.intensity = Math.max(breath.intensity, Math.min(1, voiceFrame.breath));
    breath.radius = Math.max(breath.radius, 0.26 + voiceFrame.breath * 0.24);
    if (!face?.present) {
      breath.originX = 0.5;
      breath.originY = 0.52;
    }
  }

  if (breath.blowing) {
    approxFogLevel = Math.min(1, approxFogLevel + breath.intensity * dt * 0.55);
    // Dense warm breath nucleates fresh water droplets near the plume!
    dropletSpawnCooldown -= dt;
    if (approxFogLevel > 0.52 && dropletSpawnCooldown <= 0) {
      const jitterX = (Math.random() - 0.5) * breath.radius * 1.4;
      const jitterY = (Math.random() - 0.5) * breath.radius * 1.2;
      droplets.spawn(
        breath.originX + jitterX,
        breath.originY + jitterY,
        0.0065 + Math.random() * 0.0055
      );
      dropletSpawnCooldown = 0.24;
    }
  } else {
    approxFogLevel = Math.max(0, approxFogLevel - evapRate * dt * 0.8);
  }

  // 3. Collect all Wipe / Doodle / Droplet-Trail Brushes for this frame
  const brushes = [];
  const handInfos = [];
  let maxWipeSpeed = 0;
  let anyPeaceSign = false;
  let anyHandDoodling = false;

  for (let i = 0; i < 2; i++) {
    const lm = hands[i];
    if (!lm) {
      prevHandStates[i] = null;
      continue;
    }
    const info = classifyHandBrush(lm, prevHandStates[i], dt);
    prevHandStates[i] = info;
    if (!info) continue;
    handInfos.push(info);

    if (info.mode === 'peace') {
      anyPeaceSign = true;
    }

    if (info.mode === 'doodle') {
      anyHandDoodling = true;
      if (!handDoodleStroke) {
        handDoodleStroke = [[info.primary.x, info.primary.y]];
        activeDoodleStrokes.push(handDoodleStroke);
        if (activeDoodleStrokes.length > 24) activeDoodleStrokes.shift();
      } else {
        const last = handDoodleStroke[handDoodleStroke.length - 1];
        if (!last || Math.hypot(info.primary.x - last[0], info.primary.y - last[1]) > 0.008) {
          handDoodleStroke.push([info.primary.x, info.primary.y]);
        }
      }
    }

    if (info.brushes.length > 0) {
      maxWipeSpeed = Math.max(maxWipeSpeed, info.speed);
      for (const b of info.brushes) {
        brushes.push(b);
      }
      // Palm wipe squeezes a bead of water at the bottom rim occasionally!
      if (info.mode === 'palm' && approxFogLevel > 0.35 && info.speed > 0.35 && Math.random() < 0.08) {
        droplets.spawn(
          info.primary.x + (Math.random() - 0.5) * 0.08,
          info.primary.y + info.palmScale * 0.35,
          0.0075 + Math.random() * 0.004,
          0.18
        );
      }
    }
  }

  if (!anyHandDoodling) {
    handDoodleStroke = null;
  }

  // Hands-free Peace Sign ✌️ trigger for Gemini Neon Glass!
  if (anyPeaceSign && activeDoodleStrokes.length > 0 && !neonBusy) {
    peaceHoldSec += dt;
    if (peaceHoldSec >= 0.75 && !peaceTriggered) {
      peaceTriggered = true;
      void handleEnhanceDoodle();
    }
  } else {
    peaceHoldSec = Math.max(0, peaceHoldSec - dt * 2.5);
    if (!anyPeaceSign) peaceTriggered = false;
  }

  // Pointer / Touch brushes
  if (databotMod && typeof databotMod.wipeX === 'number') {
    const wx = Math.max(0.08, Math.min(0.92, databotMod.wipeX));
    const wy = 0.5 + Math.sin(timeSec * 0.9) * 0.14;
    if (lastDatabotWipeX !== null && Math.abs(wx - lastDatabotWipeX) > 0.009) {
      const speed = Math.abs(wx - lastDatabotWipeX) / dt;
      maxWipeSpeed = Math.max(maxWipeSpeed, speed);
      brushes.push({
        x0: lastDatabotWipeX,
        y0: wy,
        x1: wx,
        y1: wy,
        radius: 0.075,
        strength: 0.85,
        streak: Math.min(0.6, speed * 0.22),
        isDoodle: false,
      });
    }
    lastDatabotWipeX = wx;
  }

  for (const p of activePointers.values()) {
    const dist = Math.hypot(p.x - p.prevX, p.y - p.prevY);
    const speed = dist / dt;
    maxWipeSpeed = Math.max(maxWipeSpeed, speed);
    brushes.push({
      x0: p.prevX,
      y0: p.prevY,
      x1: p.x,
      y1: p.y,
      radius: p.isDoodle ? 0.017 : 0.082,
      strength: p.isDoodle ? 0.96 : 0.88,
      streak: p.isDoodle ? 0.14 : Math.min(0.68, speed * 0.25),
      isDoodle: p.isDoodle,
    });
    if (!p.isDoodle && approxFogLevel > 0.35 && speed > 0.35 && Math.random() < 0.08) {
      droplets.spawn(p.x, p.y + 0.06, 0.008, 0.22);
    }
    p.prevX = p.x;
    p.prevY = p.y;
  }

  if (welcomeCueActive && (brushes.length > 0 || breath.blowing)) {
    dismissWelcomeCue();
  }

  // 4. Advance Gravity Water Droplets & feed their clear trails into the condensation shader
  const dropletTrails = droplets.step(dt, approxFogLevel);
  for (const t of dropletTrails) {
    brushes.push(t);
  }

  // 5. Render Optical WebGL2 Mirror Pass
  renderer.render({
    dt,
    time: timeSec,
    video: sensors.cameraActive ? sensors.video : null,
    mirrorVideo,
    evapRate,
    breath,
    brushes,
    droplets: droplets.droplets,
  });

  // 6. Animate & Render Floating Gemini Neon Glass Overlay
  if (activeNeonGraphic) {
    neonRevealProgress = Math.min(1, neonRevealProgress + dt * 1.35);
    drawNeonGraphicToCanvas(
      neonCtx,
      activeNeonGraphic,
      neonCanvas.width,
      neonCanvas.height,
      neonRevealProgress,
      timeSec
    );
  }

  // 7. Render Subtle Sensor Guides & Tactile Audio
  renderSensorGuides(face, handInfos, breath);
  audio.updateContinuous({
    wipeSpeed: maxWipeSpeed,
    wipeOnFog: approxFogLevel,
    breathIntensity: breath.blowing ? breath.intensity : 0,
  });
}

window.requestAnimationFrame(tick);

// Vanishing welcome cue (auto-hidden in ?vcam=1 mode and dismissed immediately on first wipe/breath)
if (!vcamClean) {
  showPhrase('Drag to wipe the steamed glass · Hold Space or breathe to re-fog', 4200, true);
}
