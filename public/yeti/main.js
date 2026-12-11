import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.172.0/build/three.module.js';
import { createYetiMoodController } from './yetiMood.js';
import { createYetiAudio } from './yetiAudio.js';
import { createYetiRig } from './yetiMesh.js';
import { createYetiHandTracker } from './yetiHands.js';

const canvas = document.getElementById('yeti-canvas');
const handOverlay = document.getElementById('hand-overlay');
const btnHands = document.getElementById('btn-hands');
const btnAudio = document.getElementById('btn-audio');
const controlsPanel = document.getElementById('controls-panel');
const btnStandaloneControls = document.getElementById('btn-standalone-controls');
const btnCoatYeti = document.getElementById('btn-coat-yeti');
const btnCoatBigfoot = document.getElementById('btn-coat-bigfoot');
const btnScritch = document.getElementById('btn-scritch');
const btnBoop = document.getElementById('btn-boop');
const btnShake = document.getElementById('btn-shake');
const moodLabelEl = document.getElementById('mood-label');
const calmFillEl = document.getElementById('calm-fill');
const phrasePill = document.getElementById('phrase-pill');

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
  btnAudio.title = on ? 'Yeti Audio (On)' : 'Yeti Audio (Muted)';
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

// --- Renderer & Atmospheric Mountain/Forest Scene ---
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

const scene = new THREE.Scene();
const yetiBg = new THREE.Color(0x0c1118);
const bigfootBg = new THREE.Color(0x110c09);
scene.background = yetiBg.clone();
scene.fog = new THREE.FogExp2(0x0c1118, 0.085);

const camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.1, 40);

// --- Cinema Three-Point Lighting (shifts smoothly between Alpine Yeti & Pacific Bigfoot) ---
const hemiLight = new THREE.HemisphereLight(0xcbe0f5, 0x1c212b, 0.85);
scene.add(hemiLight);

const keyLight = new THREE.DirectionalLight(0xfff0dc, 2.15);
keyLight.position.set(2.8, 3.6, 4.2);
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight(0x7cc8ff, 1.55);
rimLight.position.set(-3.4, 2.6, -3.2);
scene.add(rimLight);

const eyeFillLight = new THREE.PointLight(0xffdfb8, 0.72, 8);
eyeFillLight.position.set(0.3, 0.7, 2.8);
scene.add(eyeFillLight);

// Low campfire-warm bounce light that rises gently from below as he shifts from wary -> nurturing
const warmBounceLight = new THREE.PointLight(0xffad5c, 0.0, 9.5);
warmBounceLight.position.set(0.15, -1.45, 2.35);
scene.add(warmBounceLight);

// --- 4D Frosty Breath Vapor Pool (synced with chest exhale & nurturing sighs) ---
const vaporCanvas = document.createElement('canvas');
vaporCanvas.width = 96;
vaporCanvas.height = 96;
const vCtx = vaporCanvas.getContext('2d');
const vGrad = vCtx.createRadialGradient(48, 48, 4, 48, 48, 46);
vGrad.addColorStop(0, 'rgba(232, 244, 255, 0.55)');
vGrad.addColorStop(0.42, 'rgba(210, 230, 250, 0.24)');
vGrad.addColorStop(1, 'rgba(200, 224, 248, 0)');
vCtx.fillStyle = vGrad;
vCtx.fillRect(0, 0, 96, 96);
const vaporTex = new THREE.CanvasTexture(vaporCanvas);

const VAPOR_POOL_SIZE = 20;
const vaporPuffs = [];
for (let i = 0; i < VAPOR_POOL_SIZE; i++) {
  const mat = new THREE.SpriteMaterial({
    map: vaporTex,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    color: new THREE.Color(0xdceeff),
  });
  const sprite = new THREE.Sprite(mat);
  sprite.visible = false;
  scene.add(sprite);
  vaporPuffs.push({
    sprite,
    mat,
    age: 0,
    maxAge: 1,
    vx: 0,
    vy: 0,
    vz: 0,
    startScale: 0.14,
    endScale: 0.58,
    peakOpacity: 0.24,
  });
}
let vaporCursor = 0;
let vaporSpawnTimer = 0;
const noseWorldPos = new THREE.Vector3();

function spawnBreathVapor(origin, count = 1, strength = 1.0) {
  for (let i = 0; i < count; i++) {
    const puff = vaporPuffs[vaporCursor % VAPOR_POOL_SIZE];
    vaporCursor += 1;
    const nostrilSide = i % 2 === 0 ? -1 : 1;
    puff.age = 0;
    puff.maxAge = 1.15 + Math.random() * 0.75 + strength * 0.35;
    puff.startScale = 0.13 + Math.random() * 0.05;
    puff.endScale = 0.46 + Math.random() * 0.22 + strength * 0.14;
    puff.peakOpacity = Math.min(0.32, (0.14 + strength * 0.11) * (0.82 + Math.random() * 0.32));
    puff.vx = nostrilSide * (0.06 + Math.random() * 0.09) + (Math.random() - 0.5) * 0.05;
    puff.vy = 0.04 + Math.random() * 0.09;
    puff.vz = 0.22 + Math.random() * 0.14 + strength * 0.14;
    puff.sprite.position.set(
      origin.x + nostrilSide * 0.055 + (Math.random() - 0.5) * 0.03,
      origin.y - 0.055 + (Math.random() - 0.5) * 0.02,
      origin.z + 0.08
    );
    puff.sprite.scale.setScalar(puff.startScale);
    puff.mat.opacity = 0;
    puff.sprite.visible = true;
  }
}

// --- What's Left Unsaid: Quiet Mountain Firefly (arrives unannounced after sustained calm) ---
const ffCanvas = document.createElement('canvas');
ffCanvas.width = 64;
ffCanvas.height = 64;
const fCtx = ffCanvas.getContext('2d');
const fGrad = fCtx.createRadialGradient(32, 32, 1, 32, 32, 30);
fGrad.addColorStop(0, 'rgba(255, 254, 232, 1.0)');
fGrad.addColorStop(0.22, 'rgba(255, 224, 128, 0.85)');
fGrad.addColorStop(0.55, 'rgba(255, 190, 82, 0.24)');
fGrad.addColorStop(1, 'rgba(255, 175, 64, 0)');
fCtx.fillStyle = fGrad;
fCtx.fillRect(0, 0, 64, 64);
const fireflyTex = new THREE.CanvasTexture(ffCanvas);

const fireflyMat = new THREE.SpriteMaterial({
  map: fireflyTex,
  transparent: true,
  opacity: 0,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
});
const fireflySprite = new THREE.Sprite(fireflyMat);
fireflySprite.visible = false;
fireflySprite.scale.setScalar(0.16);
fireflySprite.position.set(2.8, 1.5, -0.6);
scene.add(fireflySprite);

const fireflyLight = new THREE.PointLight(0xffd67a, 0, 3.4);
fireflyLight.position.copy(fireflySprite.position);
scene.add(fireflyLight);

let calmHoldSeconds = 0;
let fireflyPresence = 0; // 0 = away, 1 = hovering gently near his brow
let fireflyStartledTimer = 0;
const fireflyPos = new THREE.Vector3(2.8, 1.5, -0.6);
const fireflyTarget = new THREE.Vector3();

// --- Drifting Alpine Snow / Golden Forest Dust Motes ---
const MOTE_COUNT = 160;
const moteGeo = new THREE.BufferGeometry();
const motePos = new Float32Array(MOTE_COUNT * 3);
const moteVel = new Float32Array(MOTE_COUNT * 3);
for (let i = 0; i < MOTE_COUNT; i++) {
  motePos[i * 3] = (Math.random() - 0.5) * 7.5;
  motePos[i * 3 + 1] = (Math.random() - 0.5) * 5.2;
  motePos[i * 3 + 2] = (Math.random() - 0.5) * 4.5 - 0.3;
  moteVel[i * 3] = (Math.random() - 0.5) * 0.14;
  moteVel[i * 3 + 1] = -0.14 - Math.random() * 0.18;
  moteVel[i * 3 + 2] = (Math.random() - 0.5) * 0.08;
}
moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));

const moteCanvas = document.createElement('canvas');
moteCanvas.width = 64;
moteCanvas.height = 64;
const mCtx = moteCanvas.getContext('2d');
const mGrad = mCtx.createRadialGradient(32, 32, 2, 32, 32, 30);
mGrad.addColorStop(0, 'rgba(255,255,255,0.95)');
mGrad.addColorStop(0.45, 'rgba(220,238,255,0.45)');
mGrad.addColorStop(1, 'rgba(220,238,255,0)');
mCtx.fillStyle = mGrad;
mCtx.fillRect(0, 0, 64, 64);
const moteTex = new THREE.CanvasTexture(moteCanvas);

const moteMat = new THREE.PointsMaterial({
  map: moteTex,
  size: 0.095,
  transparent: true,
  opacity: 0.65,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  color: new THREE.Color(0xdcf0ff),
});
const motePoints = new THREE.Points(moteGeo, moteMat);
scene.add(motePoints);

function burstSnowMotes(origin, strength = 1.0) {
  for (let i = 0; i < 36; i++) {
    const idx = Math.floor(Math.random() * MOTE_COUNT);
    const i3 = idx * 3;
    const ang = Math.random() * Math.PI * 2;
    const spd = (0.45 + Math.random() * 0.95) * strength;
    motePos[i3] = origin.x + (Math.random() - 0.5) * 0.65;
    motePos[i3 + 1] = origin.y + (Math.random() - 0.5) * 0.55;
    motePos[i3 + 2] = origin.z + 0.35 + Math.random() * 0.35;
    moteVel[i3] = Math.cos(ang) * spd;
    moteVel[i3 + 1] = 0.25 + Math.random() * 0.65 * strength;
    moteVel[i3 + 2] = 0.35 + Math.random() * 0.5 * strength;
  }
}

// --- Yeti Rig, Mood Controller, and Audio Engine ---
const yeti = createYetiRig();
scene.add(yeti.root);

const mood = createYetiMoodController();
const audio = createYetiAudio();
const hands = createYetiHandTracker(handOverlay);

if (btnHands) {
  btnHands.addEventListener('click', async () => {
    if (hands.active) {
      hands.stop();
      syncHandsButton(false, false);
      showPhrase('Hand tracking off', 1.8);
      return;
    }
    syncHandsButton(false, true);
    showPhrase('Starting webcam hand tracking…', 2.4);
    try {
      await hands.start();
      syncHandsButton(true, false);
      showPhrase('Wave or stroke in the air to pet him!', 3.2);
    } catch {
      syncHandsButton(false, false);
      showPhrase('Camera permission denied or unavailable', 2.8);
    }
  });
}

let targetCoatMix = 0; // 0 = Alpine Yeti, 1 = Pacific Bigfoot
let currentCoatMix = 0;

let phraseTimer = 0;
function showPhrase(text, duration = 3.0) {
  if (!phrasePill) return;
  phrasePill.textContent = text;
  phrasePill.classList.add('visible');
  phraseTimer = duration;
}

function setCoat(which) {
  targetCoatMix = which === 'bigfoot' ? 1 : 0;
  if (btnCoatYeti) btnCoatYeti.classList.toggle('active', targetCoatMix < 0.5);
  if (btnCoatBigfoot) btnCoatBigfoot.classList.toggle('active', targetCoatMix >= 0.5);
  showPhrase(targetCoatMix < 0.5 ? 'Alpine Yeti coat' : 'Pacific Bigfoot coat', 2.0);
}

if (btnCoatYeti) btnCoatYeti.addEventListener('click', () => setCoat('yeti'));
if (btnCoatBigfoot) btnCoatBigfoot.addEventListener('click', () => setCoat('bigfoot'));

if (btnAudio) {
  btnAudio.addEventListener('click', async () => {
    const on = await audio.toggle();
    syncAudioButton(on);
    if (on) {
      audio.playAttentionCoo();
    }
  });
}

let autoScritchTimer = 0;
if (btnScritch) {
  btnScritch.addEventListener('click', () => {
    autoScritchTimer = 2.6;
    showPhrase('Blissful chin scritches…', 2.8);
    audio.playNurturingSigh();
  });
}
if (btnBoop) {
  btnBoop.addEventListener('click', () => {
    mood.triggerNoseBoop();
    audio.playNoseBoopHuff();
    burstSnowMotes(new THREE.Vector3(0, 0.14, 1.05), 1.25);
    showPhrase('*Huff!* Playful nose boop!', 2.4);
  });
}
if (btnShake) {
  btnShake.addEventListener('click', () => {
    mood.triggerShakeOff();
    audio.playNoseBoopHuff();
    burstSnowMotes(new THREE.Vector3(0, 0.25, 0.5), 1.45);
    showPhrase('Shaking off the frost…', 2.2);
  });
}

// --- Camera Orbit, Two-Finger Pinch Zoom, and Direct Fur Petting ---
let camAzimuth = 0;
let camElevation = 0.06;
let camDistance = 4.95;
let targetAzimuth = camAzimuth;
let targetElevation = camElevation;
let targetDistance = camDistance;

const activePointers = new Map();
let interactionMode = 'none'; // 'pet' | 'orbit' | 'none'
let wasPinching = false;
let pinchStartDist = 0;
let pinchStartCamDist = camDistance;
let pointerDownPos = { x: 0, y: 0 };
let lastPointerPos = { x: 0, y: 0 };
let pointerMoved = false;
let lastHitZone = 'crown';

const pointerNDC = new THREE.Vector2(0, 0);
const raycaster = new THREE.Raycaster();
const gazeTarget = new THREE.Vector2(0, 0);
const currentGaze = new THREE.Vector2(0, 0);

function updateNDC(e) {
  const rect = canvas.getBoundingClientRect();
  pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  gazeTarget.set(pointerNDC.x, pointerNDC.y);
}

function classifyZone(hit) {
  if (hit.object.userData.zone === 'nose') return 'nose';
  if (hit.object.userData.zone === 'shoulder') return 'shoulder';
  const y = hit.point.y;
  if (y < -0.18) return 'chin';
  if (y > 0.55) return 'crown';
  if (Math.abs(hit.point.x) > 0.45) return 'cheek';
  return 'brow';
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
    const hits = raycaster.intersectObjects(yeti.clickableMeshes, false);
    if (hits.length > 0) {
      interactionMode = 'pet';
      lastHitZone = classifyZone(hits[0]);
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
      targetDistance = Math.max(2.6, Math.min(6.4, pinchStartCamDist * (pinchStartDist / curDist)));
    }
    return;
  }

  const dx = e.clientX - lastPointerPos.x;
  const dy = e.clientY - lastPointerPos.y;
  if (activePointers.size === 1 && Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y) > 7) {
    pointerMoved = true;
  }

  if (interactionMode === 'orbit' && activePointers.size === 1) {
    targetAzimuth = Math.max(-0.95, Math.min(0.95, targetAzimuth - dx * 0.0065));
    targetElevation = Math.max(-0.22, Math.min(0.45, targetElevation + dy * 0.005));
  } else if (interactionMode === 'pet' && activePointers.size === 1) {
    raycaster.setFromCamera(pointerNDC, camera);
    const hits = raycaster.intersectObjects(yeti.clickableMeshes, false);
    if (hits.length > 0) {
      const hit = hits[0];
      const zone = classifyZone(hit);
      lastHitZone = zone;
      const spd = Math.hypot(dx, dy) / 14;
      yeti.paintPetStroke(hit.point, dx * 0.06, -dy * 0.06, 6.5);
      mood.registerPet(spd, zone === 'nose' ? 'brow' : zone, 0.016);
    }
  } else if (activePointers.size === 0 && e.pointerType === 'mouse') {
    // Gentle hover-petting on desktop too so gliding over his fur combs it softly!
    raycaster.setFromCamera(pointerNDC, camera);
    const hits = raycaster.intersectObjects(yeti.clickableMeshes, false);
    if (hits.length > 0) {
      canvas.style.cursor = hits[0].object.userData.zone === 'nose' ? 'pointer' : 'grab';
      const spd = Math.hypot(dx, dy) / 22;
      if (spd > 0.05) {
        yeti.paintPetStroke(hits[0].point, dx * 0.04, -dy * 0.04, 5.2);
        mood.registerPet(spd * 0.75, classifyZone(hits[0]), 0.012);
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
      const hits = raycaster.intersectObjects(yeti.clickableMeshes, false);
      if (hits.length > 0) {
        const zone = classifyZone(hits[0]);
        if (zone === 'nose') {
          mood.triggerNoseBoop();
          audio.playNoseBoopHuff();
          burstSnowMotes(hits[0].point, 1.3);
          showPhrase('*Huff!* Playful nose boop!', 2.4);
        } else if (zone === 'chin') {
          autoScritchTimer = 1.6;
          audio.playNurturingSigh();
          showPhrase('Warm chin scritches…', 2.2);
        } else {
          // Gentle head pat!
          yeti.paintPetStroke(hits[0].point, 0, -0.5, 7.0);
          mood.registerPet(0.5, zone, 0.25);
          showPhrase(mood.state.phase === 'nurturing' ? 'He leans warmly into your hand…' : 'Soft pat… he relaxes.', 2.2);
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
    targetDistance = Math.max(2.6, Math.min(6.4, targetDistance + e.deltaY * 0.003));
  },
  { passive: false }
);

let databotMod = null;
let voiceFrame = null;

window.addEventListener('message', (ev) => {
  if (ev.origin !== window.location.origin) return;
  if (ev.data && typeof ev.data === 'object') {
    if (ev.data.type === 'lc:toggle-controls') {
      setControlsOpen(!controlsOpen);
    } else if (ev.data.type === 'lc:stop-sensors') {
      voiceFrame = null;
      if (hands.active) {
        hands.stop();
        syncHandsButton(false, false);
      }
      if (audio.enabled) {
        void audio.toggle().then((on) => syncAudioButton(on));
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
        mood.triggerNoseBoop();
      }
    } else if (ev.data.type === 'lc:databot-mod') {
      if (!ev.data.active) {
        databotMod = null;
        return;
      }
      databotMod = ev.data.values && typeof ev.data.values === 'object' ? ev.data.values : {};
      if (Array.isArray(ev.data.triggers) && ev.data.triggers.includes('boop')) {
        mood.triggerNoseBoop();
        audio.playNoseBoopHuff();
        burstSnowMotes(new THREE.Vector3(0, 0.12, 0.92), 1.35);
        showPhrase('*Huff!* Playful boop · Databot', 2.4);
      }
    }
  }
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// --- Natural Blink & Cinema Animation State ---
let prevTime = performance.now();
let clockTime = 0;
let nextBlinkIn = 3.2;
let blinkProgress = 0; // > 0 when actively blinking
let smoothHeadPitch = 0;
let smoothHeadYaw = 0;
let smoothHeadTilt = 0;
let smoothLeanZ = 0;
let smoothBrow = -0.35;
let smoothEyeOpen = 0.9;
let smoothPupil = 0.45;
let smoothSmile = 0.1;
let smoothMouthOpen = 0;
let lastMoodText = '';

const yetiRimCol = new THREE.Color(0x7cc8ff);
const bigfootRimCol = new THREE.Color(0xffbd6b);
const yetiMoteCol = new THREE.Color(0xdcf0ff);
const bigfootMoteCol = new THREE.Color(0xffdfa8);
const waryKeyCol = new THREE.Color(0xe6f0ff);
const warmKeyCol = new THREE.Color(0xffe7c7);
const yetiVaporCol = new THREE.Color(0xdceeff);
const bigfootVaporCol = new THREE.Color(0xf2e4d4);
const tmpKeyLightDir = new THREE.Vector3();
let smoothMoodWarmth = 0;
const handRayNDC = new THREE.Vector2();

const PHASE_LABELS = {
  wary: 'Guarded · pet slowly',
  curious: 'Warming up',
  seeking: 'Wants attention',
  nurturing: 'Calm & nurturing',
  booped: 'Playful!',
  howling: 'Growl & Howl!',
};

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
  prevTime = now;
  clockTime += dt;

  if (phraseTimer > 0) {
    phraseTimer -= dt;
    if (phraseTimer <= 0 && phrasePill) phrasePill.classList.remove('visible');
  }

  // Webcam hand tracking -> mid-air petting, gaze tracking & nose boops!
  if (hands.active) {
    const trackedHands = hands.update(dt, window.innerWidth, window.innerHeight);
    if (trackedHands.length > 0) {
      // Guide Yeti's expressive cinema eyes toward the first visible hand
      gazeTarget.set(trackedHands[0].ndcX, trackedHands[0].ndcY);
      for (const h of trackedHands) {
        handRayNDC.set(h.ndcX, h.ndcY);
        raycaster.setFromCamera(handRayNDC, camera);
        const hits = raycaster.intersectObjects(yeti.clickableMeshes, false);
        if (hits.length > 0) {
          const hit = hits[0];
          const zone = classifyZone(hit);
          if (h.pinchJustStarted && zone === 'nose') {
            mood.triggerNoseBoop();
            audio.playNoseBoopHuff();
            burstSnowMotes(hit.point, 1.3);
            showPhrase('*Huff!* Air nose boop!', 2.4);
          } else {
            const speed = Math.hypot(h.vx, h.vy) / 380;
            if (speed > 0.04 || h.isPinched) {
              yeti.paintPetStroke(hit.point, h.vx * 0.0022, -h.vy * 0.0022, 7.2);
              mood.registerPet(Math.max(0.45, speed), zone === 'nose' ? 'brow' : zone, dt);
            }
          }
        }
      }
    }
  }

  // Optional auto chin-scritch action from Controls panel
  if (autoScritchTimer > 0) {
    autoScritchTimer = Math.max(0, autoScritchTimer - dt);
    const sx = Math.sin(clockTime * 9.0) * 0.28;
    yeti.paintPetStroke(new THREE.Vector3(sx, -0.38, 0.85), Math.cos(clockTime * 9.0) * 0.7, 0.25, 6.5);
    mood.registerPet(0.6, 'chin', dt);
  }

  // Advance emotional state machine & handle spontaneous events
  if (databotMod) {
    if (typeof databotMod.gazeX === 'number' || typeof databotMod.gazeY === 'number') {
      const gx = typeof databotMod.gazeX === 'number' ? databotMod.gazeX : gazeTarget.x;
      const gy = typeof databotMod.gazeY === 'number' ? databotMod.gazeY : gazeTarget.y;
      gazeTarget.set(Math.max(-1, Math.min(1, gx)), Math.max(-1, Math.min(1, gy)));
    }
    if (typeof databotMod.calm === 'number' && databotMod.calm > 0.25) {
      mood.registerPet(0.35 + databotMod.calm * 0.55, 'chin', dt);
    }
  }
  if (voiceFrame && voiceFrame.active && (voiceFrame.level > 0.14 || voiceFrame.breath > 0.18)) {
    const soothe = Math.max(voiceFrame.breath || 0, voiceFrame.level || 0);
    mood.registerPet(0.28 + soothe * 0.45, 'chin', dt);
  }

  const events = mood.update(dt);
  yeti.noseGroup.getWorldPosition(noseWorldPos);
  for (const ev of events) {
    if (ev === 'seek-ummm') {
      audio.playAttentionUmmm();
      showPhrase('"Ummmm…?" He looks right at you for pets.', 3.8);
    } else if (ev === 'growl-howl') {
      audio.playGrowlHowl();
      burstSnowMotes(new THREE.Vector3(0, 0.22, 0.85), 1.85);
      spawnBreathVapor(noseWorldPos, 5, 1.35);
      fireflyStartledTimer = Math.max(fireflyStartledTimer, 8.0);
      showPhrase('*GRRR-AWOOOOO!* He misses your attention!', 3.6);
    } else if (ev === 'nurturing-sigh') {
      audio.playNurturingSigh();
      spawnBreathVapor(noseWorldPos, 4, 1.15);
      if (mood.state.pettingIntensity > 0.1) {
        showPhrase('Deep, warm chest purr…', 2.8);
      }
    }
  }

  // Smooth coat transition (Alpine Yeti <-> Pacific Bigfoot) + Mood-Driven Cinema Lighting
  currentCoatMix += (targetCoatMix - currentCoatMix) * Math.min(1, dt * 5.0);
  yeti.setCoatMix(currentCoatMix);
  scene.background.lerpColors(yetiBg, bigfootBg, currentCoatMix);
  scene.fog.color.copy(scene.background);
  rimLight.color.lerpColors(yetiRimCol, bigfootRimCol, currentCoatMix);
  moteMat.color.lerpColors(yetiMoteCol, bigfootMoteCol, currentCoatMix);

  const targetMoodWarmth = Math.max(0, Math.min(1, (mood.state.calm - 0.34) / 0.56));
  smoothMoodWarmth += (targetMoodWarmth - smoothMoodWarmth) * Math.min(1, dt * 1.8);
  // Wary: sharper dramatic side moonlight key -> Nurturing: softer warm key + rising campfire bounce below
  keyLight.position.set(
    3.55 - smoothMoodWarmth * 1.35,
    3.85 - smoothMoodWarmth * 0.55,
    3.15 + smoothMoodWarmth * 1.45
  );
  keyLight.color.lerpColors(waryKeyCol, warmKeyCol, smoothMoodWarmth * 0.85 + currentCoatMix * 0.15);
  keyLight.intensity = 2.05 + smoothMoodWarmth * 0.28;
  rimLight.intensity = 1.68 - smoothMoodWarmth * 0.26;
  warmBounceLight.intensity = smoothMoodWarmth * (1.28 + 0.14 * Math.sin(clockTime * 1.9));
  eyeFillLight.intensity = 0.68 + smoothMoodWarmth * 0.22;
  if (yeti.furUniforms && yeti.furUniforms.uLightDir) {
    tmpKeyLightDir.copy(keyLight.position).normalize();
    yeti.furUniforms.uLightDir.value.copy(tmpKeyLightDir);
  }

  // Camera orbit smoothing
  camAzimuth += (targetAzimuth - camAzimuth) * Math.min(1, dt * 7);
  camElevation += (targetElevation - camElevation) * Math.min(1, dt * 7);
  camDistance += (targetDistance - camDistance) * Math.min(1, dt * 7);

  camera.position.set(
    Math.sin(camAzimuth) * Math.cos(camElevation) * camDistance,
    0.08 + Math.sin(camElevation) * camDistance,
    Math.cos(camAzimuth) * Math.cos(camElevation) * camDistance
  );
  camera.lookAt(0, 0.02, 0);

  // Natural blinking (slower & softer when calm/nurturing!)
  nextBlinkIn -= dt;
  if (nextBlinkIn <= 0 && blinkProgress <= 0) {
    blinkProgress = 0.001;
    nextBlinkIn = 2.8 + Math.random() * 3.4 + mood.state.calm * 1.2;
  }
  let blinkVal = 0;
  if (blinkProgress > 0) {
    blinkProgress += dt / 0.22;
    if (blinkProgress >= 1) {
      blinkProgress = 0;
    } else {
      blinkVal = Math.sin(blinkProgress * Math.PI);
    }
  }

  // Cinema expression smoothing + subtle micro-saccades
  // After 15s of no touching, stare straight at the user (0, 0) looking for attention!
  const expr = mood.getExpressionTargets();
  const saccadeX = Math.sin(clockTime * 0.7) * 0.03 + Math.sin(clockTime * 3.1) * 0.015;
  const saccadeY = Math.cos(clockTime * 0.55) * 0.025;
  const databotSteeringGaze =
    databotMod &&
    (typeof databotMod.gazeX === 'number' || typeof databotMod.gazeY === 'number') &&
    Math.hypot(databotMod.gazeX || 0, databotMod.gazeY || 0) > 0.12;
  const targetLookX = expr.stareAtUser && !databotSteeringGaze ? 0 : gazeTarget.x;
  const targetLookY = expr.stareAtUser && !databotSteeringGaze ? 0.04 : gazeTarget.y;
  currentGaze.x += (targetLookX + saccadeX - currentGaze.x) * Math.min(1, dt * 6.5);
  currentGaze.y += (targetLookY + saccadeY - currentGaze.y) * Math.min(1, dt * 6.5);

  const desiredYaw = currentGaze.x * 0.24;
  const desiredPitch =
    -currentGaze.y * 0.16 -
    expr.boopFactor * 0.12 +
    mood.state.scritchBliss * 0.14 -
    expr.howlFactor * 0.36; // throws head back to howl!
  // Sympathetic curious head tilt follows Databot roll (-Z tilts head clockwise to the right)
  const databotRollTilt =
    databotMod && typeof databotMod.gazeX === 'number' ? -databotMod.gazeX * 0.15 : 0;
  const desiredTilt = expr.headTiltTarget + databotRollTilt + Math.sin(clockTime * 0.65) * 0.025;

  smoothHeadYaw += (desiredYaw - smoothHeadYaw) * Math.min(1, dt * 3.5);
  smoothHeadPitch += (desiredPitch - smoothHeadPitch) * Math.min(1, dt * 3.8);
  smoothHeadTilt += (desiredTilt - smoothHeadTilt) * Math.min(1, dt * 2.8);
  smoothLeanZ += (expr.leanForward - smoothLeanZ) * Math.min(1, dt * 2.6);
  smoothBrow += (expr.browInnerLift - smoothBrow) * Math.min(1, dt * 4.5);
  smoothEyeOpen += (expr.eyeOpenness - smoothEyeOpen) * Math.min(1, dt * 4.5);
  smoothPupil += (expr.pupilDilation - smoothPupil) * Math.min(1, dt * 3.0);
  smoothSmile += (expr.mouthSmile - smoothSmile) * Math.min(1, dt * 3.5);
  smoothMouthOpen += (expr.mouthOpen - smoothMouthOpen) * Math.min(1, dt * 7.5);

  const shakeAmp = mood.state.shakeTimer > 0 ? Math.min(1, mood.state.shakeTimer / 0.5) : 0;
  const shakeWave = shakeAmp * Math.sin(clockTime * 34.0);

  // Breathing slows and deepens as he calms down
  const breathRate = 1.65 - mood.state.calm * 0.45;
  const breathPhase = clockTime * breathRate;

  yeti.furUniforms.uTime.value = clockTime;
  yeti.furUniforms.uShake.value = shakeAmp;
  yeti.furUniforms.uCalm.value = mood.state.calm;
  yeti.stepCombRelaxation(dt, shakeAmp > 0.15);

  yeti.updateExpression({
    gazeX: currentGaze.x,
    gazeY: currentGaze.y,
    crossEye: expr.crossEye,
    blink: blinkVal,
    eyeOpenness: smoothEyeOpen,
    pupilDilation: smoothPupil,
    browInnerLift: smoothBrow,
    mouthSmile: smoothSmile,
    mouthOpen: smoothMouthOpen,
    breathPhase,
    headPitch: smoothHeadPitch,
    headYaw: smoothHeadYaw,
    headTilt: smoothHeadTilt,
    leanZ: smoothLeanZ,
    shakeWave,
  });

  // Update continuous nurturing chest purr audio
  audio.updateContinuous(mood.state.calm, mood.state.pettingIntensity, mood.state.scritchBliss, breathPhase);

  // 4D Frosty Breath Vapor: sync softly with chest exhale phase (-cos(breathPhase) > 0)
  yeti.noseGroup.getWorldPosition(noseWorldPos);
  const exhaleRate = -Math.cos(breathPhase);
  vaporSpawnTimer -= dt;
  if (exhaleRate > 0.42 && vaporSpawnTimer <= 0) {
    const breathStrength = 0.45 + exhaleRate * 0.45 + mood.state.calm * 0.28;
    spawnBreathVapor(noseWorldPos, 1, breathStrength);
    vaporSpawnTimer = 0.24;
  }
  for (const puff of vaporPuffs) {
    if (!puff.sprite.visible) continue;
    puff.age += dt;
    if (puff.age >= puff.maxAge) {
      puff.sprite.visible = false;
      continue;
    }
    const u = puff.age / puff.maxAge;
    const fade = Math.sin(Math.pow(u, 0.72) * Math.PI);
    puff.sprite.position.x += puff.vx * dt;
    puff.sprite.position.y += puff.vy * dt;
    puff.sprite.position.z += puff.vz * dt;
    puff.vx *= Math.exp(-dt * 1.4);
    puff.vz *= Math.exp(-dt * 1.6);
    puff.vy += dt * 0.035;
    const sc = puff.startScale + (puff.endScale - puff.startScale) * Math.pow(u, 0.78);
    puff.sprite.scale.setScalar(sc);
    puff.mat.color.lerpColors(yetiVaporCol, bigfootVaporCol, currentCoatMix * 0.7);
    puff.mat.opacity = puff.peakOpacity * fade * (1 - currentCoatMix * 0.25);
  }

  // What's Left Unsaid: single quiet warm-gold mountain firefly visits after sustained calm
  if (mood.state.boopTimer > 0.1 || mood.state.shakeTimer > 0.2 || mood.state.howlTimer > 0.1) {
    fireflyStartledTimer = Math.max(fireflyStartledTimer, 7.5);
  }
  if (fireflyStartledTimer > 0) {
    fireflyStartledTimer = Math.max(0, fireflyStartledTimer - dt);
  }
  if (mood.state.calm >= 0.72 && fireflyStartledTimer <= 0) {
    calmHoldSeconds = Math.min(20, calmHoldSeconds + dt);
  } else {
    calmHoldSeconds = Math.max(0, calmHoldSeconds - dt * 1.4);
  }
  const wantFirefly = calmHoldSeconds >= 5.5 && fireflyStartledTimer <= 0 ? 1 : 0;
  fireflyPresence += (wantFirefly - fireflyPresence) * Math.min(1, dt * (wantFirefly ? 0.55 : 1.9));

  if (fireflyPresence > 0.01) {
    fireflySprite.visible = true;
    const hoverX = 0.66 + Math.sin(clockTime * 0.62) * 0.24 + Math.cos(clockTime * 1.37) * 0.08;
    const hoverY = 0.54 + Math.sin(clockTime * 0.94 + 0.8) * 0.16;
    const hoverZ = 1.18 + Math.cos(clockTime * 0.52) * 0.22;
    const awayX = 2.9;
    const awayY = 1.65;
    const awayZ = -0.6;
    const p = fireflyPresence * fireflyPresence * (3 - 2 * fireflyPresence);
    fireflyTarget.set(
      awayX + (hoverX - awayX) * p,
      awayY + (hoverY - awayY) * p,
      awayZ + (hoverZ - awayZ) * p
    );
    fireflyPos.lerp(fireflyTarget, Math.min(1, dt * 2.8));
    fireflySprite.position.copy(fireflyPos);
    fireflyLight.position.copy(fireflyPos);

    const pulse = 0.58 + 0.42 * Math.pow(0.5 + 0.5 * Math.sin(clockTime * 2.4), 1.6);
    fireflyMat.opacity = fireflyPresence * pulse * 0.94;
    fireflySprite.scale.setScalar(0.11 + pulse * 0.08);
    fireflyLight.intensity = fireflyPresence * pulse * 0.52;
  } else {
    fireflySprite.visible = false;
    fireflyLight.intensity = 0;
  }

  // Update drifting alpine snow / forest motes
  for (let i = 0; i < MOTE_COUNT; i++) {
    const i3 = i * 3;
    motePos[i3] += moteVel[i3] * dt + Math.sin(clockTime * 0.8 + i) * 0.002;
    motePos[i3 + 1] += moteVel[i3 + 1] * dt;
    motePos[i3 + 2] += moteVel[i3 + 2] * dt;
    // Gently damp burst velocities back toward calm drift
    moteVel[i3] *= 1 - dt * 0.6;
    moteVel[i3 + 1] += (-0.18 - moteVel[i3 + 1]) * dt * 0.8;
    moteVel[i3 + 2] *= 1 - dt * 0.6;
    if (motePos[i3 + 1] < -2.6) {
      motePos[i3] = (Math.random() - 0.5) * 7.5;
      motePos[i3 + 1] = 2.6;
      motePos[i3 + 2] = (Math.random() - 0.5) * 4.5 - 0.3;
    }
  }
  moteGeo.attributes.position.needsUpdate = true;

  // Sync Controls panel mood meter lazily
  const nextLabel = PHASE_LABELS[mood.state.phase] || 'Calm';
  if (moodLabelEl && nextLabel !== lastMoodText) {
    lastMoodText = nextLabel;
    moodLabelEl.textContent = nextLabel;
  }
  if (calmFillEl) {
    calmFillEl.style.width = `${Math.round(mood.state.calm * 100)}%`;
  }

  renderer.render(scene, camera);
}

requestAnimationFrame(animate);

window.__yetiScene = {
  mood,
  setCoat,
  triggerBoop: () => btnBoop?.click(),
  triggerScritch: () => btnScritch?.click(),
  triggerShake: () => btnShake?.click(),
  getState: () => ({
    phase: mood.state.phase,
    calm: Number(mood.state.calm.toFixed(2)),
    affection: Number(mood.state.affection.toFixed(2)),
    coat: targetCoatMix < 0.5 ? 'yeti' : 'bigfoot',
    fireflyPresence: Number(fireflyPresence.toFixed(2)),
  }),
};
