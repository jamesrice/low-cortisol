/**
 * Video-game-caliber 3D graphics for Winter Eagle:
 *  - Atmospheric GLSL Winter Sky Dome with Mie sun scattering & mist wisps
 *  - Volumetric Crepuscular God-Ray Light Shafts slicing through the canopy
 *  - Procedural Winter Birch & Dark Hardwood Cathedral Forest (4 curved 3D archetypes,
 *    procedural bark + 1024x1024 recursive fractal bare-twig bough sprays, instanced)
 *  - Articulated Sculpted Eagle Hero Rig (3-segment wings, 14 individually flexing 3D
 *    primary "finger" feathers, 26 secondary flight feathers, 9-feather rudder tail,
 *    backlit sun-translucency feather shader, and subtle wingtip mist ribbons)
 *  - Depth-of-Field Bokeh Snowfall (soft out-of-focus foreground lens bokeh + crisp flurries)
 */

import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.172.0/build/three.module.js';
import { createMulberry32 } from './eagleFlight.js';

export const ATMOSPHERE_PRESETS = {
  mist: {
    id: 'mist',
    label: 'Birch Mist',
    skyZenith: 0xc2ccd1,
    skyHorizon: 0x9aa8b0,
    skyNadir: 0x5c6a73,
    sunColor: 0xffffff,
    sunHalo: 0xe3eaee,
    fogColor: 0xaab6bc,
    fogDensity: 0.0175,
    keyColor: 0xf4f8fa,
    keyIntensity: 2.1,
    hemiSky: 0xd6e0e6,
    hemiGround: 0x3b4852,
    hemiIntensity: 0.95,
    rimColor: 0xdce8f0,
    rayColor: 0xebf2f6,
    rayOpacity: 0.18,
    snowColor: 0xf7fbff,
    groundColor: 0x87959e,
    trunkTintDark: 0x262f35,
    trunkTintBirch: 0x869299,
    twigColor: 0x222a30,
    sunDir: new THREE.Vector3(0.11, 0.37, -0.922).normalize(),
  },
  thaw: {
    id: 'thaw',
    label: 'Golden Thaw',
    skyZenith: 0xb7c0c7,
    skyHorizon: 0xd4beaa,
    skyNadir: 0x5d564f,
    sunColor: 0xfff5e0,
    sunHalo: 0xf6d8b0,
    fogColor: 0xb9aea3,
    fogDensity: 0.016,
    keyColor: 0xffe6c2,
    keyIntensity: 2.4,
    hemiSky: 0xe8dbce,
    hemiGround: 0x453c34,
    hemiIntensity: 0.92,
    rimColor: 0xffd9a6,
    rayColor: 0xffe6c0,
    rayOpacity: 0.22,
    snowColor: 0xfff8ef,
    groundColor: 0x91887f,
    trunkTintDark: 0x2b2522,
    trunkTintBirch: 0x8d8278,
    twigColor: 0x28221e,
    sunDir: new THREE.Vector3(0.13, 0.34, -0.931).normalize(),
  },
  dusk: {
    id: 'dusk',
    label: 'Blue Dusk',
    skyZenith: 0x455c78,
    skyHorizon: 0x6b839e,
    skyNadir: 0x1e2c3d,
    sunColor: 0xe8f3ff,
    sunHalo: 0xa2c4e8,
    fogColor: 0x526880,
    fogDensity: 0.0175,
    keyColor: 0xcce2ff,
    keyIntensity: 1.9,
    hemiSky: 0x8aaad0,
    hemiGround: 0x1d2938,
    hemiIntensity: 0.88,
    rimColor: 0xa8d4ff,
    rayColor: 0xaecff2,
    rayOpacity: 0.16,
    snowColor: 0xe6f3ff,
    groundColor: 0x465b70,
    trunkTintDark: 0x17202b,
    trunkTintBirch: 0x566c82,
    twigColor: 0x151d26,
    sunDir: new THREE.Vector3(0.1, 0.39, -0.915).normalize(),
  },
};

// ============================================================================
// 1. PROCEDURAL TEXTURES (Bark, 1024px Fractal Winter Twigs, Eagle Plumage)
// ============================================================================

function createBarkTextures(isBirch) {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const bCtx = bumpCanvas.getContext('2d');

  const rand = createMulberry32(isBirch ? 91823 : 33419);

  if (isBirch) {
    // Pale weathered silver-birch bark with horizontal dark lenticels & fissured knots
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, '#5a656d');
    grad.addColorStop(0.35, '#86929a');
    grad.addColorStop(0.65, '#9ba6ae');
    grad.addColorStop(1, '#58636b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, w, h);

    // Subtle papery horizontal peel bands
    for (let i = 0; i < 160; i++) {
      const y = rand() * h;
      const bandH = 2 + rand() * 8;
      const shade = Math.floor(110 + rand() * 55);
      ctx.fillStyle = `rgba(${shade}, ${shade + 6}, ${shade + 10}, ${0.12 + rand() * 0.18})`;
      ctx.fillRect(0, y, w, bandH);
    }

    // Dark horizontal birch lenticel dashes
    for (let i = 0; i < 340; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const len = 8 + rand() * 38;
      const thick = 1 + rand() * 2.8;
      ctx.fillStyle = `rgba(22, 28, 33, ${0.45 + rand() * 0.45})`;
      ctx.fillRect(x, y, len, thick);
      bCtx.fillStyle = `rgba(30, 30, 30, ${0.5 + rand() * 0.4})`;
      bCtx.fillRect(x, y, len, thick);
    }

    // Dark furrowed patches / knots
    for (let i = 0; i < 14; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const rw = 14 + rand() * 28;
      const rh = 10 + rand() * 32;
      ctx.fillStyle = `rgba(24, 30, 36, ${0.55 + rand() * 0.3})`;
      ctx.beginPath();
      ctx.ellipse(x, y, rw * 0.5, rh * 0.5, (rand() - 0.5) * 0.3, 0, Math.PI * 2);
      ctx.fill();
      bCtx.fillStyle = 'rgba(20,20,20,0.7)';
      bCtx.beginPath();
      bCtx.ellipse(x, y, rw * 0.5, rh * 0.5, 0, 0, Math.PI * 2);
      bCtx.fill();
    }
  } else {
    // Dark winter hardwood / furrowed charcoal-slate bark with frosty highlights
    ctx.fillStyle = '#242b31';
    ctx.fillRect(0, 0, w, h);
    bCtx.fillStyle = '#707070';
    bCtx.fillRect(0, 0, w, h);

    // Deep vertical furrowed ridges
    for (let i = 0; i < 220; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const segH = 40 + rand() * 140;
      const ridgeW = 2 + rand() * 6;
      const dark = rand() < 0.55;
      ctx.fillStyle = dark
        ? `rgba(12, 16, 20, ${0.42 + rand() * 0.38})`
        : `rgba(68, 79, 88, ${0.22 + rand() * 0.25})`;
      ctx.fillRect(x, y, ridgeW, segH);

      bCtx.fillStyle = dark ? 'rgba(24,24,24,0.65)' : 'rgba(200,200,200,0.5)';
      bCtx.fillRect(x, y, ridgeW, segH);
    }

    // Faint frost rime vertical streaks on windward side
    for (let i = 0; i < 55; i++) {
      const x = w * 0.25 + rand() * w * 0.5;
      const y = rand() * h;
      ctx.fillStyle = `rgba(176, 192, 204, ${0.07 + rand() * 0.11})`;
      ctx.fillRect(x, y, 2 + rand() * 5, 18 + rand() * 65);
    }
  }

  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1.5, 4.5);
  map.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(1.5, 4.5);

  return { map, bumpMap };
}

/**
 * Generate an airy, lacy 1024x1024 botanical bare-winter-twig spray texture:
 * crisp fine skeletal branches with 75%+ open luminous sky breathing through,
 * matching the delicate wintry birch/aspen tracery in the reference image.
 */
function createTwigSprayTexture(seed = 7711) {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  const rand = createMulberry32(seed);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  function drawTwig(x, y, angle, length, width, depth) {
    if (depth <= 0 || length < 12 || width < 0.75) return;

    const segs = 3;
    let cx = x;
    let cy = y;
    let curAngle = angle;

    for (let s = 0; s < segs; s++) {
      const frac = (s + 1) / segs;
      const stepLen = length / segs;
      curAngle += (rand() - 0.5) * (0.2 + (5 - depth) * 0.04);
      const nx = cx + Math.cos(curAngle) * stepLen;
      const ny = cy + Math.sin(curAngle) * stepLen;
      const segW = Math.max(0.95, width * (1 - frac * 0.28));

      // Crisp dark skeletal twig
      ctx.strokeStyle = depth <= 2 ? '#293239' : '#1e262c';
      ctx.lineWidth = segW;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(nx, ny);
      ctx.stroke();

      // Delicate pale rime highlight on thicker twigs
      if (segW > 2.4) {
        ctx.strokeStyle = 'rgba(182, 198, 210, 0.26)';
        ctx.lineWidth = Math.max(0.8, segW * 0.24);
        ctx.beginPath();
        ctx.moveTo(cx, cy - segW * 0.35);
        ctx.lineTo(nx, ny - segW * 0.35);
        ctx.stroke();
      }

      // Open airy lateral forks (not clumped)
      if (s >= 1 && depth >= 2 && rand() < (depth >= 4 ? 0.85 : 0.62)) {
        const side = (s % 2 === 0 ? 1 : -1) * (rand() < 0.75 ? 1 : -1);
        const forkAngle = curAngle + side * (0.44 + rand() * 0.46);
        drawTwig(nx, ny, forkAngle, length * (0.52 + rand() * 0.2), segW * 0.62, depth - 1);
      }

      cx = nx;
      cy = ny;
    }

    // Open V-fork at tip
    const spreadA = -(0.32 + rand() * 0.36);
    const spreadB = 0.32 + rand() * 0.36;
    drawTwig(cx, cy, curAngle + spreadA, length * (0.62 + rand() * 0.16), width * 0.62, depth - 1);
    drawTwig(cx, cy, curAngle + spreadB, length * (0.6 + rand() * 0.16), width * 0.6, depth - 1);
  }

  // Graceful airy 3-limb bare winter bough (keeps ~78% transparent sky so mist shines through!)
  drawTwig(size * 0.5, size * 0.96, -Math.PI * 0.5 + (rand() - 0.5) * 0.08, 310, 8.2, 5);
  drawTwig(size * 0.49, size * 0.84, -Math.PI * 0.5 - 0.68, 240, 5.8, 4);
  drawTwig(size * 0.51, size * 0.84, -Math.PI * 0.5 + 0.68, 240, 5.8, 4);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Procedural eagle feather & plumage texture (overlapping covert scallops + fine vane barbs).
 */
function createPlumageTextures() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  // Deep golden-eagle / winter-raptor espresso-charcoal base
  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, '#1e1917');
  grad.addColorStop(0.55, '#2b2420');
  grad.addColorStop(1, '#3b312a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#707070';
  bCtx.fillRect(0, 0, size, size);

  // Layered feather rows (overlapping scallops)
  const rows = 14;
  const cols = 10;
  for (let r = 0; r < rows; r++) {
    const y = (r / rows) * size;
    const rh = (size / rows) * 1.45;
    const offset = (r % 2) * (size / cols) * 0.5;
    for (let c = -1; c <= cols; c++) {
      const x = (c / cols) * size + offset;
      const rw = (size / cols) * 1.08;

      // Individual feather gradient (dark shaft core, slightly warm-silver frost edge)
      const fGrad = ctx.createRadialGradient(x + rw * 0.5, y + rh * 0.25, 2, x + rw * 0.5, y + rh * 0.45, rw * 0.72);
      fGrad.addColorStop(0, '#191513');
      fGrad.addColorStop(0.76, '#2d2622');
      fGrad.addColorStop(0.95, '#4b4139');
      fGrad.addColorStop(1, 'rgba(130, 122, 114, 0.35)');
      ctx.fillStyle = fGrad;
      ctx.beginPath();
      ctx.ellipse(x + rw * 0.5, y + rh * 0.45, rw * 0.5, rh * 0.52, 0, 0, Math.PI * 2);
      ctx.fill();

      // Feather shaft (rachis)
      ctx.strokeStyle = 'rgba(16, 13, 12, 0.7)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x + rw * 0.5, y);
      ctx.lineTo(x + rw * 0.5, y + rh * 0.9);
      ctx.stroke();

      // Bump scallop ridge
      bCtx.strokeStyle = 'rgba(220, 220, 220, 0.45)';
      bCtx.lineWidth = 2;
      bCtx.beginPath();
      bCtx.arc(x + rw * 0.5, y + rh * 0.45, rw * 0.48, 0.15 * Math.PI, 0.85 * Math.PI);
      bCtx.stroke();
    }
  }

  // Fine barb striations across entire texture
  ctx.strokeStyle = 'rgba(255, 245, 232, 0.045)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 420; i++) {
    const x = (i / 420) * size;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 14, size);
    ctx.stroke();
  }

  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;

  return { map, bumpMap };
}

// ============================================================================
// 2. GEOMETRY MERGE UTILITY (Zero external addon dependencies)
// ============================================================================

function mergeNonIndexedGeometries(geometries) {
  let totalVerts = 0;
  const normalized = [];

  for (let i = 0; i < geometries.length; i++) {
    const g = geometries[i].index ? geometries[i].toNonIndexed() : geometries[i].clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) {
      const count = g.attributes.position.count;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    totalVerts += g.attributes.position.count;
    normalized.push(g);
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);

  let vOffset = 0;
  for (let i = 0; i < normalized.length; i++) {
    const g = normalized[i];
    const count = g.attributes.position.count;
    positions.set(g.attributes.position.array, vOffset * 3);
    normals.set(g.attributes.normal.array, vOffset * 3);
    uvs.set(g.attributes.uv.array, vOffset * 2);
    vOffset += count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return merged;
}

/**
 * Create a curved, organically tapered 3D limb/trunk tube along a CatmullRomCurve3.
 */
function createTaperedBranchGeometry(points, rStart, rEnd, tubularSegments, radialSegments, uvRepeatY = 1) {
  const curve = new THREE.CatmullRomCurve3(points);
  const frames = curve.computeFrenetFrames(tubularSegments, false);
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  const P = new THREE.Vector3();
  const N = new THREE.Vector3();
  const B = new THREE.Vector3();
  const v = new THREE.Vector3();

  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    curve.getPointAt(t, P);
    N.copy(frames.normals[i]);
    B.copy(frames.binormals[i]);

    // Subtle root flare near base + graceful organic taper
    const flare = i === 0 ? 1.28 : i === 1 ? 1.09 : 1.0;
    const radius = (rStart + (rEnd - rStart) * Math.pow(t, 0.85)) * flare;

    for (let j = 0; j <= radialSegments; j++) {
      const u = j / radialSegments;
      const theta = u * Math.PI * 2;
      const sin = Math.sin(theta);
      const cos = -Math.cos(theta);

      v.x = cos * N.x + sin * B.x;
      v.y = cos * N.y + sin * B.y;
      v.z = cos * N.z + sin * B.z;
      v.normalize();

      positions.push(P.x + radius * v.x, P.y + radius * v.y, P.z + radius * v.z);
      normals.push(v.x, v.y, v.z);
      uvs.push(u, t * uvRepeatY);
    }
  }

  const stride = radialSegments + 1;
  for (let i = 0; i < tubularSegments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Create a curved, intersecting 3D twig-spray cluster card positioned at a branch node.
 */
function createTwigSprayCard(origin, dir, upHint, width, height) {
  // Two slightly crossed curved quads for rich 3D parallax from every camera angle
  const geos = [];
  const forward = dir.clone().normalize();
  const side = new THREE.Vector3().crossVectors(forward, upHint).normalize();
  if (side.lengthSq() < 0.01) side.set(1, 0, 0);
  const up = new THREE.Vector3().crossVectors(side, forward).normalize();

  for (let k = 0; k < 2; k++) {
    const plane = new THREE.PlaneGeometry(width, height, 2, 2);
    // Shift pivot to bottom edge so twig spray grows out of the branch tip
    plane.translate(0, height * 0.44, 0);

    // Gentle organic cup curvature so cards never look flat
    const pos = plane.attributes.position;
    for (let v = 0; v < pos.count; v++) {
      const px = pos.getX(v);
      const py = pos.getY(v);
      const bend = -0.14 * (px * px / Math.max(0.1, width * width)) - 0.08 * (py / Math.max(0.1, height));
      pos.setZ(v, bend * width);
    }
    plane.computeVertexNormals();

    // Rotate second card by ~62° around the branch growth axis
    const rotAngle = k === 0 ? 0 : 1.08;
    const qSpin = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotAngle);
    const basis = new THREE.Matrix4().makeBasis(side, forward, up);
    const qOrient = new THREE.Quaternion().setFromRotationMatrix(basis).multiply(qSpin);

    const m = new THREE.Matrix4().compose(origin, qOrient, new THREE.Vector3(1, 1, 1));
    plane.applyMatrix4(m);
    geos.push(plane);
  }
  return geos;
}

/**
 * Build one of 4 towering winter birch/hardwood tree archetypes:
 * returns { woodGeo, twigGeo } ready for high-performance InstancedMesh rendering.
 */
function buildTreeArchetype(variantIndex) {
  const rand = createMulberry32(5510 + variantIndex * 997);
  const woodParts = [];
  const twigParts = [];

  const totalHeight = 28 + variantIndex * 2.4 + rand() * 3.5;
  const baseR = 0.42 + rand() * 0.14;
  const topR = 0.075 + rand() * 0.03;

  // Curving towering cathedral trunk (6 control points)
  const trunkPts = [];
  let tx = 0;
  let tz = 0;
  for (let s = 0; s <= 5; s++) {
    const frac = s / 5;
    if (s > 0) {
      tx += (rand() - 0.5) * 1.15;
      tz += (rand() - 0.5) * 1.15;
    }
    trunkPts.push(new THREE.Vector3(tx, frac * totalHeight, tz));
  }
  const trunkCurve = new THREE.CatmullRomCurve3(trunkPts);
  woodParts.push(createTaperedBranchGeometry(trunkPts, baseR, topR, 14, 7, 4.5));

  // Primary limbs bursting from 30% up to 96% height, arching gracefully outward & upward
  const branchCount = 10 + (variantIndex % 3) * 2;
  const upVec = new THREE.Vector3(0, 1, 0);

  for (let b = 0; b < branchCount; b++) {
    const t = 0.28 + (b / Math.max(1, branchCount - 1)) * 0.68 + (rand() - 0.5) * 0.04;
    const safeT = Math.max(0.24, Math.min(0.97, t));
    const origin = trunkCurve.getPointAt(safeT);
    const parentR = baseR + (topR - baseR) * Math.pow(safeT, 0.85);

    // Golden-angle azimuth distribution so silhouettes look rich from every angle
    const az = b * 2.39996 + variantIndex * 1.1 + (rand() - 0.5) * 0.45;
    const reach = (4.6 + rand() * 4.2) * (1.12 - safeT * 0.42);
    const rise = reach * (0.42 + rand() * 0.48);

    const dirX = Math.cos(az);
    const dirZ = Math.sin(az);

    const p0 = origin.clone();
    const p1 = origin
      .clone()
      .add(new THREE.Vector3(dirX * reach * 0.38, rise * 0.42 + (rand() - 0.3) * 0.6, dirZ * reach * 0.38));
    const p2 = origin
      .clone()
      .add(new THREE.Vector3(dirX * reach * 0.75 + (rand() - 0.5) * 0.7, rise * 0.78, dirZ * reach * 0.75 + (rand() - 0.5) * 0.7));
    const p3 = origin
      .clone()
      .add(new THREE.Vector3(dirX * reach, rise * (0.95 + rand() * 0.2), dirZ * reach));

    const bR0 = Math.max(0.055, parentR * (0.52 + rand() * 0.16));
    const bR1 = Math.max(0.018, bR0 * 0.22);
    woodParts.push(createTaperedBranchGeometry([p0, p1, p2, p3], bR0, bR1, 6, 4, 1.8));

    // Attach 2 secondary 3D forks per primary limb
    for (let sf = 0; sf < 2; sf++) {
      const fBase = sf === 0 ? p1.clone().lerp(p2, 0.45) : p2.clone();
      const fAz = az + (sf === 0 ? 1 : -1) * (0.52 + rand() * 0.45);
      const fReach = reach * (0.38 + rand() * 0.22);
      const fRise = fReach * (0.35 + rand() * 0.48);
      const fp1 = fBase
        .clone()
        .add(new THREE.Vector3(Math.cos(fAz) * fReach * 0.52, fRise * 0.55, Math.sin(fAz) * fReach * 0.52));
      const fp2 = fBase
        .clone()
        .add(new THREE.Vector3(Math.cos(fAz) * fReach, fRise, Math.sin(fAz) * fReach));

      woodParts.push(createTaperedBranchGeometry([fBase, fp1, fp2], bR0 * 0.46, 0.014, 4, 3, 1.0));

      // Lacy 1024px bare-winter-twig spray at secondary fork tip
      const fDir = fp2.clone().sub(fp1).normalize();
      const spraySize = 3.4 + rand() * 2.2;
      twigParts.push(...createTwigSprayCard(fp1.clone().lerp(fp2, 0.55), fDir, upVec, spraySize, spraySize * 1.05));
    }

    // Lush bare-twig crown spray at primary limb tip
    const tipDir = p3.clone().sub(p2).normalize();
    const tipSize = 4.2 + rand() * 2.4;
    twigParts.push(...createTwigSprayCard(p2.clone().lerp(p3, 0.45), tipDir, upVec, tipSize, tipSize * 1.1));
  }

  // Crown apex twig sprays arching gently into the sky
  const crownTop = trunkCurve.getPointAt(0.98);
  for (let c = 0; c < 3; c++) {
    const cAz = (c / 3) * Math.PI * 2 + rand() * 0.6;
    const cDir = new THREE.Vector3(Math.cos(cAz) * 0.45, 0.9, Math.sin(cAz) * 0.45).normalize();
    const cSize = 4.8 + rand() * 2.0;
    twigParts.push(...createTwigSprayCard(crownTop.clone().add(new THREE.Vector3(0, -1.2, 0)), cDir, new THREE.Vector3(1, 0, 0), cSize, cSize * 1.15));
  }

  return {
    woodGeo: mergeNonIndexedGeometries(woodParts),
    twigGeo: mergeNonIndexedGeometries(twigParts),
  };
}

// ============================================================================
// 3. ATMOSPHERE: WINTER SKY DOME, VOLUMETRIC GOD-RAYS, FOREST & SNOW BOKEH
// ============================================================================

export function createWinterSkyAndRays(preset = ATMOSPHERE_PRESETS.mist) {
  const group = new THREE.Group();

  // --- GLSL Atmospheric Sky Dome with Mie Sun Scattering & Winter Mist ---
  const skyUniforms = {
    uTime: { value: 0 },
    uZenith: { value: new THREE.Color(preset.skyZenith) },
    uHorizon: { value: new THREE.Color(preset.skyHorizon) },
    uNadir: { value: new THREE.Color(preset.skyNadir) },
    uSunColor: { value: new THREE.Color(preset.sunColor) },
    uSunHalo: { value: new THREE.Color(preset.sunHalo) },
    uSunDir: { value: preset.sunDir.clone() },
  };

  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: skyUniforms,
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uNadir;
      uniform vec3 uSunColor;
      uniform vec3 uSunHalo;
      uniform vec3 uSunDir;
      varying vec3 vWorldDir;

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

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p = p * 2.04 + vec2(13.1, 7.7);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 d = normalize(vWorldDir);
        float h = d.y;

        // Cold vertical winter sky gradient
        vec3 col = h >= 0.0
          ? mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.55))
          : mix(uHorizon, uNadir, pow(clamp(-h, 0.0, 1.0), 0.72));

        // Soft drifting winter stratus mist veils
        vec2 mistUv = d.xz / (abs(d.y) + 0.42) * 1.4 + vec2(uTime * 0.008, -uTime * 0.012);
        float mist = fbm(mistUv);
        col = mix(col, mix(uHorizon, uSunHalo, 0.55), smoothstep(0.32, 0.82, mist) * 0.24 * smoothstep(-0.15, 0.35, h));

        // Pale winter sun orb + lush Mie forward-scattering misty aureole (exact photo presence!)
        float sunDot = max(dot(d, normalize(uSunDir)), 0.0);
        float wideAureole = pow(sunDot, 2.8) * 0.56;
        float midBloom = pow(sunDot, 16.0) * 0.85;
        float softDisk = smoothstep(0.992, 0.9975, sunDot) * 1.45;
        float coreGlare = pow(sunDot, 90.0) * 0.95;

        // Subtle mist crossing in front of the sun disk
        float sunMist = 0.88 + 0.12 * fbm(d.xy * 6.5 + vec2(uTime * 0.015, 0.0));
        col += uSunHalo * wideAureole * sunMist;
        col += mix(uSunHalo, uSunColor, 0.78) * midBloom * sunMist;
        col += uSunColor * (softDisk + coreGlare);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(240, 32, 24), skyMat);
  group.add(skyDome);

  // --- Volumetric Crepuscular God-Ray Shafts radiating from the winter sun ---
  const rayUniforms = {
    uTime: { value: 0 },
    uColor: { value: new THREE.Color(preset.rayColor) },
    uOpacity: { value: preset.rayOpacity },
  };

  const rayMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false,
    uniforms: rayUniforms,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vViewFade;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vec3 n = normalize(normalMatrix * normal);
        vec3 v = normalize(-mvPos.xyz);
        vViewFade = smoothstep(0.05, 0.55, abs(dot(n, v)));
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying float vViewFade;

      void main() {
        // Tapered soft beam from sun apex (vUv.y = 1) down into misty woodland (vUv.y = 0)
        float radial = sin(vUv.x * 3.14159265);
        radial = pow(max(radial, 0.0), 1.85);
        float vertical = smoothstep(0.0, 0.28, vUv.y) * smoothstep(1.0, 0.42, vUv.y);
        float streak = 0.62
          + 0.24 * sin(vUv.x * 19.0 + uTime * 0.22)
          + 0.14 * sin(vUv.x * 37.0 - uTime * 0.16);
        float alpha = radial * vertical * streak * vViewFade * uOpacity;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });

  const rayGroup = new THREE.Group();
  const rayAngles = [-0.52, -0.34, -0.18, -0.04, 0.1, 0.24, 0.4, 0.56];
  for (let i = 0; i < rayAngles.length; i++) {
    const w = 12 + (i % 3) * 5;
    const h = 76 + (i % 2) * 16;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, h, 1, 1), rayMat);
    const spread = rayAngles[i];
    plane.position.set(spread * 28, -22, -10 - (i % 3) * 14);
    plane.rotation.z = -spread * 0.58 - 0.12;
    plane.rotation.y = (i - 3.5) * 0.14;
    rayGroup.add(plane);
  }
  group.add(rayGroup);

  function update(time, cameraPos, sunDir) {
    skyUniforms.uTime.value = time;
    rayUniforms.uTime.value = time;
    skyDome.position.copy(cameraPos);
    // Anchor god-ray emitter high ahead toward the sun relative to camera so shafts stream continuously
    rayGroup.position.set(
      cameraPos.x + sunDir.x * 95,
      cameraPos.y + sunDir.y * 95 + 16,
      cameraPos.z + sunDir.z * 95
    );
  }

  function applyPreset(p) {
    skyUniforms.uZenith.value.setHex(p.skyZenith);
    skyUniforms.uHorizon.value.setHex(p.skyHorizon);
    skyUniforms.uNadir.value.setHex(p.skyNadir);
    skyUniforms.uSunColor.value.setHex(p.sunColor);
    skyUniforms.uSunHalo.value.setHex(p.sunHalo);
    skyUniforms.uSunDir.value.copy(p.sunDir);
    rayUniforms.uColor.value.setHex(p.rayColor);
    rayUniforms.uOpacity.value = p.rayOpacity;
  }

  return { group, update, applyPreset };
}

/**
 * Build the endless instanced winter birch & hardwood forest + snowy woodland floor.
 */
export function createWinterForest(corridor, preset = ATMOSPHERE_PRESETS.mist) {
  const group = new THREE.Group();

  const barkDark = createBarkTextures(false);
  const barkBirch = createBarkTextures(true);
  const twigTexA = createTwigSprayTexture(7711);
  const twigTexB = createTwigSprayTexture(4429);

  const woodMatDark = new THREE.MeshStandardMaterial({
    map: barkDark.map,
    bumpMap: barkDark.bumpMap,
    bumpScale: 0.08,
    color: new THREE.Color(preset.trunkTintDark),
    roughness: 0.92,
    metalness: 0.02,
  });

  const woodMatBirch = new THREE.MeshStandardMaterial({
    map: barkBirch.map,
    bumpMap: barkBirch.bumpMap,
    bumpScale: 0.06,
    color: new THREE.Color(preset.trunkTintBirch),
    roughness: 0.85,
    metalness: 0.02,
  });

  const twigMatA = new THREE.MeshLambertMaterial({
    map: twigTexA,
    color: new THREE.Color(preset.twigColor),
    alphaTest: 0.24,
    side: THREE.DoubleSide,
  });

  const twigMatB = new THREE.MeshLambertMaterial({
    map: twigTexB,
    color: new THREE.Color(preset.twigColor),
    alphaTest: 0.24,
    side: THREE.DoubleSide,
  });

  // Build 4 distinct curving 3D tree archetypes
  const archetypes = [
    buildTreeArchetype(0),
    buildTreeArchetype(1),
    buildTreeArchetype(2),
    buildTreeArchetype(3),
  ];

  // Bucket corridor trees by (variant 0..3, isBirch 0..1) into compact InstancedMeshes
  const buckets = [];
  for (let v = 0; v < 4; v++) {
    for (let b = 0; b < 2; b++) {
      const members = corridor.trees.filter((t) => t.variant === v && (t.isBirch ? 1 : 0) === b);
      if (members.length === 0) continue;

      const woodMesh = new THREE.InstancedMesh(
        archetypes[v].woodGeo,
        b === 1 ? woodMatBirch : woodMatDark,
        members.length
      );
      woodMesh.frustumCulled = false;

      const twigMesh = new THREE.InstancedMesh(
        archetypes[v].twigGeo,
        v % 2 === 0 ? twigMatA : twigMatB,
        members.length
      );
      twigMesh.frustumCulled = false;

      // Subtle per-instance luminance variation so adjacent trunks separate cleanly
      const c = new THREE.Color();
      for (let i = 0; i < members.length; i++) {
        const shade = b === 1 ? 0.84 + (i % 5) * 0.07 : 0.78 + (i % 5) * 0.09;
        c.setRGB(shade, shade, shade * 1.03);
        woodMesh.setColorAt(i, c);
        twigMesh.setColorAt(i, c);
      }
      if (woodMesh.instanceColor) woodMesh.instanceColor.needsUpdate = true;
      if (twigMesh.instanceColor) twigMesh.instanceColor.needsUpdate = true;

      group.add(woodMesh);
      group.add(twigMesh);
      buckets.push({ members, woodMesh, twigMesh });
    }
  }

  // --- Snowy Undulating Woodland Floor + Misty Ground Blanket ---
  const floorGeo = new THREE.PlaneGeometry(240, 260, 44, 44);
  floorGeo.rotateX(-Math.PI / 2);
  const fPos = floorGeo.attributes.position;
  for (let i = 0; i < fPos.count; i++) {
    const x = fPos.getX(i);
    const z = fPos.getZ(i);
    const hill =
      Math.sin(x * 0.07) * 1.15 +
      Math.cos(z * 0.05) * 0.85 +
      Math.sin((x + z) * 0.14) * 0.35 +
      Math.min(4.0, Math.abs(x) * 0.06);
    fPos.setY(i, hill - 2.4);
  }
  floorGeo.computeVertexNormals();
  const floorMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(preset.groundColor),
    roughness: 0.96,
    metalness: 0.0,
  });
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  group.add(floorMesh);

  // Reusable matrix helpers for zero-allocation per-frame updates
  const dummyObj = new THREE.Object3D();

  function update(time, eagleZ) {
    // Keep snowy woodland floor centered under the eagle's flight seamlessly
    floorMesh.position.z = Math.floor(eagleZ / 20) * 20 - 50;

    for (let bi = 0; bi < buckets.length; bi++) {
      const { members, woodMesh, twigMesh } = buckets[bi];
      for (let i = 0; i < members.length; i++) {
        const t = members[i];
        const sway = Math.sin(time * 0.65 + t.swayPhase) * 0.014;
        dummyObj.position.set(t.x, -2.1, t.z);
        dummyObj.rotation.set(t.leanZ + sway * 0.5, t.rotY, t.leanX + sway);
        dummyObj.scale.set(t.scale, t.scale * 1.06, t.scale);
        dummyObj.updateMatrix();
        woodMesh.setMatrixAt(i, dummyObj.matrix);
        twigMesh.setMatrixAt(i, dummyObj.matrix);
      }
      woodMesh.instanceMatrix.needsUpdate = true;
      twigMesh.instanceMatrix.needsUpdate = true;
    }
  }

  function applyPreset(p) {
    woodMatDark.color.setHex(p.trunkTintDark);
    woodMatBirch.color.setHex(p.trunkTintBirch);
    twigMatA.color.setHex(p.twigColor);
    twigMatB.color.setHex(p.twigColor);
    floorMat.color.setHex(p.groundColor);
  }

  return { group, update, applyPreset };
}

/**
 * Depth-of-Field Bokeh Snowfall:
 * Foreground flakes expand into soft luminous circular lens-bokeh discs (just like the
 * uploaded photo), midground flakes stay crisp & glistening, and distant flakes dissolve
 * smoothly into the silver fog.
 */
export function createBokehSnowField(count = 2200, preset = ATMOSPHERE_PRESETS.mist) {
  const rand = createMulberry32(8831);
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const phases = new Float32Array(count);
  const speeds = new Float32Array(count);

  const boxW = 38;
  const boxH = 28;
  const boxD = 54;

  for (let i = 0; i < count; i++) {
    positions[i * 3] = (rand() - 0.5) * boxW;
    positions[i * 3 + 1] = (rand() - 0.5) * boxH;
    positions[i * 3 + 2] = (rand() - 0.5) * boxD;
    // Mix of crisp midground winter flakes + lush foreground out-of-focus bokeh circles
    sizes[i] = rand() < 0.3 ? 1.55 + rand() * 1.45 : 0.72 + rand() * 0.85;
    phases[i] = rand() * Math.PI * 2;
    speeds[i] = 0.7 + rand() * 0.95;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

  const uniforms = {
    uColor: { value: new THREE.Color(preset.snowColor) },
    uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    uTime: { value: 0 },
  };

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms,
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aPhase;
      uniform float uPixelRatio;
      uniform float uTime;
      varying float vBokeh;
      varying float vAlpha;

      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        float dist = max(0.7, -mvPosition.z);

        // Near camera (< 9.0 units): cinematic out-of-focus soft snow bokeh discs!
        float nearDefocus = 1.0 - smoothstep(1.2, 9.2, dist);
        vBokeh = nearDefocus;

        float basePx = (48.0 * aSize / dist) * uPixelRatio;
        float bokehBoost = nearDefocus * 30.0 * aSize * uPixelRatio;
        gl_PointSize = clamp(basePx + bokehBoost, 2.2, 62.0 * uPixelRatio);

        // Fade smoothly right at the lens clip plane and far in the silver mist
        float nearFade = smoothstep(0.6, 1.8, dist);
        float farFade = 1.0 - smoothstep(22.0, 46.0, dist);
        float twinkle = 0.84 + 0.16 * sin(uTime * 2.2 + aPhase);
        vAlpha = nearFade * farFade * twinkle * mix(0.92, 0.52, nearDefocus);

        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying float vBokeh;
      varying float vAlpha;

      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float r = length(c);
        if (r > 0.5) discard;

        // Crisp glowing snow core in midground vs silky Gaussian bokeh disc near lens
        float sharpDisc = 1.0 - smoothstep(0.16, 0.48, r);
        float softBokeh = 1.0 - smoothstep(0.06, 0.5, r);
        // Subtle optical lens bokeh ring highlight
        float bokehRing = smoothstep(0.24, 0.41, r) * (1.0 - smoothstep(0.41, 0.5, r)) * 0.25;
        float shape = mix(sharpDisc, softBokeh * 0.82 + bokehRing, vBokeh);

        gl_FragColor = vec4(uColor, shape * vAlpha);
      }
    `,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;

  function update(dt, time, anchorPos, eagleVx, eagleVy) {
    uniforms.uTime.value = time;
    const pos = geo.attributes.position.array;
    const halfW = boxW * 0.5;
    const halfH = boxH * 0.5;
    const halfD = boxD * 0.5;

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const ph = phases[i];
      const sp = speeds[i];

      // Gentle falling winter snow + subtle sideways drift
      pos[i3] += (Math.sin(time * 0.9 + ph) * 0.65 - eagleVx * 0.08) * dt;
      pos[i3 + 1] -= (1.35 * sp + eagleVy * 0.04) * dt;
      pos[i3 + 2] += Math.cos(time * 0.7 + ph) * 0.35 * dt;

      // Wrap smoothly around moving camera/eagle anchor box
      let dx = pos[i3] - anchorPos.x;
      let dy = pos[i3 + 1] - anchorPos.y;
      let dz = pos[i3 + 2] - (anchorPos.z - 14);

      if (dx > halfW) pos[i3] -= boxW;
      else if (dx < -halfW) pos[i3] += boxW;

      if (dy > halfH) pos[i3 + 1] -= boxH;
      else if (dy < -halfH) pos[i3 + 1] += boxH;

      if (dz > halfD) pos[i3 + 2] -= boxD;
      else if (dz < -halfD) pos[i3 + 2] += boxD;
    }
    geo.attributes.position.needsUpdate = true;
  }

  function applyPreset(p) {
    uniforms.uColor.value.setHex(p.snowColor);
  }

  return { points, update, applyPreset };
}

// ============================================================================
// 4. ARTICULATED SCULPTED EAGLE HERO RIG
// ============================================================================

/**
 * Create a single sculpted 3D flight feather geometry with realistic airfoil camber,
 * pointed tip taper, and subtle rachis ridge.
 * Handles left/right mirroring cleanly WITH proper triangle winding so normals never invert!
 */
function createFeatherGeometry(length, width, camber = 0.045, mirror = 1) {
  const segL = 7;
  const segW = 2;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= segL; i++) {
    const u = i / segL;
    const profile =
      u < 0.14
        ? 0.28 + (u / 0.14) * 0.72
        : Math.sin(Math.pow(1 - (u - 0.14) / 0.86, 0.7) * Math.PI * 0.5);
    const halfW = width * 0.5 * Math.max(0.06, profile);
    const sweepZ = Math.pow(u, 1.7) * width * 0.26;
    const archY = Math.sin(u * Math.PI) * camber;

    for (let j = 0; j <= segW; j++) {
      const v = j / segW;
      const localZ = (v - 0.5) * 2 * halfW + sweepZ;
      const ridgeY = (1 - Math.abs(v - 0.5) * 2) * (width * 0.065);
      positions.push(mirror * u * length, archY + ridgeY, localZ);
      uvs.push(u, v);
    }
  }

  const stride = segW + 1;
  for (let i = 0; i < segL; i++) {
    for (let j = 0; j < segW; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      if (mirror >= 0) {
        indices.push(a, b, d, b, c, d);
      } else {
        indices.push(a, d, b, b, d, c);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Create a sculpted 3D cambered airfoil wing section (coverts + muscular leading edge).
 * Properly preserves outward-facing normals for both right (+1) and left (-1) wings!
 */
function createAirfoilSegmentGeometry(
  spanLen,
  chordRoot,
  chordTip,
  thicknessRoot,
  thicknessTip,
  sweepZ,
  mirror = 1,
  bowZ = 0
) {
  const segX = 10;
  const segC = 10;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= segX; i++) {
    const u = i / segX;
    const x = mirror * u * spanLen;
    const chord = chordRoot + (chordTip - chordRoot) * u;
    const thick = thicknessRoot + (thicknessTip - thicknessRoot) * u;
    const organicBow = Math.sin(u * Math.PI) * bowZ;
    const zLead = -chord * 0.36 + sweepZ * u + organicBow;

    for (let j = 0; j <= segC; j++) {
      const v = j / segC;
      const ang = v * Math.PI * 2;
      const cPos = 0.5 * (1 - Math.cos(ang));
      const camberY = Math.sin(cPos * Math.PI) * chord * 0.085;
      const envelope = Math.sin(ang) * Math.pow(1 - cPos * 0.72, 0.75) * thick * 0.5;

      const z = zLead + cPos * chord;
      const y = camberY + envelope;

      positions.push(x, y, z);
      uvs.push(u, v);
    }
  }

  const stride = segC + 1;
  for (let i = 0; i < segX; i++) {
    for (let j = 0; j < segC; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      if (mirror >= 0) {
        indices.push(a, d, b, b, d, c);
      } else {
        indices.push(a, b, d, b, c, d);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Custom backlit subsurface + silver rim enhancement on eagle plumage materials so
 * feathers glow softly along their silhouette edges when crossing the pale winter sun!
 */
function enhanceFeatherMaterial(material, sunUniforms, translucency = 0.42) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSunDir = sunUniforms.uSunDir;
    shader.uniforms.uRimColor = sunUniforms.uRimColor;
    shader.uniforms.uTranslucency = { value: translucency };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vFeatherWorldPos;
         varying vec3 vFeatherWorldNormal;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vFeatherWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
         vFeatherWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform vec3 uSunDir;
         uniform vec3 uRimColor;
         uniform float uTranslucency;
         varying vec3 vFeatherWorldPos;
         varying vec3 vFeatherWorldNormal;`
      )
      .replace(
        '#include <dithering_fragment>',
        `vec3 fViewDir = normalize(cameraPosition - vFeatherWorldPos);
         vec3 fNormal = normalize(vFeatherWorldNormal);
         if (!gl_FrontFacing) fNormal = -fNormal;
         // Subtle atmospheric edge rim & sun-orb proximity light-wrap (like the eagle's sunlit right wing!)
         float fresnel = pow(1.0 - max(dot(fNormal, fViewDir), 0.0), 3.2);
         float sunDot = max(dot(-fViewDir, normalize(uSunDir)), 0.0);
         float sunProximity = smoothstep(0.965, 0.9985, sunDot);
         float sunRim = max(dot(fNormal, normalize(uSunDir)) * 0.5 + 0.5, 0.0);
         vec3 rimGlow = uRimColor * (fresnel * (0.05 + 0.12 * sunRim) + sunProximity * uTranslucency * 0.85);
         gl_FragColor.rgb = mix(gl_FragColor.rgb + rimGlow, uRimColor, sunProximity * 0.34);
         #include <dithering_fragment>`
      );
  };
  return material;
}

export function createEagleRig(preset = ATMOSPHERE_PRESETS.mist) {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const plumage = createPlumageTextures();
  const sunUniforms = {
    uSunDir: { value: preset.sunDir.clone() },
    uRimColor: { value: new THREE.Color(preset.rimColor) },
  };

  const bodyMat = enhanceFeatherMaterial(
    new THREE.MeshStandardMaterial({
      map: plumage.map,
      bumpMap: plumage.bumpMap,
      bumpScale: 0.028,
      color: 0x2a2624,
      roughness: 0.88,
      metalness: 0.02,
    }),
    sunUniforms,
    0.18
  );

  const wingCovertMat = enhanceFeatherMaterial(
    new THREE.MeshStandardMaterial({
      map: plumage.map,
      bumpMap: plumage.bumpMap,
      bumpScale: 0.032,
      color: 0x242120,
      roughness: 0.85,
      metalness: 0.02,
      side: THREE.DoubleSide,
    }),
    sunUniforms,
    0.26
  );

  const flightFeatherMat = enhanceFeatherMaterial(
    new THREE.MeshStandardMaterial({
      map: plumage.map,
      bumpMap: plumage.bumpMap,
      bumpScale: 0.025,
      color: 0x1d1a19,
      roughness: 0.82,
      metalness: 0.02,
      side: THREE.DoubleSide,
    }),
    sunUniforms,
    0.42
  );

  const headPlumageMat = enhanceFeatherMaterial(
    new THREE.MeshStandardMaterial({
      map: plumage.map,
      color: 0x352e2a,
      roughness: 0.86,
      metalness: 0.02,
    }),
    sunUniforms,
    0.2
  );

  const beakMat = new THREE.MeshStandardMaterial({
    color: 0x8f7748,
    roughness: 0.36,
    metalness: 0.12,
  });

  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0xd9a13b,
    emissive: 0x4a2f08,
    roughness: 0.14,
    metalness: 0.1,
  });

  // --- Sculpted Streamlined Raptor Fuselage (facing -Z) ---
  const torsoPts = [
    new THREE.Vector2(0.01, -0.84), // sleek tapered tail root
    new THREE.Vector2(0.09, -0.62),
    new THREE.Vector2(0.17, -0.34),
    new THREE.Vector2(0.24, -0.02), // sculpted chest
    new THREE.Vector2(0.23, 0.28),  // muscular shoulders
    new THREE.Vector2(0.16, 0.5),   // base of neck
    new THREE.Vector2(0.07, 0.64),
    new THREE.Vector2(0.01, 0.7),
  ];
  const torsoGeo = new THREE.LatheGeometry(torsoPts, 18);
  torsoGeo.rotateX(-Math.PI / 2); // +Y becomes -Z (head forward toward -Z)
  torsoGeo.scale(1.12, 0.76, 1.0);
  const torsoMesh = new THREE.Mesh(torsoGeo, bodyMat);
  bodyPivot.add(torsoMesh);

  // Subtle sculpted upper mantle / shoulder fairing blending into wings
  const mantleGeo = new THREE.SphereGeometry(0.26, 16, 12);
  mantleGeo.scale(1.38, 0.52, 1.48);
  const mantleMesh = new THREE.Mesh(mantleGeo, bodyMat);
  mantleMesh.position.set(0, 0.05, -0.14);
  bodyPivot.add(mantleMesh);

  // Tucked feathered legs & dark talons under the lower abdomen
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.34, 8), bodyMat);
    leg.rotation.x = Math.PI * 0.56;
    leg.position.set(side * 0.11, -0.13, 0.24);
    bodyPivot.add(leg);
  }

  // --- Articulated Neck & Proud Raptor Head (turns toward intent first!) ---
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.04, -0.56);
  bodyPivot.add(headGroup);

  const neckGeo = new THREE.CylinderGeometry(0.11, 0.17, 0.32, 12);
  neckGeo.rotateX(Math.PI / 2);
  const neckMesh = new THREE.Mesh(neckGeo, headPlumageMat);
  neckMesh.position.set(0, 0.01, -0.08);
  headGroup.add(neckMesh);

  const skullGeo = new THREE.SphereGeometry(0.135, 14, 12);
  skullGeo.scale(0.88, 0.84, 1.24);
  const skullMesh = new THREE.Mesh(skullGeo, headPlumageMat);
  skullMesh.position.set(0, 0.03, -0.24);
  headGroup.add(skullMesh);

  // Fierce supraorbital brow ridges & glowing amber eyes
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.025, 10, 8), eyeMat);
    eye.position.set(side * 0.095, 0.055, -0.29);
    headGroup.add(eye);

    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.024, 0.09), headPlumageMat);
    brow.position.set(side * 0.098, 0.082, -0.29);
    brow.rotation.z = -side * 0.28;
    headGroup.add(brow);
  }

  // Curved hooked eagle beak
  const beakCurve = [
    new THREE.Vector3(0, 0.035, -0.35),
    new THREE.Vector3(0, 0.028, -0.45),
    new THREE.Vector3(0, -0.032, -0.51),
  ];
  const beakGeo = createTaperedBranchGeometry(beakCurve, 0.056, 0.008, 6, 7, 1);
  const beakMesh = new THREE.Mesh(beakGeo, beakMat);
  headGroup.add(beakMesh);

  // --- Articulated 9-Feather Fanned Tail Rudder ---
  const tailGroup = new THREE.Group();
  tailGroup.position.set(0, -0.01, 0.68);
  bodyPivot.add(tailGroup);

  const tailFeathers = [];
  const tailFeatherGeo = createFeatherGeometry(0.92, 0.25, 0.018);
  // Orient feather so +X points along +Z (backward)
  tailFeatherGeo.rotateY(-Math.PI / 2);

  for (let i = 0; i < 9; i++) {
    const norm = (i - 4) / 4; // -1 .. +1
    const pivot = new THREE.Group();
    pivot.position.set(norm * 0.065, -Math.abs(norm) * 0.008, 0);
    const mesh = new THREE.Mesh(tailFeatherGeo, flightFeatherMat);
    const lenScale = 1.0 - Math.abs(norm) * 0.14;
    mesh.scale.set(1, 1, lenScale);
    pivot.add(mesh);
    tailGroup.add(pivot);
    tailFeathers.push({ pivot, norm });
  }

  // --- Articulated 3-Segment Wings with 14 Flexing Primary "Fingers" & 26 Secondaries ---
  const secFeatherGeo = createFeatherGeometry(0.86, 0.25, 0.032);
  secFeatherGeo.rotateY(-Math.PI / 2); // extends backward (+Z) from trailing edge

  function buildWing(side) {
    // side = +1 (right wing, +X) or -1 (left wing, -X)
    const mirror = side;
    const shoulder = new THREE.Group();
    shoulder.position.set(mirror * 0.14, 0.04, -0.2);
    bodyPivot.add(shoulder);

    // Broad, organically bowed soaring raptor inner wing airfoil (proper winding for both sides!)
    const innerSpan = 0.96;
    const innerGeo = createAirfoilSegmentGeometry(innerSpan, 0.92, 0.78, 0.135, 0.095, -0.04, mirror, -0.06);
    const innerMesh = new THREE.Mesh(innerGeo, wingCovertMat);
    shoulder.add(innerMesh);

    // 7 inner secondary flight feathers overlapping cleanly along trailing edge
    const innerSecondaries = [];
    for (let i = 0; i < 7; i++) {
      const f = (i + 0.4) / 7;
      const fp = new THREE.Group();
      fp.position.set(mirror * (0.04 + f * (innerSpan - 0.04)), -0.006, 0.18 + f * 0.06);
      const mesh = new THREE.Mesh(secFeatherGeo, flightFeatherMat);
      mesh.scale.set(1.12, 1, 1.0 + f * 0.12);
      mesh.rotation.y = mirror * (-0.04 - f * 0.05);
      fp.add(mesh);
      shoulder.add(fp);
      innerSecondaries.push(fp);
    }

    // Elbow joint (forearm)
    const elbow = new THREE.Group();
    elbow.position.set(mirror * innerSpan, 0.01, -0.04);
    shoulder.add(elbow);

    const midSpan = 0.88;
    const midGeo = createAirfoilSegmentGeometry(midSpan, 0.76, 0.46, 0.095, 0.048, 0.14, mirror, -0.05);
    const midMesh = new THREE.Mesh(midGeo, wingCovertMat);
    elbow.add(midMesh);

    // 7 outer secondary flight feathers
    const outerSecondaries = [];
    for (let i = 0; i < 7; i++) {
      const f = (i + 0.4) / 7;
      const fp = new THREE.Group();
      fp.position.set(mirror * (f * (midSpan - 0.04)), -0.006, 0.16 + f * 0.1);
      const mesh = new THREE.Mesh(secFeatherGeo, flightFeatherMat);
      mesh.scale.set(1.04, 1, 1.0 - f * 0.12);
      mesh.rotation.y = mirror * (-0.1 - f * 0.12);
      fp.add(mesh);
      elbow.add(fp);
      outerSecondaries.push(fp);
    }

    // Wrist joint (hand + 7 iconic splayed primary "finger" feathers — tucked flush into forearm!)
    const wrist = new THREE.Group();
    wrist.position.set(mirror * (midSpan - 0.06), 0.0, 0.13);
    elbow.add(wrist);

    // Sculpted alula / carpal leading edge fairing
    const carpalGeo = createAirfoilSegmentGeometry(0.32, 0.38, 0.14, 0.046, 0.02, 0.06, mirror, -0.02);
    wrist.add(new THREE.Mesh(carpalGeo, wingCovertMat));

    // 7 individually articulated primary wingtip feathers fanning like splayed fingers (proper winding!)
    const primaries = [];
    const primaryLengths = [0.96, 1.16, 1.22, 1.15, 1.02, 0.88, 0.74];
    const primaryWidths = [0.155, 0.16, 0.165, 0.17, 0.175, 0.18, 0.185];
    const primarySpreadYaw = [0.04, -0.1, -0.24, -0.39, -0.55, -0.73, -0.92];

    for (let i = 0; i < 7; i++) {
      const pGeo = createFeatherGeometry(primaryLengths[i], primaryWidths[i], 0.05, mirror);
      const pPivot = new THREE.Group();
      pPivot.position.set(mirror * (0.04 + (6 - i) * 0.015), 0.004 - i * 0.004, -0.04 + i * 0.05);
      const mesh = new THREE.Mesh(pGeo, flightFeatherMat);
      pPivot.add(mesh);
      wrist.add(pPivot);

      primaries.push({
        pivot: pPivot,
        index: i,
        baseYaw: primarySpreadYaw[i],
      });
    }

    // Anchor node at very tip of outermost primary for subtle wingtip mist ribbon
    const tipAnchor = new THREE.Object3D();
    tipAnchor.position.set(mirror * 1.04, 0.08, 0.08);
    wrist.add(tipAnchor);

    return { shoulder, elbow, wrist, primaries, innerSecondaries, outerSecondaries, tipAnchor, side };
  }

  const leftWing = buildWing(-1);
  const rightWing = buildWing(1);

  // --- Subtle Gossamer Wingtip Mist Vortex Ribbons ---
  const TRAIL_SEGS = 28;
  function createMistRibbon() {
    const positions = new Float32Array(TRAIL_SEGS * 2 * 3);
    const alphas = new Float32Array(TRAIL_SEGS * 2);
    const indices = [];
    for (let i = 0; i < TRAIL_SEGS; i++) {
      const fade = 1 - i / (TRAIL_SEGS - 1);
      const a = Math.sin(fade * Math.PI) * fade * 0.34;
      alphas[i * 2] = a;
      alphas[i * 2 + 1] = a;
      if (i < TRAIL_SEGS - 1) {
        const k = i * 2;
        indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
    geo.setIndex(indices);

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uColor: { value: new THREE.Color(preset.snowColor) },
        uIntensity: { value: 0.45 },
      },
      vertexShader: /* glsl */ `
        attribute float aAlpha;
        varying float vAlpha;
        void main() {
          vAlpha = aAlpha;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uIntensity;
        varying float vAlpha;
        void main() {
          gl_FragColor = vec4(uColor, vAlpha * uIntensity);
        }
      `,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    const history = Array.from({ length: TRAIL_SEGS }, () => new THREE.Vector3());
    let initialized = false;
    return { mesh, geo, mat, history, initialized };
  }

  const leftRibbon = createMistRibbon();
  const rightRibbon = createMistRibbon();
  const trailGroup = new THREE.Group();
  trailGroup.add(leftRibbon.mesh);
  trailGroup.add(rightRibbon.mesh);

  const tmpTipL = new THREE.Vector3();
  const tmpTipR = new THREE.Vector3();
  const tmpSide = new THREE.Vector3();

  function updateRibbon(ribbon, worldTipPos, intensity) {
    ribbon.mat.uniforms.uIntensity.value = intensity;
    if (!ribbon.initialized) {
      for (let i = 0; i < TRAIL_SEGS; i++) ribbon.history[i].copy(worldTipPos);
      ribbon.initialized = true;
    } else {
      for (let i = TRAIL_SEGS - 1; i > 0; i--) {
        ribbon.history[i].copy(ribbon.history[i - 1]);
      }
      ribbon.history[0].copy(worldTipPos);
    }

    const pos = ribbon.geo.attributes.position.array;
    for (let i = 0; i < TRAIL_SEGS; i++) {
      const p = ribbon.history[i];
      const w = 0.032 + (i / TRAIL_SEGS) * 0.075;
      tmpSide.set(w, w * 0.35, 0);
      const k = i * 6;
      pos[k] = p.x - tmpSide.x;
      pos[k + 1] = p.y - tmpSide.y;
      pos[k + 2] = p.z;
      pos[k + 3] = p.x + tmpSide.x;
      pos[k + 4] = p.y + tmpSide.y;
      pos[k + 5] = p.z;
    }
    ribbon.geo.attributes.position.needsUpdate = true;
  }

  function update(flightState) {
    const s = flightState;
    const t = s.time;

    // Position & aerodynamic attitude (YXZ order so yaw -> pitch -> bank roll reads naturally)
    root.position.set(s.x, s.y, s.z);
    root.rotation.order = 'YXZ';
    root.rotation.y = s.yaw;
    root.rotation.x = s.pitch;
    root.rotation.z = -s.roll; // positive s.roll = bank right -> -Z rotation dips right (+X) wing down

    // Subtle body heave during deep slow wingbeats + gentle soaring breath
    const beatSin = Math.sin(s.flapPhase);
    const beatCos = Math.cos(s.flapPhase);
    const flapEnv = s.flapEnergy;
    const heaveY = -beatSin * 0.14 * flapEnv + Math.sin(t * 1.45) * 0.025;
    bodyPivot.position.y = heaveY;
    bodyPivot.rotation.x = beatCos * 0.065 * flapEnv;

    // Head looks eagerly toward the user's suggested direction FIRST (perception lead!)
    headGroup.rotation.order = 'YXZ';
    headGroup.rotation.y = -s.gazeX * 0.42;
    headGroup.rotation.x = s.gazeY * 0.28 - s.pitch * 0.35;
    headGroup.rotation.z = s.roll * 0.35; // stabilizes horizon like a real raptor!

    // Articulated 3-segment wing kinematics (graceful arched dihedral glide + majestic deep beats)
    const glideBreath = Math.sin(t * 1.15) * 0.026 + s.turbulence * 0.018;
    const flapShoulder = beatSin * 0.56 * flapEnv;
    // Elbow lags behind shoulder by ~0.75 rad for realistic fluid avian wave!
    const flapElbow = Math.sin(s.flapPhase - 0.78) * 0.52 * flapEnv;
    const flapWrist = Math.sin(s.flapPhase - 1.38) * 0.38 * flapEnv;
    // Upstroke wrist fold (when beatCos > 0, wing sweeps up and tucks slightly to slice air)
    const upstrokeFold = Math.max(0, beatCos) * 0.28 * flapEnv;

    const tuck = s.wingTuck;

    for (const wing of [leftWing, rightWing]) {
      const m = wing.side; // +1 right, -1 left
      // Subtle asymmetric dihedral adjustment when carving a bank
      const bankTrim = m * s.roll * 0.07;

      // Graceful soaring cambered arch: smooth, fluid continuous bow across shoulder -> elbow -> wrist
      const shoulderZ = 0.08 + glideBreath + flapShoulder + bankTrim - tuck * 0.08;
      const shoulderY = -0.04 - tuck * 0.32 - upstrokeFold * 0.18;
      const shoulderX = 0.03 + beatCos * 0.12 * flapEnv;

      wing.shoulder.rotation.set(shoulderX, m * shoulderY, m * shoulderZ);

      const elbowZ = -0.09 + flapElbow + s.wingFlex * 0.06;
      const elbowY = -0.06 - tuck * 0.42 - upstrokeFold * 0.25;
      wing.elbow.rotation.set(-beatCos * 0.08 * flapEnv, m * elbowY, m * elbowZ);

      const wristZ = 0.03 + flapWrist + s.wingFlex * 0.12;
      const wristY = -0.03 - tuck * 0.25;
      wing.wrist.rotation.set(0.02, m * wristY, m * wristZ);

      // Individual flexing primary "finger" feathers curving gracefully upward under lift!
      for (let i = 0; i < wing.primaries.length; i++) {
        const p = wing.primaries[i];
        const tipWeight = 1 - i * 0.11;
        const flutter = Math.sin(t * 8.5 + i * 1.1 + m) * 0.022 * (0.4 + s.wingFlex);
        // Outer primaries curl distinctly upward (iconic soaring eagle slotted wingtip!)
        const aeroCurlZ = (0.12 + s.wingFlex * 0.38) * tipWeight + flutter;
        // Fan wider during slow climbs/banks, narrow during sleek high-speed stoop
        const spreadScale = 1.0 - tuck * 0.36 + s.thermalBoost * 0.14;
        p.pivot.rotation.set(
          -0.06 * tipWeight + beatCos * 0.12 * flapEnv,
          m * (p.baseYaw * spreadScale),
          m * aeroCurlZ
        );
      }

      // Secondary flight feathers gently trail & flex with airspeed
      for (let i = 0; i < wing.outerSecondaries.length; i++) {
        wing.outerSecondaries[i].rotation.x = 0.05 + s.wingFlex * 0.09 + Math.sin(t * 6.5 + i) * 0.015;
      }
    }

    // Articulated 9-feather rudder tail (flush streamlined profile)
    tailGroup.rotation.order = 'YXZ';
    tailGroup.rotation.x = 0.02 + s.pitch * 0.35 - s.thermalBoost * 0.12;
    tailGroup.rotation.z = s.tailTwist * 0.55;
    for (let i = 0; i < tailFeathers.length; i++) {
      const tf = tailFeathers[i];
      tf.pivot.rotation.y = tf.norm * (0.24 + s.tailSpread * 0.44);
    }

    // Update world matrices & wingtip mist ribbons
    root.updateMatrixWorld(true);
    leftWing.tipAnchor.getWorldPosition(tmpTipL);
    rightWing.tipAnchor.getWorldPosition(tmpTipR);
    const ribbonStrength = Math.min(1, 0.22 + Math.abs(s.roll) * 0.95 + s.thermalBoost * 0.45);
    updateRibbon(leftRibbon, tmpTipL, ribbonStrength);
    updateRibbon(rightRibbon, tmpTipR, ribbonStrength);
  }

  function applyPreset(p) {
    sunUniforms.uSunDir.value.copy(p.sunDir);
    sunUniforms.uRimColor.value.setHex(p.rimColor);
    leftRibbon.mat.uniforms.uColor.value.setHex(p.snowColor);
    rightRibbon.mat.uniforms.uColor.value.setHex(p.snowColor);
  }

  return {
    root,
    trailGroup,
    update,
    applyPreset,
  };
}
