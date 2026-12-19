import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.172.0/build/three.module.js';

/** Deterministic PRNG for procedural skin, scars, irises, and fur seeding. */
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

function smoothstep(e0, e1, x) {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/**
 * Evaluate the sculpted Yeti/Bigfoot head surface at unit-sphere direction (nx, ny, nz).
 * Returns sculpted local position on the head so BOTH the skin mesh AND the 32k fur roots
 * sit on the exact same anatomical surface with zero floating or clipping.
 */
function evalHeadSurface(nx, ny, nz, out = new THREE.Vector3()) {
  let rx = 0.94;
  let ry = 1.06;
  let rz = 0.96;

  // Cranium dome slightly tapered at very top, broader across cheekbones & jaw
  const domeTaper = 1.0 - 0.14 * smoothstep(0.45, 0.98, ny);
  const jawWidth = 1.0 + 0.12 * smoothstep(0.1, -0.55, ny) * smoothstep(0.2, 0.85, nz);
  rx *= domeTaper * jawWidth;

  let x = nx * rx;
  let y = ny * ry;
  let z = nz * rz;

  // Heavy protruding supraorbital brow ridge
  const browMask =
    Math.exp(-Math.pow((ny - 0.30) / 0.13, 2)) *
    smoothstep(0.35, 0.88, nz) *
    (1.0 - 0.35 * Math.pow(nx, 2));
  z += browMask * 0.17;
  y += browMask * 0.03;

  // Deeply recessed eye sockets (left & right)
  const leftSocket = Math.exp(
    -(Math.pow((nx + 0.32) / 0.16, 2) + Math.pow((ny - 0.12) / 0.12, 2))
  ) * smoothstep(0.45, 0.85, nz);
  const rightSocket = Math.exp(
    -(Math.pow((nx - 0.32) / 0.16, 2) + Math.pow((ny - 0.12) / 0.12, 2))
  ) * smoothstep(0.45, 0.85, nz);
  z -= (leftSocket + rightSocket) * 0.16;

  // Strong sculpted cheekbones
  const cheekL = Math.exp(
    -(Math.pow((nx + 0.50) / 0.22, 2) + Math.pow((ny + 0.06) / 0.18, 2))
  ) * smoothstep(0.35, 0.82, nz);
  const cheekR = Math.exp(
    -(Math.pow((nx - 0.50) / 0.22, 2) + Math.pow((ny + 0.06) / 0.18, 2))
  ) * smoothstep(0.35, 0.82, nz);
  z += (cheekL + cheekR) * 0.11;
  x += (cheekR - cheekL) * 0.06;

  // Broad weathered nose bridge & flared nostrils
  const noseBridge =
    Math.exp(-(Math.pow(nx / 0.15, 2) + Math.pow((ny + 0.05) / 0.16, 2))) *
    smoothstep(0.55, 0.92, nz);
  const noseTip =
    Math.exp(-(Math.pow(nx / 0.18, 2) + Math.pow((ny + 0.14) / 0.10, 2))) *
    smoothstep(0.60, 0.95, nz);
  z += noseBridge * 0.14 + noseTip * 0.15;

  // Expressive muzzle & warm chin
  const muzzle =
    Math.exp(-(Math.pow(nx / 0.34, 2) + Math.pow((ny + 0.36) / 0.20, 2))) *
    smoothstep(0.45, 0.90, nz);
  z += muzzle * 0.14;

  // Subtle mouth recess crease
  const mouthCrease =
    Math.exp(-(Math.pow(nx / 0.26, 2) + Math.pow((ny + 0.42) / 0.045, 2))) *
    smoothstep(0.65, 0.95, nz);
  z -= mouthCrease * 0.055;

  out.set(x, y, z);
  return out;
}

/**
 * Evaluate anatomical fur density mask (0 = bare expressive face/eyes/nose/scars, 1 = dense shaggy mane).
 */
function evalFurMask(nx, ny, nz) {
  if (nz <= 0.18) return 1.0;

  // Wide, clean primate/yeti facial oval exposing brow, battle scars, eyes, nose, cheeks & mouth
  const fx = nx / 0.54;
  const fy = (ny - 0.02) / 0.56;
  const faceDist = Math.hypot(fx, fy);
  const frontWeight = smoothstep(0.22, 0.62, nz);

  // Smooth organic hairline transition around the face oval
  const ovalClear = (1.0 - smoothstep(0.68, 1.08, faceDist)) * frontWeight;

  // Extra clearing across the lower cheek/brow scar zone so battle scars read clearly
  const scarClear =
    Math.exp(-(Math.pow((nx + 0.34) / 0.24, 2) + Math.pow((ny - 0.05) / 0.28, 2))) *
    smoothstep(0.45, 0.78, nz);

  // Keep lush beard below the chin (ny < -0.44)
  const beardKeep = smoothstep(-0.36, -0.58, ny);
  const finalClear = Math.max(ovalClear * (1.0 - beardKeep * 0.75), scarClear * 0.95);

  return Math.max(0, Math.min(1, 1.0 - finalClear));
}

/**
 * Generate procedural 1024x1024 weathered skin + battle scars PBR textures
 * (albedo + bump + roughness) mapped to SphereGeometry UVs.
 */
function createWeatheredSkinTextures() {
  const w = 1024;
  const h = 512;
  const rand = mulberry32(88421);

  const aCanvas = document.createElement('canvas');
  aCanvas.width = w;
  aCanvas.height = h;
  const aCtx = aCanvas.getContext('2d');

  const bCanvas = document.createElement('canvas');
  bCanvas.width = w;
  bCanvas.height = h;
  const bCtx = bCanvas.getContext('2d');

  // Base weathered alpine slate-taupe skin (tinted cleanly by material color for Yeti vs Bigfoot)
  aCtx.fillStyle = '#8b837e';
  aCtx.fillRect(0, 0, w, h);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, w, h);

  // Organic leathery mottling & wind-chapped pores
  for (let i = 0; i < 900; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const r = 4 + rand() * 24;
    const dark = rand() > 0.45;
    aCtx.fillStyle = dark ? '#6c635f' : '#a19892';
    aCtx.globalAlpha = 0.07 + rand() * 0.09;
    aCtx.beginPath();
    aCtx.arc(x, y, r, 0, Math.PI * 2);
    aCtx.fill();

    const bv = dark ? 105 : 152;
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.globalAlpha = 0.14;
    bCtx.beginPath();
    bCtx.arc(x, y, r * 0.65, 0, Math.PI * 2);
    bCtx.fill();
  }

  // Fine skin pores & grit
  for (let i = 0; i < 5500; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const s = 1 + rand() * 2.1;
    aCtx.fillStyle = rand() > 0.5 ? '#58504d' : '#b2a8a1';
    aCtx.globalAlpha = 0.12;
    aCtx.fillRect(x, y, s, s);
    bCtx.fillStyle = rand() > 0.5 ? '#525252' : '#adadad';
    bCtx.globalAlpha = 0.2;
    bCtx.fillRect(x, y, s, s);
  }

  // Note: Three.js SphereGeometry with default phiStart=0 puts +Z (front face) at u = 0.25!
  // Let's check: x = -cos(phi)*sin(theta), z = sin(phi)*sin(theta) -> phi = PI/2 (u = 0.25) is +Z,
  // and +X is phi = PI (u = 0.5), -X is phi = 0 (u = 0.0)!
  // So front center (+Z) is u = 0.25 * w = 256px!
  // Left side of face (-X, viewer's left) is u < 0.25 (~160..240px), right side (+X) is u > 0.25 (~270..350px).
  const frontX = w * 0.25;

  // Warm weathered rosy-brown flush across nose, cheeks, and orbital rims
  aCtx.globalAlpha = 1;
  const cheekGlow = aCtx.createRadialGradient(frontX, h * 0.54, 10, frontX, h * 0.54, 125);
  cheekGlow.addColorStop(0, 'rgba(155, 114, 102, 0.38)');
  cheekGlow.addColorStop(0.55, 'rgba(128, 98, 90, 0.16)');
  cheekGlow.addColorStop(1, 'rgba(128, 98, 90, 0)');
  aCtx.fillStyle = cheekGlow;
  aCtx.fillRect(0, 0, w, h);

  // Deep shadowed eye socket shading
  for (const dx of [-52, 52]) {
    const eyeShade = aCtx.createRadialGradient(frontX + dx, h * 0.455, 4, frontX + dx, h * 0.455, 36);
    eyeShade.addColorStop(0, 'rgba(42, 34, 34, 0.65)');
    eyeShade.addColorStop(1, 'rgba(42, 34, 34, 0)');
    aCtx.fillStyle = eyeShade;
    aCtx.fillRect(frontX + dx - 40, h * 0.455 - 40, 80, 80);
  }

  // Deep horizontal brow furrows & crow's-feet wrinkles
  aCtx.strokeStyle = 'rgba(48, 40, 38, 0.55)';
  bCtx.strokeStyle = '#2e2e2e';
  for (let r = 0; r < 4; r++) {
    const y = h * (0.335 + r * 0.022);
    aCtx.lineWidth = 2.2 - r * 0.25;
    bCtx.lineWidth = 3.2;
    aCtx.beginPath();
    bCtx.beginPath();
    aCtx.moveTo(frontX - 75, y + 4);
    bCtx.moveTo(frontX - 75, y + 4);
    aCtx.quadraticCurveTo(frontX, y - 5, frontX + 75, y + 4);
    bCtx.quadraticCurveTo(frontX, y - 5, frontX + 75, y + 4);
    aCtx.stroke();
    bCtx.stroke();
  }

  // --- SIGNATURE BATTLE SCARS ---
  // Helper to paint a realistic healed battle scar (pale raised scar tissue + dark recessed groove)
  function drawScar(pts, width = 3.2) {
    // Pale raised healed edge
    aCtx.strokeStyle = 'rgba(218, 198, 190, 0.72)';
    aCtx.lineWidth = width + 3.4;
    aCtx.lineCap = 'round';
    aCtx.lineJoin = 'round';
    aCtx.beginPath();
    pts.forEach(([x, y], i) => (i === 0 ? aCtx.moveTo(x, y) : aCtx.lineTo(x, y)));
    aCtx.stroke();

    bCtx.strokeStyle = '#cfcfcf';
    bCtx.lineWidth = width + 4.0;
    bCtx.lineCap = 'round';
    bCtx.lineJoin = 'round';
    bCtx.beginPath();
    pts.forEach(([x, y], i) => (i === 0 ? bCtx.moveTo(x, y) : bCtx.lineTo(x, y)));
    bCtx.stroke();

    // Recessed darker scar core
    aCtx.strokeStyle = 'rgba(72, 48, 46, 0.85)';
    aCtx.lineWidth = width;
    aCtx.beginPath();
    pts.forEach(([x, y], i) => (i === 0 ? aCtx.moveTo(x, y) : aCtx.lineTo(x, y)));
    aCtx.stroke();

    bCtx.strokeStyle = '#181818';
    bCtx.lineWidth = width * 0.9;
    bCtx.beginPath();
    pts.forEach(([x, y], i) => (i === 0 ? bCtx.moveTo(x, y) : bCtx.lineTo(x, y)));
    bCtx.stroke();
  }

  // 1. Dramatic diagonal 3-claw rake scar across left brow & upper cheek
  drawScar(
    [
      [frontX - 88, h * 0.34],
      [frontX - 68, h * 0.40],
      [frontX - 48, h * 0.48],
      [frontX - 30, h * 0.56],
    ],
    3.6
  );
  drawScar(
    [
      [frontX - 74, h * 0.32],
      [frontX - 55, h * 0.38],
      [frontX - 38, h * 0.45],
    ],
    2.6
  );
  drawScar(
    [
      [frontX - 100, h * 0.38],
      [frontX - 80, h * 0.45],
      [frontX - 64, h * 0.52],
    ],
    2.4
  );

  // 2. Transverse weathered battle notch across the bridge of his nose
  drawScar(
    [
      [frontX - 18, h * 0.495],
      [frontX + 2, h * 0.505],
      [frontX + 22, h * 0.488],
    ],
    3.0
  );

  // 3. Smaller healed scar on lower right cheek/jaw
  drawScar(
    [
      [frontX + 58, h * 0.56],
      [frontX + 74, h * 0.62],
      [frontX + 82, h * 0.66],
    ],
    2.4
  );

  const albedoMap = new THREE.CanvasTexture(aCanvas);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  const bumpMap = new THREE.CanvasTexture(bCanvas);

  return { albedoMap, bumpMap };
}

/**
 * Generate a cinema-quality 512x512 procedural honey-amber / golden-hazel iris texture
 * with radial stroma fibers, dark limbal ring, warm sclera, and subtle glacier-green flecks.
 */
function createCinemaIrisTexture() {
  const size = 512;
  const cx = size * 0.5;
  const cy = size * 0.5;
  const rand = mulberry32(99103);

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Warm lifelike sclera background
  ctx.fillStyle = '#e7dfd4';
  ctx.fillRect(0, 0, size, size);

  // Subtle sclera edge shading
  const scleraGrad = ctx.createRadialGradient(cx, cy, size * 0.14, cx, cy, size * 0.48);
  scleraGrad.addColorStop(0, 'rgba(240, 232, 220, 0)');
  scleraGrad.addColorStop(0.7, 'rgba(182, 154, 140, 0.25)');
  scleraGrad.addColorStop(1, 'rgba(120, 88, 78, 0.52)');
  ctx.fillStyle = scleraGrad;
  ctx.fillRect(0, 0, size, size);

  // Iris disc (radius ~26% of texture mapped onto front cap)
  const irisR = size * 0.245;

  // Deep outer limbal ring
  const limbal = ctx.createRadialGradient(cx, cy, irisR * 0.72, cx, cy, irisR * 1.04);
  limbal.addColorStop(0, '#3a2210');
  limbal.addColorStop(0.75, '#1d120a');
  limbal.addColorStop(1, 'rgba(29, 18, 10, 0)');
  ctx.fillStyle = limbal;
  ctx.beginPath();
  ctx.arc(cx, cy, irisR * 1.04, 0, Math.PI * 2);
  ctx.fill();

  // Warm molten honey-amber base gradient
  const baseIris = ctx.createRadialGradient(cx, cy, irisR * 0.2, cx, cy, irisR * 0.94);
  baseIris.addColorStop(0, '#96c29e'); // subtle glacier-green inner collarette
  baseIris.addColorStop(0.28, '#e3a642'); // luminous golden amber
  baseIris.addColorStop(0.68, '#b56a20'); // deep warm cognac
  baseIris.addColorStop(0.95, '#301a0b'); // dark limbal border
  ctx.fillStyle = baseIris;
  ctx.beginPath();
  ctx.arc(cx, cy, irisR * 0.94, 0, Math.PI * 2);
  ctx.fill();

  // Fine radial iris stroma fibers (makes eyes look genuinely film-grade!)
  for (let i = 0; i < 340; i++) {
    const a = (i / 340) * Math.PI * 2 + (rand() - 0.5) * 0.03;
    const r0 = irisR * (0.24 + rand() * 0.14);
    const r1 = irisR * (0.76 + rand() * 0.18);
    ctx.strokeStyle =
      rand() > 0.35
        ? `rgba(255, 214, 128, ${0.18 + rand() * 0.26})`
        : `rgba(88, 46, 16, ${0.22 + rand() * 0.24})`;
    ctx.lineWidth = 0.8 + rand() * 1.7;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a + (rand() - 0.5) * 0.05) * r1, cy + Math.sin(a + (rand() - 0.5) * 0.05) * r1);
    ctx.stroke();
  }

  // Soft dark core behind the dynamic 3D pupil disc
  ctx.fillStyle = '#090707';
  ctx.beginPath();
  ctx.arc(cx, cy, irisR * 0.32, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 4-segment tapered 3D fur strand ribbon geometry (same architecture as dog-fur/fur.js).
 */
function buildFurStrandGeometry() {
  const rings = [
    { t: 0.0, halfW: 1.0 },
    { t: 0.3, halfW: 0.88 },
    { t: 0.62, halfW: 0.62 },
    { t: 0.85, halfW: 0.30 },
  ];
  const positions = [];
  const uvs = [];
  const indices = [];

  for (const r of rings) {
    positions.push(-r.halfW, r.t, 0);
    uvs.push(0, r.t);
    positions.push(r.halfW, r.t, 0);
    uvs.push(1, r.t);
  }
  positions.push(0, 1.0, 0);
  uvs.push(0.5, 1.0);

  for (let i = 0; i < 3; i++) {
    const a = i * 2;
    indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  indices.push(6, 7, 8);

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  return geom;
}

/**
 * Create a dense GPU-instanced fur mesh (~18k strands for head, ~14k for shoulders)
 * driven by a shared 64x64 real-time petting/combing DataTexture and Kajiya-Kay shader.
 */
function createInstancedFurSystem({ count, seed, sampleRootFn, combTexture, uniforms }) {
  const rand = mulberry32(seed);
  const baseGeom = buildFurStrandGeometry();
  const instGeom = new THREE.InstancedBufferGeometry();
  instGeom.index = baseGeom.index;
  instGeom.attributes.position = baseGeom.attributes.position;
  instGeom.attributes.uv = baseGeom.attributes.uv;
  instGeom.instanceCount = count;

  const aRoot = new Float32Array(count * 3);
  const aNormal = new Float32Array(count * 3);
  const aFlow = new Float32Array(count * 3);
  const aMeta = new Float32Array(count * 4); // x = length, y = width, z = guardFactor, w = randomSeed
  const aCombUv = new Float32Array(count * 2);

  const root = new THREE.Vector3();
  const norm = new THREE.Vector3();
  const flow = new THREE.Vector3();
  const combUv = new THREE.Vector2();

  let written = 0;
  let attempts = 0;
  const maxAttempts = count * 8;

  while (written < count && attempts < maxAttempts) {
    attempts++;
    const info = sampleRootFn(rand, root, norm, flow, combUv);
    if (!info) continue;

    const i3 = written * 3;
    const i4 = written * 4;
    const i2 = written * 2;

    aRoot[i3] = root.x;
    aRoot[i3 + 1] = root.y;
    aRoot[i3 + 2] = root.z;

    aNormal[i3] = norm.x;
    aNormal[i3 + 1] = norm.y;
    aNormal[i3 + 2] = norm.z;

    aFlow[i3] = flow.x;
    aFlow[i3 + 1] = flow.y;
    aFlow[i3 + 2] = flow.z;

    aMeta[i4] = info.length;
    aMeta[i4 + 1] = info.width;
    aMeta[i4 + 2] = info.guard;
    aMeta[i4 + 3] = rand();

    aCombUv[i2] = combUv.x;
    aCombUv[i2 + 1] = combUv.y;

    written++;
  }
  instGeom.instanceCount = written;

  instGeom.setAttribute('aRoot', new THREE.InstancedBufferAttribute(aRoot, 3));
  instGeom.setAttribute('aNormal', new THREE.InstancedBufferAttribute(aNormal, 3));
  instGeom.setAttribute('aFlow', new THREE.InstancedBufferAttribute(aFlow, 3));
  instGeom.setAttribute('aMeta', new THREE.InstancedBufferAttribute(aMeta, 4));
  instGeom.setAttribute('aCombUv', new THREE.InstancedBufferAttribute(aCombUv, 2));

  const furMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uTime: uniforms.uTime,
      uCoatMix: uniforms.uCoatMix,
      uShake: uniforms.uShake,
      uCalm: uniforms.uCalm,
      uSpin: uniforms.uSpin,
      uUvGlow: uniforms.uUvGlow,
      uFurTint: uniforms.uFurTint,
      uFurTintMix: uniforms.uFurTintMix,
      uEnvLight: uniforms.uEnvLight,
      uAurora: uniforms.uAurora,
      uLightDir: uniforms.uLightDir,
      uCombMap: { value: combTexture },
      uRimDir: { value: new THREE.Vector3(-0.62, 0.45, -0.64).normalize() },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aRoot;
      attribute vec3 aNormal;
      attribute vec3 aFlow;
      attribute vec4 aMeta;
      attribute vec2 aCombUv;

      uniform float uTime;
      uniform float uShake;
      uniform float uSpin;
      uniform sampler2D uCombMap;

      varying float vT;
      varying float vGuard;
      varying float vSeed;
      varying float vWarmth;
      varying vec3 vTangent;
      varying vec3 vNormal;
      varying vec3 vWorldPos;

      void main() {
        float t = position.y;
        float side = position.x;
        float strandLen = aMeta.x;
        float strandWidth = aMeta.y;
        float guard = aMeta.z;
        float seed = aMeta.w;

        vec3 N = normalize(aNormal);
        vec3 F = normalize(aFlow);
        vec3 B = normalize(cross(N, F));

        // Sample real-time petting & combing field (encoded 0.5 = neutral)
        vec4 comb = texture2D(uCombMap, aCombUv);
        vec2 combXY = (comb.rg - 0.5) * 2.0;
        float lift = comb.b;
        float warmth = comb.a;

        // Gentle alpine wind / breathing micro-sway + shake-off wave + centrifugal pirouette flare!
        float sway = sin(uTime * 1.45 + seed * 12.5 + aRoot.y * 2.2) * 0.032;
        float shakeWave = sin(uTime * 34.0 + aRoot.y * 5.0 + seed * 6.28) * uShake * 0.28;
        float spinFlare = uSpin * (0.48 + 0.35 * guard);

        // Bend strand smoothly from root outward along natural gravity/flow + user combing + spin flare
        vec3 bendDir = normalize(
          N * (0.42 + lift * 0.55 + spinFlare * 1.15) +
          F * (0.78 + combXY.y * 0.95 - spinFlare * 0.32) +
          B * (combXY.x * 1.05 + sway + shakeWave - spinFlare * 0.55)
        );

        // Quadratic curve from root along N -> bendDir
        vec3 curve = mix(N, bendDir, pow(t, 0.78));
        vec3 localCenter = aRoot + curve * (t * strandLen);

        // Approximate strand tangent for Kajiya-Kay anisotropic sheen
        vec3 localTan = normalize(mix(N, bendDir, clamp(t * 1.25, 0.0, 1.0)));

        vec4 worldCenter4 = modelMatrix * vec4(localCenter, 1.0);
        vec3 worldTan = normalize(mat3(modelMatrix) * localTan);
        vec3 worldNorm = normalize(mat3(modelMatrix) * N);
        vec3 viewDir = normalize(cameraPosition - worldCenter4.xyz);

        // View-aligned cylindrical ribbon width (never collapses edge-on!)
        vec3 ribbonSide = normalize(cross(worldTan, viewDir));
        worldCenter4.xyz += ribbonSide * (side * strandWidth);

        vT = t;
        vGuard = guard;
        vSeed = seed;
        vWarmth = warmth;
        vTangent = worldTan;
        vNormal = worldNorm;
        vWorldPos = worldCenter4.xyz;

        gl_Position = projectionMatrix * viewMatrix * worldCenter4;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uCoatMix;
      uniform float uCalm;
      uniform float uUvGlow;
      uniform vec3 uFurTint;
      uniform float uFurTintMix;
      uniform float uEnvLight;
      uniform float uAurora;
      uniform vec3 uLightDir;
      uniform vec3 uRimDir;

      varying float vT;
      varying float vGuard;
      varying float vSeed;
      varying float vWarmth;
      varying vec3 vTangent;
      varying vec3 vNormal;
      varying vec3 vWorldPos;

      void main() {
        // Coat 0: Alpine Yeti (frosted silver-white guard tips over slate-blue/taupe undercoat)
        vec3 yetiRoot = vec3(0.24, 0.27, 0.34);
        vec3 yetiMid  = vec3(0.58, 0.62, 0.68);
        vec3 yetiTip  = vec3(0.91, 0.93, 0.96);

        // Coat 1: Pacific Bigfoot (rich dark mahogany/chestnut guard hairs over espresso bark undercoat)
        vec3 bfRoot = vec3(0.08, 0.045, 0.03);
        vec3 bfMid  = vec3(0.26, 0.13, 0.065);
        vec3 bfTip  = vec3(0.48, 0.24, 0.12);

        vec3 cRoot = mix(yetiRoot, bfRoot, uCoatMix);
        vec3 cMid  = mix(yetiMid,  bfMid,  uCoatMix);
        vec3 cTip  = mix(yetiTip,  bfTip,  uCoatMix);

        // Live RGB Color Sensor fur tinting (rich saturated chroma preserved under ACES tone mapping!)
        if (uFurTintMix > 0.005) {
          vec3 tintRoot = uFurTint * 0.16;
          vec3 tintMid  = uFurTint * 0.54;
          vec3 tintTip  = uFurTint * 0.94;
          cRoot = mix(cRoot, tintRoot, uFurTintMix * 0.94);
          cMid  = mix(cMid,  tintMid,  uFurTintMix * 0.96);
          cTip  = mix(cTip,  tintTip,  uFurTintMix * 0.98);
        }

        // Natural per-strand tonal variation
        float shadeVar = 0.86 + 0.28 * vSeed;
        vec3 baseColor = mix(cRoot, cMid, smoothstep(0.0, 0.55, vT));
        baseColor = mix(baseColor, cTip, smoothstep(0.45, 1.0, vT) * (0.55 + 0.45 * vGuard));
        baseColor *= shadeVar;

        vec3 T = normalize(vTangent);
        vec3 N = normalize(vNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uLightDir);
        vec3 R = normalize(uRimDir);

        // Soft wrap diffuse lighting + root ambient occlusion (scales with ambient light sensor!)
        float ao = mix(0.34, 1.0, smoothstep(0.0, 0.72, vT));
        float lightScale = mix(0.52, 1.48, uEnvLight);
        float wrapDiff = max(0.0, (dot(N, L) + 0.45) / 1.45) * lightScale;
        float hemi = (0.34 + 0.28 * (N.y * 0.5 + 0.5)) * mix(0.55, 1.38, uEnvLight);

        // Kajiya-Kay dual-lobe anisotropic silky fur specular sheen
        vec3 H = normalize(L + V);
        float tDotH = dot(T, H);
        float sinTH = sqrt(max(0.001, 1.0 - tDotH * tDotH));
        float specPrimary = pow(sinTH, 26.0) * 0.42 * (0.35 + 0.65 * vGuard) * lightScale;
        float specSecondary = pow(sinTH, 8.0) * 0.16 * lightScale;

        // Luminous backlit alpine/golden rim halo + Aurora Borealis overhead emerald-violet bounce
        float fresnel = pow(1.0 - max(0.0, dot(N, V)), 2.4);
        float rimAlign = max(0.0, dot(N, R) * 0.5 + 0.5);
        vec3 rimColor = mix(vec3(0.56, 0.80, 1.0), vec3(1.0, 0.78, 0.48), uCoatMix);
        vec3 rimGlow = rimColor * fresnel * rimAlign * (0.35 + 0.65 * vT) * 0.72;
        if (uAurora > 0.01) {
          float auroraWave = 0.5 + 0.5 * sin(vWorldPos.x * 2.2 + uTime * 1.4);
          vec3 auroraCol = mix(vec3(0.14, 1.0, 0.62), vec3(0.68, 0.34, 1.0), auroraWave);
          float topMask = smoothstep(-0.2, 0.9, N.y) * (0.4 + 0.6 * fresnel);
          rimGlow += auroraCol * topMask * uAurora * (0.4 + 0.6 * vT) * 0.78;
        }

        // Subtle comforting golden-rose warmth where the user is actively petting
        vec3 petGlow = vec3(1.0, 0.84, 0.64) * vWarmth * 0.14 * vT;

        // UVa Blacklight Fluorescence: radioactive neon-green glowing fur tips & guard hairs!
        vec3 uvEmission = vec3(0.0);
        if (uUvGlow > 0.005) {
          float pulse = 0.88 + 0.12 * sin(uTime * 4.2 + vSeed * 6.28);
          vec3 neonCore = vec3(0.16, 1.0, 0.14);
          vec3 neonTip  = vec3(0.68, 1.0, 0.24);
          float tipMask = smoothstep(0.18, 1.0, vT) * (0.45 + 0.55 * vGuard) + fresnel * 0.55;
          uvEmission = mix(neonCore, neonTip, vT) * tipMask * uUvGlow * 1.25 * pulse;
          baseColor = mix(baseColor, vec3(0.07, 0.32, 0.08), uUvGlow * 0.52);
        }

        vec3 specTint = mix(mix(vec3(0.95, 0.97, 1.0), vec3(1.0, 0.86, 0.70), uCoatMix), uFurTint, uFurTintMix * 0.62);
        vec3 lit = baseColor * (hemi + wrapDiff * 0.92) * ao
                 + specTint * (specPrimary + specSecondary) * ao * vT
                 + rimGlow
                 + petGlow
                 + uvEmission;

        gl_FragColor = vec4(lit, 1.0);
      }
    `,
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.Mesh(instGeom, furMaterial);
  mesh.frustumCulled = false;
  return { mesh, material: furMaterial };
}

/**
 * Create the complete Yeti / Bigfoot 3D character rig:
 * - Massive breathing hunched shoulders + 13k flowing shoulder mane strands
 * - Expressive head with weathered scarred face, articulated brows, mouth, and 18k head/beard strands
 * - Cinema-grade multi-layer glossy eyes with dynamic pupil dilation, eyelids, and micro-gaze tracking
 * - Real-time 64x64 tactile petting & combing field
 */
export function createYetiRig() {
  const root = new THREE.Group();
  root.name = 'YetiRoot';

  const skinTex = createWeatheredSkinTextures();
  const irisTex = createCinemaIrisTexture();

  // Shared 64x64 petting/combing DataTexture (R=combX, G=combY, B=lift, A=warmth)
  const COMB_RES = 64;
  const combData = new Uint8Array(COMB_RES * COMB_RES * 4);
  for (let i = 0; i < COMB_RES * COMB_RES; i++) {
    combData[i * 4] = 128;
    combData[i * 4 + 1] = 128;
    combData[i * 4 + 2] = 0;
    combData[i * 4 + 3] = 0;
  }
  const combTexture = new THREE.DataTexture(combData, COMB_RES, COMB_RES, THREE.RGBAFormat);
  combTexture.magFilter = THREE.LinearFilter;
  combTexture.minFilter = THREE.LinearFilter;
  combTexture.wrapS = THREE.RepeatWrapping;
  combTexture.wrapT = THREE.ClampToEdgeWrapping;
  combTexture.needsUpdate = true;

  const furUniforms = {
    uTime: { value: 0 },
    uCoatMix: { value: 0 }, // 0 = Alpine Yeti, 1 = Pacific Bigfoot
    uShake: { value: 0 },
    uCalm: { value: 0.28 },
    uSpin: { value: 0 },
    uUvGlow: { value: 0 },
    uFurTint: { value: new THREE.Color(1, 1, 1) },
    uFurTintMix: { value: 0 },
    uEnvLight: { value: 0.45 },
    uAurora: { value: 0 },
    uLightDir: { value: new THREE.Vector3(0.48, 0.72, 0.50).normalize() },
  };

  const skinMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x9ca3ad), // smoothly tinted between Yeti frost-slate and Bigfoot warm bronze
    map: skinTex.albedoMap,
    bumpMap: skinTex.bumpMap,
    bumpScale: 0.038,
    roughness: 0.74,
    metalness: 0.04,
  });

  const noseMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x4b4649),
    bumpMap: skinTex.bumpMap,
    bumpScale: 0.042,
    roughness: 0.42, // subtly moist weathered nose leather
    metalness: 0.08,
  });

  // --- Massive Hunched Shoulders & Chest Group (breathes deeply) ---
  const bodyGroup = new THREE.Group();
  bodyGroup.position.set(0, -1.18, -0.18);
  root.add(bodyGroup);

  const shoulderGeo = new THREE.SphereGeometry(1.42, 48, 36);
  shoulderGeo.scale(1.22, 0.78, 0.86);
  const shoulderMesh = new THREE.Mesh(shoulderGeo, skinMat);
  shoulderMesh.userData.zone = 'shoulder';
  bodyGroup.add(shoulderMesh);

  // 18,000 silky flowing shaggy shoulder & chest mane strands
  const shoulderFur = createInstancedFurSystem({
    count: 18000,
    seed: 51023,
    combTexture,
    uniforms: furUniforms,
    sampleRootFn(rand, rootOut, normOut, flowOut, uvOut) {
      // Sample upper/front hemisphere of massive shoulders
      const u = rand();
      const v = rand();
      const phi = (u * 2 - 1) * Math.PI * 0.85;
      const theta = 0.22 + v * 1.42;
      const nx = Math.sin(theta) * Math.sin(phi);
      const ny = Math.cos(theta);
      const nz = Math.sin(theta) * Math.cos(phi);
      if (nz < -0.55) return null;

      rootOut.set(nx * 1.42 * 1.22, ny * 1.42 * 0.78, nz * 1.42 * 0.86);
      normOut.set(nx / 1.22, ny / 0.78, nz / 0.86).normalize();
      // Natural downward & slightly outward shaggy mane flow
      flowOut.set(nx * 0.32, -0.92, nz * 0.12).normalize();
      // Project onto shared comb UV
      uvOut.set((Math.atan2(nx, nz) / (Math.PI * 2) + 1) % 1, Math.max(0.02, Math.min(0.45, (ny + 1) * 0.24)));

      const guard = rand() < 0.62 ? 0.55 + rand() * 0.45 : rand() * 0.35;
      return {
        length: 0.32 + rand() * 0.20 + guard * 0.12,
        width: 0.0075 + rand() * 0.0055,
        guard,
      };
    },
  });
  bodyGroup.add(shoulderFur.mesh);

  // --- Expressive Head Group (nods, tilts, leans into petting!) ---
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.24, 0.06);
  root.add(headGroup);

  // Sculpted head mesh using evalHeadSurface()
  const headGeo = new THREE.SphereGeometry(1, 72, 56);
  const hPos = headGeo.attributes.position;
  const tmpV = new THREE.Vector3();
  for (let i = 0; i < hPos.count; i++) {
    tmpV.fromBufferAttribute(hPos, i).normalize();
    evalHeadSurface(tmpV.x, tmpV.y, tmpV.z, tmpV);
    hPos.setXYZ(i, tmpV.x, tmpV.y, tmpV.z);
  }
  headGeo.computeVertexNormals();

  const headMesh = new THREE.Mesh(headGeo, skinMat);
  headMesh.userData.zone = 'head';
  headGroup.add(headMesh);

  // Sculpted weathered nose bridge & nostrils (dedicated clickable boop target!)
  const noseGroup = new THREE.Group();
  noseGroup.position.set(0, -0.10, 0.99);
  headGroup.add(noseGroup);

  const noseBody = new THREE.Mesh(new THREE.SphereGeometry(0.165, 24, 20), noseMat);
  noseBody.scale.set(1.26, 0.78, 0.72);
  noseBody.userData.zone = 'nose';
  noseGroup.add(noseBody);

  const nostrilMat = new THREE.MeshStandardMaterial({ color: 0x161213, roughness: 0.9 });
  for (const side of [-1, 1]) {
    const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 10), nostrilMat);
    nostril.position.set(side * 0.092, -0.042, 0.065);
    nostril.scale.set(0.85, 0.65, 0.8);
    nostril.userData.zone = 'nose';
    noseGroup.add(nostril);
  }

  // Expressive sculpted lower lip / gentle mouth arc + open-mouth howl cavity & canines
  const mouthGroup = new THREE.Group();
  mouthGroup.position.set(0, -0.44, 0.88);
  headGroup.add(mouthGroup);

  const mouthCreaseGeo = new THREE.TorusGeometry(0.22, 0.022, 10, 24, Math.PI * 0.85);
  const mouthCreaseMat = new THREE.MeshStandardMaterial({ color: 0x261d1d, roughness: 0.85 });
  const mouthArc = new THREE.Mesh(mouthCreaseGeo, mouthCreaseMat);
  mouthArc.rotation.z = Math.PI * 1.075;
  mouthArc.scale.set(1.15, 0.32, 0.65);
  mouthGroup.add(mouthArc);

  // Dark inner mouth cavity + subtle ivory fangs that reveal when he opens wide to growl & howl!
  const howlMouthGroup = new THREE.Group();
  howlMouthGroup.position.set(0, -0.02, 0.02);
  howlMouthGroup.scale.set(1, 0.001, 1);
  howlMouthGroup.visible = false;
  mouthGroup.add(howlMouthGroup);

  const cavityMat = new THREE.MeshStandardMaterial({ color: 0x160a0c, roughness: 0.9 });
  const cavityMesh = new THREE.Mesh(new THREE.SphereGeometry(0.16, 20, 16), cavityMat);
  cavityMesh.scale.set(1.28, 1.05, 0.45);
  howlMouthGroup.add(cavityMesh);

  const fangMat = new THREE.MeshStandardMaterial({ color: 0xeae1cf, roughness: 0.35 });
  const fangGeo = new THREE.ConeGeometry(0.026, 0.09, 8);
  for (const side of [-1, 1]) {
    const upperFang = new THREE.Mesh(fangGeo, fangMat);
    upperFang.position.set(side * 0.095, 0.075, 0.045);
    upperFang.rotation.x = Math.PI;
    howlMouthGroup.add(upperFang);

    const lowerFang = new THREE.Mesh(fangGeo, fangMat);
    lowerFang.position.set(side * 0.085, -0.075, 0.045);
    howlMouthGroup.add(lowerFang);
  }

  // --- CINEMA-GRADE EXPRESSIVE EYES (Multi-layer Iris + Dynamic Pupil + Wet Cornea + Lids + Brows) ---
  const eyes = [];
  const eyeSocketPositions = [
    { side: -1, x: -0.305, y: 0.135, z: 0.795 },
    { side: 1, x: 0.305, y: 0.135, z: 0.795 },
  ];

  const irisMat = new THREE.MeshStandardMaterial({
    map: irisTex,
    roughness: 0.22,
    metalness: 0.05,
    emissive: new THREE.Color(0x3a2208),
    emissiveIntensity: 0.18, // subtle lifelike warm inner luminance
  });

  const corneaMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.24,
    roughness: 0.02,
    metalness: 0.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    reflectivity: 1.0,
  });

  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x050404 });
  const glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

  for (const cfg of eyeSocketPositions) {
    const socketGroup = new THREE.Group();
    socketGroup.position.set(cfg.x, cfg.y, cfg.z);
    headGroup.add(socketGroup);

    // Eyeball pivot (rotates to track user cursor & converge on close fingertips!)
    const eyeballPivot = new THREE.Group();
    socketGroup.add(eyeballPivot);

    // Inner eyeball with iris mapped facing +Z
    const eyeballGeo = new THREE.SphereGeometry(0.142, 32, 24);
    // Align planar UV of front hemisphere onto iris texture
    const uvAttr = eyeballGeo.attributes.uv;
    const pAttr = eyeballGeo.attributes.position;
    for (let i = 0; i < pAttr.count; i++) {
      const px = pAttr.getX(i) / 0.142;
      const py = pAttr.getY(i) / 0.142;
      const pz = pAttr.getZ(i) / 0.142;
      if (pz > 0) {
        uvAttr.setXY(i, 0.5 + px * 0.44, 0.5 + py * 0.44);
      } else {
        uvAttr.setXY(i, 0.04, 0.04);
      }
    }
    const eyeballMesh = new THREE.Mesh(eyeballGeo, irisMat);
    eyeballPivot.add(eyeballMesh);

    // Dynamic pupil disc sitting right on the iris front surface (scales smoothly with affection!)
    const pupilMesh = new THREE.Mesh(new THREE.CircleGeometry(0.048, 24), pupilMat);
    pupilMesh.position.set(0, 0, 0.143);
    eyeballPivot.add(pupilMesh);

    // Dual Pixar-style wet specular catchlight glints
    const glintMain = new THREE.Mesh(new THREE.CircleGeometry(0.015, 12), glintMat);
    glintMain.position.set(0.032, 0.036, 0.148);
    eyeballPivot.add(glintMain);

    const glintSub = new THREE.Mesh(new THREE.CircleGeometry(0.007, 10), glintMat);
    glintSub.position.set(-0.028, -0.026, 0.148);
    eyeballPivot.add(glintSub);

    // Wet glossy cornea outer shell
    const corneaMesh = new THREE.Mesh(new THREE.SphereGeometry(0.149, 28, 22), corneaMat);
    eyeballPivot.add(corneaMesh);

    // Sculpted upper eyelid (hemispherical shell rotating around X to blink & soften gaze)
    const upperLidPivot = new THREE.Group();
    const upperLidGeo = new THREE.SphereGeometry(0.157, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.52);
    const upperLidMesh = new THREE.Mesh(upperLidGeo, skinMat);
    upperLidPivot.add(upperLidMesh);
    socketGroup.add(upperLidPivot);

    // Sculpted lower eyelid (lifts subtly during a warm Duchenne smile / chin scritch!)
    const lowerLidPivot = new THREE.Group();
    const lowerLidGeo = new THREE.SphereGeometry(0.156, 28, 14, 0, Math.PI * 2, Math.PI * 0.54, Math.PI * 0.46);
    const lowerLidMesh = new THREE.Mesh(lowerLidGeo, skinMat);
    lowerLidPivot.add(lowerLidMesh);
    socketGroup.add(lowerLidPivot);

    // Heavy expressive brow ridge pad above each socket
    const browGroup = new THREE.Group();
    browGroup.position.set(cfg.x * 1.02, cfg.y + 0.19, cfg.z + 0.09);
    headGroup.add(browGroup);

    const browMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.24, 8, 16), skinMat);
    browMesh.rotation.z = Math.PI * 0.5;
    browMesh.scale.set(1.0, 1.0, 0.85);
    browGroup.add(browMesh);

    eyes.push({
      side: cfg.side,
      socketGroup,
      eyeballPivot,
      pupilMesh,
      upperLidPivot,
      lowerLidPivot,
      browGroup,
      baseBrowY: cfg.y + 0.19,
    });
  }

  // --- 28,000 Silky Fine Dynamic Head, Cheek, Beard & Brow Fur Strands ---
  const headFur = createInstancedFurSystem({
    count: 28000,
    seed: 73109,
    combTexture,
    uniforms: furUniforms,
    sampleRootFn(rand, rootOut, normOut, flowOut, uvOut) {
      // Uniform sphere sampling
      const u = rand();
      const v = rand();
      const phi = u * Math.PI * 2;
      const cosTheta = 2 * v - 1;
      const sinTheta = Math.sqrt(Math.max(0, 1 - cosTheta * cosTheta));
      const nx = sinTheta * Math.sin(phi);
      const ny = cosTheta;
      const nz = sinTheta * Math.cos(phi);

      const mask = evalFurMask(nx, ny, nz);
      if (mask < 0.12 || rand() > mask) return null;

      evalHeadSurface(nx, ny, nz, rootOut);
      normOut.set(nx, ny, nz).normalize();

      // Smooth continuous anatomical mane flow (zero parting seam across crown -> cheeks -> beard!)
      const outSign = nx >= 0 ? 1 : -1;
      const crownW = smoothstep(0.18, 0.62, ny);
      const beardW = smoothstep(-0.15, -0.55, ny);
      const cheekW = Math.max(0, 1.0 - crownW - beardW);

      const fx = nx * 0.52 * crownW + outSign * 0.62 * cheekW + nx * 0.28 * beardW;
      const fy = -0.18 * crownW + -0.58 * cheekW + -0.94 * beardW;
      const fz = -0.84 * crownW + -0.52 * cheekW + nz * 0.06 * beardW;
      flowOut.set(fx, fy, fz).normalize();

      // Project onto shared comb UV (upper half of texture = head)
      uvOut.set(
        (Math.atan2(nx, nz) / (Math.PI * 2) + 1) % 1,
        Math.max(0.45, Math.min(0.98, 0.48 + (ny + 1) * 0.25))
      );

      // Extra-lush length along crown crest, cheek ruff, and beard; fine downy hair at hairline
      const beardBoost = smoothstep(-0.22, -0.68, ny) * 0.16;
      const ruffBoost = smoothstep(0.42, 0.88, Math.abs(nx)) * 0.14;
      const guard = rand() < 0.58 ? 0.55 + rand() * 0.45 : rand() * 0.35;

      return {
        length: (0.16 + rand() * 0.13 + beardBoost + ruffBoost + guard * 0.08) * (0.32 + 0.68 * mask),
        width: 0.0058 + rand() * 0.0044,
        guard,
      };
    },
  });
  headGroup.add(headFur.mesh);

  // --- Petting & Combing Field Paint & Decay Helpers ---
  function paintPetStroke(worldPoint, strokeVelX, strokeVelY, radiusPx = 6.5) {
    // Convert worldPoint to spherical UV matching head/shoulder comb mapping
    const localY = worldPoint.y;
    const isShoulder = localY < -0.58;
    const angle = Math.atan2(worldPoint.x, Math.max(-0.9, worldPoint.z));
    const u = ((angle / (Math.PI * 2)) + 1) % 1;
    const v = isShoulder
      ? Math.max(0.04, Math.min(0.44, ((localY + 1.18) / 1.1 + 1) * 0.22))
      : Math.max(0.46, Math.min(0.96, 0.48 + ((localY - 0.24) + 1) * 0.25));

    const cx = Math.floor(u * COMB_RES);
    const cy = Math.floor(v * COMB_RES);
    const r = Math.ceil(radiusPx);

    const vx = Math.max(-1, Math.min(1, strokeVelX));
    const vy = Math.max(-1, Math.min(1, strokeVelY));

    for (let dy = -r; dy <= r; dy++) {
      const py = cy + dy;
      if (py < 0 || py >= COMB_RES) continue;
      for (let dx = -r; dx <= r; dx++) {
        const dist = Math.hypot(dx, dy);
        if (dist > radiusPx) continue;
        const px = (cx + dx + COMB_RES) % COMB_RES;
        const w = Math.pow(1 - dist / radiusPx, 1.6);
        const idx = (py * COMB_RES + px) * 4;

        const targetR = 128 + vx * 120;
        const targetG = 128 + vy * 120;
        combData[idx] = Math.round(combData[idx] + (targetR - combData[idx]) * w * 0.65);
        combData[idx + 1] = Math.round(combData[idx + 1] + (targetG - combData[idx + 1]) * w * 0.65);
        combData[idx + 2] = Math.min(255, Math.round(combData[idx + 2] + w * 95));
        combData[idx + 3] = Math.min(255, Math.round(combData[idx + 3] + w * 185));
      }
    }
    combTexture.needsUpdate = true;
  }

  function stepCombRelaxation(dt, shakeActive) {
    // Persistent velvet grain memory: comb decays slowly, warmth fades gently, shake fluffs & resets!
    const combRelax = shakeActive ? Math.min(1, dt * 6.5) : Math.min(1, dt * 0.22);
    const liftRelax = shakeActive ? Math.min(1, dt * 3.0) : Math.min(1, dt * 0.75);
    const warmRelax = Math.min(1, dt * 1.4);

    for (let i = 0; i < COMB_RES * COMB_RES; i++) {
      const idx = i * 4;
      combData[idx] = Math.round(combData[idx] + (128 - combData[idx]) * combRelax);
      combData[idx + 1] = Math.round(combData[idx + 1] + (128 - combData[idx + 1]) * combRelax);
      combData[idx + 2] = Math.max(0, Math.round(combData[idx + 2] * (1 - liftRelax)));
      combData[idx + 3] = Math.max(0, Math.round(combData[idx + 3] * (1 - warmRelax)));
    }
    combTexture.needsUpdate = true;
  }

  const yetiSkinColor = new THREE.Color(0x9ca3ad);
  const bigfootSkinColor = new THREE.Color(0x8a644e);
  const yetiNoseColor = new THREE.Color(0x4b4649);
  const bigfootNoseColor = new THREE.Color(0x3a2820);

  function setCoatMix(mixVal) {
    furUniforms.uCoatMix.value = mixVal;
    skinMat.color.lerpColors(yetiSkinColor, bigfootSkinColor, mixVal);
    noseMat.color.lerpColors(yetiNoseColor, bigfootNoseColor, mixVal);
  }

  // --- Heavy Perspiration 3D Sweat Droplets (attached cleanly on outer brow, temples & cheeks) ---
  const sweatGroup = new THREE.Group();
  headGroup.add(sweatGroup);
  const sweatGeo = new THREE.SphereGeometry(0.036, 12, 12);
  sweatGeo.scale(0.76, 1.48, 0.74); // glistening cinema teardrop bead
  const sweatMat = new THREE.MeshPhysicalMaterial({
    color: 0xd8f4ff,
    emissive: 0x224c66,
    emissiveIntensity: 0.42,
    roughness: 0.04,
    metalness: 0.08,
    transparent: true,
    opacity: 0.92,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
  });
  const sweatDrops = [];
  const sweatAnchors = [
    [-0.30, 0.40, 0.91],
    [-0.18, 0.45, 0.95],
    [-0.05, 0.47, 0.97],
    [0.08, 0.46, 0.97],
    [0.21, 0.44, 0.95],
    [0.32, 0.39, 0.91],
    [-0.41, 0.24, 0.89],
    [0.41, 0.23, 0.89],
    [-0.36, 0.04, 0.92],
    [0.37, 0.03, 0.92],
    [-0.25, 0.34, 0.96],
    [0.25, 0.35, 0.96],
    [-0.12, 0.38, 0.98],
    [0.14, 0.37, 0.98],
  ];
  for (let i = 0; i < sweatAnchors.length; i++) {
    const [ax, ay, az] = sweatAnchors[i];
    const m = new THREE.Mesh(sweatGeo, sweatMat);
    m.visible = false;
    sweatGroup.add(m);
    sweatDrops.push({
      mesh: m,
      baseX: ax,
      baseY: ay,
      baseZ: az,
      phase: i / sweatAnchors.length,
      speed: 0.24 + (i % 5) * 0.07,
      size: 0.75 + (i % 4) * 0.22,
    });
  }

  function updatePerspiration(sweatLevel, dt) {
    const level = Math.max(0, Math.min(1, sweatLevel));
    // Skin glistens visibly as perspiration increases
    skinMat.roughness = 0.74 - level * 0.4;
    if (level <= 0.06) {
      sweatGroup.visible = false;
      return;
    }
    sweatGroup.visible = true;
    const activeCount = Math.max(2, Math.ceil(level * sweatDrops.length));
    for (let i = 0; i < sweatDrops.length; i++) {
      const d = sweatDrops[i];
      if (i >= activeCount) {
        d.mesh.visible = false;
        continue;
      }
      d.mesh.visible = true;
      d.phase = (d.phase + dt * d.speed * (0.55 + level * 1.45)) % 1;
      const p = d.phase;
      // Swell in place (0..0.28), then roll smoothly down brow/cheek (0.28..1.0)
      const slide = p < 0.28 ? 0 : Math.pow((p - 0.28) / 0.72, 1.55);
      const dropScale =
        (p < 0.28 ? 0.35 + (p / 0.28) * 0.65 : 1.0 - Math.max(0, (p - 0.85) / 0.15)) *
        d.size *
        (0.55 + level * 0.65);
      d.mesh.position.set(
        d.baseX + Math.sin(p * Math.PI * 2 + i) * 0.012,
        d.baseY - slide * 0.42,
        d.baseZ - slide * 0.045
      );
      d.mesh.scale.setScalar(Math.max(0.01, dropScale));
    }
  }

  function updateExpression({
    gazeX,
    gazeY,
    crossEye,
    blink,
    eyeOpenness,
    pupilDilation,
    browInnerLift,
    mouthSmile,
    mouthOpen = 0,
    breathPhase,
    headPitch,
    headYaw,
    headTilt,
    leanZ,
    shakeWave,
  }) {
    // Deep slow breathing on shoulders & chest
    const breath = Math.sin(breathPhase);
    bodyGroup.position.y = -1.18 + breath * 0.032;
    bodyGroup.scale.set(1 + breath * 0.014, 1 + breath * 0.022, 1 + breath * 0.018);

    // Head pose (nods, curious tilt, gentle lean into petting, shake-off twist)
    headGroup.position.set(0, 0.24 + breath * 0.024, 0.06 + leanZ);
    headGroup.rotation.set(headPitch, headYaw + shakeWave * 0.24, headTilt + shakeWave * 0.1);

    // Articulated eyes, eyelids, pupils & expressive brows
    const clampedBlink = Math.max(0, Math.min(1, blink));
    for (const eye of eyes) {
      // Eye gaze with vergence & playful cross-eye during nose boop
      const targetYaw = Math.max(-0.42, Math.min(0.42, gazeX * 0.38 - eye.side * crossEye * 0.34));
      const targetPitch = Math.max(-0.28, Math.min(0.28, -gazeY * 0.26 + crossEye * 0.18));
      eye.eyeballPivot.rotation.set(targetPitch, targetYaw, 0);

      // Dynamic pupil dilation (expands warmly when loved & nurtured!)
      const pScale = 0.72 + pupilDilation * 0.62;
      eye.pupilMesh.scale.setScalar(pScale);

      // Upper eyelid rotation: negative X = open upward, positive X = closed over eye
      const openRot = -0.62 * eyeOpenness;
      const closedRot = 0.34;
      eye.upperLidPivot.rotation.x = openRot + (closedRot - openRot) * clampedBlink;

      // Lower eyelid Duchenne smile lift (pushes up gently when smiling/blissful!)
      eye.lowerLidPivot.rotation.x = 0.24 - mouthSmile * 0.22 - clampedBlink * 0.14;

      // Expressive inner/outer brow articulation
      eye.browGroup.position.y = eye.baseBrowY + browInnerLift * 0.048;
      // Inner brow lifts up for hopeful/nurturing gaze, lowers inward for guarded furrow
      eye.browGroup.rotation.z = -eye.side * browInnerLift * 0.24;
    }

    // Mouth gentle smile curl + wide open jaw/fangs during growl & howl
    mouthArc.scale.y = 0.22 + mouthSmile * 0.36;
    mouthArc.rotation.z = Math.PI * (1.075 + (mouthSmile - 0.3) * 0.06);
    if (mouthOpen > 0.02) {
      howlMouthGroup.visible = true;
      howlMouthGroup.scale.set(1 + mouthOpen * 0.14, Math.max(0.05, mouthOpen * 1.12), 1);
      mouthArc.visible = mouthOpen < 0.35;
    } else {
      howlMouthGroup.visible = false;
      mouthArc.visible = true;
    }
  }

  return {
    root,
    bodyGroup,
    headGroup,
    headMesh,
    shoulderMesh,
    noseGroup,
    furUniforms,
    paintPetStroke,
    stepCombRelaxation,
    setCoatMix,
    updatePerspiration,
    updateExpression,
    clickableMeshes: [headMesh, shoulderMesh, noseBody],
  };
}
