import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.172.0/build/three.module.js';
import { createDiscoveryEngine, EPOCHS } from './discoveryEngine.js';
import { createStephensonAudio } from './stephensonAudio.js';
import { createStephensonRig } from './stephensonMesh.js';
import { createStephensonHandTracker } from './stephensonHands.js';

const canvas = document.getElementById('stephenson-canvas');
const handOverlay = document.getElementById('hand-overlay');
const btnHands = document.getElementById('btn-hands');
const btnAudio = document.getElementById('btn-audio');
const controlsPanel = document.getElementById('controls-panel');
const btnStandaloneControls = document.getElementById('btn-standalone-controls');
const phaseLabelEl = document.getElementById('phase-label');
const convergenceFillEl = document.getElementById('convergence-fill');
const yearsReadoutEl = document.getElementById('years-readout');
const rateReadoutEl = document.getElementById('rate-readout');
const eraHintEl = document.getElementById('era-hint');
const phrasePill = document.getElementById('phrase-pill');

const epochButtons = {
  calculus: document.getElementById('btn-epoch-calculus'),
  cipher: document.getElementById('btn-epoch-cipher'),
  diamond: document.getElementById('btn-epoch-diamond'),
  orbital: document.getElementById('btn-epoch-orbital'),
};

const tempoButtons = {
  meditative: document.getElementById('btn-tempo-meditative'),
  accelerated: document.getElementById('btn-tempo-accelerated'),
  overclock: document.getElementById('btn-tempo-overclock'),
};

const btnBreakthrough = document.getElementById('btn-breakthrough');
const btnEpigram = document.getElementById('btn-epigram');
const btnCamUnderlay = document.getElementById('btn-cam-underlay');
const btnResetView = document.getElementById('btn-reset-view');

let controlsOpen = false;
function setControlsOpen(next) {
  controlsOpen = Boolean(next);
  if (controlsPanel) controlsPanel.classList.toggle('open', controlsOpen);
  if (btnStandaloneControls) btnStandaloneControls.classList.toggle('active', controlsOpen);
  if (window.self !== window.top) {
    window.parent.postMessage({ type: 'lc:controls-state', open: controlsOpen }, window.location.origin);
  }
}

if (btnStandaloneControls) {
  btnStandaloneControls.addEventListener('click', () => setControlsOpen(!controlsOpen));
}
if (window.self !== window.top) {
  document.body.classList.add('embedded');
}

function syncAudioButton(on) {
  if (!btnAudio) return;
  btnAudio.classList.toggle('is-active', on);
  btnAudio.setAttribute('aria-pressed', on ? 'true' : 'false');
  btnAudio.title = on ? 'Atelier Audio (On)' : 'Atelier Audio (Muted)';
}

function syncHandsButton(active, loading = false) {
  if (!btnHands) return;
  btnHands.classList.toggle('is-active', active);
  btnHands.classList.toggle('is-loading', loading);
  btnHands.setAttribute('aria-pressed', active ? 'true' : 'false');
  btnHands.title = loading
    ? 'Starting Webcam Hand Tracking…'
    : active
      ? 'Webcam Hand Tracking (On)'
      : 'Webcam Hand Tracking (Off)';
}

// --- Transient Bottom-Center Epigram / Breakthrough Pill ---
let phraseTimer = null;
function showPhrase(text, durationSec = 4.2) {
  if (!phrasePill || !text) return;
  phrasePill.textContent = text;
  phrasePill.classList.add('visible');
  if (phraseTimer) window.clearTimeout(phraseTimer);
  phraseTimer = window.setTimeout(() => {
    phrasePill.classList.remove('visible');
    phraseTimer = null;
  }, durationSec * 1000);
}

// --- Renderer & Warm Nocturnal Atelier Scene ---
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: false,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;

const scene = new THREE.Scene();
const bgColor = new THREE.Color(0x0f0d0c);
scene.background = bgColor;
scene.fog = new THREE.FogExp2(0x0f0d0c, 0.088);

const camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.1, 45);

// --- Cinema Atelier Three-Point + Warm Rim Lighting ---
const hemiLight = new THREE.HemisphereLight(0xffe6c2, 0x16141a, 0.72);
scene.add(hemiLight);

// Warm banker's-lamp tungsten key light from upper-right
const keyLight = new THREE.DirectionalLight(0xffdfb2, 2.25);
keyLight.position.set(3.2, 4.1, 3.8);
scene.add(keyLight);

// Cool analytical rim light from upper-left rear to sculpt obsidian & brass edges
const rimLight = new THREE.DirectionalLight(0x7ac4ff, 1.35);
rimLight.position.set(-3.6, 2.8, -3.1);
scene.add(rimLight);

// Subtle warm upward brass fill from the drafting plinth
const benchFill = new THREE.PointLight(0xd99248, 0.85, 7);
benchFill.position.set(0, -0.7, 1.7);
scene.add(benchFill);

// --- Floating Atelier Dust Motes & Computation Sparks ---
const MOTE_COUNT = 140;
const moteGeo = new THREE.BufferGeometry();
const motePos = new Float32Array(MOTE_COUNT * 3);
const moteVel = new Float32Array(MOTE_COUNT * 3);
for (let i = 0; i < MOTE_COUNT; i++) {
  motePos[i * 3] = (Math.random() - 0.5) * 6.8;
  motePos[i * 3 + 1] = (Math.random() - 0.5) * 4.4;
  motePos[i * 3 + 2] = (Math.random() - 0.5) * 4.4;
  moteVel[i * 3] = (Math.random() - 0.5) * 0.08;
  moteVel[i * 3 + 1] = 0.03 + Math.random() * 0.07;
  moteVel[i * 3 + 2] = (Math.random() - 0.5) * 0.06;
}
moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));

const moteCanvas = document.createElement('canvas');
moteCanvas.width = 64;
moteCanvas.height = 64;
const mCtx = moteCanvas.getContext('2d');
const mGrad = mCtx.createRadialGradient(32, 32, 2, 32, 32, 30);
mGrad.addColorStop(0, 'rgba(255, 248, 232, 0.95)');
mGrad.addColorStop(0.45, 'rgba(234, 181, 102, 0.45)');
mGrad.addColorStop(1, 'rgba(234, 181, 102, 0)');
mCtx.fillStyle = mGrad;
mCtx.fillRect(0, 0, 64, 64);
const moteTex = new THREE.CanvasTexture(moteCanvas);

const moteMat = new THREE.PointsMaterial({
  map: moteTex,
  size: 0.085,
  transparent: true,
  opacity: 0.62,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  color: new THREE.Color(EPOCHS.calculus.accentHex),
});
const motePoints = new THREE.Points(moteGeo, moteMat);
scene.add(motePoints);

function burstSparks(origin, count = 28, strength = 1.0) {
  for (let i = 0; i < count; i++) {
    const idx = Math.floor(Math.random() * MOTE_COUNT);
    const i3 = idx * 3;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    const spd = (0.35 + Math.random() * 0.85) * strength;
    motePos[i3] = origin.x + (Math.random() - 0.5) * 0.3;
    motePos[i3 + 1] = origin.y + (Math.random() - 0.5) * 0.3;
    motePos[i3 + 2] = origin.z + (Math.random() - 0.5) * 0.3;
    moteVel[i3] = Math.sin(phi) * Math.cos(theta) * spd;
    moteVel[i3 + 1] = Math.cos(phi) * spd * 0.8 + 0.16;
    moteVel[i3 + 2] = Math.sin(phi) * Math.sin(theta) * spd;
  }
}

// --- Core Controllers & 3D Rig ---
const rig = createStephensonRig();
scene.add(rig.root);

const engine = createDiscoveryEngine('calculus');
const audio = createStephensonAudio();
const hands = createStephensonHandTracker(handOverlay);

// Update CSS accent custom properties when epoch changes so the HUD harmonizes with the 3D optics
function syncEpochUI() {
  const ep = engine.getEpoch();
  document.documentElement.style.setProperty('--accent', ep.accentHex);
  document.documentElement.style.setProperty('--accent-border', `${ep.accentHex}7a`);
  document.documentElement.style.setProperty('--accent-soft', `${ep.accentHex}33`);
  document.documentElement.style.setProperty('--accent-hover', `${ep.accentHex}24`);
  if (eraHintEl) eraHintEl.textContent = ep.shapeLabel;

  for (const [id, btn] of Object.entries(epochButtons)) {
    if (btn) btn.classList.toggle('active', id === ep.id);
  }
}

function syncTempoUI() {
  for (const [id, btn] of Object.entries(tempoButtons)) {
    if (btn) btn.classList.toggle('active', id === engine.state.tempo);
  }
}

syncEpochUI();
syncTempoUI();

// --- Controls Panel & Audio Button Listeners ---
if (btnAudio) {
  btnAudio.addEventListener('click', () => {
    const on = audio.toggle();
    syncAudioButton(on);
  });
}

if (btnHands) {
  btnHands.addEventListener('click', async () => {
    if (hands.active) {
      hands.stop();
      syncHandsButton(false, false);
      showPhrase('Webcam hand tracking off · touch & mouse active', 2.4);
      return;
    }
    syncHandsButton(false, true);
    showPhrase('Starting webcam hand tracking…', 3.2);
    try {
      await hands.start();
      syncHandsButton(true, false);
      showPhrase('Glide hand over specimen to compress discovery · pinch to collapse or ask bot', 4.4);
    } catch (err) {
      syncHandsButton(false, false);
      const msg =
        err && err.name === 'NotAllowedError'
          ? 'Camera permission denied · touch & mouse remain active'
          : 'Webcam unavailable · drag the specimen directly with touch or mouse';
      showPhrase(msg, 3.8);
    }
  });
}

if (btnCamUnderlay) {
  btnCamUnderlay.addEventListener('click', () => {
    const next = hands.cameraUnderlay === 'off' ? 'dim' : 'off';
    hands.setCameraUnderlay(next);
    btnCamUnderlay.textContent = next === 'dim' ? 'Camera: Dim' : 'Camera: Off';
    btnCamUnderlay.classList.toggle('active', next === 'dim');
  });
}

for (const [epochId, btn] of Object.entries(epochButtons)) {
  if (!btn) continue;
  btn.addEventListener('click', () => {
    const res = engine.setEpoch(epochId);
    if (res.changed) {
      syncEpochUI();
      audio.playEpochShift(epochId);
      burstSparks(rig.specimenGroup.position, 26, 0.9);
      showPhrase(`${res.epoch.title} · ${res.epoch.eraHint}`, 3.2);
    }
  });
}

for (const [tempoId, btn] of Object.entries(tempoButtons)) {
  if (!btn) continue;
  btn.addEventListener('click', () => {
    if (engine.setTempo(tempoId)) {
      syncTempoUI();
      audio.playPruneClick();
      showPhrase(
        tempoId === 'meditative'
          ? 'Tempo: Meditative contemplation'
          : tempoId === 'overclock'
            ? 'Tempo: Overclocked rapid discovery'
            : 'Tempo: Steady analytical flow',
        2.4
      );
    }
  });
}

if (btnBreakthrough) {
  btnBreakthrough.addEventListener('click', () => {
    const res = engine.triggerBreakthrough();
    if (res.action === 'converged') {
      audio.playBreakthroughChord(engine.state.epochId);
      burstSparks(rig.specimenGroup.position, 44, 1.35);
    } else {
      audio.playEpochShift(engine.state.epochId);
      burstSparks(rig.specimenGroup.position, 20, 0.8);
    }
    showPhrase(res.line, 4.4);
  });
}

if (btnEpigram) {
  btnEpigram.addEventListener('click', () => {
    const line = engine.triggerVisorTap();
    audio.playIrisShutter();
    showPhrase(line, 4.8);
  });
}

// --- Camera Orbit, Two-Finger Pinch Zoom, and Direct Specimen Scrubbing ---
const DEFAULT_AZIMUTH = 0.24;
const DEFAULT_ELEVATION = 0.16;
const DEFAULT_DISTANCE = 5.15;

let camAzimuth = DEFAULT_AZIMUTH;
let camElevation = DEFAULT_ELEVATION;
let camDistance = DEFAULT_DISTANCE;
let targetAzimuth = DEFAULT_AZIMUTH;
let targetElevation = DEFAULT_ELEVATION;
let targetDistance = DEFAULT_DISTANCE;

if (btnResetView) {
  btnResetView.addEventListener('click', () => {
    targetAzimuth = DEFAULT_AZIMUTH;
    targetElevation = DEFAULT_ELEVATION;
    targetDistance = DEFAULT_DISTANCE;
  });
}

const activePointers = new Map();
let interactionMode = 'none'; // 'scrub' | 'orbit' | 'none'
let wasPinching = false;
let pinchStartDist = 0;
let pinchStartCamDist = DEFAULT_DISTANCE;
let pointerDownPos = { x: 0, y: 0 };
let lastPointerPos = { x: 0, y: 0 };
let pointerMoved = false;

const pointerNDC = new THREE.Vector2(0, 0);
const raycaster = new THREE.Raycaster();
const gazeTarget = new THREE.Vector2(0, 0);
const currentGaze = new THREE.Vector2(0, 0);
const scrubTargetWorld = new THREE.Vector3();
let scrubTargetActive = false;
let scrubDecayTimer = 0;

function updateNDC(e) {
  const rect = canvas.getBoundingClientRect();
  pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  gazeTarget.set(pointerNDC.x, pointerNDC.y);
}

function getPinchDistance() {
  const pts = Array.from(activePointers.values());
  if (pts.length < 2) return 0;
  return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
}

canvas.addEventListener('pointerdown', (e) => {
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  updateNDC(e);

  if (activePointers.size === 1) {
    wasPinching = false;
    pointerMoved = false;
    pointerDownPos = { x: e.clientX, y: e.clientY };
    lastPointerPos = { x: e.clientX, y: e.clientY };

    raycaster.setFromCamera(pointerNDC, camera);
    const hits = raycaster.intersectObjects(rig.clickableMeshes, false);
    if (hits.length > 0 && hits[0].object.userData.zone === 'specimen') {
      interactionMode = 'scrub';
      scrubTargetWorld.copy(hits[0].point);
      scrubTargetActive = true;
      scrubDecayTimer = 0.6;
      canvas.style.cursor = 'grabbing';
    } else {
      interactionMode = 'orbit';
      canvas.style.cursor = 'grabbing';
    }
  } else if (activePointers.size === 2) {
    wasPinching = true;
    pointerMoved = true;
    interactionMode = 'none';
    pinchStartDist = Math.max(20, getPinchDistance());
    pinchStartCamDist = targetDistance;
  }
});

window.addEventListener('pointermove', (e) => {
  if (activePointers.has(e.pointerId)) {
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  }
  updateNDC(e);

  // Two-finger pinch/expand zoom
  if (activePointers.size >= 2) {
    const curDist = Math.max(20, getPinchDistance());
    if (pinchStartDist > 0) {
      targetDistance = Math.max(2.6, Math.min(7.2, pinchStartCamDist * (pinchStartDist / curDist)));
    }
    return;
  }

  const dx = e.clientX - lastPointerPos.x;
  const dy = e.clientY - lastPointerPos.y;
  if (activePointers.size === 1 && Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y) > 7) {
    pointerMoved = true;
  }

  if (interactionMode === 'orbit' && activePointers.size === 1) {
    targetAzimuth = Math.max(-1.35, Math.min(1.35, targetAzimuth - dx * 0.0065));
    targetElevation = Math.max(-0.18, Math.min(0.62, targetElevation + dy * 0.005));
  } else if (interactionMode === 'scrub' && activePointers.size === 1) {
    const speed = Math.hypot(dx, dy) / 14;
    if (speed > 0.05) {
      raycaster.setFromCamera(pointerNDC, camera);
      const hits = raycaster.intersectObjects(rig.clickableMeshes, false);
      if (hits.length > 0 && hits[0].object.userData.zone === 'specimen') {
        scrubTargetWorld.copy(hits[0].point);
      } else {
        scrubTargetWorld.copy(rig.specimenGroup.position);
      }
      scrubTargetActive = true;
      scrubDecayTimer = 0.55;

      const res = engine.scrubComputation(speed * 1.15, 0.018);
      audio.playScrubTick(speed, engine.state.convergence);
      if (res.pruned) {
        audio.playPruneClick();
        burstSparks(scrubTargetWorld, 8, 0.65);
      }
      if (res.convergedNow) {
        audio.playBreakthroughChord(engine.state.epochId);
        burstSparks(rig.specimenGroup.position, 44, 1.35);
        showPhrase(res.line, 4.6);
      }
    }
  } else if (activePointers.size === 0 && e.pointerType === 'mouse') {
    raycaster.setFromCamera(pointerNDC, camera);
    const hits = raycaster.intersectObjects(rig.clickableMeshes, false);
    if (hits.length > 0) {
      const zone = hits[0].object.userData.zone;
      canvas.style.cursor = zone === 'specimen' ? 'pointer' : 'pointer';
      if (zone === 'specimen') {
        const speed = Math.hypot(dx, dy) / 24;
        if (speed > 0.08) {
          scrubTargetWorld.copy(hits[0].point);
          scrubTargetActive = true;
          scrubDecayTimer = 0.35;
          const res = engine.scrubComputation(speed * 0.55, 0.014);
          audio.playScrubTick(speed * 0.6, engine.state.convergence);
          if (res.convergedNow) {
            audio.playBreakthroughChord(engine.state.epochId);
            burstSparks(rig.specimenGroup.position, 40, 1.25);
            showPhrase(res.line, 4.5);
          }
        }
      }
    } else {
      canvas.style.cursor = 'grab';
    }
  }

  lastPointerPos = { x: e.clientX, y: e.clientY };
});

function handlePointerUp(e) {
  const had = activePointers.delete(e.pointerId);
  if (!had && interactionMode === 'none') return;

  // Reset anchor cleanly when dropping from 2 fingers -> 1 finger
  if (activePointers.size === 1) {
    const rem = Array.from(activePointers.values())[0];
    lastPointerPos = { x: rem.x, y: rem.y };
    return;
  }

  if (activePointers.size === 0) {
    const isTap = !pointerMoved && !wasPinching && e.type === 'pointerup';
    if (isTap) {
      updateNDC(e);
      raycaster.setFromCamera(pointerNDC, camera);
      const hits = raycaster.intersectObjects(rig.clickableMeshes, false);
      if (hits.length > 0) {
        const zone = hits[0].object.userData.zone;
        if (zone === 'visor') {
          const line = engine.triggerVisorTap();
          audio.playIrisShutter();
          showPhrase(line, 4.8);
        } else if (zone === 'specimen') {
          const res = engine.triggerBreakthrough();
          if (res.action === 'converged') {
            audio.playBreakthroughChord(engine.state.epochId);
            burstSparks(rig.specimenGroup.position, 44, 1.35);
          } else {
            audio.playEpochShift(engine.state.epochId);
            burstSparks(rig.specimenGroup.position, 22, 0.85);
          }
          showPhrase(res.line, 4.5);
        } else if (zone === 'orrery') {
          const nextTempo = engine.cycleTempo();
          syncTempoUI();
          audio.playIrisShutter();
          burstSparks(rig.orreryGroup.getWorldPosition(new THREE.Vector3()), 18, 0.75);
          showPhrase(`Chest Orrery · Tempo shifted to ${nextTempo.label}`, 2.6);
        }
      }
    }
    interactionMode = 'none';
    wasPinching = false;
    canvas.style.cursor = 'grab';
  }
}

window.addEventListener('pointerup', handlePointerUp);
window.addEventListener('pointercancel', handlePointerUp);
canvas.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });
canvas.addEventListener('gesturechange', (e) => e.preventDefault(), { passive: false });

canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    targetDistance = Math.max(2.6, Math.min(7.2, targetDistance + e.deltaY * 0.0032));
  },
  { passive: false }
);

// --- Parent App postMessage Bridge (Controls Drawer & Sensor Hygiene) ---
let databotMod = null;
let voiceFrame = null;

window.addEventListener('message', (ev) => {
  if (ev.origin !== window.location.origin) return;
  if (ev.data && typeof ev.data === 'object') {
    if (ev.data.type === 'lc:toggle-controls') {
      setControlsOpen(!controlsOpen);
    } else if (ev.data.type === 'lc:stop-sensors') {
      voiceFrame = null;
      hands.stop();
      syncHandsButton(false, false);
      audio.setMuted(true);
      syncAudioButton(false);
    } else if (ev.data.type === 'lc:set-audio') {
      const want = Boolean(ev.data.enabled);
      if (btnAudio && btnAudio.classList.contains('is-active') !== want) btnAudio.click();
    } else if (ev.data.type === 'lc:set-webcam') {
      const want = Boolean(ev.data.enabled);
      if (Boolean(hands.active) !== want && btnHands) btnHands.click();
    } else if (ev.data.type === 'lc:voice-frame') {
      voiceFrame = ev.data.active ? ev.data : null;
      if (ev.data.active && ev.data.puff) {
        const res = engine.triggerBreakthrough();
        if (res.action === 'converged') {
          audio.playBreakthroughChord(engine.state.epochId);
          burstSparks(rig.specimenGroup.position, 44, 1.35);
        } else {
          audio.playEpochShift(engine.state.epochId);
          burstSparks(rig.specimenGroup.position, 22, 0.85);
        }
        showPhrase(res.line, 4.5);
      }
    } else if (ev.data.type === 'lc:databot-mod') {
      if (!ev.data.active) {
        databotMod = null;
        return;
      }
      databotMod = ev.data.values && typeof ev.data.values === 'object' ? ev.data.values : {};
      if (typeof databotMod.zoom === 'number') {
        targetDistance = Math.max(2.6, Math.min(7.2, databotMod.zoom));
      }
      if (Array.isArray(ev.data.triggers) && ev.data.triggers.includes('breakthrough')) {
        const res = engine.triggerBreakthrough();
        if (res.action === 'converged') {
          audio.playBreakthroughChord(engine.state.epochId);
          burstSparks(rig.specimenGroup.position, 44, 1.35);
        } else {
          audio.playEpochShift(engine.state.epochId);
          burstSparks(rig.specimenGroup.position, 22, 0.85);
        }
        showPhrase(res.line, 4.5);
      }
    }
  }
});

// --- Webcam Hand Interaction Processing ---
const handNDC = new THREE.Vector2();
function processWebcamHands(trackedHands, dt) {
  if (!trackedHands || trackedHands.length === 0) return;

  // Two-hand pinch accelerates overclock compression & smooth camera inspection
  if (trackedHands.length >= 2 && trackedHands[0].isPinched && trackedHands[1].isPinched) {
    const spread = Math.hypot(
      trackedHands[0].ndcX - trackedHands[1].ndcX,
      trackedHands[0].ndcY - trackedHands[1].ndcY
    );
    targetDistance = THREE.MathUtils.clamp(6.4 - spread * 2.2, 2.8, 6.8);
    scrubTargetWorld.copy(rig.specimenGroup.position);
    scrubTargetActive = true;
    scrubDecayTimer = 0.45;
    const res = engine.scrubComputation(1.5, dt);
    audio.playScrubTick(1.1, engine.state.convergence);
    if (res.convergedNow) {
      audio.playBreakthroughChord(engine.state.epochId);
      burstSparks(rig.specimenGroup.position, 44, 1.35);
      showPhrase(res.line, 4.6);
    }
    return;
  }

  for (const h of trackedHands) {
    gazeTarget.set(h.ndcX, h.ndcY);
    handNDC.set(h.ndcX, h.ndcY);
    raycaster.setFromCamera(handNDC, camera);
    const hits = raycaster.intersectObjects(rig.clickableMeshes, false);

    if (hits.length > 0) {
      const zone = hits[0].object.userData.zone;
      if (h.pinchJustStarted) {
        if (zone === 'visor') {
          const line = engine.triggerVisorTap();
          audio.playIrisShutter();
          showPhrase(line, 4.8);
        } else if (zone === 'specimen') {
          const res = engine.triggerBreakthrough();
          if (res.action === 'converged') {
            audio.playBreakthroughChord(engine.state.epochId);
            burstSparks(rig.specimenGroup.position, 44, 1.35);
          } else {
            audio.playEpochShift(engine.state.epochId);
            burstSparks(rig.specimenGroup.position, 22, 0.85);
          }
          showPhrase(res.line, 4.5);
        } else if (zone === 'orrery') {
          const nextTempo = engine.cycleTempo();
          syncTempoUI();
          audio.playIrisShutter();
          burstSparks(rig.orreryGroup.getWorldPosition(new THREE.Vector3()), 18, 0.75);
          showPhrase(`Chest Orrery · Tempo shifted to ${nextTempo.label}`, 2.6);
        }
      } else if (zone === 'specimen') {
        const speed = Math.hypot(h.vx, h.vy) / 280;
        scrubTargetWorld.copy(hits[0].point);
        scrubTargetActive = true;
        scrubDecayTimer = 0.45;
        if (speed > 0.08) {
          const res = engine.scrubComputation(Math.min(2.0, speed * 1.1), dt);
          audio.playScrubTick(speed, engine.state.convergence);
          if (res.pruned) {
            audio.playPruneClick();
            burstSparks(scrubTargetWorld, 8, 0.65);
          }
          if (res.convergedNow) {
            audio.playBreakthroughChord(engine.state.epochId);
            burstSparks(rig.specimenGroup.position, 42, 1.3);
            showPhrase(res.line, 4.6);
          }
        }
      }
    } else if (!h.isPinched) {
      // Gentle exploratory camera parallax when gliding an open hand in space
      targetAzimuth += (h.palmNdcX * 0.65 + DEFAULT_AZIMUTH - targetAzimuth) * Math.min(1, dt * 2.2);
      targetElevation += (h.palmNdcY * 0.25 + DEFAULT_ELEVATION - targetElevation) * Math.min(1, dt * 2.2);
    }
  }
}

// --- Responsive Resize ---
function handleResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(w, h);
}
window.addEventListener('resize', handleResize);

// --- Main 60fps Animation Loop ---
let lastTime = performance.now();
let elapsed = 0;
let uiSyncAccum = 0;
const lookAtTarget = new THREE.Vector3(0, -0.02, 0.05);
const targetMoteColor = new THREE.Color();

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
  lastTime = now;
  elapsed += dt;

  // 1. Advance pure discovery engine & poll optional webcam hand tracking
  const ep = engine.getEpoch();
  if (hands.active) {
    const trackedHands = hands.update(dt, window.innerWidth, window.innerHeight, ep.accentHex);
    processWebcamHands(trackedHands, dt);
  }
  const events = engine.step(dt);
  if (events.pruned) {
    audio.playPruneClick();
  }
  if (events.converged) {
    audio.playBreakthroughChord(engine.state.epochId);
    burstSparks(rig.specimenGroup.position, 42, 1.3);
    showPhrase(events.line, 4.6);
  }

  // 2. Continuous audio bed modulation
  audio.updateContinuous(dt, engine.state);

  // 3. Smooth gaze & scrub decay (plus Databot kinetic discovery surge & orbit)
  if (databotMod) {
    if (typeof databotMod.orbit === 'number') {
      targetAzimuth += (databotMod.orbit * 0.95 + DEFAULT_AZIMUTH - targetAzimuth) * Math.min(1, dt * 3.0);
      gazeTarget.set(databotMod.orbit * 0.75, gazeTarget.y);
    }
    if (typeof databotMod.scrub === 'number' && databotMod.scrub > 0.14) {
      scrubTargetWorld.copy(rig.specimenGroup.position);
      scrubTargetActive = true;
      scrubDecayTimer = 0.25;
      const res = engine.scrubComputation(databotMod.scrub * 1.45, dt);
      if (res.convergedNow) {
        audio.playBreakthroughChord(engine.state.epochId);
        burstSparks(rig.specimenGroup.position, 42, 1.3);
        showPhrase(res.line, 4.6);
      }
    }
  }
  if (voiceFrame && voiceFrame.active && voiceFrame.level > 0.16) {
    scrubTargetWorld.copy(rig.specimenGroup.position);
    scrubTargetActive = true;
    scrubDecayTimer = 0.25;
    const res = engine.scrubComputation(voiceFrame.level * 1.35, dt);
    if (res.convergedNow) {
      audio.playBreakthroughChord(engine.state.epochId);
      burstSparks(rig.specimenGroup.position, 42, 1.3);
      showPhrase(res.line, 4.6);
    }
  }
  currentGaze.lerp(gazeTarget, Math.min(1, dt * 5));
  if (scrubDecayTimer > 0) {
    scrubDecayTimer -= dt;
    if (scrubDecayTimer <= 0) scrubTargetActive = false;
  }

  // 4. Update 3D Stephenson Bot & Living Specimen
  rig.update(dt, elapsed, engine.state, currentGaze, scrubTargetActive ? scrubTargetWorld : null);

  // 5. Update drifting golden atelier dust & sparks
  targetMoteColor.set(ep.accentHex);
  moteMat.color.lerp(targetMoteColor, Math.min(1, dt * 3));
  for (let i = 0; i < MOTE_COUNT; i++) {
    const i3 = i * 3;
    motePos[i3] += moteVel[i3] * dt;
    motePos[i3 + 1] += moteVel[i3 + 1] * dt;
    motePos[i3 + 2] += moteVel[i3 + 2] * dt;

    // Gentle air drag back to tranquil drift
    moteVel[i3] *= 1 - dt * 0.55;
    moteVel[i3 + 1] += (0.045 - moteVel[i3 + 1]) * dt * 0.65;
    moteVel[i3 + 2] *= 1 - dt * 0.55;

    if (motePos[i3 + 1] > 2.4 || Math.abs(motePos[i3]) > 3.6 || Math.abs(motePos[i3 + 2]) > 3.0) {
      motePos[i3] = (Math.random() - 0.5) * 5.8;
      motePos[i3 + 1] = -1.6 - Math.random() * 0.5;
      motePos[i3 + 2] = (Math.random() - 0.5) * 3.4;
    }
  }
  moteGeo.attributes.position.needsUpdate = true;

  // 6. Smooth spherical camera orbit & responsive portrait framing
  const aspect = camera.aspect || 1;
  const portraitPad = aspect < 0.85 ? (0.85 - aspect) * 3.8 : 0;
  camAzimuth += (targetAzimuth - camAzimuth) * Math.min(1, dt * 6.5);
  camElevation += (targetElevation - camElevation) * Math.min(1, dt * 6.5);
  camDistance += (targetDistance + portraitPad - camDistance) * Math.min(1, dt * 6.5);

  const cosElev = Math.cos(camElevation);
  camera.position.set(
    Math.sin(camAzimuth) * cosElev * camDistance,
    Math.sin(camElevation) * camDistance + 0.14,
    Math.cos(camAzimuth) * cosElev * camDistance
  );
  camera.lookAt(lookAtTarget);

  renderer.render(scene, camera);

  // 7. Throttled HUD telemetry sync (~5Hz)
  uiSyncAccum += dt;
  if (uiSyncAccum >= 0.2) {
    uiSyncAccum = 0;
    if (phaseLabelEl) phaseLabelEl.textContent = engine.getPhaseLabel();
    if (convergenceFillEl) {
      convergenceFillEl.style.width = `${Math.round(engine.state.convergence * 100)}%`;
    }
    if (yearsReadoutEl) {
      const yrs = Math.round(engine.state.totalYearsCompressed);
      yearsReadoutEl.textContent = `${yrs.toLocaleString()} yrs compressed`;
    }
    if (rateReadoutEl) {
      rateReadoutEl.textContent = `${Math.round(engine.state.compressionRate)} yr/s`;
    }
  }
}

requestAnimationFrame(animate);
