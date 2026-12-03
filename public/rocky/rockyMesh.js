import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.172.0/build/three.module.js';
import { DIGIT_SPECS, LIMB_COUNT } from './stability.js';

export const UPPER_LEN = 0.86;
export const LOWER_LEN = 0.96;
export const SHOULDER_RADIUS = 0.54;
export const SHOULDER_HEIGHT_OFFSET = 0.1;
export const STANCE_RADIUS = 1.56;
export const REST_BODY_HEIGHT = 1.12;

/** Deterministic PRNG for procedural rock & verdigris textures. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generate procedural cracked sandstone/terracotta + oxidized verdigris textures
 * matching Rocky's mineral carapace from the reference images.
 */
function createRockyTextures() {
  const size = 512;
  const rand = mulberry32(42071);

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');

  // Base terracotta-sandstone tone
  aCtx.fillStyle = '#8b5e3c';
  aCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#8a8a8a';
  bCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = '#d4d4d4'; // ~0.83 roughness
  rCtx.fillRect(0, 0, size, size);

  // Layered warm/dark mineral mottling
  const tones = ['#734b2e', '#9c6c47', '#6a4429', '#a97952', '#7e5435', '#5f3c24'];
  for (let i = 0; i < 420; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 8 + rand() * 34;
    aCtx.fillStyle = tones[Math.floor(rand() * tones.length)];
    aCtx.globalAlpha = 0.08 + rand() * 0.14;
    aCtx.beginPath();
    aCtx.arc(x, y, r, 0, Math.PI * 2);
    aCtx.fill();

    const bumpVal = Math.floor(110 + rand() * 55);
    bCtx.fillStyle = `rgb(${bumpVal},${bumpVal},${bumpVal})`;
    bCtx.globalAlpha = 0.15;
    bCtx.beginPath();
    bCtx.arc(x, y, r * 0.7, 0, Math.PI * 2);
    bCtx.fill();
  }

  // Fine sandstone speckle
  for (let i = 0; i < 2600; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const s = 1 + rand() * 2.2;
    const bright = rand() > 0.5;
    aCtx.fillStyle = bright ? '#ba8b64' : '#4a2e1b';
    aCtx.globalAlpha = 0.14;
    aCtx.fillRect(x, y, s, s);

    bCtx.fillStyle = bright ? '#b8b8b8' : '#585858';
    bCtx.globalAlpha = 0.22;
    bCtx.fillRect(x, y, s, s);
  }

  // Branching dark fracture cracks (iconic cracked carapace look)
  aCtx.globalAlpha = 1;
  bCtx.globalAlpha = 1;
  rCtx.globalAlpha = 1;

  for (let c = 0; c < 46; c++) {
    let x = rand() * size;
    let y = rand() * size;
    let angle = rand() * Math.PI * 2;
    const steps = 6 + Math.floor(rand() * 10);
    const width = 1.1 + rand() * 1.9;

    const pts = [[x, y]];
    for (let s = 0; s < steps; s++) {
      angle += (rand() - 0.5) * 1.15;
      const len = 10 + rand() * 20;
      x += Math.cos(angle) * len;
      y += Math.sin(angle) * len;
      pts.push([x, y]);
    }

    // Subtle light bevel next to crack
    aCtx.strokeStyle = 'rgba(186, 138, 96, 0.35)';
    aCtx.lineWidth = width + 1.4;
    aCtx.lineCap = 'round';
    aCtx.lineJoin = 'round';
    aCtx.beginPath();
    pts.forEach(([px, py], idx) => (idx === 0 ? aCtx.moveTo(px + 1, py + 1) : aCtx.lineTo(px + 1, py + 1)));
    aCtx.stroke();

    // Dark crack core
    aCtx.strokeStyle = 'rgba(42, 24, 13, 0.85)';
    aCtx.lineWidth = width;
    aCtx.beginPath();
    pts.forEach(([px, py], idx) => (idx === 0 ? aCtx.moveTo(px, py) : aCtx.lineTo(px, py)));
    aCtx.stroke();

    // Deep groove in bump map
    bCtx.strokeStyle = '#181818';
    bCtx.lineWidth = width + 0.8;
    bCtx.lineCap = 'round';
    bCtx.lineJoin = 'round';
    bCtx.beginPath();
    pts.forEach(([px, py], idx) => (idx === 0 ? bCtx.moveTo(px, py) : bCtx.lineTo(px, py)));
    bCtx.stroke();

    // Rougher inside crevices
    rCtx.strokeStyle = '#f2f2f2';
    rCtx.lineWidth = width + 1;
    rCtx.beginPath();
    pts.forEach(([px, py], idx) => (idx === 0 ? rCtx.moveTo(px, py) : rCtx.lineTo(px, py)));
    rCtx.stroke();
  }

  // Oxidized verdigris / copper-green mineral patches (subtle, organic)
  for (let v = 0; v < 22; v++) {
    const cx = rand() * size;
    const cy = rand() * size;
    const clusterR = 6 + rand() * 14;
    for (let d = 0; d < 7; d++) {
      const ox = cx + (rand() - 0.5) * clusterR * 1.4;
      const oy = cy + (rand() - 0.5) * clusterR * 1.4;
      const r = 2 + rand() * 6;
      aCtx.fillStyle = rand() > 0.35 ? '#529b82' : '#6cb99e';
      aCtx.globalAlpha = 0.28 + rand() * 0.25;
      aCtx.beginPath();
      aCtx.arc(ox, oy, r, 0, Math.PI * 2);
      aCtx.fill();

      rCtx.fillStyle = '#9a9a9a';
      rCtx.globalAlpha = 0.25;
      rCtx.beginPath();
      rCtx.arc(ox, oy, r, 0, Math.PI * 2);
      rCtx.fill();
    }
  }

  const albedoMap = new THREE.CanvasTexture(albedoCanvas);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.wrapS = THREE.RepeatWrapping;
  albedoMap.wrapT = THREE.RepeatWrapping;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;

  return { albedoMap, bumpMap, roughnessMap };
}

/**
 * Create a chiseled pentagonal stone carapace geometry matching Rocky's torso.
 */
function createCarapaceGeometry() {
  const base = new THREE.IcosahedronGeometry(0.62, 2);
  const geo = base.toNonIndexed();
  base.dispose();

  const pos = geo.attributes.position;
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const angle = Math.atan2(v.x, v.z);
    const horiz = Math.hypot(v.x, v.z);

    // 5-fold pentagonal ridge sculpting aligned with the 5 limb shoulders
    const penta = Math.cos(5 * (angle - (36 * Math.PI) / 180));
    const ridgeBoost = 1 + 0.085 * penta * (horiz / 0.62);

    // Subtle organic chiseled rock irregularity (deterministic from position)
    const rockNoise =
      Math.sin(v.x * 7.3 + v.y * 5.1) * Math.cos(v.z * 6.7 - v.y * 4.3) * 0.032;

    v.x *= ridgeBoost + rockNoise;
    v.z *= ridgeBoost + rockNoise;

    // Flatten dome slightly on top, taper lower belly toward the metallic vent
    if (v.y > 0) {
      v.y *= 0.86 + rockNoise * 0.8;
    } else {
      const bellyTaper = 1 - Math.min(0.32, Math.abs(v.y) * 0.42);
      v.x *= bellyTaper;
      v.z *= bellyTaper;
      v.y *= 0.92;
    }

    pos.setXYZ(i, v.x, v.y, v.z);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Create a faceted stone limb segment oriented along +Y from y=0 to y=length.
 */
function createLimbSegmentGeometry(length, rStart, rMid, rEnd, radialSegs = 6, seed = 1) {
  const rand = mulberry32(seed);
  const geo = new THREE.CylinderGeometry(rEnd, rStart, length, radialSegs, 3, false);
  // Shift so origin is at the proximal joint (y = 0) and extends to +Y (y = length)
  geo.translate(0, length * 0.5, 0);

  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  // Keep deterministic per-ring noise so vertices sharing a corner stay welded
  const ringNoise = [];
  for (let s = 0; s < radialSegs * 8; s++) ringNoise.push((rand() - 0.5) * 0.09);

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const t = Math.max(0, Math.min(1, v.y / length));
    // Bulge subtly in the middle like sculpted stone plates
    const bulge = Math.sin(t * Math.PI) * (rMid - (rStart + rEnd) * 0.5);
    const horiz = Math.hypot(v.x, v.z);
    if (horiz > 0.001) {
      const ang = Math.atan2(v.z, v.x);
      const bucket = Math.abs(Math.round((ang / (Math.PI * 2)) * radialSegs) + Math.round(t * 3) * radialSegs) % ringNoise.length;
      const scale = 1 + (bulge / horiz) + ringNoise[bucket];
      v.x *= scale;
      v.z *= scale;
    }
    pos.setXYZ(i, v.x, v.y, v.z);
  }

  const faceted = geo.toNonIndexed();
  geo.dispose();
  faceted.computeVertexNormals();
  return faceted;
}

/**
 * Exact analytical 2-bone Inverse Kinematics solver.
 * Returns the world/local elbow position E between shoulder S and target T,
 * bending toward poleDir (outward + upward).
 */
export function solveLimbIK(shoulder, target, L1, L2, poleDir, outElbow = new THREE.Vector3()) {
  const toTarget = new THREE.Vector3().subVectors(target, shoulder);
  const rawDist = toTarget.length();
  const minDist = Math.abs(L1 - L2) + 0.08;
  const maxDist = L1 + L2 - 0.015;
  const dist = Math.max(minDist, Math.min(maxDist, rawDist));

  const dir = rawDist > 0.0001 ? toTarget.clone().divideScalar(rawDist) : new THREE.Vector3(0, -1, 0);

  // Law of cosines for distance along dir from shoulder to elbow projection
  const cosAngle = (L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist);
  const clampedCos = Math.max(-1, Math.min(1, cosAngle));
  const along = L1 * clampedCos;
  const perp = Math.sqrt(Math.max(0, L1 * L1 - along * along));

  // Orthonormalize poleDir against dir
  const bend = poleDir.clone().addScaledVector(dir, -poleDir.dot(dir));
  if (bend.lengthSq() < 0.0001) {
    bend.set(0, 1, 0);
  } else {
    bend.normalize();
  }

  outElbow.copy(shoulder).addScaledVector(dir, along).addScaledVector(bend, perp);
  return outElbow;
}

const UP_AXIS = new THREE.Vector3(0, 1, 0);
const tmpDir = new THREE.Vector3();
const tmpQuat = new THREE.Quaternion();
const tmpPole = new THREE.Vector3();
const tmpElbow = new THREE.Vector3();

/**
 * Tag all meshes under an Object3D with digitId for raycasting.
 */
function tagDigitMeshes(obj, digitId) {
  obj.traverse((child) => {
    if (child.isMesh) {
      child.userData.digitId = digitId;
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
}

/**
 * Build Rocky's full 3D procedural rig:
 * - Pentagonal chiseled stone carapace + acoustic pores + metallic underside vent
 * - 5 articulated 2-bone limbs with carved stone bands, verdigris collars, and 3-prong claws
 * - Exposes updatePose() to drive body + all 5 limbs cleanly each frame
 */
export function createRockyRig() {
  const root = new THREE.Group();
  root.name = 'RockyRoot';

  const textures = createRockyTextures();

  const carapaceMat = new THREE.MeshStandardMaterial({
    map: textures.albedoMap,
    bumpMap: textures.bumpMap,
    bumpScale: 0.045,
    roughnessMap: textures.roughnessMap,
    roughness: 0.88,
    metalness: 0.08,
    flatShading: true,
  });

  const bandMat = new THREE.MeshStandardMaterial({
    color: 0x5c3e2a,
    bumpMap: textures.bumpMap,
    bumpScale: 0.03,
    roughness: 0.82,
    metalness: 0.1,
    flatShading: true,
  });

  const verdigrisMat = new THREE.MeshStandardMaterial({
    color: 0x539d83,
    bumpMap: textures.bumpMap,
    bumpScale: 0.02,
    roughness: 0.64,
    metalness: 0.18,
    flatShading: true,
  });

  const ventMat = new THREE.MeshStandardMaterial({
    color: 0x3b4046,
    roughness: 0.52,
    metalness: 0.42,
    flatShading: true,
  });

  const poreMat = new THREE.MeshStandardMaterial({
    color: 0x20150e,
    roughness: 0.95,
    metalness: 0.05,
  });

  // --- Body Group (moves/tilts with breathing and weight-shift) ---
  const bodyGroup = new THREE.Group();
  bodyGroup.position.set(0, REST_BODY_HEIGHT, 0);
  root.add(bodyGroup);

  const carapaceMesh = new THREE.Mesh(createCarapaceGeometry(), carapaceMat);
  carapaceMesh.castShadow = true;
  carapaceMesh.receiveShadow = true;
  bodyGroup.add(carapaceMesh);

  // Dark metallic-grey underside radiator vent (seen in Reference Image #1)
  const ventGeo = new THREE.CylinderGeometry(0.32, 0.24, 0.16, 5);
  const ventMesh = new THREE.Mesh(ventGeo, ventMat);
  ventMesh.position.set(0, -0.5, 0);
  ventMesh.rotation.y = (36 * Math.PI) / 180;
  ventMesh.castShadow = true;
  bodyGroup.add(ventMesh);

  // Subtle verdigris mineral flecks on upper carapace ridge
  const fleckGeo = new THREE.DodecahedronGeometry(0.065, 0);
  for (let i = 0; i < LIMB_COUNT; i++) {
    const a = DIGIT_SPECS[i].angle + (18 * Math.PI) / 180;
    const fleck = new THREE.Mesh(fleckGeo, verdigrisMat);
    fleck.position.set(Math.sin(a) * 0.48, 0.26, Math.cos(a) * 0.48);
    fleck.scale.set(1.1, 0.42, 0.9);
    fleck.lookAt(0, 0.5, 0);
    bodyGroup.add(fleck);
  }

  // Acoustic pore clusters on each pentagonal face (Reference Image #1)
  const poreGeo = new THREE.SphereGeometry(0.017, 6, 5);
  for (let i = 0; i < LIMB_COUNT; i++) {
    const faceAngle = DIGIT_SPECS[i].angle + (36 * Math.PI) / 180;
    const dirX = Math.sin(faceAngle);
    const dirZ = Math.cos(faceAngle);
    const tanX = Math.cos(faceAngle);
    const tanZ = -Math.sin(faceAngle);
    const offsets = [
      [-0.06, 0.08],
      [-0.02, 0.02],
      [-0.07, -0.04],
      [0.05, 0.05],
    ];
    for (const [ox, oy] of offsets) {
      const pore = new THREE.Mesh(poreGeo, poreMat);
      pore.position.set(dirX * 0.55 + tanX * ox, oy, dirZ * 0.55 + tanZ * ox);
      bodyGroup.add(pore);
    }
  }

  // --- 5 Articulated Limbs ---
  const limbs = [];
  const clickableMeshes = [];

  for (let i = 0; i < LIMB_COUNT; i++) {
    const spec = DIGIT_SPECS[i];
    const angle = spec.angle;
    const radialDir = new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle));

    // Each limb has its own cloned material so hover/active highlight is per-digit
    const limbMat = carapaceMat.clone();
    limbMat.emissive = new THREE.Color(0x000000);
    limbMat.emissiveIntensity = 0;

    const limbGroup = new THREE.Group();
    limbGroup.name = `Digit_${i}_${spec.name}`;
    root.add(limbGroup);

    // Shoulder socket attached to bodyGroup so it moves with the carapace
    const shoulderAnchor = new THREE.Object3D();
    shoulderAnchor.position.set(
      radialDir.x * SHOULDER_RADIUS,
      SHOULDER_HEIGHT_OFFSET,
      radialDir.z * SHOULDER_RADIUS
    );
    bodyGroup.add(shoulderAnchor);

    // Decorative verdigris mineral collar at the shoulder joint
    const collarGeo = new THREE.CylinderGeometry(0.145, 0.165, 0.11, 6);
    const collarMesh = new THREE.Mesh(collarGeo, verdigrisMat);
    collarMesh.position.copy(shoulderAnchor.position);
    collarMesh.quaternion.setFromUnitVectors(UP_AXIS, radialDir);
    collarMesh.userData.digitId = i;
    collarMesh.castShadow = true;
    bodyGroup.add(collarMesh);

    // Upper segment (shoulder -> elbow)
    const upperGroup = new THREE.Group();
    const upperMesh = new THREE.Mesh(
      createLimbSegmentGeometry(UPPER_LEN, 0.135, 0.15, 0.115, 6, 100 + i * 17),
      limbMat
    );
    upperGroup.add(upperMesh);

    // Carved stone wrap bands on upper arm (Reference Images #1, #2, #4)
    for (const bandY of [0.22, 0.34]) {
      const bandMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.146, 0.148, 0.065, 6), bandMat);
      bandMesh.position.y = bandY;
      upperGroup.add(bandMesh);
    }

    // Small verdigris mineral patch on upper segment
    const patchMesh = new THREE.Mesh(new THREE.DodecahedronGeometry(0.055, 0), verdigrisMat);
    patchMesh.position.set(0.09, UPPER_LEN * 0.58, 0.05);
    patchMesh.scale.set(0.55, 1.35, 0.75);
    upperGroup.add(patchMesh);

    tagDigitMeshes(upperGroup, i);
    limbGroup.add(upperGroup);

    // Elbow / knee knuckle
    const elbowMesh = new THREE.Mesh(new THREE.DodecahedronGeometry(0.125, 0), limbMat);
    elbowMesh.scale.set(1.05, 0.95, 1.05);
    tagDigitMeshes(elbowMesh, i);
    limbGroup.add(elbowMesh);

    // Lower segment (elbow -> wrist/foot)
    const lowerGroup = new THREE.Group();
    const lowerMesh = new THREE.Mesh(
      createLimbSegmentGeometry(LOWER_LEN - 0.14, 0.125, 0.135, 0.088, 5, 200 + i * 23),
      limbMat
    );
    lowerGroup.add(lowerMesh);

    // Subtle verdigris accent near elbow ridge on lower leg
    const kneePatch = new THREE.Mesh(new THREE.DodecahedronGeometry(0.045, 0), verdigrisMat);
    kneePatch.position.set(0.075, 0.18, 0.04);
    kneePatch.scale.set(0.5, 1.1, 0.7);
    lowerGroup.add(kneePatch);

    tagDigitMeshes(lowerGroup, i);
    limbGroup.add(lowerGroup);

    // 3-Prong Articulated Rocky Claw (closed/compact when planted, splayed when gesturing)
    const clawGroup = new THREE.Group();
    const wristMesh = new THREE.Mesh(new THREE.DodecahedronGeometry(0.082, 0), bandMat);
    clawGroup.add(wristMesh);

    const prongs = [];
    const prongGeo = createLimbSegmentGeometry(0.24, 0.048, 0.042, 0.018, 5, 300 + i * 31);
    for (let p = 0; p < 3; p++) {
      const pAngle = (p * Math.PI * 2) / 3;
      const prongPivot = new THREE.Group();
      prongPivot.rotation.y = pAngle;

      const prongMesh = new THREE.Mesh(prongGeo, limbMat);
      prongMesh.position.set(0.042, 0.01, 0);
      prongPivot.add(prongMesh);
      clawGroup.add(prongPivot);
      prongs.push({ pivot: prongPivot, mesh: prongMesh });
    }

    tagDigitMeshes(clawGroup, i);
    limbGroup.add(clawGroup);

    // Collect clickable meshes for raycasting
    limbGroup.traverse((child) => {
      if (child.isMesh) clickableMeshes.push(child);
    });
    clickableMeshes.push(collarMesh);

    limbs.push({
      id: i,
      spec,
      angle,
      radialDir,
      limbMat,
      shoulderAnchor,
      upperGroup,
      elbowMesh,
      lowerGroup,
      clawGroup,
      prongs,
      shoulderWorld: new THREE.Vector3(),
      elbowWorld: new THREE.Vector3(),
      currentTarget: new THREE.Vector3(
        radialDir.x * STANCE_RADIUS,
        0,
        radialDir.z * STANCE_RADIUS
      ),
      clawOpen: 0,
      highlight: 0,
    });
  }

  /**
   * Solve IK and update transforms for a single limb in world space.
   * @param {number} id Limb index 0..4
   * @param {THREE.Vector3} tipTarget Desired tip position in world space
   * @param {number} clawOpen 0 (closed/planted) .. 1 (open/splayed)
   * @param {number} wristSpin Optional axial spin for waving/celebrating
   * @param {THREE.Vector3} [customPole] Optional custom elbow bend direction
   */
  function updateLimbPose(id, tipTarget, clawOpen = 0, wristSpin = 0, customPole = null) {
    const limb = limbs[id];
    limb.currentTarget.copy(tipTarget);
    limb.clawOpen = clawOpen;

    // Get current world-space shoulder position (tracks body sway/tilt/walk)
    limb.shoulderAnchor.getWorldPosition(limb.shoulderWorld);

    // Default pole direction: outward along the limb's radial axis + strongly upward
    if (customPole) {
      tmpPole.copy(customPole).normalize();
    } else {
      tmpPole.set(limb.radialDir.x * 0.65, 1.0, limb.radialDir.z * 0.65).normalize();
    }

    solveLimbIK(limb.shoulderWorld, tipTarget, UPPER_LEN, LOWER_LEN, tmpPole, tmpElbow);
    limb.elbowWorld.copy(tmpElbow);

    // Upper segment: shoulder -> elbow
    limb.upperGroup.position.copy(limb.shoulderWorld);
    tmpDir.subVectors(tmpElbow, limb.shoulderWorld).normalize();
    tmpQuat.setFromUnitVectors(UP_AXIS, tmpDir);
    limb.upperGroup.quaternion.copy(tmpQuat);

    // Elbow knuckle
    limb.elbowMesh.position.copy(tmpElbow);
    limb.elbowMesh.quaternion.copy(tmpQuat);

    // Lower segment: elbow -> tipTarget (stop slightly short so claw sits at tipTarget)
    limb.lowerGroup.position.copy(tmpElbow);
    tmpDir.subVectors(tipTarget, tmpElbow).normalize();
    tmpQuat.setFromUnitVectors(UP_AXIS, tmpDir);
    limb.lowerGroup.quaternion.copy(tmpQuat);

    // Claw sits at the end of the lower segment
    const wristDist = Math.max(0.2, tmpElbow.distanceTo(tipTarget) - 0.14);
    limb.clawGroup.position.copy(tmpElbow).addScaledVector(tmpDir, wristDist);
    limb.clawGroup.quaternion.copy(tmpQuat);
    if (Math.abs(wristSpin) > 0.0001) {
      limb.clawGroup.rotateY(wristSpin);
    }

    // Articulated 3-prong claw splay:
    // Closed/tucked inward when planted on ground (0), splayed wide when gesturing (1)
    const splayAngle = -0.14 + clawOpen * 0.68;
    for (const prong of limb.prongs) {
      prong.mesh.rotation.z = -splayAngle;
    }
  }

  /**
   * Update subtle emissive mineral highlight for hovered/active limbs.
   */
  function setLimbHighlight(id, hoverAmount, activeAmount) {
    const limb = limbs[id];
    const targetEmissive = Math.max(hoverAmount * 0.14, activeAmount * 0.06);
    limb.highlight += (targetEmissive - limb.highlight) * 0.18;
    if (hoverAmount > 0.1) {
      limb.limbMat.emissive.setHex(0xc88a54); // subtle warm sandstone hover highlight
    } else {
      limb.limbMat.emissive.setHex(0x8a5c36); // very gentle warm stone sheen when active
    }
    limb.limbMat.emissiveIntensity = limb.highlight;
  }

  function dispose() {
    textures.albedoMap.dispose();
    textures.bumpMap.dispose();
    textures.roughnessMap.dispose();
    carapaceMat.dispose();
    bandMat.dispose();
    verdigrisMat.dispose();
    ventMat.dispose();
    poreMat.dispose();
    for (const l of limbs) l.limbMat.dispose();
  }

  return {
    root,
    bodyGroup,
    limbs,
    clickableMeshes,
    updateLimbPose,
    setLimbHighlight,
    dispose,
  };
}
