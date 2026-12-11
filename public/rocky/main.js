import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.172.0/build/three.module.js';
import {
  DIGIT_SPECS,
  LIMB_COUNT,
  MIN_GROUNDED,
  createStabilityController,
} from './stability.js';
import { createEridianAudio } from './eridianAudio.js';
import {
  LOWER_LEN,
  REST_BODY_HEIGHT,
  STANCE_RADIUS,
  UPPER_LEN,
  createRockyRig,
} from './rockyMesh.js';
import {
  measureLimbPairClearance,
  resolveLimbCollisions,
} from './limbCollision.js';
import { createRockyHandTracker } from './rockyHands.js';

const canvas = document.getElementById('rocky-canvas');
const handOverlay = document.getElementById('hand-overlay');
const hudPhrase = document.getElementById('phrase-pill');
const hudHover = document.getElementById('hover-tip');
const digitBar = document.getElementById('digit-bar');
const btnResituate = document.getElementById('btn-resituate');
const btnLower = document.getElementById('btn-lower');
const btnCamUnderlay = document.getElementById('btn-cam-underlay');
const btnHands = document.getElementById('btn-hands');
const btnAudio = document.getElementById('btn-audio');
const controlsPanel = document.getElementById('controls-panel');
const btnStandaloneControls = document.getElementById('btn-standalone-controls');

function syncAudioButton(on) {
  if (!btnAudio) return;
  btnAudio.classList.toggle('is-active', on);
  btnAudio.setAttribute('aria-pressed', on ? 'true' : 'false');
  btnAudio.title = on ? 'Eridian Audio (On)' : 'Eridian Audio (Muted)';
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

const hands = createRockyHandTracker(handOverlay);

let controlsOpen = false;

function setControlsOpen(next) {
  controlsOpen = Boolean(next);
  if (controlsPanel) {
    controlsPanel.classList.toggle('open', controlsOpen);
  }
  if (btnStandaloneControls) {
    btnStandaloneControls.classList.toggle('active', controlsOpen);
  }
  if (window.self !== window.top) {
    window.parent.postMessage(
      { type: 'lc:controls-state', open: controlsOpen },
      window.location.origin
    );
  }
}

if (btnStandaloneControls) {
  btnStandaloneControls.addEventListener('click', () => setControlsOpen(!controlsOpen));
}

if (window.self !== window.top) {
  document.body.classList.add('embedded');
}

// --- Renderer & Scene ---
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: false,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x131110);
scene.fog = new THREE.FogExp2(0x131110, 0.048);

const camera = new THREE.PerspectiveCamera(
  38,
  window.innerWidth / window.innerHeight,
  0.1,
  50
);

// --- Studio Lighting (warm key + cool rim + soft underside fill, no base) ---
const hemiLight = new THREE.HemisphereLight(0xf6e6d4, 0x26211e, 0.92);
scene.add(hemiLight);

const keyLight = new THREE.DirectionalLight(0xfff1df, 2.35);
keyLight.position.set(3.4, 6.2, 4.4);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(1024, 1024);
keyLight.shadow.camera.near = 1;
keyLight.shadow.camera.far = 16;
const sBound = 3.6;
keyLight.shadow.camera.left = -sBound;
keyLight.shadow.camera.right = sBound;
keyLight.shadow.camera.top = sBound;
keyLight.shadow.camera.bottom = -sBound;
keyLight.shadow.bias = -0.0005;
keyLight.shadow.radius = 4;
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight(0x7cc8b3, 0.95);
rimLight.position.set(-4.2, 3.2, -3.6);
scene.add(rimLight);

const fillLight = new THREE.PointLight(0xd99b66, 0.65, 10);
fillLight.position.set(0, 0.45, 2.4);
scene.add(fillLight);

// --- Clean Open Studio Floor (shadow-catcher only — no structured base) ---
const floorMesh = new THREE.Mesh(
  new THREE.PlaneGeometry(24, 24),
  new THREE.MeshStandardMaterial({
    color: 0x191614,
    roughness: 0.95,
    metalness: 0.02,
  })
);
floorMesh.rotation.x = -Math.PI / 2;
floorMesh.position.y = 0;
floorMesh.receiveShadow = true;
scene.add(floorMesh);

// Subtle radial spotlight falloff disc on floor so Rocky feels grounded in open space
const glowCanvas = document.createElement('canvas');
glowCanvas.width = 256;
glowCanvas.height = 256;
const gCtx = glowCanvas.getContext('2d');
const grad = gCtx.createRadialGradient(128, 128, 8, 128, 128, 126);
grad.addColorStop(0, 'rgba(182, 134, 92, 0.14)');
grad.addColorStop(0.55, 'rgba(92, 74, 60, 0.05)');
grad.addColorStop(1, 'rgba(19, 17, 16, 0)');
gCtx.fillStyle = grad;
gCtx.fillRect(0, 0, 256, 256);
const floorGlowTex = new THREE.CanvasTexture(glowCanvas);
const floorGlow = new THREE.Mesh(
  new THREE.PlaneGeometry(7.2, 7.2),
  new THREE.MeshBasicMaterial({
    map: floorGlowTex,
    transparent: true,
    depthWrite: false,
  })
);
floorGlow.rotation.x = -Math.PI / 2;
floorGlow.position.y = 0.002;
scene.add(floorGlow);

// --- Soft Footstep Dust Puffs ---
const dustPuffs = [];
const dustGeo = new THREE.DodecahedronGeometry(0.055, 0);
function spawnDustPuff(pos) {
  for (let i = 0; i < 4; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xa68060,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    });
    const m = new THREE.Mesh(dustGeo, mat);
    const ang = (i / 4) * Math.PI * 2 + Math.random() * 0.8;
    const spd = 0.25 + Math.random() * 0.35;
    m.position.set(pos.x, 0.04, pos.z);
    scene.add(m);
    dustPuffs.push({
      mesh: m,
      vx: Math.cos(ang) * spd,
      vy: 0.28 + Math.random() * 0.22,
      vz: Math.sin(ang) * spd,
      life: 0,
      maxLife: 0.55 + Math.random() * 0.25,
    });
  }
}

// --- Rocky Rig, Stability Controller, Audio ---
const rocky = createRockyRig();
scene.add(rocky.root);

const stability = createStabilityController();
const audio = createEridianAudio();

// --- Locomotion & Grounded Foot State ---
const bodyAnchor = new THREE.Vector3(0, 0, 0);
const targetAnchor = new THREE.Vector3(0, 0, 0);
let bodyYaw = 0;
let targetYaw = 0;

// Each limb tracks its actual planted foot position in world space + step arc start/end
const footStates = DIGIT_SPECS.map((spec) => {
  const ideal = computeIdealFoot(spec.angle, bodyAnchor, bodyYaw);
  return {
    planted: ideal.clone(),
    stepStart: ideal.clone(),
    stepEnd: ideal.clone(),
    current: ideal.clone(),
    lastKnockBeat: -1,
  };
});

function computeIdealFoot(localAngle, anchor, yaw) {
  const worldAngle = localAngle + yaw;
  return new THREE.Vector3(
    anchor.x + Math.sin(worldAngle) * STANCE_RADIUS,
    0,
    anchor.z + Math.cos(worldAngle) * STANCE_RADIUS
  );
}

// --- Camera Orbit & Pointer Raycasting ---
let camAzimuth = 0.14;
let camElevation = 0.36;
let camDistance = 6.2;
let targetAzimuth = camAzimuth;
let targetElevation = camElevation;
let targetDistance = camDistance;

let isDragging = false;
let dragMoved = false;
let pointerDownX = 0;
let pointerDownY = 0;
let lastPointerX = 0;
let lastPointerY = 0;

const pointerNDC = new THREE.Vector2(0, 0);
const raycaster = new THREE.Raycaster();
const pointerPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -1.6);
const pointerWorld3D = new THREE.Vector3(0.4, 1.5, 1.6);
let hoveredDigitId = -1;

// Idle autonomous timers
let timeSinceUserAction = 0;
let nextResituateIn = 5.5;
let nextIdleWaveIn = 11.0;
let phraseHideTimer = 0;

function showPhrase(text, duration = 3.2) {
  if (!hudPhrase) return;
  hudPhrase.textContent = text;
  hudPhrase.classList.add('visible');
  phraseHideTimer = duration;
}

function triggerDigit(id, isUserInitiated = true) {
  if (isUserInitiated) {
    timeSinceUserAction = 0;
    nextIdleWaveIn = 12 + Math.random() * 6;
  }
  const res = stability.toggleDigit(id);
  const spec = DIGIT_SPECS[id];
  if (!spec) return res;

  if (res.action === 'activated') {
    audio.playChord(spec.chordHz, 0.85);
    showPhrase(`${spec.name} — "${spec.eridianPhrase}"`, 3.4);
  } else if (res.action === 'queued') {
    const evictedSpec = res.evictedId !== null ? DIGIT_SPECS[res.evictedId] : null;
    showPhrase(
      evictedSpec
        ? `Planting ${evictedSpec.name} first to keep ${MIN_GROUNDED} legs grounded…`
        : `Stabilizing ${MIN_GROUNDED} legs before ${spec.name}…`,
      2.6
    );
  } else if (res.action === 'lowered') {
    showPhrase(`Lowering ${spec.name}`, 1.8);
  }
  syncHudButtons();
  return res;
}

function triggerResituate(isUserInitiated = true) {
  if (isUserInitiated) {
    timeSinceUserAction = 0;
  }
  // Pick a gentle new position within radius 0.75 on the studio floor and slight yaw
  const r = 0.25 + Math.random() * 0.5;
  const a = Math.random() * Math.PI * 2;
  targetAnchor.set(Math.cos(a) * r, 0, Math.sin(a) * r);
  targetYaw = (Math.random() - 0.5) * 0.65;
  nextResituateIn = 6.5 + Math.random() * 4.5;
  if (isUserInitiated) {
    showPhrase('Resituating stance…', 2.2);
  }
}

// --- Build Digit HUD Buttons ---
const digitButtons = [];
if (digitBar) {
  for (const spec of DIGIT_SPECS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'panel-btn digit-btn';
    btn.dataset.digitId = String(spec.id);
    btn.innerHTML = `<span class="digit-dot"></span><span class="digit-label">${spec.label}</span>`;
    btn.addEventListener('click', () => triggerDigit(spec.id, true));
    digitBar.appendChild(btn);
    digitButtons.push(btn);
  }
}

if (btnResituate) {
  btnResituate.addEventListener('click', () => triggerResituate(true));
}
if (btnLower) {
  btnLower.addEventListener('click', () => {
    timeSinceUserAction = 0;
    stability.lowerAll();
    showPhrase('All 5 digits grounded', 2.0);
    syncHudButtons();
  });
}
if (btnAudio) {
  btnAudio.addEventListener('click', async () => {
    const on = await audio.toggle();
    syncAudioButton(on);
    if (on) {
      audio.playChord(DIGIT_SPECS[0].chordHz, 0.7);
    }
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
      showPhrase('Wave to say hello, hover to aim Point, or pinch any of Rocky’s 5 digits!', 4.2);
    } catch (err) {
      syncHandsButton(false, false);
      const msg =
        err && err.name === 'NotAllowedError'
          ? 'Camera permission denied · touch & mouse remain active'
          : 'Webcam unavailable · click or tap Rocky’s digits directly';
      showPhrase(msg, 3.6);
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

function syncHudButtons() {
  const queued = stability.getQueuedLimbId();
  for (let i = 0; i < LIMB_COUNT; i++) {
    const btn = digitButtons[i];
    if (!btn) continue;
    const limb = stability.limbs[i];
    btn.classList.toggle('active', limb.state === 'gesturing');
    btn.classList.toggle('queued', queued === i);
    btn.classList.toggle('stepping', limb.state === 'stepping');
    btn.classList.toggle('hovered', hoveredDigitId === i);
  }
}

// --- Pointer & Keyboard Events ---
function updatePointerFromEvent(e) {
  const rect = canvas.getBoundingClientRect();
  pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

  // Update 3D point-at target on a camera-facing plane slightly in front of Rocky
  const camDir = new THREE.Vector3();
  camera.getWorldDirection(camDir);
  const planeCenter = new THREE.Vector3(bodyAnchor.x, 1.35, bodyAnchor.z).addScaledVector(camDir, -1.35);
  pointerPlane.setFromNormalAndCoplanarPoint(camDir, planeCenter);
  raycaster.setFromCamera(pointerNDC, camera);
  raycaster.ray.intersectPlane(pointerPlane, pointerWorld3D);
}

const activePointers = new Map();
let wasPinching = false;
let pinchStartDist = 0;
let pinchStartCamDist = camDistance;

function getPinchDistance() {
  const pts = Array.from(activePointers.values());
  if (pts.length < 2) return 0;
  return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
}

canvas.addEventListener('pointerdown', (e) => {
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (activePointers.size === 1) {
    isDragging = true;
    dragMoved = false;
    wasPinching = false;
    pointerDownX = e.clientX;
    pointerDownY = e.clientY;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
  } else if (activePointers.size === 2) {
    wasPinching = true;
    dragMoved = true;
    pinchStartDist = Math.max(20, getPinchDistance());
    pinchStartCamDist = targetDistance;
  }
  updatePointerFromEvent(e);
});

window.addEventListener('pointermove', (e) => {
  if (activePointers.has(e.pointerId)) {
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  }
  updatePointerFromEvent(e);

  // Two-finger pinch / expand zoom on touch screens
  if (activePointers.size >= 2) {
    const curDist = Math.max(20, getPinchDistance());
    if (pinchStartDist > 0) {
      const ratio = pinchStartDist / curDist;
      targetDistance = Math.max(3.2, Math.min(8.4, pinchStartCamDist * ratio));
    }
    return;
  }

  if (isDragging && activePointers.size === 1) {
    const dx = e.clientX - lastPointerX;
    const dy = e.clientY - lastPointerY;
    if (Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY) > 6) {
      dragMoved = true;
    }
    targetAzimuth -= dx * 0.0075;
    targetElevation = Math.max(0.16, Math.min(0.95, targetElevation + dy * 0.0055));
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    return;
  }

  // Hover raycast on Rocky's 5 limbs
  raycaster.setFromCamera(pointerNDC, camera);
  const hits = raycaster.intersectObjects(rocky.clickableMeshes, false);
  const nextHover = hits.length > 0 && typeof hits[0].object.userData.digitId === 'number'
    ? hits[0].object.userData.digitId
    : -1;

  if (nextHover !== hoveredDigitId) {
    hoveredDigitId = nextHover;
    canvas.style.cursor = hoveredDigitId >= 0 ? 'pointer' : 'grab';
    if (hudHover) {
      if (hoveredDigitId >= 0) {
        const spec = DIGIT_SPECS[hoveredDigitId];
        const isActive = stability.limbs[hoveredDigitId].state === 'gesturing';
        hudHover.textContent = `${spec.label} · ${isActive ? 'Click to lower' : 'Click to activate'}`;
        hudHover.classList.add('visible');
      } else {
        hudHover.classList.remove('visible');
      }
    }
    syncHudButtons();
  }
});

function handlePointerRelease(e) {
  const hadPointer = activePointers.delete(e.pointerId);
  if (!hadPointer && !isDragging) return;

  if (activePointers.size === 1) {
    // One finger remains after a pinch — anchor it cleanly so camera doesn't jump
    const remaining = Array.from(activePointers.values())[0];
    lastPointerX = remaining.x;
    lastPointerY = remaining.y;
    return;
  }

  if (activePointers.size === 0) {
    const shouldTap = isDragging && !dragMoved && !wasPinching && e.type === 'pointerup';
    isDragging = false;
    wasPinching = false;
    canvas.style.cursor = hoveredDigitId >= 0 ? 'pointer' : 'grab';

    if (shouldTap) {
      updatePointerFromEvent(e);
      raycaster.setFromCamera(pointerNDC, camera);
      const hits = raycaster.intersectObjects(rocky.clickableMeshes, false);
      if (hits.length > 0 && typeof hits[0].object.userData.digitId === 'number') {
        triggerDigit(hits[0].object.userData.digitId, true);
      }
    }
  }
}

window.addEventListener('pointerup', handlePointerRelease);
window.addEventListener('pointercancel', handlePointerRelease);

// Prevent iOS Safari/Chrome native page pinch-zoom from hijacking 2-finger canvas zoom
canvas.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });
canvas.addEventListener('gesturechange', (e) => e.preventDefault(), { passive: false });

canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    targetDistance = Math.max(3.2, Math.min(8.4, targetDistance + e.deltaY * 0.0035));
  },
  { passive: false }
);

// Keyboard shortcuts 1..5, R (resituate), Space (lower all)
window.addEventListener('keydown', (e) => {
  if (e.key >= '1' && e.key <= '5') {
    triggerDigit(Number(e.key) - 1, true);
  } else if (e.key === 'r' || e.key === 'R') {
    triggerResituate(true);
  } else if (e.key === ' ') {
    e.preventDefault();
    stability.lowerAll();
    syncHudButtons();
  }
});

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
      if (audio.enabled) {
        void audio.toggle().then((on) => {
          syncAudioButton(on);
        });
      }
    } else if (ev.data.type === 'lc:set-audio') {
      const want = Boolean(ev.data.enabled);
      if (Boolean(audio.enabled) !== want && btnAudio) btnAudio.click();
    } else if (ev.data.type === 'lc:set-webcam') {
      const want = Boolean(ev.data.enabled);
      if (Boolean(hands.active) !== want && btnHands) btnHands.click();
    } else if (ev.data.type === 'lc:voice-frame') {
      voiceFrame = ev.data.active ? ev.data : null;
      if (ev.data.active && ev.data.puff) {
        triggerDigit(Math.random() < 0.5 ? 0 : 2, true);
      }
    } else if (ev.data.type === 'lc:databot-mod') {
      if (!ev.data.active) {
        databotMod = null;
        return;
      }
      databotMod = ev.data.values && typeof ev.data.values === 'object' ? ev.data.values : {};
      if (typeof databotMod.zoom === 'number') {
        targetDistance = Math.max(3.2, Math.min(8.4, databotMod.zoom));
      }
      if (Array.isArray(ev.data.triggers) && ev.data.triggers.includes('gesture')) {
        const nextDigit = Math.random() < 0.5 ? 0 : 2;
        triggerDigit(nextDigit, true);
      }
    }
  }
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// --- Compute Expressive Gesture Target for Each Digit ---
const tmpVec = new THREE.Vector3();
const tmpGestureTarget = new THREE.Vector3();
const tmpPoleVec = new THREE.Vector3();

function computeGesturePose(id, elapsed, lift, shoulderWorld, worldAngle) {
  const radX = Math.sin(worldAngle);
  const radZ = Math.cos(worldAngle);
  const tanX = Math.cos(worldAngle);
  const tanZ = -Math.sin(worldAngle);

  let clawOpen = lift * 0.92;
  let wristSpin = 0;
  let customPole = null;

  if (id === 0) {
    // 1 · WAVE: High friendly Eridian wave side-to-side with splayed rocky claw
    const wave = Math.sin(elapsed * 5.6);
    tmpGestureTarget.set(
      shoulderWorld.x + radX * 0.88 + tanX * (wave * 0.42),
      shoulderWorld.y + 1.18 + Math.cos(elapsed * 5.6) * 0.09,
      shoulderWorld.z + radZ * 0.88 + tanZ * (wave * 0.42)
    );
    wristSpin = wave * 0.45;
    clawOpen = lift * 0.98;
    customPole = tmpPoleVec.set(radX * 0.9, -0.15, radZ * 0.9);
  } else if (id === 1) {
    // 2 · POINT: Tracks user cursor in 3D smoothly within anatomical shoulder hemisphere!
    const toPtr = tmpVec.subVectors(pointerWorld3D, shoulderWorld);
    const dist = toPtr.length();
    const dir = dist > 0.001 ? toPtr.clone().divideScalar(dist) : new THREE.Vector3(radX, 0.4, radZ).normalize();
    // Prevent shoulder from folding backward through the carapace or across adjacent shoulder
    const fwdDot = dir.x * radX + dir.z * radZ;
    if (fwdDot < -0.15) {
      const pushOut = -0.15 - fwdDot;
      dir.x += radX * pushOut;
      dir.z += radZ * pushOut;
      dir.normalize();
    }
    const reach = Math.max(0.82, Math.min(1.58, dist));
    tmpGestureTarget.copy(shoulderWorld).addScaledVector(dir, reach);
    tmpGestureTarget.y = Math.max(0.55, Math.min(2.55, tmpGestureTarget.y));
    clawOpen = lift * 0.36; // tighter pointing claw
    customPole = tmpPoleVec.set(radX * 0.85, 0.55, radZ * 0.85);
  } else if (id === 2) {
    // 3 · CELEBRATE ("Fist my bump!"): Excited raised jazz-shake!
    const shake = Math.sin(elapsed * 11.5);
    const bounce = Math.abs(Math.sin(elapsed * 5.75));
    tmpGestureTarget.set(
      shoulderWorld.x + radX * 0.78 + tanX * (shake * 0.16),
      shoulderWorld.y + 1.24 + bounce * 0.16,
      shoulderWorld.z + radZ * 0.78 + tanZ * (shake * 0.16)
    );
    wristSpin = shake * 0.65;
    clawOpen = lift * (0.85 + 0.15 * Math.sin(elapsed * 9));
    customPole = tmpPoleVec.set(radX * 0.85, -0.25, radZ * 0.85);
  } else if (id === 3) {
    // 4 · KNOCK ("Question?"): Rhythmic 3-tap Eridian musical knock cadence
    const cycle = elapsed % 1.45;
    const beatIndex = Math.floor(elapsed / 1.45) * 3 + Math.min(2, Math.floor(cycle / 0.28));
    let tapDip = 0;
    if (cycle < 0.84) {
      const local = (cycle % 0.28) / 0.28;
      tapDip = Math.pow(Math.sin(local * Math.PI), 2) * 0.38;
      if (local > 0.42 && local < 0.58 && footStates[id].lastKnockBeat !== beatIndex) {
        footStates[id].lastKnockBeat = beatIndex;
        audio.playStoneTap(180 + (beatIndex % 3) * 35, 0.45);
      }
    }
    tmpGestureTarget.set(
      shoulderWorld.x + radX * (0.95 + tapDip * 0.35),
      shoulderWorld.y + 0.92 - tapDip * 0.55,
      shoulderWorld.z + radZ * (0.95 + tapDip * 0.35)
    );
    clawOpen = lift * 0.22; // closed knuckle for knocking
    customPole = tmpPoleVec.set(radX * 0.5, 0.95, radZ * 0.5);
  } else {
    // 5 · BECKON ("Come closer!"): Lifts toward viewer and curls claw inquisitively
    const curl = Math.sin(elapsed * 4.4);
    tmpGestureTarget.set(
      shoulderWorld.x + radX * 0.82 + 0.18,
      shoulderWorld.y + 0.88 + curl * 0.14,
      shoulderWorld.z + radZ * 0.82 + 0.45 + curl * 0.12
    );
    clawOpen = lift * (0.42 + (curl * 0.5 + 0.5) * 0.55);
    customPole = tmpPoleVec.set(radX * 0.8, 0.35, radZ * 0.8);
  }

  return { target: tmpGestureTarget, clawOpen, wristSpin, customPole };
}

// --- Main Animation Loop ---
let prevTime = performance.now();
let clockTime = 0;

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
  prevTime = now;
  clockTime += dt;
  timeSinceUserAction += dt;

  // Phrase toast fade timer
  if (phraseHideTimer > 0) {
    phraseHideTimer -= dt;
    if (phraseHideTimer <= 0 && hudPhrase) {
      hudPhrase.classList.remove('visible');
    }
  }

  // Smooth camera orbit
  if (databotMod && (typeof databotMod.pointX === 'number' || typeof databotMod.pointY === 'number')) {
    const px = typeof databotMod.pointX === 'number' ? databotMod.pointX : 0;
    const py = typeof databotMod.pointY === 'number' ? databotMod.pointY : 0;
    pointerWorld3D.set(px * 1.55, 1.45 + py * 0.95, 1.55);
    // Gently raise Rocky's Point claw (digit 1) when user tilts Databot so tracking is immediately visible!
    if (Math.hypot(px, py) > 0.24 && stability.limbs[1]?.state === 'grounded') {
      triggerDigit(1, false);
    }
    targetAzimuth += (px * 0.36 - targetAzimuth) * Math.min(1, dt * 2.2);
  } else if (voiceFrame && voiceFrame.active && voiceFrame.level > 0.16) {
    const vx = ((voiceFrame.pitch ?? 0.5) - 0.5) * 1.9;
    pointerWorld3D.set(vx, 1.35 + voiceFrame.level * 0.75, 1.55);
  }
  camAzimuth += (targetAzimuth - camAzimuth) * Math.min(1, dt * 8);
  camElevation += (targetElevation - camElevation) * Math.min(1, dt * 8);
  camDistance += (targetDistance - camDistance) * Math.min(1, dt * 8);

  const lookTarget = new THREE.Vector3(bodyAnchor.x * 0.55, 0.88, bodyAnchor.z * 0.55);
  camera.position.set(
    lookTarget.x + Math.sin(camAzimuth) * Math.cos(camElevation) * camDistance,
    lookTarget.y + Math.sin(camElevation) * camDistance,
    lookTarget.z + Math.cos(camAzimuth) * Math.cos(camElevation) * camDistance
  );
  camera.lookAt(lookTarget);

  // Poll optional webcam hand tracker
  if (hands.active) {
    const trackedHands = hands.update(dt, window.innerWidth, window.innerHeight);
    if (trackedHands.length >= 2 && trackedHands[0].isPinched && trackedHands[1].isPinched) {
      if (trackedHands[0].pinchJustStarted || trackedHands[1].pinchJustStarted) {
        triggerResituate(true);
      }
    } else if (trackedHands.length >= 1) {
      const h = trackedHands[0];
      const handNDC = new THREE.Vector2(h.ndcX, h.ndcY);
      const camDir = new THREE.Vector3();
      camera.getWorldDirection(camDir);
      const planeCenter = new THREE.Vector3(bodyAnchor.x, 1.35, bodyAnchor.z).addScaledVector(camDir, -1.35);
      pointerPlane.setFromNormalAndCoplanarPoint(camDir, planeCenter);
      raycaster.setFromCamera(handNDC, camera);
      raycaster.ray.intersectPlane(pointerPlane, pointerWorld3D);

      const hits = raycaster.intersectObjects(rocky.clickableMeshes, false);
      const handHover = hits.length > 0 && typeof hits[0].object.userData.digitId === 'number'
        ? hits[0].object.userData.digitId
        : -1;
      if (handHover !== hoveredDigitId) {
        hoveredDigitId = handHover;
        syncHudButtons();
      }

      if (h.pinchJustStarted && handHover >= 0) {
        triggerDigit(handHover, true);
      } else if (h.waveEnergy >= 1.15 && stability.limbs[0].state !== 'gesturing') {
        h.waveEnergy = 0;
        triggerDigit(0, true);
      }
    }
  }

  // Autonomous waiting-for-input behavior
  nextResituateIn -= dt;
  if (nextResituateIn <= 0) {
    triggerResituate(false);
  }

  if (timeSinceUserAction > nextIdleWaveIn && stability.getLiftedCount() === 0) {
    // Spontaneous friendly waiting-for-input wave or curious knock
    const idleDigit = Math.random() < 0.72 ? 0 : 3;
    triggerDigit(idleDigit, false);
    nextIdleWaveIn = timeSinceUserAction + 13 + Math.random() * 7;
  }

  // Gently drift body anchor toward targetAnchor when legs are able to follow
  bodyAnchor.lerp(targetAnchor, Math.min(1, dt * 1.15));
  bodyYaw += (targetYaw - bodyYaw) * Math.min(1, dt * 1.25);

  // Check if any grounded limb has drifted far from its ideal stance position -> take a single step
  let worstLimb = -1;
  let worstDist = 0.24;
  for (let i = 0; i < LIMB_COUNT; i++) {
    const l = stability.limbs[i];
    if (l.state !== 'grounded') continue;
    const ideal = computeIdealFoot(DIGIT_SPECS[i].angle, bodyAnchor, bodyYaw);
    const d = footStates[i].planted.distanceTo(ideal);
    if (d > worstDist) {
      worstDist = d;
      worstLimb = i;
    }
  }
  if (worstLimb >= 0 && stability.requestStep(worstLimb)) {
    const ideal = computeIdealFoot(DIGIT_SPECS[worstLimb].angle, bodyAnchor, bodyYaw);
    footStates[worstLimb].stepStart.copy(footStates[worstLimb].planted);
    footStates[worstLimb].stepEnd.copy(ideal);
    syncHudButtons();
  }

  // Advance stability controller
  const events = stability.update(dt);
  if (events.landed.length > 0) {
    for (const id of events.landed) {
      footStates[id].planted.copy(footStates[id].current);
      footStates[id].planted.y = 0;
      spawnDustPuff(footStates[id].planted);
      audio.playStoneTap(132 + id * 11, 0.28);
    }
    syncHudButtons();
  }
  if (events.activated.length > 0) {
    for (const id of events.activated) {
      const spec = DIGIT_SPECS[id];
      audio.playChord(spec.chordHz, 0.85);
      showPhrase(`${spec.name} — "${spec.eridianPhrase}"`, 3.2);
    }
    syncHudButtons();
  }

  // --- Body Physics: Grounded Tripod Centroid Weight-Shift + Breathing + Gesture Tilt ---
  let gx = 0;
  let gz = 0;
  let gCount = 0;
  for (let i = 0; i < LIMB_COUNT; i++) {
    if (stability.limbs[i].state === 'grounded') {
      gx += footStates[i].planted.x;
      gz += footStates[i].planted.z;
      gCount += 1;
    }
  }
  const supportX = gCount > 0 ? gx / gCount : bodyAnchor.x;
  const supportZ = gCount > 0 ? gz / gCount : bodyAnchor.z;

  const liftedCount = stability.getLiftedCount();
  const breath = Math.sin(clockTime * 1.95) * 0.028;
  const weightShiftX = (supportX - bodyAnchor.x) * (0.28 + liftedCount * 0.14);
  const weightShiftZ = (supportZ - bodyAnchor.z) * (0.28 + liftedCount * 0.14);

  // Subtle lean toward raised gestures so Rocky feels alive & attentive
  let tiltX = Math.sin(clockTime * 0.9) * 0.025;
  let tiltZ = Math.cos(clockTime * 0.75) * 0.025;
  for (let i = 0; i < LIMB_COUNT; i++) {
    const l = stability.limbs[i];
    if (l.lift > 0.01 && l.state !== 'stepping') {
      const a = DIGIT_SPECS[i].angle + bodyYaw;
      // Lean slightly back from lifted arm to counterbalance
      tiltX -= Math.cos(a) * l.lift * 0.09;
      tiltZ += Math.sin(a) * l.lift * 0.09;
    }
  }

  rocky.bodyGroup.position.set(
    bodyAnchor.x + weightShiftX,
    REST_BODY_HEIGHT + breath - liftedCount * 0.035,
    bodyAnchor.z + weightShiftZ
  );
  rocky.bodyGroup.rotation.set(tiltX, bodyYaw, tiltZ);
  rocky.bodyGroup.updateMatrixWorld(true);

  // --- Pass 1: Compute Desired Targets & Poles for All 5 Limbs ---
  const desiredPoses = [];
  for (let i = 0; i < LIMB_COUNT; i++) {
    const l = stability.limbs[i];
    const fs = footStates[i];
    const worldAngle = DIGIT_SPECS[i].angle + bodyYaw;
    const radX = Math.sin(worldAngle);
    const radZ = Math.cos(worldAngle);
    const limbRig = rocky.limbs[i];
    limbRig.shoulderAnchor.getWorldPosition(limbRig.shoulderWorld);

    let clawOpen = 0;
    let wristSpin = 0;
    const pole = { x: radX * 0.65, y: 1.0, z: radZ * 0.65 };

    if (l.state === 'stepping') {
      const p = l.stepProgress;
      const smoothP = p * p * (3 - 2 * p);
      fs.current.lerpVectors(fs.stepStart, fs.stepEnd, smoothP);
      fs.current.y = Math.sin(p * Math.PI) * 0.38;
      clawOpen = Math.sin(p * Math.PI) * 0.25;
    } else if (l.lift > 0.001) {
      const smoothLift = l.lift * l.lift * (3 - 2 * l.lift);
      const pose = computeGesturePose(i, l.gestureElapsed, smoothLift, limbRig.shoulderWorld, worldAngle);
      fs.current.lerpVectors(fs.planted, pose.target, smoothLift);
      clawOpen = pose.clawOpen;
      wristSpin = pose.wristSpin;
      if (smoothLift > 0.35 && pose.customPole) {
        pole.x = pose.customPole.x;
        pole.y = pose.customPole.y;
        pole.z = pose.customPole.z;
      }
    } else {
      fs.current.copy(fs.planted);
      fs.current.y = 0;
      clawOpen = 0;
    }

    desiredPoses.push({
      id: i,
      shoulder: {
        x: limbRig.shoulderWorld.x,
        y: limbRig.shoulderWorld.y,
        z: limbRig.shoulderWorld.z,
      },
      target: { x: fs.current.x, y: fs.current.y, z: fs.current.z },
      pole,
      radialDir: { x: radX, y: 0, z: radZ },
      locked: l.state === 'grounded' && l.lift <= 0.001,
      clawOpen,
      wristSpin,
    });
  }

  // --- Pass 2: Physical 3D Limb-to-Limb & Carapace Collision Resolution ---
  const bodyCenter = {
    x: rocky.bodyGroup.position.x,
    y: rocky.bodyGroup.position.y,
    z: rocky.bodyGroup.position.z,
  };
  const resolved = resolveLimbCollisions(desiredPoses, bodyCenter, UPPER_LEN, LOWER_LEN, 8);

  // --- Pass 3: Apply Collision-Safe Poses to 3D IK Rig ---
  for (let i = 0; i < LIMB_COUNT; i++) {
    const l = stability.limbs[i];
    const fs = footStates[i];
    const r = resolved[i];
    fs.current.set(r.target.x, r.target.y, r.target.z);
    tmpPoleVec.set(r.pole.x, r.pole.y, r.pole.z);

    rocky.updateLimbPose(i, fs.current, desiredPoses[i].clawOpen, desiredPoses[i].wristSpin, tmpPoleVec);
    rocky.setLimbHighlight(
      i,
      hoveredDigitId === i ? 1 : 0,
      l.state === 'gesturing' ? 1 : 0
    );
  }

  // Update dust puffs
  for (let i = dustPuffs.length - 1; i >= 0; i--) {
    const p = dustPuffs[i];
    p.life += dt;
    if (p.life >= p.maxLife) {
      scene.remove(p.mesh);
      p.mesh.material.dispose();
      dustPuffs.splice(i, 1);
      continue;
    }
    const t = p.life / p.maxLife;
    p.mesh.position.x += p.vx * dt;
    p.mesh.position.y += p.vy * dt * (1 - t);
    p.mesh.position.z += p.vz * dt;
    p.mesh.scale.setScalar(1 + t * 1.4);
    p.mesh.material.opacity = 0.36 * (1 - t);
  }

  renderer.render(scene, camera);
}

syncHudButtons();
requestAnimationFrame(animate);

// Debug / verification handle
window.__rockyProto = {
  stability,
  triggerDigit,
  resituate: () => triggerResituate(true),
  lowerAll: () => {
    stability.lowerAll();
    syncHudButtons();
  },
  setPointerWorld: (x, y, z) => {
    pointerWorld3D.set(x, y, z);
  },
  getMinLimbClearance: () => {
    let minClear = Infinity;
    for (let i = 0; i < LIMB_COUNT; i++) {
      for (let j = i + 1; j < LIMB_COUNT; j++) {
        const a = rocky.limbs[i];
        const b = rocky.limbs[j];
        const c = measureLimbPairClearance(
          { shoulder: a.shoulderWorld, elbow: a.elbowWorld, target: a.currentTarget },
          { shoulder: b.shoulderWorld, elbow: b.elbowWorld, target: b.currentTarget }
        );
        if (c < minClear) minClear = c;
      }
    }
    return Number(minClear.toFixed(4));
  },
  getState: () => ({
    groundedCount: stability.getGroundedCount(),
    liftedCount: stability.getLiftedCount(),
    activeGestures: stability.getActiveGestures(),
    queuedLimbId: stability.getQueuedLimbId(),
    limbs: stability.limbs.map((l) => ({ id: l.id, state: l.state, lift: Number(l.lift.toFixed(2)) })),
  }),
};
