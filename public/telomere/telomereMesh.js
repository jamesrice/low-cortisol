import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.172.0/build/three.module.js';
import {
  COMPLEMENT_BASE,
  computeDockSitePositions,
  evaluateTelomerePoint,
  MOLECULAR_ELEMENT_DEFS,
  REPEAT_SEQUENCE,
} from './telomereSim.js';

/**
 * Procedural micro-cellular bump/roughness canvas texture so protein density surfaces
 * catch dramatic shifting rim lighting like real cryo-EM / dark-field microscopy models.
 */
function createCryoSurfaceTexture(size = 256) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 650; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 3 + Math.random() * 14;
    const g = ctx.createRadialGradient(x, y, 0.5, x, y, r);
    const bright = Math.random() > 0.5 ? 215 : 55;
    g.addColorStop(0, `rgba(${bright}, ${bright}, ${bright}, 0.24)`);
    g.addColorStop(1, 'rgba(128, 128, 128, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/** Delicate scientific cryo-reticle ring texture for docking site guidance halos. */
function createDockReticleTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;

  ctx.clearRect(0, 0, size, size);

  // Soft radial optical glow
  const glow = ctx.createRadialGradient(cx, cy, 8, cx, cy, 118);
  glow.addColorStop(0, 'rgba(255, 255, 255, 0.35)');
  glow.addColorStop(0.55, 'rgba(255, 255, 255, 0.12)');
  glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);

  // Fine outer interference ring
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.lineWidth = 2;
  ctx.setLineDash([10, 8]);
  ctx.beginPath();
  ctx.arc(cx, cy, 98, 0, Math.PI * 2);
  ctx.stroke();

  // Inner solid precision ring
  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx, cy, 64, 0, Math.PI * 2);
  ctx.stroke();

  // Four subtle optical alignment ticks
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 72, cy + Math.sin(a) * 72);
    ctx.lineTo(cx + Math.cos(a) * 112, cy + Math.sin(a) * 112);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Deterministic PRNG for organic cryo-EM protein electron-density lobe clusters. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Builds an organic cryo-EM molecular surface envelope (cluster of overlapping smooth
 * electron-density protein domains) rather than cartoon primitives.
 */
function buildCryoProteinComplex(kind, cryoBumpTex) {
  const group = new THREE.Group();
  const rand = mulberry32(kind === 'trf2' ? 101 : kind === 'pot1' ? 202 : 303);
  const sphereGeo = new THREE.IcosahedronGeometry(1, 2);

  // Helper to sculpt a realistic volumetric 3D cryo-EM globular protein domain (folded multi-scale density cluster)
  function addGlobularDomain(cx, cy, cz, rx, ry, rz, count, matPrimary, matSecondary) {
    for (let i = 0; i < count; i++) {
      // Uniform-ish distribution inside an organic triaxial ellipsoid
      const u = rand() * 2 - 1;
      const theta = rand() * Math.PI * 2;
      const rNorm = Math.cbrt(rand());
      const s = Math.sqrt(Math.max(0, 1 - u * u));
      const px = cx + rNorm * s * Math.cos(theta) * rx;
      const py = cy + rNorm * u * ry;
      const pz = cz + rNorm * s * Math.sin(theta) * rz;
      const lobeR = (0.042 + (1 - rNorm * 0.45) * 0.052 + rand() * 0.022);
      const lobe = new THREE.Mesh(sphereGeo, i % 3 === 0 ? matSecondary : matPrimary);
      lobe.position.set(px, py, pz);
      lobe.scale.set(lobeR * (0.85 + rand() * 0.35), lobeR * (0.85 + rand() * 0.35), lobeR * (0.85 + rand() * 0.35));
      group.add(lobe);
    }
  }

  // Delicate translucent cryo-EM electron-density envelope shell around the folded core
  function addDensityVeil(cx, cy, cz, sx, sy, sz, colorHex) {
    const veilMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(colorHex),
      emissive: new THREE.Color(colorHex),
      emissiveIntensity: 0.22,
      roughness: 0.14,
      metalness: 0.05,
      transparent: true,
      opacity: 0.16,
      clearcoat: 1.0,
      depthWrite: false,
    });
    const veil = new THREE.Mesh(sphereGeo, veilMat);
    veil.position.set(cx, cy, cz);
    veil.scale.set(sx, sy, sz);
    group.add(veil);
  }

  if (kind === 'trf2') {
    // TRF2 Homodimer: two sculpted symmetric globular TRFH/Myb domains linked by a sleek helical alpha-bridge
    const matA = new THREE.MeshPhysicalMaterial({
      color: 0x56d8e0,
      emissive: 0x0d4f5c,
      emissiveIntensity: 0.48,
      roughness: 0.26,
      metalness: 0.18,
      clearcoat: 0.92,
      clearcoatRoughness: 0.16,
      bumpMap: cryoBumpTex,
      bumpScale: 0.018,
    });
    const matB = new THREE.MeshPhysicalMaterial({
      color: 0xbceff5,
      emissive: 0x165e6d,
      emissiveIntensity: 0.38,
      roughness: 0.22,
      metalness: 0.14,
      clearcoat: 0.9,
      bumpMap: cryoBumpTex,
      bumpScale: 0.015,
    });

    // Twin globular dimer lobes framing a central duplex DNA binding cleft
    addGlobularDomain(-0.18, 0.02, 0.02, 0.16, 0.2, 0.15, 24, matA, matB);
    addGlobularDomain(0.18, -0.02, -0.02, 0.16, 0.2, 0.15, 24, matA, matB);
    // Dimerization bridge helix
    const bridgePts = [
      new THREE.Vector3(-0.18, 0.12, 0.02),
      new THREE.Vector3(0, 0.2, 0.06),
      new THREE.Vector3(0.18, 0.1, -0.02),
    ];
    const bridge = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(bridgePts), 20, 0.036, 10, false),
      matB
    );
    group.add(bridge);
    addDensityVeil(0, 0.03, 0, 0.42, 0.3, 0.26, '#6ce5e8');
    group.userData.materials = [matA, matB];
  } else if (kind === 'pot1') {
    // POT1–TPP1 Heterodimer: folded double OB-fold globular cradle + luminous golden TEL-patch domain
    const matPot1 = new THREE.MeshPhysicalMaterial({
      color: 0xebb864,
      emissive: 0x6b400b,
      emissiveIntensity: 0.48,
      roughness: 0.26,
      metalness: 0.18,
      clearcoat: 0.94,
      clearcoatRoughness: 0.14,
      bumpMap: cryoBumpTex,
      bumpScale: 0.018,
    });
    const matTpp1 = new THREE.MeshPhysicalMaterial({
      color: 0xffe4b5,
      emissive: 0xc27b1e,
      emissiveIntensity: 0.65,
      roughness: 0.2,
      metalness: 0.14,
      clearcoat: 0.96,
      bumpMap: cryoBumpTex,
      bumpScale: 0.014,
    });

    // OB1 & OB2 folded domains (POT1) + globular TPP1 TEL-patch cap
    addGlobularDomain(-0.14, -0.05, 0.03, 0.17, 0.16, 0.15, 22, matPot1, matTpp1);
    addGlobularDomain(0.12, -0.03, -0.04, 0.16, 0.15, 0.14, 18, matPot1, matTpp1);
    addGlobularDomain(0.06, 0.16, 0.04, 0.14, 0.12, 0.13, 14, matTpp1, matPot1);
    addDensityVeil(0.01, 0.02, 0.01, 0.38, 0.31, 0.25, '#f6ca7c');
    group.userData.materials = [matPot1, matTpp1];
  } else {
    // Telomerase RNP Holoenzyme (Cryo-EM PDB 7TRE-inspired bilobed catalytic core + glowing hTR RNA ribbon!)
    const matTert = new THREE.MeshPhysicalMaterial({
      color: 0xa67eff,
      emissive: 0x38197a,
      emissiveIntensity: 0.55,
      roughness: 0.24,
      metalness: 0.2,
      clearcoat: 0.96,
      clearcoatRoughness: 0.14,
      bumpMap: cryoBumpTex,
      bumpScale: 0.018,
    });
    const matAccessory = new THREE.MeshPhysicalMaterial({
      color: 0x5fa8f5,
      emissive: 0x163d7a,
      emissiveIntensity: 0.48,
      roughness: 0.26,
      metalness: 0.16,
      clearcoat: 0.9,
      bumpMap: cryoBumpTex,
      bumpScale: 0.016,
    });
    const matRna = new THREE.MeshPhysicalMaterial({
      color: 0x56f5cc,
      emissive: 0x22d3a8,
      emissiveIntensity: 1.35,
      roughness: 0.14,
      metalness: 0.08,
      clearcoat: 1.0,
    });

    // Bilobed cryo-EM architecture: hTERT catalytic ring lobe + H/ACA dyskerin lobe
    addGlobularDomain(0.12, 0.11, 0.03, 0.22, 0.19, 0.17, 28, matTert, matAccessory);
    addGlobularDomain(-0.18, -0.1, -0.02, 0.19, 0.17, 0.16, 24, matAccessory, matTert);

    // Internal glowing hTR RNA template ribbon weaving through the bilobed cleft
    const rnaPts = [
      new THREE.Vector3(-0.22, -0.06, 0.12),
      new THREE.Vector3(-0.04, 0.08, 0.16),
      new THREE.Vector3(0.14, 0.02, 0.14),
      new THREE.Vector3(0.24, 0.14, 0.04),
    ];
    const rnaTube = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rnaPts), 28, 0.024, 10, false),
      matRna
    );
    group.add(rnaTube);
    addDensityVeil(-0.02, 0.01, 0.02, 0.46, 0.36, 0.29, '#b996ff');
    group.userData.materials = [matTert, matAccessory, matRna];
  }

  // Generous invisible hit sphere for effortless touch & webcam pinch-grabbing
  const hitProxy = new THREE.Mesh(
    new THREE.SphereGeometry(0.48, 14, 14),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitProxy.userData.zone = 'element';
  hitProxy.userData.elementId = kind;
  group.add(hitProxy);
  group.userData.hitProxy = hitProxy;

  return group;
}

export function createTelomereRig() {
  const root = new THREE.Group();
  const clickableMeshes = [];
  const cryoBumpTex = createCryoSurfaceTexture(256);

  // --- 1. Hyper-Realistic Telomere Double-Helix & T-Loop Geometry (Instanced for silky 60fps stretching) ---
  const BACKBONE_SAMPLES = 210; // dense seamless molecular sugar-phosphate beads along each strand
  const BASE_PAIRS = 96;        // distinct TTAGGG / AATCCC base-pair rungs + exposed 3′ G-overhang bases
  const OVERHANG_START_U = 0.835; // beyond u=0.835, C-strand ends and single-stranded 3′ G-overhang continues!

  // Smooth translucent pearlescent sugar-phosphate backbone material
  const backboneMat = new THREE.MeshPhysicalMaterial({
    color: 0xdaf2ff,
    emissive: 0x164a66,
    emissiveIntensity: 0.42,
    roughness: 0.2,
    metalness: 0.16,
    clearcoat: 0.95,
    clearcoatRoughness: 0.12,
    bumpMap: cryoBumpTex,
    bumpScale: 0.008,
  });

  // 2 strands * BACKBONE_SAMPLES (strand B hides smoothly past OVERHANG_START_U!)
  const backboneGeo = new THREE.IcosahedronGeometry(0.056, 2);
  const backboneMesh = new THREE.InstancedMesh(backboneGeo, backboneMat, BACKBONE_SAMPLES * 2);
  backboneMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  root.add(backboneMesh);

  // Subtle internal glowing rib lines connecting backbone beads smoothly into continuous ribbons
  const ribPosA = new Float32Array(BACKBONE_SAMPLES * 3);
  const ribPosB = new Float32Array(BACKBONE_SAMPLES * 3);
  const ribGeoA = new THREE.BufferGeometry();
  const ribGeoB = new THREE.BufferGeometry();
  ribGeoA.setAttribute('position', new THREE.BufferAttribute(ribPosA, 3));
  ribGeoB.setAttribute('position', new THREE.BufferAttribute(ribPosB, 3));

  const ribMatA = new THREE.LineBasicMaterial({
    color: 0x8beeff,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const ribMatB = new THREE.LineBasicMaterial({
    color: 0x6ea6ff,
    transparent: true,
    opacity: 0.58,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const ribLineA = new THREE.Line(ribGeoA, ribMatA);
  const ribLineB = new THREE.Line(ribGeoB, ribMatB);
  root.add(ribLineA, ribLineB);

  // Sculpted organic nucleotide bases (purines & pyrimidines) meeting across hydrogen-bond clefts
  const baseGeo = new THREE.CapsuleGeometry(0.028, 0.072, 6, 12);
  const baseMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    emissive: 0x1a5368,
    emissiveIntensity: 0.38,
    roughness: 0.24,
    metalness: 0.12,
    clearcoat: 0.88,
    clearcoatRoughness: 0.16,
  });
  // 2 nucleotide halves per base pair (strand A G-rich TTAGGG + strand B complementary AATCCC)
  const basesMesh = new THREE.InstancedMesh(baseGeo, baseMat, BASE_PAIRS * 2);
  basesMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  root.add(basesMesh);

  // Delicate luminous hydrogen-bond bridges shimmering between paired bases
  const hBondPos = new Float32Array(BASE_PAIRS * 2 * 3);
  const hBondGeo = new THREE.BufferGeometry();
  hBondGeo.setAttribute('position', new THREE.BufferAttribute(hBondPos, 3));
  const hBondMat = new THREE.LineBasicMaterial({
    color: 0xbdf4ff,
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const hBondLines = new THREE.LineSegments(hBondGeo, hBondMat);
  root.add(hBondLines);

  // Invisible spaced hit-spheres along the T-loop curve so users can stretch any segment!
  const telomereHitSpheres = [];
  const HIT_SEGMENTS = 14;
  for (let i = 0; i < HIT_SEGMENTS; i++) {
    const u = 0.14 + (i / (HIT_SEGMENTS - 1)) * 0.84;
    const proxy = new THREE.Mesh(
      new THREE.SphereGeometry(0.36, 10, 10),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    proxy.userData.zone = 'telomere';
    proxy.userData.u = u;
    root.add(proxy);
    telomereHitSpheres.push(proxy);
    clickableMeshes.push(proxy);
  }

  // --- 2. Three Interactive Cryo-EM Molecular Protein Complexes ---
  const elementGroups = {};
  for (const id of Object.keys(MOLECULAR_ELEMENT_DEFS)) {
    const grp = buildCryoProteinComplex(id, cryoBumpTex);
    root.add(grp);
    elementGroups[id] = grp;
    clickableMeshes.push(grp.userData.hitProxy);
  }

  // --- 3. Subtle Cryo-Reticle Docking Site Halos & Magnetic Guidance Tether ---
  const reticleTex = createDockReticleTexture();
  const dockHalos = {};
  for (const [id, def] of Object.entries(MOLECULAR_ELEMENT_DEFS)) {
    const mat = new THREE.MeshBasicMaterial({
      map: reticleTex,
      color: new THREE.Color(def.colorHex),
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.95), mat);
    root.add(ring);
    dockHalos[def.dockSiteId] = { mesh: ring, mat, elementId: id };
  }

  // Subtle translucent guidance filament linking carried element -> valid biological dock site
  const tetherPositions = new Float32Array(2 * 3);
  const tetherGeo = new THREE.BufferGeometry();
  tetherGeo.setAttribute('position', new THREE.BufferAttribute(tetherPositions, 3));
  const tetherMat = new THREE.LineBasicMaterial({
    color: 0x9ef0ff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const guidanceTether = new THREE.Line(tetherGeo, tetherMat);
  root.add(guidanceTether);

  // --- 4. Distant Deep-Field Nucleosome Bokeh Spheres (Atmospheric Microscopic Depth) ---
  const bokehGroup = new THREE.Group();
  const bokehGeo = new THREE.IcosahedronGeometry(0.45, 2);
  const bokehMat = new THREE.MeshPhysicalMaterial({
    color: 0x264463,
    emissive: 0x0c1e33,
    emissiveIntensity: 0.35,
    roughness: 0.55,
    metalness: 0.05,
    transparent: true,
    opacity: 0.22,
  });
  const bokehRand = mulberry32(808);
  const bokehNodes = [];
  for (let i = 0; i < 16; i++) {
    const m = new THREE.Mesh(bokehGeo, bokehMat);
    const x = (bokehRand() - 0.5) * 11.5;
    const y = (bokehRand() - 0.5) * 7.2;
    const z = -2.8 - bokehRand() * 5.2;
    const s = 0.45 + bokehRand() * 1.15;
    m.position.set(x, y, z);
    m.scale.setScalar(s);
    bokehGroup.add(m);
    bokehNodes.push({ mesh: m, baseY: y, phase: bokehRand() * Math.PI * 2, speed: 0.18 + bokehRand() * 0.22 });
  }
  root.add(bokehGroup);

  // --- Reusable Scratch Objects (zero GC per frame) ---
  const _p0 = new THREE.Vector3();
  const _p1 = new THREE.Vector3();
  const _tan = new THREE.Vector3();
  const _norm = new THREE.Vector3();
  const _binorm = new THREE.Vector3();
  const _refUp = new THREE.Vector3(0, 0, 1);
  const _altUp = new THREE.Vector3(0, 1, 0);
  const _posA = new THREE.Vector3();
  const _posB = new THREE.Vector3();
  const _mid = new THREE.Vector3();
  const _dir = new THREE.Vector3();
  const _upY = new THREE.Vector3(0, 1, 0);
  const _dummy = new THREE.Object3D();
  const _color = new THREE.Color();

  // Scientific cryo-EM base color palette (G-rich telomeric motif stands out cleanly!)
  const COLOR_G = new THREE.Color('#49e8db'); // Guanine triplet — luminous cryo-teal
  const COLOR_T = new THREE.Color('#dceeff'); // Thymine — frosted pearl-ice
  const COLOR_A = new THREE.Color('#f5d497'); // Adenine — warm champagne gold
  const COLOR_C = new THREE.Color('#6699f5'); // Cytosine — deep cryo-sapphire
  const COLOR_OVERHANG_GLOW = new THREE.Color('#ffd994'); // Exposed 3′ G-overhang warmth
  const COLOR_CATALYTIC = new THREE.Color('#c79eff'); // Telomerase synthesis pulse violet
  const COLOR_STRETCH = new THREE.Color('#a8f7ff'); // Elastic tension shimmer
  const COLOR_BACKBONE_A = new THREE.Color('#d2f4ff');
  const COLOR_BACKBONE_B = new THREE.Color('#8cbcff');

  function getBaseColor(baseChar) {
    if (baseChar === 'G') return COLOR_G;
    if (baseChar === 'T') return COLOR_T;
    if (baseChar === 'A') return COLOR_A;
    return COLOR_C;
  }

  /** Helper: computes an orthonormal Bishop-like frame at parameter u along the telomere. */
  function sampleFrame(u, simState, elapsed, outPos, outNorm, outBinorm) {
    const pt = evaluateTelomerePoint(u, simState, elapsed);
    const nextPt = evaluateTelomerePoint(Math.min(1, u + 0.006), simState, elapsed);
    const prevPt = evaluateTelomerePoint(Math.max(0, u - 0.006), simState, elapsed);
    outPos.set(pt[0], pt[1], pt[2]);
    _tan.set(nextPt[0] - prevPt[0], nextPt[1] - prevPt[1], nextPt[2] - prevPt[2]);
    if (_tan.lengthSq() < 1e-6) _tan.set(1, 0, 0);
    else _tan.normalize();

    const ref = Math.abs(_tan.dot(_refUp)) > 0.92 ? _altUp : _refUp;
    outNorm.crossVectors(_tan, ref).normalize();
    outBinorm.crossVectors(_tan, outNorm).normalize();
  }

  /**
   * Updates all 3D telomeric geometry, nucleotide bases, protein complexes,
   * and optical docking guidance reticles at 60fps.
   */
  function update(dt, elapsed, simState, camera, lightingSample) {
    // 1. Update dense double-helix sugar-phosphate backbone ribbons
    const totalTurns = 11.5; // ~11.5 helical turns across the rendered telomere tract
    const grooveOffset = 2.38; // ~136° real B-DNA major/minor groove asymmetry!
    const baseHelixRadius = 0.195;

    let ribBCount = 0;
    for (let i = 0; i < BACKBONE_SAMPLES; i++) {
      const u = i / (BACKBONE_SAMPLES - 1);
      sampleFrame(u, simState, elapsed, _p0, _norm, _binorm);

      // Local elastic unwinding & radial tightening when stretched!
      const du = u - simState.stretchFocusU;
      const localStretch = simState.stretchStrain * Math.exp(-(du * du) / 0.08);
      const helixR = baseHelixRadius * (1 - localStretch * 0.12 + (u > OVERHANG_START_U ? 0.04 : 0));
      const theta = u * Math.PI * 2 * totalTurns - localStretch * 2.1 + elapsed * 0.14;

      // Strand A (5′ -> 3′ G-rich TTAGGG strand — runs the entire length into the 3′ overhang!)
      const cosA = Math.cos(theta);
      const sinA = Math.sin(theta);
      _posA
        .copy(_p0)
        .addScaledVector(_norm, cosA * helixR)
        .addScaledVector(_binorm, sinA * helixR);

      ribPosA[i * 3] = _posA.x;
      ribPosA[i * 3 + 1] = _posA.y;
      ribPosA[i * 3 + 2] = _posA.z;

      _dummy.position.copy(_posA);
      const waveHit =
        simState.catalyticWave > 0.01
          ? Math.exp(-Math.pow((u - (1 - simState.catalyticWave * 0.85)) / 0.14, 2)) * simState.catalyticWave
          : 0;
      const beadScaleA = (u > OVERHANG_START_U ? 0.92 : 1.0) * (1 + waveHit * 0.35 + localStretch * 0.18);
      _dummy.scale.setScalar(beadScaleA);
      _dummy.rotation.set(i * 0.15, theta, 0);
      _dummy.updateMatrix();
      backboneMesh.setMatrixAt(i, _dummy.matrix);

      _color.copy(COLOR_BACKBONE_A);
      if (u > OVERHANG_START_U) _color.lerp(COLOR_OVERHANG_GLOW, 0.52);
      if (waveHit > 0.02) _color.lerp(COLOR_CATALYTIC, waveHit * 0.85);
      if (localStretch > 0.05) _color.lerp(COLOR_STRETCH, localStretch * 0.55);
      backboneMesh.setColorAt(i, _color);

      // Strand B (3′ -> 5′ complementary C-rich strand — terminates at OVERHANG_START_U!)
      const idxB = BACKBONE_SAMPLES + i;
      if (u <= OVERHANG_START_U) {
        const thetaB = theta + grooveOffset;
        const cosB = Math.cos(thetaB);
        const sinB = Math.sin(thetaB);
        // Subtle D-loop displacement opening near the junction!
        const dLoopDist = Math.abs(u - 0.31);
        const dLoopPush = dLoopDist < 0.09 ? Math.cos((dLoopDist / 0.09) * Math.PI * 0.5) * simState.dLoopAperture * 0.12 : 0;
        const rB = helixR + dLoopPush;

        _posB
          .copy(_p0)
          .addScaledVector(_norm, cosB * rB)
          .addScaledVector(_binorm, sinB * rB);

        ribPosB[ribBCount * 3] = _posB.x;
        ribPosB[ribBCount * 3 + 1] = _posB.y;
        ribPosB[ribBCount * 3 + 2] = _posB.z;
        ribBCount += 1;

        _dummy.position.copy(_posB);
        _dummy.scale.setScalar(0.96 + localStretch * 0.14);
        _dummy.rotation.set(i * 0.15, thetaB, 0);
        _dummy.updateMatrix();
        backboneMesh.setMatrixAt(idxB, _dummy.matrix);

        _color.copy(COLOR_BACKBONE_B);
        if (waveHit > 0.02) _color.lerp(COLOR_CATALYTIC, waveHit * 0.6);
        backboneMesh.setColorAt(idxB, _color);
      } else {
        // Hide strand B cleanly past the 5′ terminus so the 3′ single-stranded G-overhang is unmistakable!
        _dummy.position.set(0, -999, 0);
        _dummy.scale.setScalar(0.0001);
        _dummy.updateMatrix();
        backboneMesh.setMatrixAt(idxB, _dummy.matrix);
      }
    }
    backboneMesh.instanceMatrix.needsUpdate = true;
    if (backboneMesh.instanceColor) backboneMesh.instanceColor.needsUpdate = true;
    ribGeoA.attributes.position.needsUpdate = true;
    ribGeoB.setDrawRange(0, ribBCount);
    ribGeoB.attributes.position.needsUpdate = true;

    // 2. Update 96 TTAGGG / AATCCC nucleotide base-pair rungs & hydrogen bonds
    let bondPairs = 0;
    for (let i = 0; i < BASE_PAIRS; i++) {
      const u = 0.02 + (i / (BASE_PAIRS - 1)) * 0.96;
      sampleFrame(u, simState, elapsed, _p0, _norm, _binorm);

      const du = u - simState.stretchFocusU;
      const localStretch = simState.stretchStrain * Math.exp(-(du * du) / 0.08);
      const helixR = baseHelixRadius * (1 - localStretch * 0.12 + (u > OVERHANG_START_U ? 0.04 : 0));
      const theta = u * Math.PI * 2 * totalTurns - localStretch * 2.1 + elapsed * 0.14;
      const thetaB = theta + grooveOffset;

      _posA
        .copy(_p0)
        .addScaledVector(_norm, Math.cos(theta) * helixR)
        .addScaledVector(_binorm, Math.sin(theta) * helixR);

      _posB
        .copy(_p0)
        .addScaledVector(_norm, Math.cos(thetaB) * helixR)
        .addScaledVector(_binorm, Math.sin(thetaB) * helixR);

      const baseA = REPEAT_SEQUENCE[i % REPEAT_SEQUENCE.length];
      const baseB = COMPLEMENT_BASE[baseA];
      const isPurineA = baseA === 'G' || baseA === 'A';

      const waveHit =
        simState.catalyticWave > 0.01
          ? Math.exp(-Math.pow((u - (1 - simState.catalyticWave * 0.85)) / 0.14, 2)) * simState.catalyticWave
          : 0;

      // Strand A base (always present — duplex + exposed 3′ G-rich overhang!)
      _dir.subVectors(_p0, _posA);
      const lenA = _dir.length();
      if (lenA > 1e-5) _dir.divideScalar(lenA);

      // Slight hydrogen-bond opening gap when stretched
      const gapShift = 0.032 + localStretch * 0.045;
      _mid.copy(_posA).addScaledVector(_dir, Math.max(0.04, helixR * 0.52 - gapShift));
      _dummy.position.copy(_mid);
      _dummy.quaternion.setFromUnitVectors(_upY, _dir);
      _dummy.scale.set(isPurineA ? 1.12 : 0.92, isPurineA ? 1.08 : 0.88, isPurineA ? 1.12 : 0.92);
      _dummy.updateMatrix();
      basesMesh.setMatrixAt(i * 2, _dummy.matrix);

      _color.copy(getBaseColor(baseA));
      if (u > OVERHANG_START_U) _color.lerp(COLOR_OVERHANG_GLOW, 0.45);
      if (waveHit > 0.02) _color.lerp(COLOR_CATALYTIC, waveHit * 0.9);
      basesMesh.setColorAt(i * 2, _color);

      // Strand B complementary base (only up to OVERHANG_START_U!)
      if (u <= OVERHANG_START_U) {
        _p1.subVectors(_p0, _posB);
        const lenB = _p1.length();
        if (lenB > 1e-5) _p1.divideScalar(lenB);

        _mid.copy(_posB).addScaledVector(_p1, Math.max(0.04, helixR * 0.52 - gapShift));
        _dummy.position.copy(_mid);
        _dummy.quaternion.setFromUnitVectors(_upY, _p1);
        _dummy.scale.set(isPurineA ? 0.92 : 1.1, isPurineA ? 0.88 : 1.06, isPurineA ? 0.92 : 1.1);
        _dummy.updateMatrix();
        basesMesh.setMatrixAt(i * 2 + 1, _dummy.matrix);

        _color.copy(getBaseColor(baseB));
        if (waveHit > 0.02) _color.lerp(COLOR_CATALYTIC, waveHit * 0.65);
        basesMesh.setColorAt(i * 2 + 1, _color);

        // Luminous hydrogen-bond bridge spanning across the pairing cleft
        const hb = bondPairs * 6;
        hBondPos[hb] = _posA.x + _dir.x * (helixR * 0.62);
        hBondPos[hb + 1] = _posA.y + _dir.y * (helixR * 0.62);
        hBondPos[hb + 2] = _posA.z + _dir.z * (helixR * 0.62);
        hBondPos[hb + 3] = _posB.x + _p1.x * (helixR * 0.62);
        hBondPos[hb + 4] = _posB.y + _p1.y * (helixR * 0.62);
        hBondPos[hb + 5] = _posB.z + _p1.z * (helixR * 0.62);
        bondPairs += 1;
      } else {
        _dummy.position.set(0, -999, 0);
        _dummy.scale.setScalar(0.0001);
        _dummy.updateMatrix();
        basesMesh.setMatrixAt(i * 2 + 1, _dummy.matrix);
      }
    }
    basesMesh.instanceMatrix.needsUpdate = true;
    if (basesMesh.instanceColor) basesMesh.instanceColor.needsUpdate = true;
    hBondGeo.setDrawRange(0, bondPairs * 2);
    hBondGeo.attributes.position.needsUpdate = true;
    hBondMat.opacity = 0.28 + simState.stretchStrain * 0.45 + simState.catalyticWave * 0.25;

    // 3. Keep invisible telomere hit proxies synced to the stretched 3D curve
    for (const proxy of telomereHitSpheres) {
      const pt = evaluateTelomerePoint(proxy.userData.u, simState, elapsed);
      proxy.position.set(pt[0], pt[1], pt[2]);
    }

    // 4. Update the 3 interactive Cryo-EM Molecular Complexes (TRF2, POT1–TPP1, Telomerase)
    const sites = computeDockSitePositions(simState, elapsed);
    let activeTether = false;

    for (const [id, el] of Object.entries(simState.elements)) {
      const grp = elementGroups[id];
      if (!grp) continue;

      grp.position.set(el.pos[0], el.pos[1], el.pos[2]);

      // Gentle serene molecular rotation (orients calmly when docked!)
      const rotSpeed = el.grabbed ? 0.75 : el.docked ? 0.14 : 0.32;
      grp.rotation.y += dt * rotSpeed;
      grp.rotation.x = Math.sin(elapsed * 0.55 + (id === 'trf2' ? 0 : id === 'pot1' ? 2 : 4)) * (el.docked ? 0.12 : 0.26);

      const targetScale = el.grabbed
        ? 1.14 + el.proximity * 0.08
        : el.docked
          ? 1.06 + el.dockPulse * 0.24
          : 1.0 + Math.sin(elapsed * 1.4 + id.length) * 0.03;
      const curScale = grp.scale.x + (targetScale - grp.scale.x) * Math.min(1, dt * 8);
      grp.scale.setScalar(curScale);

      // Subtle emissive luminescence pulse when grabbed, near target, or freshly docked!
      const mats = grp.userData.materials || [];
      mats.forEach((m, mIdx) => {
        const baseE = mIdx === 2 ? 1.15 : 0.42;
        m.emissiveIntensity =
          baseE +
          (el.grabbed ? 0.25 + el.proximity * 0.48 : 0) +
          (el.docked ? 0.18 + el.dockPulse * 0.85 : 0);
      });

      // Update matching docking reticle halo
      const halo = dockHalos[el.dockSiteId];
      if (halo) {
        const sitePos = sites[el.dockSiteId];
        halo.mesh.position.set(sitePos[0], sitePos[1], sitePos[2]);
        halo.mesh.lookAt(camera.position);
        halo.mesh.rotation.z += elapsed * (el.grabbed ? 1.1 : 0.35);

        const isCarried = simState.carriedElementId === id;
        const targetOpacity = isCarried
          ? 0.32 + el.proximity * 0.62
          : el.docked
            ? el.dockPulse * 0.65
            : 0.07 + Math.sin(elapsed * 1.6 + id.length) * 0.03;
        halo.mat.opacity += (targetOpacity - halo.mat.opacity) * Math.min(1, dt * 7);

        const ringScale = isCarried ? 1.25 - el.proximity * 0.42 : 0.82 + el.dockPulse * 0.5;
        halo.mesh.scale.setScalar(ringScale);

        if (isCarried) {
          activeTether = true;
          tetherPositions[0] = el.pos[0];
          tetherPositions[1] = el.pos[1];
          tetherPositions[2] = el.pos[2];
          tetherPositions[3] = sitePos[0];
          tetherPositions[4] = sitePos[1];
          tetherPositions[5] = sitePos[2];
          tetherGeo.attributes.position.needsUpdate = true;
          tetherMat.color.set(MOLECULAR_ELEMENT_DEFS[id].colorHex);
          tetherMat.opacity = 0.18 + el.proximity * 0.55;
        }
      }
    }

    if (!activeTether) {
      tetherMat.opacity += (0 - tetherMat.opacity) * Math.min(1, dt * 8);
    }

    // 5. Drift deep-field nucleosome bokeh gently & tint with ambient lighting
    bokehMat.color.setRGB(
      lightingSample.fill[0] * 0.72,
      lightingSample.fill[1] * 0.78,
      lightingSample.fill[2] * 0.88,
      THREE.SRGBColorSpace
    );
    for (const b of bokehNodes) {
      b.mesh.position.y = b.baseY + Math.sin(elapsed * b.speed + b.phase) * 0.25;
      b.mesh.rotation.y += dt * 0.08;
    }
  }

  return {
    root,
    clickableMeshes,
    elementGroups,
    update,
  };
}
