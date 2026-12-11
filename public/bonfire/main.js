import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.172.0/build/three.module.js';
import {
  BONFIRE_SETTINGS,
  clamp,
  createBonfireState,
  SETTING_IDS,
  stepBonfireState,
  triggerLogSettle,
} from './bonfireLogic.js';
import {
  createCoalBed,
  createEnvironmentWorlds,
  createLogHearth,
  createRockRing,
  createSparkSystem,
  createVolumetricFlame,
} from './bonfireMesh.js';
import { createBonfireAudio } from './bonfireAudio.js';
import { createBonfireSensors } from './bonfireSensors.js';

const canvas = document.getElementById('bonfire-canvas');
const btnAudio = document.getElementById('btn-audio');
const btnMic = document.getElementById('btn-mic');
const btnHands = document.getElementById('btn-hands');
const controlsPanel = document.getElementById('controls-panel');
const btnStandaloneControls = document.getElementById('btn-standalone-controls');
const phrasePill = document.getElementById('phrase-pill');

const settingButtons = {
  forest: document.getElementById('btn-set-forest'),
  beach: document.getElementById('btn-set-beach'),
  alpine: document.getElementById('btn-set-alpine'),
  rain: document.getElementById('btn-set-rain'),
};

const btnStoke = document.getElementById('btn-stoke');
const btnSettle = document.getElementById('btn-settle');
const btnRecenter = document.getElementById('btn-recenter');
const rangeIntensity = document.getElementById('range-intensity');
const valIntensity = document.getElementById('val-intensity');
const rangeDrift = document.getElementById('range-drift');
const valDrift = document.getElementById('val-drift');

// --- Embedded Controls Drawer Bridge (SCENE_GUIDE.md) ---
let controlsOpen = false;
function setControlsOpen(next) {
  controlsOpen = Boolean(next);
  if (controlsPanel) controlsPanel.classList.toggle('is-open', controlsOpen);
  if (btnStandaloneControls) btnStandaloneControls.classList.toggle('is-active', controlsOpen);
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

let phraseTimer = null;
function showPhrase(text, durationSec = 3.4) {
  if (!phrasePill || !text) return;
  phrasePill.textContent = text;
  phrasePill.classList.add('is-visible');
  if (phraseTimer) window.clearTimeout(phraseTimer);
  phraseTimer = window.setTimeout(() => {
    phrasePill.classList.remove('is-visible');
    phraseTimer = null;
  }, durationSec * 1000);
}

// --- Read Optional URL Setting Override (?setting=beach|forest|alpine|rain) ---
const urlParams = new URLSearchParams(window.location.search);
const initialSettingParam = (urlParams.get('setting') || '').trim().toLowerCase();
const initialSetting = SETTING_IDS.includes(initialSettingParam) ? initialSettingParam : 'forest';

// --- Three.js Renderer, Scene & Lighting ---
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: false,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const state = createBonfireState({ setting: initialSetting });
let activeSetting = BONFIRE_SETTINGS[state.setting];

const scene = new THREE.Scene();
scene.background = new THREE.Color(activeSetting.fogColor);
scene.fog = new THREE.FogExp2(activeSetting.fogColor, activeSetting.fogDensity);

// Intimate close-up framing showing rock ring, split logs, coal cavern, flames & world horizon
const camera = new THREE.PerspectiveCamera(41, window.innerWidth / window.innerHeight, 0.1, 140);

// --- Coordinated Dynamic Fire + Moonlight Rig ---
const hemiLight = new THREE.HemisphereLight(
  activeSetting.hemiSky,
  activeSetting.hemiGround,
  activeSetting.hemiIntensity
);
scene.add(hemiLight);

const moonLight = new THREE.DirectionalLight(activeSetting.moonColor, activeSetting.moonIntensity);
moonLight.position.set(-14, 18, -28);
scene.add(moonLight);

// 1. Primary dancing flame light (wanders with flame centroid!)
const flameLight = new THREE.PointLight(0xff7724, 6.8, 16, 1.55);
flameLight.position.set(0, 0.78, 0);
scene.add(flameLight);

// 2. Deep incandescent coal bed under-light (illuminates inner rock ring & log undersides)
const coalLight = new THREE.PointLight(0xff3808, 4.4, 9.5, 1.75);
coalLight.position.set(0, 0.24, 0.08);
scene.add(coalLight);

// 3. Soft warm upper ambient bounce so smoke/trees/surf catch golden firelight
const warmRimLight = new THREE.PointLight(0xff9b42, 2.2, 22, 1.35);
warmRimLight.position.set(0, 1.45, 0.12);
scene.add(warmRimLight);

// --- Build World, Hearth, Volumetric Flame, Sparks, Audio & Sensors ---
const worlds = createEnvironmentWorlds();
const coalBed = createCoalBed();
const rockRing = createRockRing();
const logHearth = createLogHearth();
const flame = createVolumetricFlame();
const sparks = createSparkSystem(280);
const audio = createBonfireAudio();
const sensors = createBonfireSensors();

scene.add(worlds.root);
scene.add(coalBed.group);
scene.add(rockRing.group);
scene.add(logHearth.group);
scene.add(flame.group);
scene.add(sparks.mesh);

function applySetting(settingId, announce = true) {
  const next = BONFIRE_SETTINGS[settingId];
  if (!next) return;
  state.setting = next.id;
  activeSetting = next;

  scene.background.setHex(next.fogColor);
  scene.fog.color.setHex(next.fogColor);
  scene.fog.density = next.fogDensity;

  hemiLight.color.setHex(next.hemiSky);
  hemiLight.groundColor.setHex(next.hemiGround);
  hemiLight.intensity = next.hemiIntensity;

  moonLight.color.setHex(next.moonColor);
  moonLight.intensity = next.moonIntensity;

  worlds.applySetting(next);
  rockRing.applySetting(next);
  logHearth.applySetting(next);
  audio.setSetting(next.id);

  for (const id of SETTING_IDS) {
    settingButtons[id]?.classList.toggle('is-active', id === next.id);
  }

  if (announce) {
    showPhrase(next.phrase, 3.2);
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
  // Synchronous inside click gesture for iOS Chrome/WebKit unlock!
  const on = audio.toggle();
  syncAudioBtn();
  showPhrase(on ? `Soundscape on · ${activeSetting.label}` : 'Soundscape muted', 2.4);
});

btnMic?.addEventListener('click', async () => {
  if (sensors.micActive) {
    sensors.stopMic();
    syncMicBtn();
    showPhrase('Breath mic off', 2.0);
    return;
  }
  syncMicBtn();
  showPhrase('Listening for breath · Blow gently to stoke the coals', 3.4);
  try {
    await sensors.startMic();
    syncMicBtn();
    showPhrase('Breath mic ready · Exhale steadily to flare the embers', 3.4);
  } catch (err) {
    syncMicBtn();
    const msg =
      err && err.name === 'NotAllowedError'
        ? 'Mic permission denied · Hold Space to stoke instead'
        : 'Could not start mic · Hold Space to stoke instead';
    showPhrase(msg, 3.4);
  }
});

btnHands?.addEventListener('click', async () => {
  if (sensors.camActive) {
    sensors.stopCamera();
    syncHandsBtn();
    showPhrase('Hand warmth tracking off', 2.0);
    return;
  }
  syncHandsBtn();
  showPhrase('Starting webcam hand warmth…', 3.2);
  try {
    await sensors.startCamera();
    syncHandsBtn();
    showPhrase('Hold or wave a hand near the fire to bend drafts & sparks', 3.8);
  } catch (err) {
    syncHandsBtn();
    const msg =
      err && err.name === 'NotAllowedError'
        ? 'Camera permission denied · Touch & mouse remain active'
        : 'Could not start webcam · Touch & mouse remain active';
    showPhrase(msg, 3.4);
  }
});

for (const id of SETTING_IDS) {
  settingButtons[id]?.addEventListener('click', () => applySetting(id, true));
}

let manualStokeHeld = false;
function setManualStoke(down) {
  manualStokeHeld = Boolean(down);
  btnStoke?.classList.toggle('is-active', manualStokeHeld);
}

btnStoke?.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  setManualStoke(true);
});
window.addEventListener('pointerup', () => setManualStoke(false));
window.addEventListener('pointercancel', () => setManualStoke(false));

function runLogSettle(x = 0, z = 0) {
  const events = triggerLogSettle(state, x, z);
  for (const ev of events) {
    sparks.emitBurst(ev.x, ev.y, ev.z, ev.sparkCount, ev.intensity);
    audio.triggerEvent(ev);
  }
}

btnSettle?.addEventListener('click', () => {
  runLogSettle((Math.random() - 0.5) * 0.35, (Math.random() - 0.5) * 0.35);
  showPhrase('Logs settle into the ember bed', 2.2);
});

btnRecenter?.addEventListener('click', () => {
  state.targetYaw = 0;
  state.targetPitch = 0.24;
  state.targetZoom = 1.0;
  showPhrase('View recentered', 1.8);
});

rangeIntensity?.addEventListener('input', () => {
  state.baseIntensity = clamp(Number(rangeIntensity.value), 0.28, 1.0);
  if (valIntensity) valIntensity.textContent = `${Math.round(state.baseIntensity * 100)}%`;
});

rangeDrift?.addEventListener('input', () => {
  state.emberDrift = clamp(Number(rangeDrift.value), 0.1, 1.0);
  if (valDrift) valDrift.textContent = `${Math.round(state.emberDrift * 100)}%`;
});

// Keyboard shortcuts
window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
  if (e.code === 'Space') {
    e.preventDefault();
    setManualStoke(true);
  } else if (e.key === '1') {
    applySetting('forest', true);
  } else if (e.key === '2') {
    applySetting('beach', true);
  } else if (e.key === '3') {
    applySetting('alpine', true);
  } else if (e.key === '4') {
    applySetting('rain', true);
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'Space') {
    setManualStoke(false);
  }
});

// --- Pointer Parallax, Touch Orbit, Pinch Zoom & Fire-Plane Spark Stirring ---
const activePointers = new Map();
const raycaster = new THREE.Raycaster();
const firePlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
const planeNormal = new THREE.Vector3();
const planeHit = new THREE.Vector3();
const ndcVec = new THREE.Vector2();

let pointerHoverActive = false;
let pointerWorld = new THREE.Vector3(0, 0.75, 0);
let parallaxTargetX = 0;
let parallaxTargetY = 0;

let dragPointerId = null;
let dragStartX = 0;
let dragStartY = 0;
let lastDragX = 0;
let lastDragY = 0;
let dragMovedDist = 0;
let lastPinchDist = null;

function projectPointerToFirePlane(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const nx = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
  const ny = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
  parallaxTargetX = clamp(nx, -1, 1);
  parallaxTargetY = clamp(ny, -1, 1);

  ndcVec.set(nx, ny);
  raycaster.setFromCamera(ndcVec, camera);
  // Orient vertical interaction plane through origin facing camera horizontally
  camera.getWorldDirection(planeNormal);
  planeNormal.y = 0;
  if (planeNormal.lengthSq() < 0.001) planeNormal.set(0, 0, -1);
  planeNormal.normalize();
  firePlane.setFromNormalAndCoplanarPoint(planeNormal, new THREE.Vector3(0, 0.75, 0));

  if (raycaster.ray.intersectPlane(firePlane, planeHit)) {
    pointerWorld.copy(planeHit);
    return true;
  }
  return false;
}

canvas.addEventListener('pointerdown', (e) => {
  try {
    canvas.setPointerCapture(e.pointerId);
  } catch {}
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });
  projectPointerToFirePlane(e.clientX, e.clientY);
  pointerHoverActive = true;

  if (activePointers.size === 1) {
    dragPointerId = e.pointerId;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    lastDragX = e.clientX;
    lastDragY = e.clientY;
    dragMovedDist = 0;
    lastPinchDist = null;
    canvas.classList.add('is-dragging');
  } else if (activePointers.size === 2) {
    // Transition cleanly to two-finger pinch zoom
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

  projectPointerToFirePlane(e.clientX, e.clientY);
  if (e.pointerType === 'mouse' || activePointers.size > 0) {
    pointerHoverActive = true;
  }

  if (activePointers.size === 2) {
    const pts = [...activePointers.values()];
    const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    if (lastPinchDist && dist > 10) {
      const ratio = lastPinchDist / dist;
      state.targetZoom = clamp(state.targetZoom * ratio, 0.68, 1.38);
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

    // Smooth camera reorientation on drag (both mouse drag and single-finger touch)
    state.targetYaw = clamp(state.targetYaw - dx * 0.0046, -1.35, 1.35);
    state.targetPitch = clamp(state.targetPitch + dy * 0.0032, 0.09, 0.62);
  }
});

function handlePointerEnd(e) {
  const wasSingleDrag = dragPointerId === e.pointerId;
  activePointers.delete(e.pointerId);

  // Quick tap near center logs triggers an organic log settle & ember shower!
  if (wasSingleDrag && dragMovedDist < 10) {
    const distCenter = Math.hypot(pointerWorld.x, pointerWorld.y - 0.35);
    if (distCenter < 1.05) {
      runLogSettle(pointerWorld.x * 0.45, pointerWorld.z * 0.45);
    }
  }

  if (activePointers.size === 1) {
    // Reset single-finger anchor cleanly after releasing one finger from a pinch (SCENE_GUIDE.md)
    const [remainingId, remainingPt] = activePointers.entries().next().value;
    dragPointerId = remainingId;
    lastDragX = remainingPt.x;
    lastDragY = remainingPt.y;
    dragStartX = remainingPt.x;
    dragStartY = remainingPt.y;
    dragMovedDist = 20; // prevent accidental tap on pinch release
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

// Prevent iOS Safari native pinch hijack
canvas.addEventListener('gesturestart', (e) => e.preventDefault());
canvas.addEventListener('gesturechange', (e) => e.preventDefault());

canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    state.targetZoom = clamp(state.targetZoom + e.deltaY * 0.00055, 0.68, 1.38);
  },
  { passive: false }
);

// --- Parent Host PostMessage Bridge & Sensor Cleanup ---
let databotMod = null;
let voiceFrame = null;

window.addEventListener('message', (ev) => {
  if (ev.origin !== window.location.origin) return;
  const data = ev.data;
  if (!data || typeof data !== 'object') return;
  if (data.type === 'lc:toggle-controls') {
    setControlsOpen(!controlsOpen);
  } else if (data.type === 'lc:stop-sensors') {
    voiceFrame = null;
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
    if (Boolean(sensors.camActive) !== want && !sensors.camLoading && btnHands) btnHands.click();
  } else if (data.type === 'lc:voice-frame') {
    voiceFrame = data.active ? data : null;
    if (data.active && data.puff) {
      runLogSettle((Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.3);
    }
  } else if (data.type === 'lc:databot-mod') {
    if (!data.active) {
      databotMod = null;
      if (rangeIntensity) state.baseIntensity = clamp(Number(rangeIntensity.value), 0.28, 1.0);
      if (rangeDrift) state.emberDrift = clamp(Number(rangeDrift.value), 0.1, 1.0);
      return;
    }
    databotMod = data.values && typeof data.values === 'object' ? data.values : {};
    if (typeof databotMod.intensity === 'number') {
      state.baseIntensity = clamp(databotMod.intensity, 0.28, 1.0);
    }
    if (typeof databotMod.drift === 'number') {
      state.emberDrift = clamp(databotMod.drift, 0.1, 1.0);
    }
    if (Array.isArray(data.triggers) && data.triggers.includes('settle')) {
      runLogSettle((Math.random() - 0.5) * 0.35, (Math.random() - 0.5) * 0.35);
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
});

// --- Main 60 FPS Simulation & Render Loop ---
const camLookTarget = new THREE.Vector3(0, 0.54, 0);
let lastMs = performance.now();

function tick(nowMs) {
  window.requestAnimationFrame(tick);
  const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) / 1000));
  lastMs = nowMs;

  // Poll webcam hand warmth if active
  const hand = sensors.updateHand(nowMs);

  // Combine breath mic stoking + Hold-to-Stoke button / Spacebar + Databot CO2 + Universal Voice
  const dbStoke = databotMod && typeof databotMod.stoke === 'number' ? clamp(databotMod.stoke, 0, 1) : 0;
  const voiceStoke = voiceFrame ? clamp(Math.max(voiceFrame.breath || 0, (voiceFrame.level || 0) * 0.6), 0, 1) : 0;
  const stoke = Math.max(manualStokeHeld ? 0.92 : 0, sensors.breathStoke, dbStoke, voiceStoke);

  // Determine active spark-stirring swirl source (webcam hand takes priority when visible, else mouse/touch)
  const swirlActive = hand.active || pointerHoverActive;
  const swirlX = hand.active ? hand.x : pointerWorld.x;
  const swirlY = hand.active ? hand.y : pointerWorld.y;
  const swirlZ = hand.active ? hand.z : pointerWorld.z;

  const { events } = stepBonfireState(state, dt, {
    stoke,
    swirlActive,
    swirlX,
    swirlY,
    swirlZ,
    parallaxX: hand.active ? hand.ndcX * 0.65 : parallaxTargetX,
    parallaxY: hand.active ? hand.ndcY * 0.55 : parallaxTargetY,
  });

  // Synchronized frame-accurate spark bursts + wood crackle audio!
  for (const ev of events) {
    if (ev.sparkCount > 0) {
      sparks.emitBurst(ev.x, ev.y, ev.z, ev.sparkCount, ev.intensity);
    }
    audio.triggerEvent(ev);
  }

  // Update dynamic close-up camera with subtle mouse tilt/yaw parallax + touch orbit & zoom
  const totalYaw = state.camYaw + state.parallaxX * 0.24;
  const totalPitch = clamp(state.camPitch - state.parallaxY * 0.085, 0.06, 0.66);
  const radius = 2.68 * state.camZoom;

  const cosPitch = Math.cos(totalPitch);
  camera.position.set(
    Math.sin(totalYaw) * cosPitch * radius,
    0.26 + Math.sin(totalPitch) * radius,
    Math.cos(totalYaw) * cosPitch * radius
  );
  camLookTarget.set(
    state.parallaxX * 0.08,
    0.52 + state.flameHeight * 0.06 - state.parallaxY * 0.05,
    0
  );
  camera.lookAt(camLookTarget);

  // Update dancing firelight rig with cinema offset:
  // Separate primary flameLight slightly outward/lower along a slow organic Lissajous orbit
  // so surrounding rocks & split logs catch grazing dramatic firelight shadows without washing out inner wood.
  const tLight = state.time;
  const tending = state.tendingEnergy || 0;
  flameLight.position.set(
    state.lightOffsetX + Math.sin(tLight * 0.68) * 0.26,
    clamp(state.lightOffsetY - 0.07, 0.42, 1.08),
    state.lightOffsetZ + 0.22 + Math.cos(tLight * 0.53) * 0.16
  );
  flameLight.intensity = (5.8 + state.baseIntensity * 2.8 + state.oxygen * 3.8 + tending * 0.85) * state.flicker;
  // Living hearth memory deepens arterial coal warmth
  coalLight.intensity = (3.4 + state.coalHeat * 2.4 + state.oxygen * 3.2 + tending * 1.15) * (0.9 + state.flicker * 0.12);
  warmRimLight.intensity = (1.6 + state.flameHeight * 0.9 + state.oxygen * 1.4 + tending * 0.45) * state.flicker;

  // Step all visual subsystems & continuous audio beds
  worlds.update(state);
  coalBed.update(state);
  rockRing.update(state);
  logHearth.update(state);
  flame.update(state);
  sparks.update(state, dt);
  audio.update(state);

  renderer.render(scene, camera);
}

window.requestAnimationFrame(tick);
