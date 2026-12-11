import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.172.0/build/three.module.js';
import {
  createTelomereSim,
  MOLECULAR_ELEMENT_DEFS,
  sampleAmbientLighting,
} from './telomereSim.js';
import { createTelomereAudio } from './telomereAudio.js';
import { createTelomereRig } from './telomereMesh.js';
import { createTelomereHandTracker } from './telomereHands.js';

const canvas = document.getElementById('telomere-canvas');
const handOverlay = document.getElementById('hand-overlay');
const btnHands = document.getElementById('btn-hands');
const btnAudio = document.getElementById('btn-audio');
const controlsPanel = document.getElementById('controls-panel');
const btnStandaloneControls = document.getElementById('btn-standalone-controls');
const phrasePill = document.getElementById('phrase-pill');

const integrityLabelEl = document.getElementById('integrity-label');
const integrityFillEl = document.getElementById('integrity-fill');
const repeatsReadoutEl = document.getElementById('repeats-readout');
const strainReadoutEl = document.getElementById('strain-readout');

const lightButtons = {
  drift: document.getElementById('btn-light-drift'),
  cryo: document.getElementById('btn-light-cryo'),
  fluorescence: document.getElementById('btn-light-fluorescence'),
  solarium: document.getElementById('btn-light-solarium'),
};

const dockButtons = {
  trf2: document.getElementById('btn-dock-trf2'),
  pot1: document.getElementById('btn-dock-pot1'),
  telomerase: document.getElementById('btn-dock-telomerase'),
};
const dockStatusEls = {
  trf2: document.getElementById('status-trf2'),
  pot1: document.getElementById('status-pot1'),
  telomerase: document.getElementById('status-telomerase'),
};

const btnSynthesize = document.getElementById('btn-synthesize');
const btnRelease = document.getElementById('btn-release');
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
  btnAudio.title = on ? 'Biophysical Soundscape (On)' : 'Biophysical Soundscape (Muted)';
}

function syncHandsButton(active, loading = false) {
  if (!btnHands) return;
  btnHands.classList.toggle('is-active', active);
  btnHands.classList.toggle('is-loading', loading);
  btnHands.setAttribute('aria-pressed', active ? 'true' : 'false');
  btnHands.title = loading
    ? 'Starting Webcam Optical Tweezers…'
    : active
      ? 'Webcam Optical Tweezers (On)'
      : 'Webcam Optical Tweezers (Off)';
}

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

// --- Renderer & Deep Cryo-Microscopy Optical Stage ---
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: false,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.18;

const scene = new THREE.Scene();
const bgColor = new THREE.Color(0x040913);
scene.background = bgColor;
scene.fog = new THREE.FogExp2(0x040913, 0.082);

const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.1, 45);

// --- Dramatic Shifting Bioluminescent Microscopy Lighting ---
const hemiLight = new THREE.HemisphereLight(0xa6e8ff, 0x0b1224, 0.72);
scene.add(hemiLight);

// Primary drifting cryo-key light
const keyLight = new THREE.DirectionalLight(0x90e8ff, 2.35);
keyLight.position.set(3.4, 3.8, 4.2);
scene.add(keyLight);

// High-contrast bioluminescent rim light (sculpts translucent molecular contours)
const rimLight = new THREE.DirectionalLight(0x2dd4bf, 1.95);
rimLight.position.set(-4.2, 2.2, -3.2);
scene.add(rimLight);

// Orbiting caustic subsurface fill point light
const causticLight = new THREE.PointLight(0x52c8ff, 2.2, 11);
causticLight.position.set(0.4, -1.6, 2.4);
scene.add(causticLight);

// Catalytic synthesis bloom light near the 3′ overhang
const catalyticLight = new THREE.PointLight(0xc79eff, 0.6, 7);
catalyticLight.position.set(0.5, -0.2, 1.2);
scene.add(catalyticLight);

// --- Floating Nucleoplasm Motes & Catalytic Bioluminescent Sparks ---
const MOTE_COUNT = 190;
const moteGeo = new THREE.BufferGeometry();
const motePos = new Float32Array(MOTE_COUNT * 3);
const moteVel = new Float32Array(MOTE_COUNT * 3);
for (let i = 0; i < MOTE_COUNT; i++) {
  motePos[i * 3] = (Math.random() - 0.5) * 9.5;
  motePos[i * 3 + 1] = (Math.random() - 0.5) * 6.2;
  motePos[i * 3 + 2] = (Math.random() - 0.5) * 6.0 - 0.5;
  moteVel[i * 3] = (Math.random() - 0.5) * 0.09;
  moteVel[i * 3 + 1] = (Math.random() - 0.5) * 0.09;
  moteVel[i * 3 + 2] = (Math.random() - 0.5) * 0.06;
}
moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));

const moteCanvas = document.createElement('canvas');
moteCanvas.width = 64;
moteCanvas.height = 64;
const mCtx = moteCanvas.getContext('2d');
const mGrad = mCtx.createRadialGradient(32, 32, 1.5, 32, 32, 30);
mGrad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
mGrad.addColorStop(0.4, 'rgba(130, 232, 255, 0.45)');
mGrad.addColorStop(1, 'rgba(130, 232, 255, 0)');
mCtx.fillStyle = mGrad;
mCtx.fillRect(0, 0, 64, 64);
const moteTex = new THREE.CanvasTexture(moteCanvas);

const moteMat = new THREE.PointsMaterial({
  map: moteTex,
  size: 0.09,
  transparent: true,
  opacity: 0.58,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  color: new THREE.Color('#67e8f9'),
});
const motePoints = new THREE.Points(moteGeo, moteMat);
scene.add(motePoints);

function burstBioluminescence(origin, count = 34, strength = 1.0) {
  for (let i = 0; i < count; i++) {
    const idx = Math.floor(Math.random() * MOTE_COUNT);
    const i3 = idx * 3;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    const spd = (0.4 + Math.random() * 1.1) * strength;
    motePos[i3] = origin.x + (Math.random() - 0.5) * 0.25;
    motePos[i3 + 1] = origin.y + (Math.random() - 0.5) * 0.25;
    motePos[i3 + 2] = origin.z + (Math.random() - 0.5) * 0.25;
    moteVel[i3] = Math.sin(phi) * Math.cos(theta) * spd;
    moteVel[i3 + 1] = Math.cos(phi) * spd;
    moteVel[i3 + 2] = Math.sin(phi) * Math.sin(theta) * spd;
  }
}

// --- Core Modules ---
const sim = createTelomereSim();
const rig = createTelomereRig();
scene.add(rig.root);
const audio = createTelomereAudio();
const hands = createTelomereHandTracker(handOverlay);

// --- Sensory Dock & Controls Panel Listeners ---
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
      showPhrase('Webcam optical tweezers off · touch & mouse active', 2.4);
      return;
    }
    syncHandsButton(false, true);
    showPhrase('Starting webcam hand tracking…', 3.4);
    try {
      await hands.start();
      syncHandsButton(true, false);
      showPhrase('Pinch to carry complexes or stretch the telomeric T-loop in mid-air', 4.4);
    } catch (err) {
      syncHandsButton(false, false);
      const msg =
        err && err.name === 'NotAllowedError'
          ? 'Camera permission denied · touch & mouse remain active'
          : 'Webcam unavailable · drag complexes & DNA directly with touch or mouse';
      showPhrase(msg, 3.8);
    }
  });
}

function syncLightingButtons() {
  for (const [id, btn] of Object.entries(lightButtons)) {
    if (btn) btn.classList.toggle('active', id === sim.state.lightingMood);
  }
}

for (const [moodId, btn] of Object.entries(lightButtons)) {
  if (!btn) continue;
  btn.addEventListener('click', () => {
    if (sim.setLightingMood(moodId)) {
      syncLightingButtons();
      audio.playPickupChime('trf2');
    }
  });
}

for (const [elId, btn] of Object.entries(dockButtons)) {
  if (!btn) continue;
  btn.addEventListener('click', () => {
    const el = sim.state.elements[elId];
    if (el.docked) {
      // Undock back into free nucleoplasm float
      el.docked = false;
      el.dockPulse = 0;
      audio.playReleaseTone();
      showPhrase(`${el.name} released into the nucleoplasm`, 2.6);
    } else {
      const res = sim.dockElementDirectly(elId, elapsed);
      if (res.dockedNow) {
        audio.playDockResonance(elId);
        if (res.repeatsAdded > 0) audio.playCatalyticShimmer();
        const p = sim.state.elements[elId].pos;
        burstBioluminescence(new THREE.Vector3(p[0], p[1], p[2]), 38, 1.15);
        showPhrase(res.message, 4.6);
      }
    }
  });
}

if (btnSynthesize) {
  btnSynthesize.addEventListener('click', () => {
    const res = sim.triggerCatalyticPulse();
    audio.playCatalyticShimmer();
    burstBioluminescence(new THREE.Vector3(0.4, -0.25, 0.35), 42, 1.25);
    showPhrase(res.message, 4.2);
  });
}

if (btnRelease) {
  btnRelease.addEventListener('click', () => {
    sim.resetComplexes();
    audio.playReleaseTone();
    showPhrase('All molecular complexes released into free Brownian drift', 3.0);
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

// --- Camera Orbit, Pinch-Zoom, Elastic DNA Stretch & 3D Protein Move/Place ---
const DEFAULT_AZIMUTH = 0.08;
const DEFAULT_ELEVATION = 0.1;
const DEFAULT_DISTANCE = 6.65;

function computePortraitPad() {
  const aspect = window.innerWidth / Math.max(1, window.innerHeight);
  return aspect < 0.92 ? (0.92 - aspect) * 9.8 : 0;
}

let camAzimuth = DEFAULT_AZIMUTH;
let camElevation = DEFAULT_ELEVATION;
let camDistance = DEFAULT_DISTANCE + computePortraitPad();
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
let interactionMode = 'none'; // 'drag-element' | 'stretch-dna' | 'orbit' | 'none'
let activeElementId = null;
let wasPinching = false;
let pinchStartDist = 0;
let pinchStartCamDist = DEFAULT_DISTANCE;
let pointerDownPos = { x: 0, y: 0 };
let lastPointerPos = { x: 0, y: 0 };
let pointerMoved = false;

const pointerNDC = new THREE.Vector2(0, 0);
const raycaster = new THREE.Raycaster();
const dragPlane = new THREE.Plane();
const dragPlaneNormal = new THREE.Vector3();
const dragStartWorld = new THREE.Vector3();
const dragIntersect = new THREE.Vector3();

function updateNDC(e) {
  const rect = canvas.getBoundingClientRect();
  pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
}

function setupCameraFacingDragPlane(anchorWorld) {
  camera.getWorldDirection(dragPlaneNormal).negate();
  dragPlane.setFromNormalAndCoplanarPoint(dragPlaneNormal, anchorWorld);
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

    // Prioritize picking up a protein complex if ray intersects one
    const elementHit = hits.find((h) => h.object.userData.zone === 'element');
    const telomereHit = hits.find((h) => h.object.userData.zone === 'telomere');

    if (elementHit) {
      const id = elementHit.object.userData.elementId;
      activeElementId = id;
      interactionMode = 'drag-element';
      const el = sim.state.elements[id];
      dragStartWorld.set(el.pos[0], el.pos[1], el.pos[2]);
      setupCameraFacingDragPlane(dragStartWorld);
      const grabbed = sim.grabElement(id);
      if (grabbed) {
        audio.playPickupChime(id);
        showPhrase(grabbed.message, 3.6);
      }
      canvas.style.cursor = 'grabbing';
    } else if (telomereHit) {
      interactionMode = 'stretch-dna';
      dragStartWorld.copy(telomereHit.point);
      setupCameraFacingDragPlane(dragStartWorld);
      sim.beginStretch(telomereHit.object.userData.u);
      canvas.style.cursor = 'grabbing';
    } else {
      interactionMode = 'orbit';
      canvas.style.cursor = 'grabbing';
    }
  } else if (activePointers.size === 2) {
    wasPinching = true;
    pointerMoved = true;
    if (interactionMode === 'stretch-dna') sim.endStretch();
    if (interactionMode === 'drag-element' && activeElementId) {
      sim.releaseElement(activeElementId, elapsed);
      activeElementId = null;
    }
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

  if (activePointers.size >= 2) {
    const curDist = Math.max(20, getPinchDistance());
    if (pinchStartDist > 0) {
      targetDistance = Math.max(3.0, Math.min(9.5, pinchStartCamDist * (pinchStartDist / curDist)));
    }
    return;
  }

  const dx = e.clientX - lastPointerPos.x;
  const dy = e.clientY - lastPointerPos.y;
  if (activePointers.size === 1 && Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y) > 6) {
    pointerMoved = true;
  }

  if (interactionMode === 'orbit' && activePointers.size === 1) {
    targetAzimuth = Math.max(-1.65, Math.min(1.65, targetAzimuth - dx * 0.0065));
    targetElevation = Math.max(-0.52, Math.min(0.68, targetElevation + dy * 0.005));
  } else if (interactionMode === 'drag-element' && activeElementId && activePointers.size === 1) {
    raycaster.setFromCamera(pointerNDC, camera);
    if (raycaster.ray.intersectPlane(dragPlane, dragIntersect)) {
      sim.moveElement(activeElementId, dragIntersect.x, dragIntersect.y, dragIntersect.z, elapsed);
    }
  } else if (interactionMode === 'stretch-dna' && activePointers.size === 1) {
    raycaster.setFromCamera(pointerNDC, camera);
    if (raycaster.ray.intersectPlane(dragPlane, dragIntersect)) {
      sim.updateStretch(
        dragIntersect.x - dragStartWorld.x,
        dragIntersect.y - dragStartWorld.y,
        dragIntersect.z - dragStartWorld.z
      );
    }
  } else if (activePointers.size === 0 && e.pointerType === 'mouse') {
    raycaster.setFromCamera(pointerNDC, camera);
    const hits = raycaster.intersectObjects(rig.clickableMeshes, false);
    canvas.style.cursor = hits.length > 0 ? 'pointer' : 'grab';
  }

  lastPointerPos = { x: e.clientX, y: e.clientY };
});

function handlePointerUp(e) {
  const had = activePointers.delete(e.pointerId);
  if (!had && interactionMode === 'none') return;

  // Reset anchor cleanly when going 2 fingers -> 1 finger
  if (activePointers.size === 1) {
    const rem = Array.from(activePointers.values())[0];
    lastPointerPos = { x: rem.x, y: rem.y };
    return;
  }

  if (activePointers.size === 0) {
    const isTap = !pointerMoved && !wasPinching && e.type === 'pointerup';

    if (interactionMode === 'drag-element' && activeElementId) {
      const id = activeElementId;
      const res = sim.releaseElement(id, elapsed);
      if (res.dockedNow) {
        audio.playDockResonance(id);
        if (res.repeatsAdded > 0) audio.playCatalyticShimmer();
        const p = sim.state.elements[id].pos;
        burstBioluminescence(new THREE.Vector3(p[0], p[1], p[2]), 40, 1.2);
        showPhrase(res.message, 4.6);
      } else if (isTap) {
        const def = MOLECULAR_ELEMENT_DEFS[id];
        showPhrase(`${def.name} (${def.role}) · drag onto the glowing target halo to dock`, 3.8);
      } else {
        audio.playReleaseTone();
      }
      activeElementId = null;
    } else if (interactionMode === 'stretch-dna') {
      sim.endStretch();
      if (isTap) {
        showPhrase('5′-TTAGGG-3′ telomeric T-loop · drag to stretch & open the D-loop overhang', 3.8);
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
    targetDistance = Math.max(3.0, Math.min(9.5, targetDistance + e.deltaY * 0.0035));
  },
  { passive: false }
);

// --- Webcam Hand Interaction State (Pinch to Carry / Pinch to Stretch / Glide to Explore) ---
let handMode = 'none'; // 'drag-element' | 'stretch-dna' | 'none'
let handElementId = null;
const handPlane = new THREE.Plane();
const handStartWorld = new THREE.Vector3();
const handIntersect = new THREE.Vector3();
const handNDC = new THREE.Vector2();

function processWebcamHands(trackedHands) {
  if (!trackedHands || trackedHands.length === 0) {
    if (handMode === 'stretch-dna') sim.endStretch();
    if (handMode === 'drag-element' && handElementId) {
      sim.releaseElement(handElementId, elapsed);
      handElementId = null;
    }
    handMode = 'none';
    return;
  }

  // Two-hand optical-tweezer stretch when BOTH hands are pinched simultaneously!
  if (trackedHands.length >= 2 && trackedHands[0].isPinched && trackedHands[1].isPinched) {
    const h0 = trackedHands[0];
    const h1 = trackedHands[1];
    if (handMode === 'drag-element' && handElementId) {
      sim.releaseElement(handElementId, elapsed);
      handElementId = null;
    }
    if (handMode !== 'stretch-dna') {
      sim.beginStretch(0.68);
      handMode = 'stretch-dna';
    }
    const dx = (h1.ndcX - h0.ndcX) * 0.95;
    const dy = (h1.ndcY - h0.ndcY) * 0.85;
    sim.updateStretch(dx, dy, 0.25);
    return;
  }

  const h = trackedHands[0];
  handNDC.set(h.ndcX, h.ndcY);

  if (h.pinchJustStarted) {
    raycaster.setFromCamera(handNDC, camera);
    const hits = raycaster.intersectObjects(rig.clickableMeshes, false);
    const elHit = hits.find((hit) => hit.object.userData.zone === 'element');
    const dnaHit = hits.find((hit) => hit.object.userData.zone === 'telomere');

    if (elHit) {
      const id = elHit.object.userData.elementId;
      handElementId = id;
      handMode = 'drag-element';
      const el = sim.state.elements[id];
      handStartWorld.set(el.pos[0], el.pos[1], el.pos[2]);
      camera.getWorldDirection(dragPlaneNormal).negate();
      handPlane.setFromNormalAndCoplanarPoint(dragPlaneNormal, handStartWorld);
      const grabbed = sim.grabElement(id);
      if (grabbed) {
        audio.playPickupChime(id);
        showPhrase(grabbed.message, 3.6);
      }
    } else if (dnaHit) {
      handMode = 'stretch-dna';
      handStartWorld.copy(dnaHit.point);
      camera.getWorldDirection(dragPlaneNormal).negate();
      handPlane.setFromNormalAndCoplanarPoint(dragPlaneNormal, handStartWorld);
      sim.beginStretch(dnaHit.object.userData.u);
    }
  } else if (h.isPinched) {
    raycaster.setFromCamera(handNDC, camera);
    if (handMode === 'drag-element' && handElementId && raycaster.ray.intersectPlane(handPlane, handIntersect)) {
      sim.moveElement(handElementId, handIntersect.x, handIntersect.y, handIntersect.z, elapsed);
    } else if (handMode === 'stretch-dna' && raycaster.ray.intersectPlane(handPlane, handIntersect)) {
      sim.updateStretch(
        handIntersect.x - handStartWorld.x,
        handIntersect.y - handStartWorld.y,
        handIntersect.z - handStartWorld.z
      );
    }
  } else {
    // Pinch released -> dock carried complex or let stretched telomere glide smoothly home!
    if (handMode === 'drag-element' && handElementId) {
      const id = handElementId;
      const res = sim.releaseElement(id, elapsed);
      if (res.dockedNow) {
        audio.playDockResonance(id);
        if (res.repeatsAdded > 0) audio.playCatalyticShimmer();
        const p = sim.state.elements[id].pos;
        burstBioluminescence(new THREE.Vector3(p[0], p[1], p[2]), 40, 1.2);
        showPhrase(res.message, 4.6);
      } else {
        audio.playReleaseTone();
      }
      handElementId = null;
      handMode = 'none';
    } else if (handMode === 'stretch-dna') {
      sim.endStretch();
      handMode = 'none';
    } else {
      // Gentle exploratory camera parallax following open palm when not pinching
      targetAzimuth += (h.palmNdcX * 0.55 - targetAzimuth) * 0.035;
      targetElevation += (h.palmNdcY * 0.28 + 0.1 - targetElevation) * 0.035;
    }
  }
}

// --- Parent App postMessage Bridge & Sensor Hygiene ---
let databotMod = null;
let databotStretchActive = false;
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
        const res = sim.triggerCatalyticPulse();
        audio.playCatalyticShimmer();
        burstBioluminescence(new THREE.Vector3(0.4, -0.25, 0.35), 42, 1.25);
        showPhrase(res.message, 4.2);
      }
    } else if (ev.data.type === 'lc:databot-mod') {
      if (!ev.data.active) {
        databotMod = null;
        if (databotStretchActive) {
          databotStretchActive = false;
          sim.endStretch();
        }
        return;
      }
      databotMod = ev.data.values && typeof ev.data.values === 'object' ? ev.data.values : {};
      if (Array.isArray(ev.data.triggers) && ev.data.triggers.includes('synthesize')) {
        const res = sim.triggerCatalyticPulse();
        audio.playCatalyticShimmer();
        burstBioluminescence(new THREE.Vector3(0.4, -0.25, 0.35), 42, 1.25);
        showPhrase(res.message, 4.2);
      }
    }
  }
});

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

// --- Main 60fps Loop ---
let lastTime = performance.now();
let elapsed = 0;
let uiSyncAccum = 0;
const lookAtTarget = new THREE.Vector3(0, 0.04, 0.05);
const targetMoteColor = new THREE.Color();

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
  lastTime = now;
  elapsed += dt;

  // 1. Sample dramatic shifting ambient lighting (use sRGBColorSpace so abyssal darks stay velvety deep!)
  const light = sampleAmbientLighting(sim.state.lightingMood, elapsed);
  bgColor.setRGB(light.bg[0], light.bg[1], light.bg[2], THREE.SRGBColorSpace);
  scene.fog.color.copy(bgColor);
  keyLight.color.setRGB(light.key[0], light.key[1], light.key[2], THREE.SRGBColorSpace);
  rimLight.color.setRGB(light.rim[0], light.rim[1], light.rim[2], THREE.SRGBColorSpace);
  causticLight.color.setRGB(light.rim[0], light.rim[1], light.rim[2], THREE.SRGBColorSpace);

  // Slowly sweep dramatic microscopy rim & caustic lights around the molecule
  keyLight.position.set(Math.cos(elapsed * 0.16) * 4.2, 3.2 + Math.sin(elapsed * 0.22) * 1.1, 3.8);
  rimLight.position.set(Math.sin(elapsed * 0.19) * -4.6, 1.8 + Math.cos(elapsed * 0.14) * 1.4, -3.4);
  causticLight.position.set(Math.cos(elapsed * 0.27) * 2.8, Math.sin(elapsed * 0.21) * 1.9, 2.2);
  const dbGlow = databotMod && typeof databotMod.glow === 'number' ? databotMod.glow : 1.0;
  const voiceGlow = voiceFrame && voiceFrame.active ? 1 + (voiceFrame.breath || 0) * 0.75 : 1.0;
  if (databotMod) {
    if (typeof databotMod.orbit === 'number') {
      targetAzimuth += (databotMod.orbit * 1.15 - targetAzimuth) * Math.min(1, dt * 3.0);
    }
    if (typeof databotMod.strain === 'number' && pointerMode !== 'stretch-dna' && handMode !== 'stretch-dna') {
      const s = Math.max(0, Math.min(1, databotMod.strain));
      if (s > 0.08) {
        if (!databotStretchActive) {
          databotStretchActive = true;
          sim.beginStretch(0.68);
        }
        sim.updateStretch([s * 0.44, s * 0.68, s * 0.48]);
      } else if (databotStretchActive) {
        databotStretchActive = false;
        sim.endStretch();
      }
    }
  } else if (voiceFrame && voiceFrame.active && voiceFrame.breath > 0.14 && pointerMode !== 'stretch-dna' && handMode !== 'stretch-dna') {
    const vb = Math.min(0.85, voiceFrame.breath);
    if (!databotStretchActive) {
      databotStretchActive = true;
      sim.beginStretch(0.68);
    }
    sim.updateStretch([vb * 0.36, vb * 0.54, vb * 0.38]);
  } else if (databotStretchActive && pointerMode !== 'stretch-dna' && handMode !== 'stretch-dna') {
    databotStretchActive = false;
    sim.endStretch();
  }
  causticLight.intensity = (1.95 + Math.sin(elapsed * 0.5) * 0.35 + sim.state.stretchStrain * 0.9) * dbGlow * voiceGlow;
  catalyticLight.intensity = 0.45 + sim.state.catalyticWave * 2.8;

  // 2. Poll lazy-loaded webcam hand tracker (if active)
  if (hands.active) {
    const trackedHands = hands.update(dt, window.innerWidth, window.innerHeight, light.accentHex);
    processWebcamHands(trackedHands);
  }

  // 3. Advance pure biophysical telomere simulation
  const events = sim.step(dt, elapsed);
  if (events.autoSynthesis) {
    audio.playCatalyticShimmer();
    burstBioluminescence(new THREE.Vector3(0.45, -0.2, 0.35), 26, 0.95);
    showPhrase(`Telomerase elongation cycle · +${sim.state.repeatsSynthesized} TTAGGG repeats`, 3.4);
  }

  // 4. Continuous serene audio & spatial docking guidance modulation
  audio.updateContinuous(dt, sim.state, elapsed);

  // 5. Smooth spherical camera orbit + generous portrait aspect padding so full T-loop & complexes frame cleanly
  const portraitPad = computePortraitPad();
  camAzimuth += (targetAzimuth - camAzimuth) * Math.min(1, dt * 6);
  camElevation += (targetElevation - camElevation) * Math.min(1, dt * 6);
  camDistance += (targetDistance + portraitPad - camDistance) * Math.min(1, dt * 6);

  const cosElev = Math.cos(camElevation);
  camera.position.set(
    Math.sin(camAzimuth) * cosElev * camDistance,
    Math.sin(camElevation) * camDistance + 0.08,
    Math.cos(camAzimuth) * cosElev * camDistance
  );
  camera.lookAt(lookAtTarget);

  // 6. Update hyper-realistic 3D telomere & cryo-EM complexes
  rig.update(dt, elapsed, sim.state, camera, light);

  // 7. Update floating nucleoplasm dust motes & sparks
  targetMoteColor.set(light.accentHex);
  moteMat.color.lerp(targetMoteColor, Math.min(1, dt * 2.5));
  for (let i = 0; i < MOTE_COUNT; i++) {
    const i3 = i * 3;
    motePos[i3] += moteVel[i3] * dt;
    motePos[i3 + 1] += moteVel[i3 + 1] * dt;
    motePos[i3 + 2] += moteVel[i3 + 2] * dt;

    // Viscous microscopic fluid drag back to calm Brownian drift
    moteVel[i3] *= 1 - dt * 0.7;
    moteVel[i3 + 1] += (Math.sin(elapsed * 0.4 + i) * 0.035 - moteVel[i3 + 1]) * dt * 0.75;
    moteVel[i3 + 2] *= 1 - dt * 0.7;

    if (Math.abs(motePos[i3]) > 5.0 || Math.abs(motePos[i3 + 1]) > 3.6 || Math.abs(motePos[i3 + 2]) > 4.0) {
      motePos[i3] = (Math.random() - 0.5) * 8.2;
      motePos[i3 + 1] = (Math.random() - 0.5) * 5.2;
      motePos[i3 + 2] = (Math.random() - 0.5) * 4.5 - 0.4;
    }
  }
  moteGeo.attributes.position.needsUpdate = true;

  renderer.render(scene, camera);

  // 8. Throttled HUD telemetry sync (~5Hz)
  uiSyncAccum += dt;
  if (uiSyncAccum >= 0.2) {
    uiSyncAccum = 0;
    const pct = Math.round(sim.state.shelterinIntegrity * 100);
    if (integrityFillEl) integrityFillEl.style.width = `${pct}%`;
    if (integrityLabelEl) {
      integrityLabelEl.textContent =
        pct >= 95 ? `${pct}% · Shielded` : pct >= 55 ? `${pct}% · Partial` : `${pct}% · Exposed`;
    }
    if (repeatsReadoutEl) {
      repeatsReadoutEl.textContent = `+${sim.state.repeatsSynthesized} TTAGGG`;
    }
    if (strainReadoutEl) {
      strainReadoutEl.textContent = `Tension ${Math.round(sim.state.stretchStrain * 100)}%`;
    }

    for (const [id, btn] of Object.entries(dockButtons)) {
      const el = sim.state.elements[id];
      if (btn) btn.classList.toggle('active', el.docked);
      const st = dockStatusEls[id];
      if (st) st.textContent = el.docked ? 'Docked' : el.grabbed ? 'Held' : 'Free';
    }

    // Harmonize glass accent subtly with shifting lighting mood
    document.documentElement.style.setProperty('--accent', light.accentHex);
    document.documentElement.style.setProperty('--accent-border', `${light.accentHex}75`);
    document.documentElement.style.setProperty('--accent-soft', `${light.accentHex}2e`);
  }
}

requestAnimationFrame(animate);
