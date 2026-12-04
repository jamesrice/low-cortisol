import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.172.0/build/three.module.js';
import { buildEpochGeometryData, EPOCHS } from './discoveryEngine.js';

/**
 * Procedural brushed-brass & gunmetal texture helpers for tactile, museum-grade materials.
 */
function createBrushedMetalTexture(baseHex, streakHex, size = 256) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 420; i++) {
    const y = Math.random() * size;
    const h = 0.6 + Math.random() * 1.4;
    ctx.fillStyle = streakHex;
    ctx.globalAlpha = 0.04 + Math.random() * 0.09;
    ctx.fillRect(0, y, size, h);
  }
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** High-res circular drafting plinth dial texture with engraved vernier ticks & golden spiral. */
function createPlinthDialTexture() {
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;

  // Deep oiled walnut / dark slate drafting table radial gradient
  const bg = ctx.createRadialGradient(cx, cy, 40, cx, cy, size * 0.5);
  bg.addColorStop(0, '#1e1915');
  bg.addColorStop(0.55, '#15120f');
  bg.addColorStop(0.88, '#0f0d0b');
  bg.addColorStop(1, '#090807');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // Subtle concentric engraved brass rings
  const rings = [110, 190, 275, 360, 435, 470];
  rings.forEach((r, idx) => {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = idx === 4 ? 'rgba(234, 181, 102, 0.42)' : 'rgba(220, 174, 110, 0.16)';
    ctx.lineWidth = idx === 4 ? 2.4 : 1.25;
    ctx.stroke();
  });

  // 144 fine vernier degree ticks around outer bezel
  for (let i = 0; i < 144; i++) {
    const a = (i / 144) * Math.PI * 2;
    const isMajor = i % 12 === 0;
    const isMid = i % 4 === 0;
    const r0 = isMajor ? 412 : isMid ? 422 : 428;
    const r1 = 446;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.strokeStyle = isMajor ? 'rgba(244, 198, 125, 0.58)' : 'rgba(220, 174, 110, 0.22)';
    ctx.lineWidth = isMajor ? 2.2 : 1.0;
    ctx.stroke();
  }

  // Subtle golden ratio logarithmic spiral etched into the bench
  ctx.beginPath();
  for (let t = 0; t < 240; t++) {
    const ang = t * 0.085;
    const rad = 18 * Math.exp(0.145 * ang);
    if (rad > 395) break;
    const x = cx + Math.cos(ang) * rad;
    const y = cy + Math.sin(ang) * rad;
    if (t === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = 'rgba(234, 181, 102, 0.18)';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Crosshair drafting axes
  ctx.strokeStyle = 'rgba(234, 181, 102, 0.12)';
  ctx.lineWidth = 1;
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI;
    ctx.beginPath();
    ctx.moveTo(cx - Math.cos(a) * 405, cy - Math.sin(a) * 405);
    ctx.lineTo(cx + Math.cos(a) * 405, cy + Math.sin(a) * 405);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Glowing phosphor reticle texture for the right monocle optic. */
function createReticleTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;

  const glow = ctx.createRadialGradient(cx, cy, 4, cx, cy, 118);
  glow.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
  glow.addColorStop(0.28, 'rgba(230, 245, 255, 0.52)');
  glow.addColorStop(0.7, 'rgba(180, 220, 255, 0.18)');
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, 78, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 44, 0, Math.PI * 2);
  ctx.stroke();

  // Vernier ticks around monocle reticle
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const inner = i % 6 === 0 ? 52 : 66;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    ctx.lineTo(cx + Math.cos(a) * 86, cy + Math.sin(a) * 86);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Holographic vernier compass ring encircling the floating specimen. */
function createVernierRingTexture() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;

  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 226, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx, cy, 206, 0, Math.PI * 2);
  ctx.stroke();

  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    const major = i % 6 === 0;
    const r0 = major ? 196 : 210;
    const r1 = 226;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.strokeStyle = major ? 'rgba(255, 255, 255, 0.78)' : 'rgba(255, 255, 255, 0.32)';
    ctx.lineWidth = major ? 2.2 : 1.1;
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Analytical 2-bone IK solver in 3D space (returns elbow position given shoulder, target, pole).
 */
function solveTwoBoneElbow(shoulder, target, pole, lenA, lenB, outElbow) {
  const toTarget = new THREE.Vector3().subVectors(target, shoulder);
  const rawDist = toTarget.length();
  const maxReach = Math.max(0.05, lenA + lenB - 0.015);
  const minReach = Math.max(0.05, Math.abs(lenA - lenB) + 0.015);
  const dist = Math.min(maxReach, Math.max(minReach, rawDist));

  const dir = rawDist > 1e-5 ? toTarget.divideScalar(rawDist) : new THREE.Vector3(0, -1, 0);

  // Law of cosines for shoulder angle
  const cosAngle = THREE.MathUtils.clamp(
    (lenA * lenA + dist * dist - lenB * lenB) / (2 * lenA * dist),
    -1,
    1
  );
  const sinAngle = Math.sqrt(Math.max(0, 1 - cosAngle * cosAngle));

  // Orthogonal bend direction projected toward pole vector
  const toPole = new THREE.Vector3().subVectors(pole, shoulder);
  toPole.addScaledVector(dir, -toPole.dot(dir));
  if (toPole.lengthSq() < 1e-6) {
    toPole.set(0, 1, 0);
  } else {
    toPole.normalize();
  }

  outElbow
    .copy(shoulder)
    .addScaledVector(dir, lenA * cosAngle)
    .addScaledVector(toPole, lenA * sinAngle);
  return outElbow;
}

/** Orient a cylinder/strut mesh spanning strictly from point A to point B. */
const _mid = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
function alignSegmentMesh(mesh, a, b) {
  _mid.addVectors(a, b).multiplyScalar(0.5);
  _dir.subVectors(b, a);
  const len = _dir.length();
  mesh.position.copy(_mid);
  if (len > 1e-5) {
    _dir.divideScalar(len);
    mesh.quaternion.setFromUnitVectors(_up, _dir);
    mesh.scale.set(1, len, 1);
  }
}

export function createStephensonRig() {
  const root = new THREE.Group();
  const clickableMeshes = [];

  // --- Shared Crafted Materials ---
  const brassTex = createBrushedMetalTexture('#cfa05a', '#ffe3aa');
  const obsidianTex = createBrushedMetalTexture('#1f2329', '#3a424d');
  const copperTex = createBrushedMetalTexture('#b86f44', '#f0a678');

  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xe0b36a,
    map: brassTex,
    metalness: 0.86,
    roughness: 0.28,
  });

  const darkBrassMat = new THREE.MeshStandardMaterial({
    color: 0x8e6b3a,
    map: brassTex,
    metalness: 0.8,
    roughness: 0.38,
  });

  const copperMat = new THREE.MeshStandardMaterial({
    color: 0xc97b4b,
    map: copperTex,
    metalness: 0.84,
    roughness: 0.32,
  });

  const obsidianMat = new THREE.MeshPhysicalMaterial({
    color: 0x1e2228,
    map: obsidianTex,
    metalness: 0.42,
    roughness: 0.36,
    clearcoat: 0.35,
    clearcoatRoughness: 0.28,
  });

  const walnutMat = new THREE.MeshStandardMaterial({
    color: 0x3b2619,
    metalness: 0.08,
    roughness: 0.62,
  });

  const glassOpticMat = new THREE.MeshPhysicalMaterial({
    color: 0xffd188,
    emissive: 0xd98026,
    emissiveIntensity: 0.55,
    metalness: 0.1,
    roughness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
  });

  const accentColor = new THREE.Color(EPOCHS.calculus.accentHex);
  const secondaryColor = new THREE.Color(EPOCHS.calculus.secondaryHex);
  const targetAccentColor = accentColor.clone();
  const targetSecondaryColor = secondaryColor.clone();

  const filamentMat = new THREE.MeshStandardMaterial({
    color: 0xffd79a,
    emissive: accentColor.clone(),
    emissiveIntensity: 1.4,
    roughness: 0.2,
    metalness: 0.2,
  });

  const coreCrystalMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    emissive: accentColor.clone(),
    emissiveIntensity: 1.35,
    metalness: 0.15,
    roughness: 0.12,
    clearcoat: 1.0,
  });

  // --- 1. Circular Atelier Drafting Plinth (below bot & specimen) ---
  const plinthGroup = new THREE.Group();
  plinthGroup.position.set(0, -1.28, 0.05);
  root.add(plinthGroup);

  const plinthDialTex = createPlinthDialTexture();
  const plinthTop = new THREE.Mesh(
    new THREE.CylinderGeometry(2.38, 2.52, 0.16, 64),
    [
      darkBrassMat,
      new THREE.MeshStandardMaterial({
        map: plinthDialTex,
        metalness: 0.24,
        roughness: 0.58,
      }),
      walnutMat,
    ]
  );
  plinthGroup.add(plinthTop);

  // Raised knurled brass outer bezel ring on the bench
  const plinthRim = new THREE.Mesh(new THREE.TorusGeometry(2.38, 0.042, 16, 80), brassMat);
  plinthRim.rotation.x = Math.PI / 2;
  plinthRim.position.y = 0.08;
  plinthGroup.add(plinthRim);

  // --- 2. The Stephenson Bot (Bust + Open Orrery Torso + Head + IK Arms) ---
  const botGroup = new THREE.Group();
  botGroup.position.set(0, -0.18, -0.68);
  root.add(botGroup);

  // Pedestal waist column anchored to drafting bench
  const waistPedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.58, 0.68, 28),
    obsidianMat
  );
  waistPedestal.position.y = -0.78;
  botGroup.add(waistPedestal);

  const waistRing = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.04, 14, 40), brassMat);
  waistRing.rotation.x = Math.PI / 2;
  waistRing.position.y = -0.46;
  botGroup.add(waistRing);

  // Upper Torso Chassis (breathes softly)
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 0.02, 0);
  botGroup.add(torsoGroup);

  // Sculpted back-shell & dark-walnut side cheeks flanking the open chest orrery
  const backPlate = new THREE.Mesh(
    new THREE.CylinderGeometry(0.56, 0.44, 0.94, 24, 1, false, Math.PI * 0.58, Math.PI * 0.84),
    obsidianMat
  );
  backPlate.position.set(0, 0.02, -0.06);
  torsoGroup.add(backPlate);

  // Left and right ribbed titanium & walnut chest pillars framing the open orrery cavity
  [-1, 1].forEach((side) => {
    const pillar = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.62, 8, 16), obsidianMat);
    pillar.position.set(side * 0.44, 0.04, 0.08);
    pillar.rotation.z = side * -0.14;
    torsoGroup.add(pillar);

    const walnutInlay = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.52, 0.24), walnutMat);
    walnutInlay.position.set(side * 0.54, 0.02, -0.02);
    walnutInlay.rotation.z = side * -0.14;
    torsoGroup.add(walnutInlay);

    // Horizontal brass chest ribs curving gracefully around the open orrery core
    for (let r = 0; r < 3; r++) {
      const rib = new THREE.Mesh(
        new THREE.TorusGeometry(0.42 - r * 0.03, 0.016, 10, 24, Math.PI * 0.42),
        brassMat
      );
      rib.position.set(0, 0.24 - r * 0.19, 0.06);
      rib.rotation.x = Math.PI / 2;
      rib.rotation.z = side > 0 ? -0.18 : Math.PI - 0.42 * Math.PI + 0.18;
      torsoGroup.add(rib);
    }

    // Shoulder pauldron & bevel gear mount
    const pauldron = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.62),
      obsidianMat
    );
    pauldron.position.set(side * 0.72, 0.34, 0.02);
    pauldron.rotation.z = side * -0.55;
    torsoGroup.add(pauldron);

    const pauldronTrim = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.022, 12, 32), brassMat);
    pauldronTrim.position.set(side * 0.72, 0.32, 0.02);
    pauldronTrim.rotation.x = Math.PI / 2;
    pauldronTrim.rotation.y = side * 0.55;
    torsoGroup.add(pauldronTrim);
  });

  // Collar yoke
  const collarYoke = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.048, 16, 40), brassMat);
  collarYoke.rotation.x = Math.PI / 2;
  collarYoke.position.set(0, 0.48, 0.02);
  torsoGroup.add(collarYoke);

  // --- Chest Orrery / Rapid Computation Core (tappable!) ---
  const orreryGroup = new THREE.Group();
  orreryGroup.position.set(0, 0.05, 0.16);
  torsoGroup.add(orreryGroup);

  const orreryRingA = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.016, 12, 48), brassMat);
  const orreryRingB = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.014, 12, 40), copperMat);
  const orreryRingC = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.012, 10, 36), brassMat);
  orreryGroup.add(orreryRingA, orreryRingB, orreryRingC);

  const coreDiamond = new THREE.Mesh(new THREE.OctahedronGeometry(0.105, 0), coreCrystalMat);
  orreryGroup.add(coreDiamond);

  const coreLight = new THREE.PointLight(0xeab566, 1.35, 4.2);
  coreLight.position.set(0, 0, 0.12);
  orreryGroup.add(coreLight);

  // Invisible hit proxy for Chest Orrery
  const orreryHit = new THREE.Mesh(
    new THREE.SphereGeometry(0.34, 14, 14),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  orreryHit.userData.zone = 'orrery';
  orreryGroup.add(orreryHit);
  clickableMeshes.push(orreryHit);

  // --- Neck Gimbal & Twin Copper Conduits ---
  const neckGroup = new THREE.Group();
  neckGroup.position.set(0, 0.64, 0.02);
  torsoGroup.add(neckGroup);

  const neckColumn = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.3, 18), darkBrassMat);
  neckGroup.add(neckColumn);

  for (let i = 0; i < 3; i++) {
    const neckRing = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.016, 10, 28), brassMat);
    neckRing.rotation.x = Math.PI / 2;
    neckRing.position.y = -0.09 + i * 0.09;
    neckGroup.add(neckRing);
  }

  // --- Head Assembly (tracks pointer/specimen, nods on breakthrough, blinks iris) ---
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.34, 0.04);
  neckGroup.add(headGroup);

  // Sculpted matte-obsidian cranium
  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.42, 32, 26), obsidianMat);
  cranium.scale.set(0.94, 1.08, 1.02);
  cranium.position.set(0, 0.08, -0.02);
  headGroup.add(cranium);

  // Riveted brushed-brass cranial crest (Baroque astrolabe seam)
  const crestArch = new THREE.Mesh(
    new THREE.TorusGeometry(0.44, 0.028, 12, 36, Math.PI * 0.88),
    brassMat
  );
  crestArch.rotation.y = Math.PI / 2;
  crestArch.rotation.z = -Math.PI * 0.02;
  crestArch.position.set(0, 0.09, -0.02);
  headGroup.add(crestArch);

  // Sculpted brass brow caliper / visor arc (expressive!)
  const browVisor = new THREE.Group();
  browVisor.position.set(0, 0.2, 0.36);
  headGroup.add(browVisor);

  const browBar = new THREE.Mesh(
    new THREE.TorusGeometry(0.32, 0.026, 12, 32, Math.PI * 0.64),
    brassMat
  );
  browBar.rotation.x = Math.PI * 0.48;
  browBar.rotation.z = Math.PI * 0.18;
  browBar.position.set(0, 0.02, -0.22);
  browVisor.add(browBar);

  // Nose bridge caliper strut
  const noseBridge = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.18, 0.08), brassMat);
  noseBridge.position.set(0, 0.03, 0.39);
  headGroup.add(noseBridge);

  // --- Left Eye: Precision Telescoping Brass Optical Loupe + 6 Mechanical Iris Blades ---
  const leftLoupeGroup = new THREE.Group();
  leftLoupeGroup.position.set(-0.165, 0.07, 0.35);
  headGroup.add(leftLoupeGroup);

  const loupeBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.125, 0.135, 0.12, 28, 1, true),
    darkBrassMat
  );
  loupeBase.rotation.x = Math.PI / 2;
  leftLoupeGroup.add(loupeBase);

  // Dark optical cavity backing inside the loupe so the glowing glass lens pops with depth
  const loupeBacking = new THREE.Mesh(
    new THREE.CircleGeometry(0.112, 24),
    new THREE.MeshBasicMaterial({ color: 0x0b0806 })
  );
  loupeBacking.position.z = 0.01;
  leftLoupeGroup.add(loupeBacking);

  const loupeBarrel = new THREE.Group();
  leftLoupeGroup.add(loupeBarrel);

  // Open-ended knurled brass tube so the glowing lens & iris blades shine through!
  const loupeTube = new THREE.Mesh(
    new THREE.CylinderGeometry(0.108, 0.114, 0.15, 28, 1, true),
    brassMat
  );
  loupeTube.rotation.x = Math.PI / 2;
  loupeTube.position.z = 0.07;
  loupeBarrel.add(loupeTube);

  const loupeInnerBezel = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.012, 10, 28), darkBrassMat);
  loupeInnerBezel.position.z = 0.13;
  loupeBarrel.add(loupeInnerBezel);

  const loupeRim = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.016, 12, 32), brassMat);
  loupeRim.position.z = 0.145;
  loupeBarrel.add(loupeRim);

  // Warm glowing amber optical glass lens + bright central aperture core inside the loupe
  const leftLens = new THREE.Mesh(new THREE.SphereGeometry(0.088, 24, 16), glassOpticMat);
  leftLens.scale.set(1, 1, 0.42);
  leftLens.position.z = 0.095;
  loupeBarrel.add(leftLens);

  const leftOpticCore = new THREE.Mesh(new THREE.CircleGeometry(0.036, 20), filamentMat);
  leftOpticCore.position.z = 0.136;
  loupeBarrel.add(leftOpticCore);

  // 6 articulated mechanical brass iris shutter blades ringing the optical lens
  const irisBlades = [];
  for (let i = 0; i < 6; i++) {
    const pivot = new THREE.Group();
    const ang = (i / 6) * Math.PI * 2;
    pivot.position.set(Math.cos(ang) * 0.09, Math.sin(ang) * 0.09, 0.142);
    pivot.rotation.z = ang;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.026, 0.008), darkBrassMat);
    blade.position.set(-0.022, 0.018, 0);
    pivot.add(blade);
    loupeBarrel.add(pivot);
    irisBlades.push({ pivot, baseAngle: ang });
  }

  // --- Right Eye: Glowing Phosphor Telemetry Reticle Monocle ---
  const rightEyeGroup = new THREE.Group();
  rightEyeGroup.position.set(0.165, 0.07, 0.36);
  headGroup.add(rightEyeGroup);

  const rightBezel = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.106, 0.12, 28), brassMat);
  rightBezel.rotation.x = Math.PI / 2;
  rightEyeGroup.add(rightBezel);

  const reticleTex = createReticleTexture();
  const reticleMat = new THREE.MeshBasicMaterial({
    map: reticleTex,
    color: accentColor.clone(),
    transparent: true,
    opacity: 0.94,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const reticleDisc = new THREE.Mesh(new THREE.CircleGeometry(0.088, 28), reticleMat);
  reticleDisc.position.z = 0.066;
  rightEyeGroup.add(reticleDisc);

  const rightBackGlass = new THREE.Mesh(
    new THREE.CircleGeometry(0.088, 24),
    new THREE.MeshBasicMaterial({ color: 0x070a0d })
  );
  rightBackGlass.position.z = 0.058;
  rightEyeGroup.add(rightBackGlass);

  // --- Lower Jaw: Sleek Acoustic Reed Grille & Sculpted Brass Chin Lamellae ---
  const jawGroup = new THREE.Group();
  jawGroup.position.set(0, -0.17, 0.22);
  headGroup.add(jawGroup);

  const jawShell = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.16, 0.22, 24), obsidianMat);
  jawShell.scale.set(1.02, 1.0, 0.88);
  jawGroup.add(jawShell);

  // Sleek curved brass lower-faceplate bezel
  const jawTrim = new THREE.Mesh(
    new THREE.TorusGeometry(0.225, 0.016, 10, 28, Math.PI * 0.66),
    brassMat
  );
  jawTrim.rotation.x = Math.PI / 2;
  jawTrim.rotation.z = Math.PI * 0.17;
  jawTrim.position.set(0, 0.06, -0.01);
  jawGroup.add(jawTrim);

  // Subtle recessed warm acoustic filament line (sleek horizontal resonator, never toothy!)
  const speechReed = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.17, 12), filamentMat);
  speechReed.rotation.z = Math.PI / 2;
  speechReed.position.set(0, 0.015, 0.195);
  jawGroup.add(speechReed);

  // Sculpted dark-brass goatee chin guard + 5 fine tapered brass cooling fins below
  const chinGuard = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.09, 0.12, 16), darkBrassMat);
  chinGuard.position.set(0, -0.07, 0.12);
  chinGuard.rotation.x = 0.22;
  jawGroup.add(chinGuard);

  for (let i = -2; i <= 2; i++) {
    const height = 0.125 - Math.abs(i) * 0.022;
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.012, height, 0.048), brassMat);
    fin.position.set(i * 0.032, -0.08 - (0.125 - height) * 0.25, 0.175 - Math.abs(i) * 0.014);
    fin.rotation.x = 0.24;
    jawGroup.add(fin);
  }

  // Twin Temple Escapement Flywheels (visible spinning brass gears at the ears!)
  const templeWheels = [];
  [-1, 1].forEach((side) => {
    const earMount = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 20), darkBrassMat);
    earMount.rotation.z = Math.PI / 2;
    earMount.position.set(side * 0.41, 0.06, -0.01);
    headGroup.add(earMount);

    const wheelGroup = new THREE.Group();
    wheelGroup.position.set(side * 0.465, 0.06, -0.01);
    headGroup.add(wheelGroup);

    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.014, 10, 28), brassMat);
    rim.rotation.y = Math.PI / 2;
    wheelGroup.add(rim);

    for (let s = 0; s < 3; s++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.21, 0.018), brassMat);
      spoke.rotation.x = (s / 3) * Math.PI;
      wheelGroup.add(spoke);
    }
    templeWheels.push(wheelGroup);
  });

  // Invisible hit proxy for Visor / Head tap
  const headHit = new THREE.Mesh(
    new THREE.SphereGeometry(0.52, 16, 16),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  headHit.position.set(0, 0.04, 0.12);
  headHit.userData.zone = 'visor';
  headGroup.add(headHit);
  clickableMeshes.push(headHit);

  // --- 3. Dual Articulated 2-Bone IK Precision Manipulator Arms ---
  const UPPER_LEN = 0.78;
  const LOWER_LEN = 0.82;
  const arms = [-1, 1].map((side) => {
    const upperMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.044, 1, 14), brassMat);
    const lowerMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.034, 1, 14), copperMat);
    const elbowJoint = new THREE.Mesh(new THREE.SphereGeometry(0.066, 16, 14), darkBrassMat);
    const elbowRim = new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.012, 10, 24), brassMat);
    elbowRim.rotation.y = Math.PI / 2;
    elbowJoint.add(elbowRim);

    const wristGroup = new THREE.Group();
    const wristHub = new THREE.Mesh(new THREE.SphereGeometry(0.048, 14, 12), brassMat);
    wristGroup.add(wristHub);

    // 3 articulated caliper micro-manipulator prongs per hand
    const prongs = [];
    for (let p = 0; p < 3; p++) {
      const a = (p / 3) * Math.PI * 2 + 0.3;
      const prongPivot = new THREE.Group();
      prongPivot.rotation.z = a;
      const finger = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.013, 0.16, 8), brassMat);
      finger.position.set(0.032, 0.07, 0);
      finger.rotation.z = 0.32;
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.012, 10, 8), filamentMat);
      tip.position.set(0.012, 0.145, 0);
      prongPivot.add(finger, tip);
      wristGroup.add(prongPivot);
      prongs.push(prongPivot);
    }

    // Subtle calibration laser beam from wrist toward specimen focus
    const beamMat = new THREE.MeshBasicMaterial({
      color: accentColor.clone(),
      transparent: true,
      opacity: 0.18,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const beamMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.014, 1, 8), beamMat);

    root.add(upperMesh, lowerMesh, elbowJoint, wristGroup, beamMesh);

    return {
      side,
      shoulderLocal: new THREE.Vector3(side * 0.72, 0.28, 0.02),
      shoulderWorld: new THREE.Vector3(),
      poleWorld: new THREE.Vector3(side * 1.45, -0.05, -0.55),
      elbowWorld: new THREE.Vector3(),
      targetWorld: new THREE.Vector3(side * 0.65, -0.22, 0.56),
      currentWorld: new THREE.Vector3(side * 0.65, -0.22, 0.56),
      upperMesh,
      lowerMesh,
      elbowJoint,
      wristGroup,
      prongs,
      beamMesh,
      beamMat,
    };
  });

  // --- 4. Floating Living Discovery Specimen (Centerpiece between the hands) ---
  const NODE_COUNT = 96;
  const specimenGroup = new THREE.Group();
  specimenGroup.position.set(0, -0.24, 0.64);
  root.add(specimenGroup);

  // Horizontal holographic vernier compass ring encircling the specimen
  const vernierTex = createVernierRingTexture();
  const vernierMat = new THREE.MeshBasicMaterial({
    map: vernierTex,
    color: accentColor.clone(),
    transparent: true,
    opacity: 0.45,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const vernierRing = new THREE.Mesh(new THREE.PlaneGeometry(1.92, 1.92), vernierMat);
  vernierRing.rotation.x = -Math.PI / 2;
  vernierRing.position.y = -0.56;
  specimenGroup.add(vernierRing);

  // Subtle brass projection emitter puck resting on the plinth right below the specimen
  const emitterBase = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.4, 0.08, 32), darkBrassMat);
  emitterBase.position.set(0, -0.94, 0);
  specimenGroup.add(emitterBase);
  const emitterRing = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.014, 10, 36), filamentMat);
  emitterRing.rotation.x = Math.PI / 2;
  emitterRing.position.set(0, -0.895, 0);
  specimenGroup.add(emitterRing);

  // Soft volumetric glow light radiating from the floating specimen onto the bot's brass face & hands
  const specimenLight = new THREE.PointLight(0xeab566, 1.9, 6.2);
  specimenLight.position.set(0, 0.08, 0.15);
  specimenGroup.add(specimenLight);

  // --- Unique Per-Epoch Geometries (Hexagons, Squares, Triangles, Rings) ---
  const nodeGeometries = {
    hexagon: new THREE.CylinderGeometry(0.052, 0.052, 0.02, 6),
    square: new THREE.BoxGeometry(0.068, 0.068, 0.068),
    triangle: new THREE.TetrahedronGeometry(0.068, 0),
    ring: new THREE.TorusGeometry(0.046, 0.014, 8, 16),
  };

  const shellGeometries = {
    torus: new THREE.TorusGeometry(0.66, 0.24, 10, 24),
    cylinder: new THREE.CylinderGeometry(0.66, 0.66, 1.04, 8, 3, true),
    icosahedron: new THREE.IcosahedronGeometry(0.78, 1),
    dodecahedron: new THREE.DodecahedronGeometry(0.8, 0),
  };

  const coreGeometries = {
    hexagon: new THREE.CylinderGeometry(0.11, 0.11, 0.055, 6),
    square: new THREE.BoxGeometry(0.145, 0.145, 0.145),
    triangle: new THREE.TetrahedronGeometry(0.145, 0),
    ring: new THREE.TorusGeometry(0.092, 0.028, 12, 24),
  };

  // --- 96 Instanced Epoch-Specific Specimen Nodes ---
  const nodeMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: accentColor.clone(),
    emissiveIntensity: 0.72,
    metalness: 0.52,
    roughness: 0.22,
    flatShading: true,
  });
  const nodeInstanced = new THREE.InstancedMesh(nodeGeometries.hexagon, nodeMat, NODE_COUNT);
  nodeInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  specimenGroup.add(nodeInstanced);

  // Dynamic bond lattice LineSegments
  const MAX_EDGES = 260;
  const linePositions = new Float32Array(MAX_EDGES * 2 * 3);
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
  const lineMat = new THREE.LineBasicMaterial({
    color: accentColor.clone(),
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const bondLines = new THREE.LineSegments(lineGeo, lineMat);
  specimenGroup.add(bondLines);

  // Outer ghosted candidate wireframe shell (swaps geometry per epoch!)
  const shellMat = new THREE.MeshBasicMaterial({
    color: secondaryColor.clone(),
    wireframe: true,
    transparent: true,
    opacity: 0.18,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const candidateShell = new THREE.Mesh(shellGeometries.torus, shellMat);
  specimenGroup.add(candidateShell);

  // Generous invisible sphere proxy for direct touch scrubbing / tapping the specimen
  const specimenHit = new THREE.Mesh(
    new THREE.SphereGeometry(0.92, 16, 16),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  specimenHit.userData.zone = 'specimen';
  specimenGroup.add(specimenHit);
  clickableMeshes.push(specimenHit);

  // --- Specimen Geometry State ---
  let activeEpochKey = '';
  let activeEpochId = '';
  let shapeMorphPulse = 0;
  let geomData = buildEpochGeometryData('calculus', NODE_COUNT, 0);
  const currentPos = new Float32Array(NODE_COUNT * 3);
  currentPos.set(geomData.hypothesis);

  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();
  const pruneTint = new THREE.Color('#ff844b');
  const hotWhite = new THREE.Color('#fff7e8');

  function syncEpochGeometry(epochId, variant) {
    const key = `${epochId}:${variant}`;
    if (key === activeEpochKey) return;
    activeEpochKey = key;
    geomData = buildEpochGeometryData(epochId, NODE_COUNT, variant);
    const ep = EPOCHS[epochId] || EPOCHS.calculus;
    targetAccentColor.set(ep.accentHex);
    targetSecondaryColor.set(ep.secondaryHex);

    if (activeEpochId !== ep.id) {
      activeEpochId = ep.id;
      shapeMorphPulse = 1.0;
      nodeInstanced.geometry = nodeGeometries[ep.nodeShape] || nodeGeometries.hexagon;
      candidateShell.geometry = shellGeometries[ep.shellShape] || shellGeometries.torus;
      coreDiamond.geometry = coreGeometries[ep.nodeShape] || coreGeometries.hexagon;
    }
  }

  // Reusable scratch vectors for per-frame updates
  const _gazeVec = new THREE.Vector3();
  const _armFocus = new THREE.Vector3();
  const _wristDir = new THREE.Vector3();

  /**
   * Advances all 3D visual animations: automaton posture, head/iris tracking,
   * chest orrery, 2-bone IK arms, and the living specimen morphing lattice.
   */
  function update(dt, elapsed, engineState, gaze, scrubTargetWorld) {
    syncEpochGeometry(engineState.epochId, engineState.variant);

    // Smoothly shift epoch palette across optics, filaments, and specimen
    const colorLerp = Math.min(1, dt * 3.5);
    accentColor.lerp(targetAccentColor, colorLerp);
    secondaryColor.lerp(targetSecondaryColor, colorLerp);

    filamentMat.emissive.copy(accentColor);
    coreCrystalMat.emissive.copy(accentColor);
    reticleMat.color.copy(accentColor);
    vernierMat.color.copy(accentColor);
    nodeMat.emissive.copy(accentColor);
    lineMat.color.copy(accentColor);
    shellMat.color.copy(secondaryColor);
    specimenLight.color.copy(accentColor);
    coreLight.color.copy(accentColor);

    // --- Bot Breathing & Subtle Meditative Posture ---
    const breath = Math.sin(elapsed * 1.15);
    torsoGroup.position.y = 0.02 + breath * 0.018;
    torsoGroup.rotation.x = 0.06 + (1 - engineState.convergence) * 0.03 + engineState.scrubEnergy * 0.04;

    // --- Chest Orrery & Computation Core ---
    const spinSpeed = 0.55 + Math.min(2.6, engineState.compressionRate * 0.012) + engineState.scrubEnergy * 1.6;
    orreryRingA.rotation.x += dt * spinSpeed * 0.9;
    orreryRingA.rotation.y += dt * spinSpeed * 0.55;
    orreryRingB.rotation.y -= dt * spinSpeed * 1.25;
    orreryRingB.rotation.z += dt * spinSpeed * 0.7;
    orreryRingC.rotation.x -= dt * spinSpeed * 1.5;
    orreryRingC.rotation.z -= dt * spinSpeed * 1.1;

    coreDiamond.rotation.y = elapsed * 1.2;
    coreDiamond.rotation.x = Math.sin(elapsed * 0.8) * 0.4;
    const corePulse = 1 + Math.sin(elapsed * 3.2) * 0.06 + engineState.breakthroughFlash * 0.24;
    coreDiamond.scale.setScalar(corePulse);
    coreCrystalMat.emissiveIntensity = 1.1 + engineState.convergence * 0.55 + engineState.breakthroughFlash * 1.1;
    coreLight.intensity = 1.1 + engineState.convergence * 0.5 + engineState.breakthroughFlash * 0.9;

    // --- Head Tracking, Expressive Brow, Telescoping Loupe & Iris Blink ---
    const targetHeadYaw = THREE.MathUtils.clamp(gaze.x * 0.42, -0.45, 0.45);
    const targetHeadPitch =
      THREE.MathUtils.clamp(-gaze.y * 0.24, -0.22, 0.34) +
      0.16 +
      Math.sin(engineState.nodPulse * Math.PI) * 0.16;

    headGroup.rotation.y += (targetHeadYaw - headGroup.rotation.y) * Math.min(1, dt * 4.5);
    headGroup.rotation.x += (targetHeadPitch - headGroup.rotation.x) * Math.min(1, dt * 4.5);
    headGroup.rotation.z = Math.sin(elapsed * 0.65) * 0.035;

    // Expressive brow visor tilts forward during simulation, lifts serenely on convergence
    const browTargetPitch =
      engineState.phase === 'simulating'
        ? 0.14
        : engineState.phase === 'converged'
          ? -0.08
          : 0.04;
    browVisor.rotation.x += (browTargetPitch - browVisor.rotation.x) * Math.min(1, dt * 5);

    // Left optical loupe gently telescopes to focus on active computation
    const loupeFocus =
      0.015 +
      (engineState.phase === 'simulating' || engineState.scrubEnergy > 0.15 ? 0.055 : 0.01) +
      Math.sin(elapsed * 1.7) * 0.008;
    loupeBarrel.position.z += (loupeFocus - loupeBarrel.position.z) * Math.min(1, dt * 6);
    loupeBarrel.rotation.z = elapsed * 0.35 + engineState.convergence * 1.4;

    // 6 mechanical iris blades close briskly on blink / visor tap
    const periodicBlink = Math.max(0, Math.sin(elapsed * 0.85) - 0.985) * 65;
    const blinkAmount = Math.min(1, Math.max(engineState.irisBlink, periodicBlink));
    irisBlades.forEach((b) => {
      b.pivot.rotation.z = b.baseAngle + blinkAmount * 0.68;
    });

    // Right reticle rotates smoothly
    reticleDisc.rotation.z = -elapsed * (0.45 + engineState.scrubEnergy * 1.2);

    // Speech reed filament glows warmly during breakthroughs & musings
    filamentMat.emissiveIntensity =
      0.85 +
      Math.sin(elapsed * 4.2) * 0.12 +
      engineState.breakthroughFlash * 1.4 +
      engineState.nodPulse * 0.65;

    // Temple escapement flywheels spin with computation speed
    templeWheels.forEach((w, idx) => {
      w.rotation.x += dt * (idx === 0 ? 1 : -1) * (0.85 + spinSpeed * 0.8);
    });

    // --- Specimen Rotation & Living Node Interpolation ---
    specimenGroup.position.y = -0.24 + Math.sin(elapsed * 1.25) * 0.045;
    const rotRate =
      engineState.phase === 'converged'
        ? 0.28
        : 0.42 + engineState.scrubEnergy * 1.25 + (engineState.tempo === 'overclock' ? 0.45 : 0);
    nodeInstanced.rotation.y += dt * rotRate;
    nodeInstanced.rotation.x = Math.sin(elapsed * 0.55) * 0.16;
    bondLines.rotation.copy(nodeInstanced.rotation);

    vernierRing.rotation.z = elapsed * 0.18;
    vernierMat.opacity = 0.32 + engineState.convergence * 0.3 + engineState.breakthroughFlash * 0.35;

    candidateShell.rotation.y = -elapsed * 0.24;
    candidateShell.rotation.x = elapsed * 0.17;
    const shellScale = 1.12 - engineState.convergence * 0.26 + engineState.pruneFlash * 0.08;
    candidateShell.scale.setScalar(shellScale);
    shellMat.opacity = 0.07 + (1 - engineState.convergence) * 0.14 + engineState.pruneFlash * 0.14;

    specimenLight.intensity = 1.45 + engineState.convergence * 0.75 + engineState.breakthroughFlash * 1.3;

    // Interpolate all 96 nodes from chaotic hypothesis cloud -> crystalline converged geometry
    shapeMorphPulse = Math.max(0, shapeMorphPulse - dt * 2.8);
    const morphPop = 1 + Math.sin(shapeMorphPulse * Math.PI) * 0.28;
    const conv = engineState.convergence;
    const jitterAmp = (1 - conv) * 0.095 + engineState.pruneFlash * 0.045;
    const smoothK = Math.min(1, dt * (4.5 + engineState.scrubEnergy * 5.0));

    for (let i = 0; i < NODE_COUNT; i++) {
      const i3 = i * 3;
      const hx = geomData.hypothesis[i3];
      const hy = geomData.hypothesis[i3 + 1];
      const hz = geomData.hypothesis[i3 + 2];
      const cx = geomData.converged[i3];
      const cy = geomData.converged[i3 + 1];
      const cz = geomData.converged[i3 + 2];

      // Subtle harmonic vibration while exploring hypotheses
      const wave = elapsed * (2.2 + (i % 5) * 0.35) + i * 0.7;
      const tx = THREE.MathUtils.lerp(hx, cx, conv) + Math.sin(wave) * jitterAmp;
      const ty = THREE.MathUtils.lerp(hy, cy, conv) + Math.cos(wave * 1.13) * jitterAmp;
      const tz = THREE.MathUtils.lerp(hz, cz, conv) + Math.sin(wave * 0.87) * jitterAmp;

      currentPos[i3] += (tx - currentPos[i3]) * smoothK;
      currentPos[i3 + 1] += (ty - currentPos[i3 + 1]) * smoothK;
      currentPos[i3 + 2] += (tz - currentPos[i3 + 2]) * smoothK;

      dummy.position.set(currentPos[i3], currentPos[i3 + 1], currentPos[i3 + 2]);
      const layer = geomData.nodeLayers[i];
      const scale =
        (layer === 2 ? 1.16 : layer === 1 ? 0.96 : 0.84) *
        (0.78 + conv * 0.34 + engineState.breakthroughFlash * 0.22) *
        morphPop;
      dummy.scale.setScalar(scale);

      // Shape-aware orientation so hexagons read flat like clockwork cogs, cubes align crisply,
      // tetrahedra facet dynamically, and orbital rings tilt like miniature celestial halos!
      if (activeEpochId === 'calculus') {
        dummy.rotation.set(Math.PI * 0.5 + Math.sin(elapsed * 0.4 + i) * 0.25, elapsed * 0.85 + i * 0.25, i * 0.3);
      } else if (activeEpochId === 'cipher') {
        dummy.rotation.set(0, elapsed * 0.5 + (i % 4) * (Math.PI * 0.25), 0);
      } else if (activeEpochId === 'orbital') {
        dummy.rotation.set(Math.PI * 0.35 + Math.sin(elapsed * 0.6 + i) * 0.4, elapsed * 0.9 + i * 0.2, i * 0.4);
      } else {
        dummy.rotation.set(elapsed * 0.7 + i * 0.2, elapsed * 0.9 + i * 0.15, i * 0.1);
      }
      dummy.updateMatrix();
      nodeInstanced.setMatrixAt(i, dummy.matrix);

      // Per-node color: blend between epoch accent, secondary, copper prune flash & warm breakthrough glow
      tmpColor.copy(layer === 1 ? secondaryColor : accentColor);
      if (engineState.pruneFlash > 0.02 && (i + engineState.lastPruneStep) % 5 === 0) {
        tmpColor.lerp(pruneTint, engineState.pruneFlash * 0.85);
      }
      if (engineState.breakthroughFlash > 0.02) {
        tmpColor.lerp(hotWhite, engineState.breakthroughFlash * 0.7);
      }
      nodeInstanced.setColorAt(i, tmpColor);
    }
    nodeInstanced.instanceMatrix.needsUpdate = true;
    if (nodeInstanced.instanceColor) nodeInstanced.instanceColor.needsUpdate = true;

    // Update dynamic bond lattice edges
    const edges = geomData.edges;
    const edgePairs = Math.min(MAX_EDGES, Math.floor(edges.length / 2));
    for (let e = 0; e < edgePairs; e++) {
      const a = edges[e * 2] * 3;
      const b = edges[e * 2 + 1] * 3;
      const base = e * 6;
      linePositions[base] = currentPos[a];
      linePositions[base + 1] = currentPos[a + 1];
      linePositions[base + 2] = currentPos[a + 2];
      linePositions[base + 3] = currentPos[b];
      linePositions[base + 4] = currentPos[b + 1];
      linePositions[base + 5] = currentPos[b + 2];
    }
    lineGeo.setDrawRange(0, edgePairs * 2);
    lineGeo.attributes.position.needsUpdate = true;
    lineMat.opacity = 0.14 + conv * 0.56 + engineState.breakthroughFlash * 0.25;

    // --- Update Dual 2-Bone IK Manipulator Arms ---
    torsoGroup.updateWorldMatrix(true, false);
    const specCenter = specimenGroup.position;

    arms.forEach((arm) => {
      arm.shoulderWorld.copy(arm.shoulderLocal).applyMatrix4(torsoGroup.matrixWorld);

      if (scrubTargetWorld) {
        // Collaborate directly with the user's hand on the specimen!
        arm.targetWorld.set(
          scrubTargetWorld.x + arm.side * 0.36,
          THREE.MathUtils.clamp(scrubTargetWorld.y + Math.sin(elapsed * 3 + arm.side) * 0.06, -0.78, 0.38),
          THREE.MathUtils.clamp(scrubTargetWorld.z + 0.08, 0.15, 1.15)
        );
      } else {
        // Autonomous graceful workshop choreography around the specimen
        const orbitA = elapsed * (0.72 + engineState.scrubEnergy * 0.8) + (arm.side > 0 ? 0.5 : Math.PI + 0.5);
        const radius = engineState.phase === 'converged' ? 0.78 : 0.62 + (1 - conv) * 0.16;
        arm.targetWorld.set(
          specCenter.x + arm.side * (0.48 + Math.cos(orbitA) * 0.18),
          specCenter.y + Math.sin(orbitA * 1.3) * 0.22 + 0.05,
          specCenter.z + Math.sin(orbitA) * 0.22 * (radius / 0.7)
        );
      }

      arm.currentWorld.lerp(arm.targetWorld, Math.min(1, dt * 6.5));
      arm.poleWorld.set(arm.side * 1.48, 0.04 + breath * 0.05, -0.52);

      solveTwoBoneElbow(
        arm.shoulderWorld,
        arm.currentWorld,
        arm.poleWorld,
        UPPER_LEN,
        LOWER_LEN,
        arm.elbowWorld
      );

      alignSegmentMesh(arm.upperMesh, arm.shoulderWorld, arm.elbowWorld);
      alignSegmentMesh(arm.lowerMesh, arm.elbowWorld, arm.currentWorld);
      arm.elbowJoint.position.copy(arm.elbowWorld);

      // Orient wrist caliper prongs smoothly toward the specimen core
      arm.wristGroup.position.copy(arm.currentWorld);
      _armFocus.copy(scrubTargetWorld || specCenter);
      _wristDir.subVectors(_armFocus, arm.currentWorld);
      if (_wristDir.lengthSq() > 1e-5) {
        _wristDir.normalize();
        arm.wristGroup.quaternion.setFromUnitVectors(_up, _wristDir);
      }

      // Caliper prongs pinch slightly tighter during compression & scrubbing
      const pinch = 0.18 + conv * 0.18 + engineState.scrubEnergy * 0.14;
      arm.prongs.forEach((p, idx) => {
        p.children[0].rotation.z = pinch;
        p.rotation.y = Math.sin(elapsed * 2.2 + idx) * 0.05;
      });

      // Faint optical-tweezer calibration beam from wrist to specimen focus
      _gazeVec.copy(arm.currentWorld).lerp(_armFocus, 0.82);
      alignSegmentMesh(arm.beamMesh, arm.currentWorld, _gazeVec);
      arm.beamMat.color.copy(accentColor);
      arm.beamMat.opacity =
        engineState.phase === 'converged'
          ? 0.06
          : 0.12 + engineState.scrubEnergy * 0.22 + engineState.pruneFlash * 0.16;
    });
  }

  return {
    root,
    clickableMeshes,
    specimenGroup,
    headGroup,
    orreryGroup,
    update,
  };
}
