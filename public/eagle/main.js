import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.172.0/build/three.module.js';
import { createEagleFlightController } from './eagleFlight.js';
import {
  ATMOSPHERE_PRESETS,
  createBokehSnowField,
  createEagleRig,
  createWinterForest,
  createWinterSkyAndRays,
} from './eagleMesh.js';
import { createEagleAudio } from './eagleAudio.js';
import { createEagleHandTracker } from './eagleHands.js';

const canvas = document.getElementById('eagle-canvas');
const handOverlay = document.getElementById('hand-overlay');
const btnHands = document.getElementById('btn-hands');
const btnAudio = document.getElementById('btn-audio');
const controlsPanel = document.getElementById('controls-panel');
const btnStandaloneControls = document.getElementById('btn-standalone-controls');
const flightLabelEl = document.getElementById('flight-label');
const liftFillEl = document.getElementById('lift-fill');
const phrasePill = document.getElementById('phrase-pill');

const atmoButtons = {
  mist: document.getElementById('btn-atmo-mist'),
  thaw: document.getElementById('btn-atmo-thaw'),
  dusk: document.getElementById('btn-atmo-dusk'),
};

const feelButtons = {
  free: document.getElementById('btn-feel-free'),
  balanced: document.getElementById('btn-feel-balanced'),
  attentive: document.getElementById('btn-feel-attentive'),
};

const btnThermal = document.getElementById('btn-thermal');
const btnRecenter = document.getElementById('btn-recenter');

// --- Embedded Controls Drawer Bridge (SCENE_GUIDE.md) ---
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
  btnAudio.title = on ? 'Canopy Wind Audio (On)' : 'Canopy Wind Audio (Muted)';
}

function syncHandsButton(active, loading = false) {
  if (!btnHands) return;
  btnHands.classList.toggle('is-active', active);
  btnHands.classList.toggle('is-loading', loading);
  btnHands.setAttribute('aria-pressed', active ? 'true' : 'false');
  btnHands.title = loading
    ? 'Starting Webcam Wingspan Pilot…'
    : active
      ? 'Webcam Wingspan Pilot (On)'
      : 'Webcam Wingspan Pilot (Off)';
}

let phraseTimer = null;
function showPhrase(text, durationSec = 3.8) {
  if (!phrasePill || !text) return;
  phrasePill.textContent = text;
  phrasePill.classList.add('visible');
  if (phraseTimer) window.clearTimeout(phraseTimer);
  phraseTimer = window.setTimeout(() => {
    phrasePill.classList.remove('visible');
    phraseTimer = null;
  }, durationSec * 1000);
}

// --- Three.js Renderer, Fog & Winter Canopy Stage ---
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: false,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;

let activePreset = ATMOSPHERE_PRESETS.mist;

const scene = new THREE.Scene();
scene.background = new THREE.Color(activePreset.fogColor);
scene.fog = new THREE.FogExp2(activePreset.fogColor, activePreset.fogDensity);

const camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.15, 290);

// --- Cinema Winter Canopy Lighting ---
const hemiLight = new THREE.HemisphereLight(
  activePreset.hemiSky,
  activePreset.hemiGround,
  activePreset.hemiIntensity
);
scene.add(hemiLight);

const keyLight = new THREE.DirectionalLight(activePreset.keyColor, activePreset.keyIntensity);
keyLight.position.copy(activePreset.sunDir).multiplyScalar(60);
scene.add(keyLight);

// Soft subtle fill from snow-covered woodland floor so eagle underside plumage stays sculpted
const snowBounceLight = new THREE.DirectionalLight(0xaec2cf, 0.72);
snowBounceLight.position.set(-14, -22, 18);
scene.add(snowBounceLight);

// --- Core Simulation, World, Eagle Hero Rig, Audio & Webcam Tracker ---
const flight = createEagleFlightController({ profile: 'balanced' });
const skyAndRays = createWinterSkyAndRays(activePreset);
const forest = createWinterForest(flight.corridor, activePreset);
const eagle = createEagleRig(activePreset);
const snowField = createBokehSnowField(2200, activePreset);
const audio = createEagleAudio();
const hands = createEagleHandTracker(handOverlay);

scene.add(skyAndRays.group);
scene.add(forest.group);
scene.add(eagle.root);
scene.add(eagle.trailGroup);
scene.add(snowField.points);

// Position initial frame cleanly so first render matches the heroic cathedral canopy shot
forest.update(0, flight.state.z);
eagle.update(flight.state);

function setAtmosphere(presetId) {
  const next = ATMOSPHERE_PRESETS[presetId];
  if (!next) return;
  activePreset = next;

  scene.background.setHex(next.fogColor);
  scene.fog.color.setHex(next.fogColor);
  scene.fog.density = next.fogDensity;

  hemiLight.color.setHex(next.hemiSky);
  hemiLight.groundColor.setHex(next.hemiGround);
  hemiLight.intensity = next.hemiIntensity;
  keyLight.color.setHex(next.keyColor);
  keyLight.intensity = next.keyIntensity;
  keyLight.position.copy(next.sunDir).multiplyScalar(60);

  skyAndRays.applyPreset(next);
  forest.applyPreset(next);
  eagle.applyPreset(next);
  snowField.applyPreset(next);

  for (const [id, btn] of Object.entries(atmoButtons)) {
    if (btn) btn.classList.toggle('active', id === presetId);
  }
}

function setGuidanceFeel(profileId) {
  const applied = flight.setProfile(profileId);
  for (const [id, btn] of Object.entries(feelButtons)) {
    if (btn) btn.classList.toggle('active', id === applied);
  }
}

for (const [id, btn] of Object.entries(atmoButtons)) {
  if (btn) {
    btn.addEventListener('click', () => {
      setAtmosphere(id);
      showPhrase(`${ATMOSPHERE_PRESETS[id].label} atmosphere`, 2.2);
    });
  }
}

for (const [id, btn] of Object.entries(feelButtons)) {
  if (btn) {
    btn.addEventListener('click', () => {
      setGuidanceFeel(id);
      showPhrase(
        id === 'free'
          ? 'Free Spirit · gentle autonomous drift'
          : id === 'attentive'
            ? 'Attentive · closer wind guidance'
            : 'Balanced · unhurried directional flow',
        2.6
      );
    });
  }
}

if (btnThermal) {
  btnThermal.addEventListener('click', () => {
    flight.triggerThermalLift(1.0);
    showPhrase('Rising into a silver thermal', 2.8);
  });
}

if (btnRecenter) {
  btnRecenter.addEventListener('click', () => {
    flight.recenterCorridor();
    showPhrase('Gliding back into the sunlit nave', 2.6);
  });
}

// --- Sensory Buttons (Audio + Webcam Hands) ---
if (btnAudio) {
  btnAudio.addEventListener('click', async () => {
    const on = await audio.toggle();
    syncAudioButton(on);
    showPhrase(on ? 'Canopy wind & wingbeats on' : 'Audio muted', 2.2);
  });
}

if (btnHands) {
  btnHands.addEventListener('click', async () => {
    if (hands.active) {
      hands.stop();
      syncHandsButton(false, false);
      flight.clearIntent();
      showPhrase('Webcam piloting off · touch & mouse active', 2.4);
      return;
    }
    syncHandsButton(false, true);
    showPhrase('Starting webcam wingspan model…', 4.0);
    try {
      await hands.start();
      syncHandsButton(true, false);
      showPhrase('Spread hands to bank, or guide wind with one palm', 4.2);
    } catch (err) {
      syncHandsButton(false, false);
      const denied = err && err.name === 'NotAllowedError';
      showPhrase(
        denied
          ? 'Camera permission declined · touch & mouse remain active'
          : 'Camera unavailable · guide the wind with touch or mouse',
        3.8
      );
    }
  });
}

// --- Parent App postMessage Bridge (Controls Toggle & Sensor Stop Hygiene) ---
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
    if (hands.active) {
      hands.stop();
      syncHandsButton(false, false);
    }
    if (audio.enabled) {
      audio.mute();
      syncAudioButton(false);
    }
  } else if (data.type === 'lc:set-audio') {
    const want = Boolean(data.enabled);
    if (Boolean(audio.enabled) !== want && btnAudio) btnAudio.click();
  } else if (data.type === 'lc:set-webcam') {
    const want = Boolean(data.enabled);
    if (Boolean(hands.active) !== want && btnHands) btnHands.click();
  } else if (data.type === 'lc:voice-frame') {
    voiceFrame = data.active ? data : null;
    if (data.active && data.puff) {
      flight.requestWingbeat(2);
      flight.triggerThermalLift(0.85);
    }
  } else if (data.type === 'lc:databot-mod') {
    if (!data.active) {
      databotMod = null;
      flight.clearIntent();
      return;
    }
    databotMod = data.values && typeof data.values === 'object' ? data.values : {};
    if (Array.isArray(data.triggers) && data.triggers.includes('thermal')) {
      flight.requestWingbeat(2);
      flight.triggerThermalLift(0.95);
      showPhrase('Rising into a Databot thermal', 2.4);
    }
  }
});

// --- Pointer / Touch Directional Intent + Two-Finger Pinch Zoom ---
const activePointers = new Map();
let followDistance = 6.2;
let targetFollowDistance = 6.2;
let pinchStartDist = null;
let pinchStartFollow = followDistance;

let pointerDownAtMs = 0;
let pointerStartPos = null;
let pointerMoved = false;
let pointerIntentActive = false;
let pointerIntentX = 0;
let pointerIntentY = 0;
let pointerScreenX = 0;
let pointerScreenY = 0;
let pointerCueAlpha = 0;

function updatePointerIntentFromClient(clientX, clientY) {
  const w = Math.max(1, window.innerWidth);
  const h = Math.max(1, window.innerHeight);
  pointerScreenX = clientX;
  pointerScreenY = clientY;
  // Soft radial mapping from screen center [-1, 1]
  pointerIntentX = Math.max(-1, Math.min(1, ((clientX / w) - 0.5) * 2.15));
  pointerIntentY = Math.max(-1, Math.min(1, (0.5 - (clientY / h)) * 2.15));
}

function getTwoPointerDistance() {
  const vals = Array.from(activePointers.values());
  if (vals.length < 2) return 0;
  return Math.hypot(vals[0].x - vals[1].x, vals[0].y - vals[1].y);
}

canvas.addEventListener('pointerdown', (e) => {
  try {
    canvas.setPointerCapture(e.pointerId);
  } catch {}
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });

  if (activePointers.size === 2) {
    pinchStartDist = getTwoPointerDistance();
    pinchStartFollow = targetFollowDistance;
    pointerIntentActive = false;
    pointerMoved = true;
    return;
  }

  if (activePointers.size === 1) {
    pointerDownAtMs = performance.now();
    pointerStartPos = { x: e.clientX, y: e.clientY };
    pointerMoved = false;
    pointerIntentActive = true;
    updatePointerIntentFromClient(e.clientX, e.clientY);
  }
});

canvas.addEventListener('pointermove', (e) => {
  const tracked = activePointers.get(e.pointerId);
  if (tracked) {
    tracked.x = e.clientX;
    tracked.y = e.clientY;
  }

  if (activePointers.size >= 2 && pinchStartDist && pinchStartDist > 8) {
    const curDist = getTwoPointerDistance();
    const ratio = pinchStartDist / Math.max(8, curDist);
    targetFollowDistance = Math.max(3.4, Math.min(10.2, pinchStartFollow * ratio));
    return;
  }

  if (activePointers.size === 1 && tracked) {
    if (pointerStartPos) {
      const dist = Math.hypot(e.clientX - pointerStartPos.x, e.clientY - pointerStartPos.y);
      if (dist > 10) pointerMoved = true;
    }
    pointerIntentActive = true;
    updatePointerIntentFromClient(e.clientX, e.clientY);
  } else if (e.pointerType === 'mouse' && activePointers.size === 0 && !hands.active) {
    // Ultra-gentle passive mouse wind-drift on desktop (half strength so cursor never feels twitchy)
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const mx = ((e.clientX / w) - 0.5) * 1.1;
    const my = (0.5 - (e.clientY / h)) * 1.0;
    flight.setDirectionalIntent(mx, my, true, 'pointer');
  }
});

function handlePointerEnd(e) {
  const wasCount = activePointers.size;
  activePointers.delete(e.pointerId);

  if (wasCount >= 2 && activePointers.size === 1) {
    // Transitioning 2 fingers -> 1 finger: reset anchor cleanly to prevent camera/tap jumps
    const remaining = Array.from(activePointers.values())[0];
    pinchStartDist = null;
    pointerStartPos = { x: remaining.x, y: remaining.y };
    pointerMoved = true;
    pointerIntentActive = false;
    return;
  }

  if (activePointers.size === 0) {
    pinchStartDist = null;
    const heldMs = performance.now() - pointerDownAtMs;
    // Quick crisp tap invites a serene slow wingbeat & gentle lift!
    if (!pointerMoved && heldMs < 260 && wasCount === 1) {
      flight.requestWingbeat(2);
      flight.triggerThermalLift(0.55);
    }
    pointerIntentActive = false;
    pointerStartPos = null;
    flight.clearIntent();
  }
}

canvas.addEventListener('pointerup', handlePointerEnd);
canvas.addEventListener('pointercancel', handlePointerEnd);
canvas.addEventListener('pointerleave', (e) => {
  if (e.pointerType === 'mouse' && activePointers.size === 0) {
    pointerIntentActive = false;
    flight.clearIntent();
  }
});

// Prevent iOS Safari native pinch gesture hijack
canvas.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });
canvas.addEventListener('gesturechange', (e) => e.preventDefault(), { passive: false });

// Mouse wheel zoom
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    targetFollowDistance = Math.max(3.4, Math.min(10.2, targetFollowDistance + e.deltaY * 0.0045));
  },
  { passive: false }
);

// Keyboard shortcuts (Space = thermal lift, Arrow/WASD gentle directional bias)
const keysDown = new Set();
window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
  if (e.key === ' ') {
    e.preventDefault();
    flight.triggerThermalLift(0.95);
    showPhrase('Catching a winter updraft', 2.4);
  } else if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'a', 'd', 'w', 's'].includes(e.key)) {
    keysDown.add(e.key);
  }
});
window.addEventListener('keyup', (e) => {
  keysDown.delete(e.key);
});

// --- Subtle Wind-Suggestion Overlay Renderer (Touch/Drag only when hands off) ---
function drawPointerWindCue(dt) {
  if (hands.active || !handOverlay) return;
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (handOverlay.width !== w || handOverlay.height !== h) {
    handOverlay.width = w;
    handOverlay.height = h;
  }
  const targetA = pointerIntentActive ? 1 : 0;
  pointerCueAlpha += (targetA - pointerCueAlpha) * (1 - Math.exp(-dt * 9));

  const ctx = handOverlay.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, w, h);
  if (pointerCueAlpha < 0.015) return;

  const r = 28;
  const grad = ctx.createRadialGradient(pointerScreenX, pointerScreenY, 2, pointerScreenX, pointerScreenY, r);
  grad.addColorStop(0, `rgba(232, 243, 250, ${0.42 * pointerCueAlpha})`);
  grad.addColorStop(0.55, `rgba(210, 228, 242, ${0.14 * pointerCueAlpha})`);
  grad.addColorStop(1, 'rgba(210, 228, 242, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(pointerScreenX, pointerScreenY, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = `rgba(232, 243, 250, ${0.55 * pointerCueAlpha})`;
  ctx.lineWidth = 1.35;
  ctx.beginPath();
  ctx.arc(pointerScreenX, pointerScreenY, 12, 0, Math.PI * 2);
  ctx.stroke();
}

// --- Cinematic Upward-Tilted Follow Camera State ---
// Low-angle upward cathedral view matching the heroic framing of the reference photo:
// sees the eagle's broad soaring underside & splayed primary wingtips silhouetted against
// the glowing pale winter sun framed by towering converging birch trunks!
const camPos = new THREE.Vector3(0.45, flight.state.y - 3.05, flight.state.z + followDistance);
const camLook = new THREE.Vector3(0.65, flight.state.y + 4.35, flight.state.z - 8.5);
let camRoll = 0;

function onResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(w, h);
}
window.addEventListener('resize', onResize);

// --- Main 60fps Animation Loop ---
let lastMs = performance.now();
let lastHudSyncMs = 0;

function animate(nowMs) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) / 1000));
  lastMs = nowMs;

  // 1. Gather directional intent (Webcam Hands > Touch/Drag > Keyboard)
  const handSignal = hands.update(dt, window.innerWidth, window.innerHeight);
  if (handSignal.hasHands) {
    flight.setDirectionalIntent(handSignal.intentX, handSignal.intentY, true, handSignal.mode);
    if (handSignal.wingbeatCue) {
      flight.requestWingbeat(2);
      flight.triggerThermalLift(0.75);
    }
  } else if (pointerIntentActive) {
    flight.setDirectionalIntent(pointerIntentX, pointerIntentY, true, 'pointer');
  } else if (keysDown.size > 0) {
    const kx =
      (keysDown.has('ArrowRight') || keysDown.has('d') ? 1 : 0) -
      (keysDown.has('ArrowLeft') || keysDown.has('a') ? 1 : 0);
    const ky =
      (keysDown.has('ArrowUp') || keysDown.has('w') ? 1 : 0) -
      (keysDown.has('ArrowDown') || keysDown.has('s') ? 1 : 0);
    flight.setDirectionalIntent(kx * 0.88, ky * 0.88, true, 'pointer');
  } else if (databotMod && (typeof databotMod.bank === 'number' || typeof databotMod.climb === 'number')) {
    const dbX = typeof databotMod.bank === 'number' ? Math.max(-1, Math.min(1, databotMod.bank)) : 0;
    const dbY = typeof databotMod.climb === 'number' ? Math.max(-1, Math.min(1, databotMod.climb)) : 0;
    flight.setDirectionalIntent(dbX, dbY, true, 'pointer');
  } else if (voiceFrame && voiceFrame.active && voiceFrame.breath > 0.22) {
    const steerX = ((voiceFrame.pitch ?? 0.5) - 0.5) * 1.1;
    flight.setDirectionalIntent(steerX, Math.min(0.85, voiceFrame.breath), true, 'pointer');
  } else if (hands.active) {
    flight.clearIntent();
  }

  // 2. Step pure aerodynamic flight engine
  const events = flight.update(dt);
  const s = flight.state;

  // 3. Audio feedback
  audio.updateContinuous(s);
  for (let i = 0; i < events.length; i++) {
    if (events[i] === 'wingbeat') {
      audio.playWingbeat(0.85 + s.flapEnergy * 0.25);
    } else if (events[i] === 'thermal-call') {
      audio.playDistantThermalCall();
    }
  }

  // 4. Update 3D world (forest corridor, articulated eagle, sky/god-rays, bokeh snow)
  forest.update(s.time, s.z);
  eagle.update(s);

  // 5. Cinematic upward-tilted follow camera (heroic low-angle cathedral framing like the reference photo!)
  followDistance += (targetFollowDistance - followDistance) * (1 - Math.exp(-dt * 6));
  const speedNorm = Math.max(0, Math.min(1, (s.speed - 8.2) / 10.2));

  // Camera trails behind & noticeably below eagle so we look UP through the birch nave into the pale sun
  const desiredCamX = s.x + 0.55 - Math.sin(s.roll) * 1.55 + Math.sin(s.time * 0.42) * 0.16;
  const desiredCamY = Math.max(0.8, s.y - 3.05 - s.pitch * 1.15 + Math.cos(s.time * 0.35) * 0.08);
  const desiredCamZ = s.z + followDistance + speedNorm * 0.5;

  const camLagXY = 1 - Math.exp(-dt * 3.8);
  camPos.x += (desiredCamX - camPos.x) * camLagXY;
  camPos.y += (desiredCamY - camPos.y) * camLagXY;
  camPos.z = desiredCamZ;

  // Pitch upward (~28 deg) past the soaring eagle toward the luminous pale sun & cathedral treetops
  const desiredLookX = s.x + 0.72 + Math.sin(s.roll) * 2.1 + s.gazeX * 0.55;
  const desiredLookY = s.y + 4.35 + s.pitch * 3.6;
  const desiredLookZ = s.z - 8.5;

  const lookLag = 1 - Math.exp(-dt * 4.6);
  camLook.x += (desiredLookX - camLook.x) * lookLag;
  camLook.y += (desiredLookY - camLook.y) * lookLag;
  camLook.z = desiredLookZ;

  camera.position.copy(camPos);
  camera.lookAt(camLook);

  // Gentle sympathetic camera horizon roll (~16% of eagle's bank) + subtle airspeed FOV breathing
  camRoll += (-s.roll * 0.16 - camRoll) * (1 - Math.exp(-dt * 3.2));
  camera.rotation.z += camRoll;

  const targetFov = 58 + speedNorm * 6.5;
  if (Math.abs(camera.fov - targetFov) > 0.05) {
    camera.fov += (targetFov - camera.fov) * (1 - Math.exp(-dt * 3.5));
    camera.updateProjectionMatrix();
  }

  skyAndRays.update(s.time, camera.position, activePreset.sunDir);
  snowField.update(dt, s.time, camera.position, s.vx, s.vy);
  drawPointerWindCue(dt);

  renderer.render(scene, camera);

  // 6. Throttled Controls HUD sync (~5 Hz)
  if (nowMs - lastHudSyncMs > 200) {
    lastHudSyncMs = nowMs;
    if (flightLabelEl) flightLabelEl.textContent = s.phaseLabel;
    if (liftFillEl) liftFillEl.style.width = `${Math.round(s.liftMeter * 100)}%`;
  }
}

requestAnimationFrame(animate);
