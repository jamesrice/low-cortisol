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

// --- Aurora Borealis Volumetric Curtain Sky Backdrop (triggered by Databot Magnetometer) ---
const auroraUniforms = {
  uTime: { value: 0 },
  uIntensity: { value: 0 },
};
const auroraGeo = new THREE.PlaneGeometry(16, 8.2, 56, 20);
const auroraMat = new THREE.ShaderMaterial({
  uniforms: auroraUniforms,
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  side: THREE.DoubleSide,
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    uniform float uTime;
    void main() {
      vUv = uv;
      vec3 p = position;
      // Gentle curved polar sky ribbon arc behind Cryptid
      float arc = (uv.x - 0.5) * 3.14159;
      p.z += cos(arc) * 1.1 - 1.1 + sin(uv.x * 7.5 + uTime * 0.45) * 0.28;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    precision highp float;
    varying vec2 vUv;
    uniform float uTime;
    uniform float uIntensity;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
    }
    float noise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
        mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
        u.y
      );
    }

    void main() {
      if (uIntensity <= 0.005) discard;
      vec2 uv = vUv;
      // Undulating vertical polar light curtains arching brightly across the upper & side sky
      float n1 = noise(vec2(uv.x * 4.2, uTime * 0.24));
      float n2 = noise(vec2(uv.x * 8.5 + 3.1, -uTime * 0.30));
      float wave1 = sin(uv.x * 9.5 + uTime * 0.65 + n1 * 3.6);
      float wave2 = sin(uv.x * 17.0 - uTime * 0.85 + n2 * 2.8);
      float rays = pow(max(0.0, 0.55 + 0.32 * wave1 + 0.20 * wave2), 1.65);

      float edgeY = 0.34 + 0.14 * sin(uv.x * 4.6 + uTime * 0.38) + 0.08 * n1;
      float lowerCut = smoothstep(edgeY - 0.08, edgeY + 0.08, uv.y);
      float upperFade = 1.0 - smoothstep(edgeY + 0.22, 0.99, uv.y);
      float horizFade = smoothstep(0.0, 0.08, uv.x) * (1.0 - smoothstep(0.92, 1.0, uv.x));

      float curtain = rays * lowerCut * upperFade * horizFade;
      // Polar oxygen-emerald -> arctic cyan -> high-altitude solar violet-magenta
      vec3 colGreen  = vec3(0.10, 1.15, 0.62);
      vec3 colTeal   = vec3(0.12, 0.95, 1.05);
      vec3 colViolet = vec3(0.78, 0.26, 1.10);
      float altMix = smoothstep(edgeY + 0.02, edgeY + 0.44, uv.y);
      vec3 col = mix(colGreen, colTeal, smoothstep(0.06, 0.45, altMix));
      col = mix(col, colViolet, smoothstep(0.38, 0.88, altMix));

      // AdditiveBlending already multiplies RGB by alpha; do not pre-multiply twice!
      float alpha = clamp(curtain * uIntensity * 0.95, 0.0, 0.95);
      gl_FragColor = vec4(col * 1.15, alpha);
    }
  `,
});
const auroraMesh = new THREE.Mesh(auroraGeo, auroraMat);
auroraMesh.position.set(0, 0.95, -5.8);
auroraMesh.visible = false;
scene.add(auroraMesh);

const auroraLight = new THREE.PointLight(0x36ffb8, 0, 18);
auroraLight.position.set(0, 3.4, -1.6);
scene.add(auroraLight);

// Vivid neon-green UVa blacklight bounce
const uvPointLight = new THREE.PointLight(0x4dff24, 0, 10);
uvPointLight.position.set(0, 0.8, 2.5);
scene.add(uvPointLight);

// --- Drifting Alpine Snow / Golden Forest Dust Motes (expands to 420-flake blizzard with Humidity!) ---
const MOTE_COUNT = 420;
const BASE_MOTE_COUNT = 155;
const moteGeo = new THREE.BufferGeometry();
const motePos = new Float32Array(MOTE_COUNT * 3);
const moteVel = new Float32Array(MOTE_COUNT * 3);
for (let i = 0; i < MOTE_COUNT; i++) {
  motePos[i * 3] = (Math.random() - 0.5) * 7.8;
  motePos[i * 3 + 1] = (Math.random() - 0.5) * 5.6;
  motePos[i * 3 + 2] = (Math.random() - 0.5) * 4.8 - 0.3;
  moteVel[i * 3] = (Math.random() - 0.5) * 0.14;
  moteVel[i * 3 + 1] = -0.14 - Math.random() * 0.18;
  moteVel[i * 3 + 2] = (Math.random() - 0.5) * 0.08;
}
moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
moteGeo.setDrawRange(0, BASE_MOTE_COUNT);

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
let databotSpinMomentum = 0;
let databotRgbColor = null;
let databotRgbStrength = 0;
let voiceFrame = null;

// --- Multi-Sensor Action Timers & Smoothed States ---
let hopTimer = 0;
let duckTimer = 0;
let pirouetteSpinning = false;
let pirouetteAngle = 0;
let pirouetteTargetAngle = 0;
let pirouetteVelocity = 0;
let pirouetteDir = 1;
let smoothEnvLight = 0.45;
let databotPetPhase = 0;
let databotPetSparkleCooldown = 0;
const databotPetPos = new THREE.Vector3();
let smoothSnowfall = 0.2;
let smoothSweat = 0;
let smoothAurora = 0;
let smoothUvGlow = 0;
let smoothRgbMix = 0;
const smoothRgbColor = new THREE.Color(1, 1, 1);
const targetRgbColor = new THREE.Color(1, 1, 1);

function triggerCryptidRecoil(sourceLabel = 'CO₂ / Sound') {
  mood.triggerRecoil();
  audio.playRecoilGasp();
  fireflyStartledTimer = Math.max(fireflyStartledTimer, 6.0);
  showPhrase(`*Gasp!* Wide-eyed recoil · ${sourceLabel}`, 2.4);
}

function triggerCryptidHop() {
  hopTimer = 0.96;
  duckTimer = 0;
  audio.playHopBoing();
  burstSnowMotes(new THREE.Vector3(0, -0.5, 0.35), 1.35);
  showPhrase('*Boing!* Pressure drop hop!', 2.2);
}

function triggerCryptidDuck() {
  duckTimer = 1.4;
  hopTimer = 0;
  audio.playDuckCrouch();
  showPhrase('*Duck!* Pressure rise crouch', 2.2);
}

function triggerCryptidPirouette(dir = 1) {
  pirouetteDir = dir < 0 ? -1 : 1;
  if (!pirouetteSpinning) {
    pirouetteSpinning = true;
    pirouetteAngle = 0;
    pirouetteTargetAngle = pirouetteDir * Math.PI * 2;
    pirouetteVelocity = pirouetteDir * 1.4;
    audio.playPirouetteChime();
    burstSnowMotes(new THREE.Vector3(0, 0.1, 0.3), 1.55);
    showPhrase(pirouetteDir < 0 ? '360° Gyro Pirouette ↻' : '360° Gyro Pirouette ↺', 2.4);
  } else {
    // Already spinning: seamlessly extend by another full 360° revolution (bounded so stopping lands cleanly)
    const remaining = (pirouetteTargetAngle - pirouetteAngle) * pirouetteDir;
    if (remaining < Math.PI * 2.5) {
      pirouetteTargetAngle += pirouetteDir * Math.PI * 2;
      burstSnowMotes(new THREE.Vector3(0, 0.1, 0.3), 1.0);
    }
  }
}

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
    } else if (ev.data.type === 'lc:set-coat') {
      const coat = ev.data.coat === 'bigfoot' ? 'bigfoot' : 'yeti';
      setCoat(coat);
    } else if (ev.data.type === 'lc:voice-frame') {
      voiceFrame = ev.data.active ? ev.data : null;
      if (ev.data.active && ev.data.puff) {
        triggerCryptidRecoil('Voice');
      }
    } else if (ev.data.type === 'lc:databot-mod') {
      if (!ev.data.active) {
        databotMod = null;
        databotSpinMomentum = 0;
        databotRgbColor = null;
        databotRgbStrength = 0;
        return;
      }
      databotMod = ev.data.values && typeof ev.data.values === 'object' ? ev.data.values : {};
      databotSpinMomentum =
        typeof ev.data.spinMomentum === 'number' && Number.isFinite(ev.data.spinMomentum)
          ? ev.data.spinMomentum
          : 0;
      if (Array.isArray(ev.data.rgbColor) && ev.data.rgbColor.length === 3) {
        databotRgbColor = ev.data.rgbColor;
        databotRgbStrength = typeof ev.data.rgbStrength === 'number' ? ev.data.rgbStrength : 0.7;
      } else {
        databotRgbColor = null;
        databotRgbStrength = 0;
      }
      if (Array.isArray(ev.data.triggers)) {
        for (const trig of ev.data.triggers) {
          if (trig === 'boop') {
            mood.triggerNoseBoop();
            audio.playNoseBoopHuff();
            burstSnowMotes(new THREE.Vector3(0, 0.12, 0.92), 1.35);
            showPhrase('*Huff!* Playful boop · Databot', 2.4);
          } else if (trig === 'recoil') {
            triggerCryptidRecoil('Databot');
          } else if (trig === 'hop') {
            triggerCryptidHop();
          } else if (trig === 'duck') {
            triggerCryptidDuck();
          } else if (trig === 'pirouette') {
            triggerCryptidPirouette(ev.data.spinDir === -1 ? -1 : 1);
          }
        }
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
const yetiNightBg = new THREE.Color(0x04070d);
const yetiDayBg = new THREE.Color(0x4b7094);
const bigfootNightBg = new THREE.Color(0x080503);
const bigfootDayBg = new THREE.Color(0x4a3822);
const tmpBgNight = new THREE.Color();
const tmpBgMid = new THREE.Color();
const tmpBgDay = new THREE.Color();
const tmpHeatBg = new THREE.Color(0x52341c);
const tmpKeyLightDir = new THREE.Vector3();
let smoothMoodWarmth = 0;
const handRayNDC = new THREE.Vector2();

const PHASE_LABELS = {
  wary: 'Guarded · pet slowly',
  curious: 'Warming up',
  seeking: 'Wants attention',
  nurturing: 'Calm & nurturing',
  booped: 'Playful!',
  recoiling: 'Startled!',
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
    if (typeof databotMod.calm === 'number' && databotMod.calm > 0.16) {
      // Live Databot 3D Fur Petting! Hovering hand over ToF distance sensor combs & strokes his coat;
      // tilting Databot X/Y steers the stroke across his crown, cheeks, chin beard, and shoulders!
      const petStrength = Math.min(1, (databotMod.calm - 0.12) / 0.88);
      databotPetPhase += dt * (2.6 + petStrength * 3.8);
      const aimX = typeof databotMod.gazeX === 'number' ? databotMod.gazeX * 0.52 : 0;
      const aimY = typeof databotMod.gazeY === 'number' ? databotMod.gazeY * 0.58 : 0;
      // Organic rhythmic palm sweep across his head, cheeks, chin beard & chest
      const sweepX = aimX + Math.sin(databotPetPhase) * (0.34 + petStrength * 0.14);
      const sweepY = aimY - 0.08 + Math.sin(databotPetPhase * 0.55) * 0.36;
      const sweepZ = Math.sqrt(Math.max(0.2, 0.96 - sweepX * sweepX * 0.55 - sweepY * sweepY * 0.35));
      databotPetPos.set(sweepX, sweepY, sweepZ);
      const velX = Math.cos(databotPetPhase) * (0.55 + petStrength * 0.75);
      const velY = Math.cos(databotPetPhase * 0.55) * 0.35 - 0.2;
      yeti.paintPetStroke(databotPetPos, velX, velY, 5.4 + petStrength * 3.8);

      const zone = sweepY > 0.32 ? 'brow' : sweepY < -0.22 ? 'chin' : 'chest';
      mood.registerPet(0.32 + petStrength * 0.65, zone, dt);

      databotPetSparkleCooldown -= dt;
      if (petStrength > 0.5 && databotPetSparkleCooldown <= 0) {
        databotPetSparkleCooldown = 0.45;
        burstSnowMotes(databotPetPos, 0.45);
      }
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

  // Smooth multi-sensor targets from Databot (gracefully return to neutral when unbound/disconnected)
  const targetEnvLight =
    databotMod && typeof databotMod.envLight === 'number' ? databotMod.envLight : 0.45;
  const targetSnowfall =
    databotMod && typeof databotMod.snowfall === 'number' ? databotMod.snowfall : 0.2;
  const targetSweat =
    databotMod && typeof databotMod.sweat === 'number' ? databotMod.sweat : 0;
  const targetAurora =
    databotMod && typeof databotMod.aurora === 'number' ? databotMod.aurora : 0;
  const targetUvGlow =
    databotMod && typeof databotMod.uvGlow === 'number' ? databotMod.uvGlow : 0;

  smoothEnvLight += (targetEnvLight - smoothEnvLight) * Math.min(1, dt * 2.8);
  smoothSnowfall += (targetSnowfall - smoothSnowfall) * Math.min(1, dt * 2.4);
  smoothSweat += (targetSweat - smoothSweat) * Math.min(1, dt * 2.2);
  smoothAurora += (targetAurora - smoothAurora) * Math.min(1, dt * 2.0);
  smoothUvGlow += (targetUvGlow - smoothUvGlow) * Math.min(1, dt * 3.8);

  if (databotRgbColor && databotRgbStrength > 0.04) {
    // Convert perceptual sRGB sensor swatch cleanly into Three.js linear working color space
    targetRgbColor.setRGB(databotRgbColor[0], databotRgbColor[1], databotRgbColor[2], THREE.SRGBColorSpace);
    if (smoothRgbMix < 0.04) {
      smoothRgbColor.copy(targetRgbColor);
    } else {
      smoothRgbColor.lerp(targetRgbColor, Math.min(1, dt * 6.5));
    }
    smoothRgbMix += (databotRgbStrength - smoothRgbMix) * Math.min(1, dt * 4.5);
  } else {
    smoothRgbMix += (0 - smoothRgbMix) * Math.min(1, dt * 2.5);
  }

  // Heat-coupled environmental brightness boost (as temp rises, environment gently brightens & warms too)
  const effectiveEnvLight = Math.max(0, Math.min(1, smoothEnvLight + smoothSweat * 0.28));

  // Smooth coat transition (Alpine Yeti <-> Pacific Bigfoot) + Mood & Ambient Light Cinema Lighting
  currentCoatMix += (targetCoatMix - currentCoatMix) * Math.min(1, dt * 5.0);
  yeti.setCoatMix(currentCoatMix);

  tmpBgNight.lerpColors(yetiNightBg, bigfootNightBg, currentCoatMix);
  tmpBgMid.lerpColors(yetiBg, bigfootBg, currentCoatMix);
  tmpBgDay.lerpColors(yetiDayBg, bigfootDayBg, currentCoatMix);
  if (effectiveEnvLight < 0.45) {
    scene.background.lerpColors(tmpBgNight, tmpBgMid, effectiveEnvLight / 0.45);
  } else {
    scene.background.lerpColors(tmpBgMid, tmpBgDay, (effectiveEnvLight - 0.45) / 0.55);
  }
  if (smoothSweat > 0.05) {
    scene.background.lerp(tmpHeatBg, smoothSweat * 0.34);
  }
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
  keyLight.color.lerpColors(waryKeyCol, warmKeyCol, Math.min(1, smoothMoodWarmth * 0.85 + currentCoatMix * 0.15 + smoothSweat * 0.4));
  const lightMul = 0.48 + effectiveEnvLight * 1.05;
  hemiLight.intensity = (0.42 + effectiveEnvLight * 1.15);
  keyLight.intensity = (2.05 + smoothMoodWarmth * 0.28) * lightMul;
  rimLight.intensity = (1.68 - smoothMoodWarmth * 0.26) * (0.72 + effectiveEnvLight * 0.45);
  warmBounceLight.intensity = (smoothMoodWarmth + smoothSweat * 0.65) * (1.28 + 0.14 * Math.sin(clockTime * 1.9));
  eyeFillLight.intensity = (0.68 + smoothMoodWarmth * 0.22) * (0.65 + effectiveEnvLight * 0.65);

  // Aurora Borealis sky curtain & emerald-violet polar bounce light
  auroraUniforms.uTime.value = clockTime;
  auroraUniforms.uIntensity.value = smoothAurora;
  auroraMesh.visible = smoothAurora > 0.01;
  auroraLight.intensity = smoothAurora * (1.85 + 0.35 * Math.sin(clockTime * 1.7));

  // UVa neon-green blacklight point glow
  uvPointLight.intensity = smoothUvGlow * (2.1 + 0.3 * Math.sin(clockTime * 4.5));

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

  // Home Position X/Y axis response (expressive & crisp for explaining axes of motion!):
  // X-axis roll (gazeX): tilting Databot left/right turns AND tilts Cryptid's head left/right
  // Y-axis pitch (gazeY): tilting Databot nose up/down tilts Cryptid's head & gaze up/down
  const hasDatabotGaze = Boolean(databotSteeringGaze);
  const desiredYaw = currentGaze.x * (hasDatabotGaze ? 0.36 : 0.24);
  const desiredPitch =
    -currentGaze.y * (hasDatabotGaze ? 0.29 : 0.16) -
    expr.boopFactor * 0.12 +
    mood.state.scritchBliss * 0.14 -
    (expr.recoilFactor || 0) * 0.14 -
    expr.howlFactor * 0.36; // throws head back to howl!
  // Sympathetic curious head tilt follows Databot X-axis roll (-Z tilts head clockwise to viewer's right)
  const databotRollTilt =
    databotMod && typeof databotMod.gazeX === 'number' ? -databotMod.gazeX * 0.25 : 0;
  const desiredTilt = expr.headTiltTarget + databotRollTilt + Math.sin(clockTime * 0.65) * 0.025;

  // Step Hop (pressure drop), Duck (pressure rise), and 360° Gyro Pirouette body physics!
  let bodyOffsetY = 0;
  let bodyScaleY = 1;
  let bodyScaleXZ = 1;
  let duckFactor = 0;
  let spinFlare = 0;

  if (hopTimer > 0) {
    hopTimer = Math.max(0, hopTimer - dt);
    const u = 1 - hopTimer / 0.96;
    if (u < 0.12) {
      // Anticipation crouch
      const c = Math.sin((u / 0.12) * Math.PI);
      bodyOffsetY = -0.1 * c;
      bodyScaleY = 1 - 0.08 * c;
      bodyScaleXZ = 1 + 0.05 * c;
    } else if (u < 0.84) {
      // Buoyant parabolic leap upward
      const airU = (u - 0.12) / 0.72;
      const arc = Math.sin(airU * Math.PI);
      bodyOffsetY = arc * 0.62;
      bodyScaleY = 1 + arc * 0.06;
      bodyScaleXZ = 1 - arc * 0.03;
    } else {
      // Soft cushioned squash landing
      const landU = (u - 0.84) / 0.16;
      const squash = Math.sin(landU * Math.PI);
      bodyOffsetY = -0.09 * squash;
      bodyScaleY = 1 - 0.07 * squash;
      bodyScaleXZ = 1 + 0.05 * squash;
    }
  } else if (duckTimer > 0) {
    duckTimer = Math.max(0, duckTimer - dt);
    const u = 1 - duckTimer / 1.4;
    // Fast duck down, hold playfully low, smooth rise back up
    duckFactor = u < 0.18 ? Math.sin((u / 0.18) * (Math.PI * 0.5)) : u < 0.74 ? 1 : Math.cos(((u - 0.74) / 0.26) * (Math.PI * 0.5));
    bodyOffsetY = -0.52 * duckFactor;
    bodyScaleY = 1 - 0.11 * duckFactor;
    bodyScaleXZ = 1 + 0.07 * duckFactor;
  }

  if (pirouetteSpinning) {
    // Keep chaining full 360° revolutions continuously while Databot keeps rotating!
    const absMom = Math.abs(databotSpinMomentum);
    if (absMom > 0.16) {
      const momDir = databotSpinMomentum < 0 ? -1 : 1;
      // If user continues spinning in the same direction, extend target seamlessly so he never stops mid-spin
      if (momDir === pirouetteDir) {
        const remaining = (pirouetteTargetAngle - pirouetteAngle) * pirouetteDir;
        if (remaining < Math.PI * 1.35) {
          pirouetteTargetAngle += pirouetteDir * Math.PI * 2;
        }
      }
    }

    const diff = pirouetteTargetAngle - pirouetteAngle;
    const dist = Math.abs(diff);
    const dirSign = diff >= 0 ? 1 : -1;
    // Cruise ~5.6 rad/s (1.12s per full 360°), speeding up with faster hand spins, with smooth ease-out landing at 0°
    const cruiseSpeed = 5.6 + absMom * 2.8;
    const desiredSpeed = dist < 1.15 ? Math.max(0.85, cruiseSpeed * (dist / 1.15)) : cruiseSpeed;
    const targetVel = dirSign * desiredSpeed;
    pirouetteVelocity += (targetVel - pirouetteVelocity) * Math.min(1, dt * 11.0);

    const step = pirouetteVelocity * dt;
    if (dist <= Math.abs(step) + 0.012 && absMom <= 0.16) {
      // Cleanly landed facing forward (exact multiple of 2π)
      pirouetteSpinning = false;
      pirouetteAngle = 0;
      pirouetteTargetAngle = 0;
      pirouetteVelocity = 0;
      yeti.root.rotation.y = 0;
    } else {
      pirouetteAngle += step;
      yeti.root.rotation.y = pirouetteAngle;
      spinFlare = Math.min(1, Math.abs(pirouetteVelocity) / 5.4);
    }
  } else {
    yeti.root.rotation.y = 0;
  }

  yeti.root.position.y = bodyOffsetY;
  yeti.root.scale.set(bodyScaleXZ, bodyScaleY, bodyScaleXZ);

  smoothHeadYaw += (desiredYaw - smoothHeadYaw) * Math.min(1, dt * 4.5);
  smoothHeadPitch += (desiredPitch + duckFactor * 0.22 - smoothHeadPitch) * Math.min(1, dt * 4.8);
  smoothHeadTilt += (desiredTilt - smoothHeadTilt) * Math.min(1, dt * 3.8);
  smoothLeanZ += (expr.leanForward - smoothLeanZ) * Math.min(1, dt * 3.8);
  smoothBrow += (expr.browInnerLift + duckFactor * 0.45 - smoothBrow) * Math.min(1, dt * 5.2);
  smoothEyeOpen += (Math.min(1.08, Math.max(expr.eyeOpenness, duckFactor * 0.98)) - smoothEyeOpen) * Math.min(1, dt * 5.5);
  smoothPupil += (expr.pupilDilation - smoothPupil) * Math.min(1, dt * 4.2);
  smoothSmile += (expr.mouthSmile - smoothSmile) * Math.min(1, dt * 3.5);
  smoothMouthOpen += (expr.mouthOpen - smoothMouthOpen) * Math.min(1, dt * 8.0);

  const shakeAmp = mood.state.shakeTimer > 0 ? Math.min(1, mood.state.shakeTimer / 0.5) : 0;
  const shakeWave = shakeAmp * Math.sin(clockTime * 34.0);

  // Breathing slows as he calms, accelerates gently when overheated & perspiring
  const breathRate = 1.65 - mood.state.calm * 0.45 + smoothSweat * 1.15;
  const breathPhase = clockTime * breathRate;

  yeti.furUniforms.uTime.value = clockTime;
  yeti.furUniforms.uShake.value = shakeAmp;
  yeti.furUniforms.uCalm.value = mood.state.calm;
  yeti.furUniforms.uSpin.value = spinFlare;
  yeti.furUniforms.uUvGlow.value = smoothUvGlow;
  yeti.furUniforms.uFurTint.value.copy(smoothRgbColor);
  yeti.furUniforms.uFurTintMix.value = smoothRgbMix;
  yeti.furUniforms.uEnvLight.value = effectiveEnvLight;
  yeti.furUniforms.uAurora.value = smoothAurora;
  yeti.stepCombRelaxation(dt, shakeAmp > 0.15 || spinFlare > 0.25);
  yeti.updatePerspiration(smoothSweat, dt);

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
  // Fades away when overheated/sweating (frosty air vs warm weather!)
  yeti.noseGroup.getWorldPosition(noseWorldPos);
  const exhaleRate = -Math.cos(breathPhase);
  vaporSpawnTimer -= dt;
  if (exhaleRate > 0.42 && vaporSpawnTimer <= 0 && smoothSweat < 0.65) {
    const breathStrength = (0.45 + exhaleRate * 0.45 + mood.state.calm * 0.28) * (1 - smoothSweat * 0.9);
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

  // Update drifting alpine snow / forest motes (scales dynamically into blizzard with Humidity!)
  const activeMotes = Math.min(
    MOTE_COUNT,
    Math.round(BASE_MOTE_COUNT + smoothSnowfall * (MOTE_COUNT - BASE_MOTE_COUNT))
  );
  moteGeo.setDrawRange(0, activeMotes);
  moteMat.size = 0.088 + smoothSnowfall * 0.068;
  moteMat.opacity = 0.56 + smoothSnowfall * 0.36;
  const fallTarget = -0.18 - smoothSnowfall * 0.92;
  const windDrift = smoothSnowfall * 0.55;

  for (let i = 0; i < activeMotes; i++) {
    const i3 = i * 3;
    // Swirl motes in a joyful circular vortex during a Gyro Pirouette!
    if (spinFlare > 0.05) {
      const rx = motePos[i3];
      const rz = motePos[i3 + 2];
      moteVel[i3] += -rz * pirouetteDir * spinFlare * dt * 2.4;
      moteVel[i3 + 2] += rx * pirouetteDir * spinFlare * dt * 2.4;
    }
    motePos[i3] += (moteVel[i3] + windDrift) * dt + Math.sin(clockTime * (0.8 + smoothSnowfall * 1.4) + i) * (0.002 + smoothSnowfall * 0.006);
    motePos[i3 + 1] += moteVel[i3 + 1] * dt;
    motePos[i3 + 2] += moteVel[i3 + 2] * dt;
    // Gently damp burst velocities back toward calm or blizzard drift
    moteVel[i3] *= 1 - dt * 0.6;
    moteVel[i3 + 1] += (fallTarget - moteVel[i3 + 1]) * dt * 1.1;
    moteVel[i3 + 2] *= 1 - dt * 0.6;
    if (motePos[i3 + 1] < -2.75) {
      motePos[i3] = (Math.random() - 0.5) * 8.2;
      motePos[i3 + 1] = 2.75;
      motePos[i3 + 2] = (Math.random() - 0.5) * 4.8 - 0.3;
    }
    if (motePos[i3] > 4.4) motePos[i3] = -4.4;
    if (motePos[i3] < -4.4) motePos[i3] = 4.4;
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
  triggerRecoil: () => triggerCryptidRecoil('Demo'),
  triggerHop: () => triggerCryptidHop(),
  triggerDuck: () => triggerCryptidDuck(),
  triggerPirouette: () => triggerCryptidPirouette(),
  getState: () => ({
    phase: mood.state.phase,
    calm: Number(mood.state.calm.toFixed(2)),
    affection: Number(mood.state.affection.toFixed(2)),
    coat: targetCoatMix < 0.5 ? 'yeti' : 'bigfoot',
    fireflyPresence: Number(fireflyPresence.toFixed(2)),
    aurora: Number(smoothAurora.toFixed(2)),
    uvGlow: Number(smoothUvGlow.toFixed(2)),
    sweat: Number(smoothSweat.toFixed(2)),
    snowfall: Number(smoothSnowfall.toFixed(2)),
    envLight: Number(smoothEnvLight.toFixed(2)),
  }),
};
