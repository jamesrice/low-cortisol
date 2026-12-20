import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.172.0/build/three.module.js';
import {
  clamp,
  createPrng,
  getRiverChannel,
  lerp,
  MAX_WAKE_POINTS,
  sampleTerrainHeight,
  sampleTerrainNormal,
  SCENERY_SETTINGS,
  smoothstep,
} from './sceneryLogic.js';

// ============================================================================
// Shared GLSL Simplex/Value Noise, NaN-Safe Power & Unified Aerial Perspective
// ============================================================================
export const GLSL_SCENERY_COMMON = /* glsl */ `
float safePow(float base, float expVal) {
  return pow(max(base, 0.0001), expVal);
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

float hash13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}

float vnoise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y) * 2.0 - 1.0;
}

float vnoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  float n000 = hash13(i);
  float n100 = hash13(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash13(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash13(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash13(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash13(i + vec3(1.0, 0.0, 0.0 + 1.0));
  float n011 = hash13(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash13(i + vec3(1.0, 1.0, 1.0));
  float nx00 = mix(n000, n100, u.x);
  float nx10 = mix(n010, n110, u.x);
  float nx01 = mix(n001, n101, u.x);
  float nx11 = mix(n011, n111, u.x);
  float nxy0 = mix(nx00, nx10, u.y);
  float nxy1 = mix(nx01, nx11, u.y);
  return mix(nxy0, nxy1, u.z) * 2.0 - 1.0;
}

float fbm2(vec2 p) {
  float v = 0.0;
  float a = 0.52;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    v += a * vnoise2(p);
    p = rot * p * 2.04 + vec2(13.7, 29.3);
    a *= 0.5;
  }
  return v;
}

float fbm3(vec3 p) {
  float v = 0.0;
  float a = 0.52;
  for (int i = 0; i < 4; i++) {
    v += a * vnoise3(p);
    p = p * 2.05 + vec3(11.3, 27.1, 19.7);
    a *= 0.5;
  }
  return v;
}

float sampleCloudShadowExt(vec2 worldXZ, float time, float cloudCover, float shadowStrength, float driftSpeed) {
  vec2 uv = worldXZ * 0.032 + vec2(time * 0.016, -time * 0.011) * driftSpeed;
  float n = fbm2(uv) * 0.5 + 0.5;
  float shadowMask = smoothstep(0.34, 0.72, n + (cloudCover - 0.5) * 0.36);
  return mix(1.0, 1.0 - cloudCover * shadowStrength, shadowMask);
}

float sampleWindGustFieldExt(vec2 worldXZ, vec2 windDir, float windPhase, float gustZ, float gustStrength, float waveScale) {
  float invScale = 1.0 / max(0.25, waveScale);
  vec2 flow = worldXZ * (0.095 * invScale) - windDir * (windPhase * 1.18);
  vec2 crossFlow = vec2(-windDir.y, windDir.x);
  float waveA = sin(dot(worldXZ, windDir) * (0.28 * invScale) - windPhase * 2.45 + fbm2(flow) * 2.8);
  float waveB = sin(dot(worldXZ, windDir * 0.82 + crossFlow * 0.38) * (0.46 * invScale) - windPhase * 3.2);
  float billow = smoothstep(-0.28, 0.86, waveA * 0.64 + waveB * 0.36);

  float distFront = worldXZ.y - gustZ;
  float chinook = exp(-(distFront * distFront) * 0.028) * gustStrength;
  return clamp(billow + chinook * 1.15, 0.0, 1.85);
}

vec3 applyAerialPerspectiveExt(
  vec3 baseCol,
  vec3 worldPos,
  vec3 camPos,
  vec3 sunDir,
  vec3 hazeCol,
  vec3 sunHazeCol,
  float mistDensity,
  float fogStartDist
) {
  vec3 toFrag = worldPos - camPos;
  float dist = length(toFrag);
  vec3 viewDir = toFrag / max(dist, 0.0001);

  float effDist = max(0.0, dist - fogStartDist);
  float density = (0.0024 + mistDensity * 0.0058) * exp(-max(worldPos.y, -1.0) * 0.028);
  float fogFactor = 1.0 - exp(-safePow(effDist * density, 1.15));

  float lowMist = exp(-max(worldPos.y + 0.35, 0.0) * 1.15) * smoothstep(fogStartDist + 12.0, fogStartDist + 65.0, dist) * mistDensity * 0.22;
  fogFactor = clamp(fogFactor + lowMist, 0.0, 0.90);

  float sunAlign = clamp(dot(viewDir, sunDir), 0.0, 1.0);
  float mie = safePow(sunAlign, 7.0) * 0.55 + safePow(sunAlign, 24.0) * 0.35;
  vec3 scatterCol = mix(hazeCol, sunHazeCol, clamp(mie, 0.0, 0.92));
  return clamp(mix(baseCol, scatterCol, fogFactor), vec3(0.0), vec3(10.0));
}
`;

// ============================================================================
// 1. High-Resolution Botanical Rocky Mountain Conifer Bough & Fissured Bark
// ============================================================================
function createBotanicalPineBoughTexture() {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  const rand = createPrng(0x50494e45);

  function drawNeedleCluster(ox, oy, baseAngle, length, shade) {
    const needles = 5;
    for (let n = 0; n < needles; n++) {
      const spread = ((n / (needles - 1)) - 0.5) * (0.68 + rand() * 0.35);
      const ang = baseAngle + spread;
      const len = length * (0.68 + rand() * 0.45);
      const curve = (rand() - 0.5) * 14;

      const ex = ox + Math.cos(ang) * len;
      const ey = oy + Math.sin(ang) * len + curve;
      const cx = (ox + ex) * 0.5;
      const cy = (oy + ey) * 0.5 + curve * 0.4;

      const r0 = Math.round((8 + rand() * 8) * shade);
      const g0 = Math.round((19 + rand() * 12) * shade);
      const b0 = Math.round((10 + rand() * 8) * shade);

      const r1 = Math.round((20 + rand() * 14) * shade);
      const g1 = Math.round((44 + rand() * 20) * shade);
      const b1 = Math.round((20 + rand() * 11) * shade);

      const r2 = Math.round((40 + rand() * 22) * shade);
      const g2 = Math.round((68 + rand() * 24) * shade);
      const b2 = Math.round((29 + rand() * 14) * shade);

      const grad = ctx.createLinearGradient(ox, oy, ex, ey);
      grad.addColorStop(0.0, `rgba(${r0}, ${g0}, ${b0}, 0.98)`);
      grad.addColorStop(0.55, `rgba(${r1}, ${g1}, ${b1}, 0.96)`);
      grad.addColorStop(1.0, `rgba(${r2}, ${g2}, ${b2}, 0.92)`);

      ctx.strokeStyle = grad;
      ctx.lineWidth = 2.6 + rand() * 1.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.quadraticCurveTo(cx, cy, ex, ey);
      ctx.stroke();
    }
  }

  const twigs = [
    { startT: 0.02, side: 0, len: 820, angle: -Math.PI * 0.5 + 0.05, width: 16 },
    { startT: 0.12, side: -1, len: 360, angle: -Math.PI * 0.5 - 0.88, width: 10 },
    { startT: 0.17, side: 1, len: 390, angle: -Math.PI * 0.5 + 0.84, width: 10 },
    { startT: 0.29, side: -1, len: 330, angle: -Math.PI * 0.5 - 0.76, width: 8.5 },
    { startT: 0.35, side: 1, len: 310, angle: -Math.PI * 0.5 + 0.78, width: 8.5 },
    { startT: 0.48, side: -1, len: 265, angle: -Math.PI * 0.5 - 0.68, width: 7.0 },
    { startT: 0.53, side: 1, len: 280, angle: -Math.PI * 0.5 + 0.64, width: 7.0 },
    { startT: 0.66, side: -1, len: 205, angle: -Math.PI * 0.5 - 0.58, width: 5.5 },
    { startT: 0.70, side: 1, len: 195, angle: -Math.PI * 0.5 + 0.56, width: 5.5 },
    { startT: 0.82, side: -1, len: 125, angle: -Math.PI * 0.5 - 0.46, width: 4.2 },
    { startT: 0.85, side: 1, len: 120, angle: -Math.PI * 0.5 + 0.44, width: 4.2 },
  ];

  for (const tw of twigs) {
    const ox = 512 + Math.sin(tw.startT * 4.0) * 18;
    const oy = 985 - tw.startT * 810;
    const steps = Math.floor(tw.len / 20);
    for (let s = 2; s <= steps; s++) {
      if (rand() < 0.16) continue;
      const f = s / steps;
      const bx = ox + Math.cos(tw.angle) * tw.len * f + (rand() - 0.5) * 10;
      const by = oy + Math.sin(tw.angle) * tw.len * f + (rand() - 0.5) * 10;
      const nLen = (62 + (1 - f * 0.4) * 44) * (tw.side === 0 ? 0.95 : 0.85);
      drawNeedleCluster(bx, by, tw.angle - 0.55, nLen, 0.52 + f * 0.2);
      drawNeedleCluster(bx, by, tw.angle + 0.55, nLen, 0.52 + f * 0.2);
    }
  }

  for (const tw of twigs) {
    const ox = 512 + Math.sin(tw.startT * 4.0) * 18;
    const oy = 985 - tw.startT * 810;
    const ex = ox + Math.cos(tw.angle) * tw.len * 0.92;
    const ey = oy + Math.sin(tw.angle) * tw.len * 0.92;
    ctx.strokeStyle = '#241811';
    ctx.lineWidth = tw.width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.quadraticCurveTo((ox + ex) * 0.5 + tw.side * 12, (oy + ey) * 0.5, ex, ey);
    ctx.stroke();
  }

  for (const tw of twigs) {
    const ox = 512 + Math.sin(tw.startT * 4.0) * 18;
    const oy = 985 - tw.startT * 810;
    const steps = Math.floor(tw.len / 17);
    for (let s = 3; s <= steps; s++) {
      if (rand() < 0.18) continue;
      const f = s / steps;
      const bx = ox + Math.cos(tw.angle) * tw.len * f;
      const by = oy + Math.sin(tw.angle) * tw.len * f;
      const nLen = (58 + (1 - f * 0.35) * 42) * (tw.side === 0 ? 1.0 : 0.88);
      const shade = 0.82 + f * 0.38;
      drawNeedleCluster(bx, by, tw.angle - 0.38 + (rand() - 0.5) * 0.3, nLen, shade);
      drawNeedleCluster(bx, by, tw.angle + 0.38 + (rand() - 0.5) * 0.3, nLen, shade);
      if (s >= steps - 1) {
        drawNeedleCluster(bx, by, tw.angle, nLen * 0.88, shade * 1.1);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function createPonderosaBarkTexture() {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const rand = createPrng(0x4241524b);

  ctx.fillStyle = '#17100c';
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 480; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const pw = 8 + rand() * 22;
    const ph = 34 + rand() * 88;
    const warm = rand();
    const r = Math.round(lerp(52, 108, warm));
    const g = Math.round(lerp(38, 68, warm));
    const b = Math.round(lerp(30, 44, warm));
    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${0.38 + rand() * 0.45})`;
    ctx.beginPath();
    ctx.roundRect(x - pw * 0.5, y - ph * 0.5, pw, ph, 4);
    ctx.fill();

    ctx.strokeStyle = 'rgba(12, 8, 6, 0.72)';
    ctx.lineWidth = 1.6 + rand() * 2.4;
    ctx.beginPath();
    ctx.moveTo(x - pw * 0.48, y - ph * 0.5);
    ctx.lineTo(x - pw * 0.42 + (rand() - 0.5) * 4, y + ph * 0.5);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 6);
  tex.anisotropy = 4;
  return tex;
}

// ============================================================================
// 2. 90,000-Instance Curved Bearded Wheat & Prairie Grass Wind-Wave System
// ============================================================================
export function createPrairieFloraSystem(sharedUniforms) {
  const MAX_BLADES = 90000;
  let maxPlacedForSetting = MAX_BLADES;

  const SEGMENTS = 6;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= SEGMENTS; i++) {
    const v = i / SEGMENTS;
    const baseTapering = 1.0 - Math.pow(v, 1.55) * 0.88;
    const halfW = 0.017 * baseTapering;
    const restCurveZ = Math.pow(v, 2.05) * 0.13;
    positions.push(-halfW, v, restCurveZ);
    positions.push(halfW, v, restCurveZ);
    uvs.push(0, v);
    uvs.push(1, v);

    if (i < SEGMENTS) {
      const row = i * 2;
      indices.push(row, row + 1, row + 2);
      indices.push(row + 1, row + 3, row + 2);
    }
  }

  const instGeo = new THREE.InstancedBufferGeometry();
  instGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  instGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  instGeo.setIndex(indices);

  const rootArray = new Float32Array(MAX_BLADES * 4);
  const metaArray = new Float32Array(MAX_BLADES * 4);

  const rootAttr = new THREE.InstancedBufferAttribute(rootArray, 4);
  const metaAttr = new THREE.InstancedBufferAttribute(metaArray, 4);
  instGeo.setAttribute('aRoot', rootAttr);
  instGeo.setAttribute('aMeta', metaAttr);
  instGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, -14), 68);

  const wakePosUniform = [];
  const wakeMetaUniform = [];
  for (let i = 0; i < MAX_WAKE_POINTS; i++) {
    wakePosUniform.push(new THREE.Vector4(0, 999, 0, 0));
    wakeMetaUniform.push(new THREE.Vector4(2.0, 0, 0, 0));
  }

  const uniforms = {
    ...sharedUniforms,
    uBiome: { value: 0.0 },
    uWakePos: { value: wakePosUniform },
    uWakeMeta: { value: wakeMetaUniform },
  };

  const bladeMat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      precision highp float;

      attribute vec4 aRoot;
      attribute vec4 aMeta;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vBentNormal;
      varying float vGust;
      varying float vSeed;

      uniform float uTime;
      uniform float uWindPhase;
      uniform float uWindSpeed;
      uniform vec2 uWindDir;
      uniform float uWindWaveScale;
      uniform float uGustWaveZ;
      uniform float uGustWaveStrength;
      uniform float uBiome;
      uniform float uBladeHeightScale;
      uniform float uBladeWidthScale;
      uniform float uBladeStiffness;
      uniform float uFlutterAmount;
      uniform vec4 uWakePos[${MAX_WAKE_POINTS}];
      uniform vec4 uWakeMeta[${MAX_WAKE_POINTS}];

      ${GLSL_SCENERY_COMMON}

      void main() {
        vUv = uv;
        vec3 root = aRoot.xyz;
        float hScale = aRoot.w * uBladeHeightScale;
        float yaw = aMeta.x;
        float stiffness = max(0.25, aMeta.y * uBladeStiffness);
        float seed = aMeta.z;
        vSeed = seed;

        vec3 local = position;
        local.x *= uBladeWidthScale;
        if (uBiome < 0.5) {
          float earMask = smoothstep(0.62, 0.74, uv.y) * (1.0 - smoothstep(0.86, 0.97, uv.y));
          float awnMask = smoothstep(0.88, 1.0, uv.y);
          local.x *= (1.0 + earMask * 1.55) * (1.0 - awnMask * 0.55);
        } else if (uBiome > 1.5) {
          local.x *= 1.18 * (1.0 - smoothstep(0.65, 1.0, uv.y) * 0.45);
        }

        float cy = cos(yaw);
        float sy = sin(yaw);
        vec3 oriented = vec3(
          local.x * cy + local.z * sy,
          local.y * hScale,
          -local.x * sy + local.z * cy
        );

        float gust = sampleWindGustFieldExt(root.xz, uWindDir, uWindPhase, uGustWaveZ, uGustWaveStrength, uWindWaveScale);
        float flutter = sin(uTime * (3.6 + stiffness * 1.8) + seed * 19.3 + dot(root.xz, uWindDir) * 0.9) * 0.085 * uFlutterAmount;
        float windLoad = (0.20 + uWindSpeed * 0.62) * (0.38 + gust * 0.96) / stiffness + flutter * (0.35 + uWindSpeed * 0.65);

        vec2 bendVec = uWindDir * windLoad;

        for (int i = 0; i < ${MAX_WAKE_POINTS}; i++) {
          float wStrength = uWakeMeta[i].y;
          if (wStrength > 0.005) {
            vec2 toStalk = root.xz - uWakePos[i].xy;
            float r = max(0.6, uWakeMeta[i].x);
            float d2 = dot(toStalk, toStalk);
            if (d2 < r * r * 2.2) {
              float d = sqrt(d2) + 0.001;
              float falloff = exp(-d2 / (r * r * 0.55)) * wStrength;
              vec2 pushOut = (toStalk / d) * 0.72;
              vec2 dragDir = clamp(uWakePos[i].zw * 0.14, vec2(-0.85), vec2(0.85));
              bendVec += (pushOut + dragDir) * falloff * 1.25;
            }
          }
        }

        float bendMag = clamp(length(bendVec), 0.0, 1.35);
        vec2 bendDir = bendMag > 0.0001 ? bendVec / bendMag : uWindDir;

        float flex = safePow(uv.y, 1.72);
        float horizDisp = bendMag * flex * hScale * 0.76;
        float vertDroop = hScale * uv.y - hScale * uv.y * sqrt(max(0.22, 1.0 - clamp(bendMag * flex * 0.70, 0.0, 0.88)));

        vec3 worldPos = vec3(
          root.x + bendDir.x * horizDisp,
          root.y + oriented.y - vertDroop,
          root.z + bendDir.y * horizDisp
        ) + vec3(oriented.x, 0.0, oriented.z);

        vec3 baseNormal = normalize(vec3(-sy * 0.42, 0.52, -cy * 0.42));
        vec3 gustNormal = normalize(vec3(-bendDir.x * bendMag * 0.48, 1.0, -bendDir.y * bendMag * 0.48));
        vBentNormal = normalize(mix(baseNormal, gustNormal, clamp(uv.y * 0.82 + bendMag * 0.35, 0.0, 1.0)));

        vGust = clamp(gust * (0.45 + uWindSpeed * 0.55), 0.0, 1.6);
        vWorldPos = worldPos;

        gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vBentNormal;
      varying float vGust;
      varying float vSeed;

      uniform float uTime;
      uniform float uBiome;
      uniform float uSeasonWarmth;
      uniform float uCloudCover;
      uniform float uCloudShadowStrength;
      uniform float uCloudDriftSpeed;
      uniform float uMistDensity;
      uniform float uFogStartDist;
      uniform float uAmbientIntensity;
      uniform float uRootAOStrength;
      uniform float uSubsurfaceScatter;
      uniform float uWindSheenIntensity;
      uniform vec3 uWheatStemCol;
      uniform vec3 uWheatEarCol;
      uniform vec3 uGrassRootCol;
      uniform vec3 uGrassTipCol;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyZenith;
      uniform vec3 uHazeColor;
      uniform vec3 uSunHazeColor;

      ${GLSL_SCENERY_COMMON}

      void main() {
        float centerDist = abs(vUv.x - 0.5) * 2.0;
        if (uBiome < 0.5 && vUv.y > 0.88) {
          float awnPattern = abs(sin((vUv.x - 0.5) * 18.0));
          if (centerDist > 0.52 && awnPattern < 0.35) discard;
        }

        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        vec3 N = normalize(vBentNormal);

        float aoFloor = clamp(1.0 - uRootAOStrength, 0.02, 1.0);
        float rootAO = mix(aoFloor, 1.0, safePow(vUv.y, 0.84));

        vec3 baseAlbedo;
        float translucency = 0.42;

        if (uBiome < 0.5) {
          vec3 springCulm  = vec3(0.16, 0.24, 0.09);
          vec3 ripeStraw   = uWheatStemCol;
          vec3 harvestEar  = uWheatEarCol;
          vec3 bleachedAwn = min(vec3(1.0), uWheatEarCol * 1.28 + vec3(0.12, 0.12, 0.10));

          float ripen = clamp(uSeasonWarmth * 0.88 + (vSeed - 0.5) * 0.26, 0.05, 1.0);
          vec3 stemCol = mix(springCulm, ripeStraw, ripen * 0.82);
          vec3 headCol = mix(vec3(0.32, 0.42, 0.16), harvestEar, ripen);

          baseAlbedo = mix(stemCol, headCol, smoothstep(0.40, 0.74, vUv.y));

          if (vUv.y > 0.64 && vUv.y < 0.91) {
            float chevron = sin((vUv.y - 0.64) * 98.0 - centerDist * 4.8);
            baseAlbedo *= 0.82 + 0.28 * smoothstep(-0.4, 0.6, chevron);
          }
          baseAlbedo = mix(baseAlbedo, bleachedAwn, smoothstep(0.85, 1.0, vUv.y) * (0.55 + ripen * 0.45));
          translucency = 0.52;
        } else if (uBiome < 1.5) {
          vec3 deepSedge  = uGrassRootCol;
          vec3 midFescue  = mix(uGrassRootCol, uGrassTipCol, 0.48);
          vec3 dryGoldTip = uGrassTipCol;
          baseAlbedo = mix(deepSedge, midFescue, smoothstep(0.10, 0.62, vUv.y));
          baseAlbedo = mix(baseAlbedo, dryGoldTip, smoothstep(0.65, 1.0, vUv.y) * (0.35 + uSeasonWarmth * 0.5 + vSeed * 0.25));
          if (vSeed > 0.972 && vUv.y > 0.74) {
            baseAlbedo = mix(baseAlbedo, vec3(0.28, 0.36, 0.76), smoothstep(0.74, 0.88, vUv.y));
          }
          translucency = 0.44;
        } else {
          vec3 deepRoot  = uGrassRootCol;
          vec3 lushBlade = mix(uGrassRootCol, uGrassTipCol, 0.42);
          vec3 mistyTip  = uGrassTipCol;
          baseAlbedo = mix(deepRoot, lushBlade, smoothstep(0.08, 0.60, vUv.y));
          baseAlbedo = mix(baseAlbedo, mistyTip, smoothstep(0.62, 1.0, vUv.y) * (0.55 + vSeed * 0.35));
          // Authentic Camas County June wild Camassia quamash indigo-violet star blooms + golden mule's-ears
          if (vSeed > 0.89 && vUv.y > 0.64) {
            baseAlbedo = mix(baseAlbedo, vec3(0.32, 0.38, 0.96), smoothstep(0.64, 0.84, vUv.y) * 0.92);
          } else if (vSeed < 0.018 && vUv.y > 0.74) {
            baseAlbedo = mix(baseAlbedo, vec3(0.92, 0.78, 0.24), 0.82);
          }
          translucency = 0.48;
        }

        baseAlbedo *= 0.80 + vSeed * 0.36;

        float cloudShadow = sampleCloudShadowExt(vWorldPos.xz, uTime, uCloudCover, uCloudShadowStrength, uCloudDriftSpeed);
        float ndl = clamp(dot(N, uSunDir) * 0.68 + 0.24, 0.0, 1.0);

        vec3 backVec = normalize(-uSunDir + vec3(0.0, 0.22, 0.0));
        float backLight = safePow(clamp(dot(viewDir, backVec), 0.0, 1.0), 3.4);
        float sss = backLight * translucency * uSubsurfaceScatter * smoothstep(0.28, 0.96, vUv.y);

        vec3 halfVec = normalize(uSunDir + viewDir + vec3(0.0, 0.001, 0.0));
        float spec = safePow(clamp(dot(N, halfVec), 0.0, 1.0), 16.0);
        float gustSheen = smoothstep(0.42, 1.35, vGust) * smoothstep(0.38, 1.0, vUv.y);
        vec3 sheenTint = uBiome > 1.5
          ? mix(vec3(0.68, 0.76, 0.48), uSunColor, 0.45)
          : mix(vec3(0.96, 0.82, 0.48), uSunColor, 0.55);

        vec3 skyAmb = mix(vec3(0.08, 0.11, 0.10), uSkyZenith * 0.34 + uHazeColor * 0.28, 0.65) * uAmbientIntensity;
        vec3 col = baseAlbedo * (skyAmb * (0.45 + 0.55 * clamp(N.y, 0.0, 1.0)) + uSunColor * ndl * cloudShadow * 1.15);
        col += baseAlbedo * uSunColor * sss * (0.35 + 0.65 * cloudShadow) * 1.15;
        col += sheenTint * (spec * 0.18 + gustSheen * uWindSheenIntensity) * (0.35 + 0.65 * cloudShadow);
        col *= rootAO;

        col = applyAerialPerspectiveExt(
          col,
          vWorldPos,
          cameraPosition,
          uSunDir,
          uHazeColor,
          uSunHazeColor,
          uMistDensity,
          uFogStartDist
        );

        gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(8.0)), 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(instGeo, bladeMat);
  mesh.frustumCulled = false;

  function populateForSetting(settingId, boulders = []) {
    const preset = SCENERY_SETTINGS[settingId] || SCENERY_SETTINGS.camas;
    const count = Math.min(MAX_BLADES, preset.bladeCount);
    const rand = createPrng(
      settingId === 'sawtooth' ? 0x53415731 : settingId === 'serenity' ? 0x53455231 : 0x43414d31
    );

    uniforms.uBiome.value = settingId === 'camas' ? 0.0 : settingId === 'sawtooth' ? 1.0 : 2.0;

    let placed = 0;
    let attempts = 0;
    const maxAttempts = count * 4;

    while (placed < count && attempts < maxAttempts) {
      attempts++;
      const u = rand();
      let z;
      let spreadX;
      if (settingId === 'serenity') {
        z = 7.6 - Math.pow(u, 1.28) * 44.0;
        spreadX = lerp(11.5, 34.0, Math.pow(u, 0.72));
      } else if (settingId === 'sawtooth') {
        z = 8.2 - Math.pow(u, 1.25) * 38.0;
        spreadX = lerp(12.0, 26.0, Math.pow(u, 0.78));
      } else {
        z = 7.6 - Math.pow(u, 1.30) * 44.0;
        spreadX = lerp(11.5, 34.0, Math.pow(u, 0.72));
      }

      const x = (rand() * 2 - 1) * spreadX;
      const y = sampleTerrainHeight(settingId, x, z);

      if (settingId === 'sawtooth') {
        if (y < preset.waterLevel + 0.08) continue;
        let insideRock = false;
        for (let b = 0; b < boulders.length; b++) {
          const rk = boulders[b];
          const dx = x - rk.x;
          const dz = z - rk.z;
          if (dx * dx + dz * dz < rk.radius * rk.radius * 0.94) {
            insideRock = true;
            break;
          }
        }
        if (insideRock) continue;
      } else if (settingId === 'serenity') {
        // Dryland spring prairie — no water clipping
      }

      const norm = sampleTerrainNormal(settingId, x, z);
      const i4 = placed * 4;

      let height;
      if (settingId === 'camas') {
        height = 0.62 + rand() * 0.34;
      } else if (settingId === 'sawtooth') {
        const moistureBonus = clamp(1.0 - (y - preset.waterLevel) * 0.35, 0.0, 0.45);
        height = 0.36 + rand() * 0.32 + moistureBonus * 0.28;
      } else {
        height = 0.56 + rand() * 0.36;
      }

      rootArray[i4] = x;
      rootArray[i4 + 1] = y - 0.03;
      rootArray[i4 + 2] = z;
      rootArray[i4 + 3] = height;

      metaArray[i4] = rand() * Math.PI * 2;
      metaArray[i4 + 1] = 0.78 + rand() * 0.52;
      metaArray[i4 + 2] = rand();
      metaArray[i4 + 3] = norm.x;

      placed++;
    }

    maxPlacedForSetting = placed;
    instGeo.instanceCount = placed;
    rootAttr.needsUpdate = true;
    metaAttr.needsUpdate = true;
  }

  function update(state, params) {
    for (let i = 0; i < MAX_WAKE_POINTS; i++) {
      const wp = state.wakePoints[i];
      wakePosUniform[i].set(wp.x, wp.z, wp.vx, wp.vz);
      wakeMetaUniform[i].set(wp.radius, wp.strength, 0, 0);
    }
    if (params) {
      mesh.visible = Boolean(params.floraVisible);
      const frac = clamp(params.bladeDensityFrac ?? 1.0, 0.05, 1.0);
      instGeo.instanceCount = Math.max(1, Math.round(maxPlacedForSetting * frac));
    }
  }

  return { mesh, populateForSetting, update };
}

// ============================================================================
// 3. Rocky Mountain Ponderosa, Lodgepole & Engelmann Spruce Conifer Forest
// ============================================================================
export function createSawtoothPineForest(sharedUniforms, boulders = []) {
  const group = new THREE.Group();
  const boughTex = createBotanicalPineBoughTexture();
  const barkTex = createPonderosaBarkTexture();

  const barkMat = new THREE.ShaderMaterial({
    uniforms: {
      ...sharedUniforms,
      uBarkMap: { value: barkTex },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      uniform float uTime;
      uniform float uWindSpeed;
      uniform vec2 uWindDir;

      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        float h = max(0.0, position.y);
        float sway = sin(uTime * 1.15 + wp.x * 0.35 + wp.z * 0.25) * (0.003 + uWindSpeed * 0.007) * h * h * 0.07;
        wp.xz += uWindDir * sway;
        vWorldPos = wp.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      uniform sampler2D uBarkMap;
      uniform float uTime;
      uniform float uCloudCover;
      uniform float uCloudShadowStrength;
      uniform float uCloudDriftSpeed;
      uniform float uMistDensity;
      uniform float uFogStartDist;
      uniform float uAmbientIntensity;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyZenith;
      uniform vec3 uHazeColor;
      uniform vec3 uSunHazeColor;

      ${GLSL_SCENERY_COMMON}

      void main() {
        vec3 bark = texture2D(uBarkMap, vUv * vec2(1.6, 5.5)).rgb;
        float cloudShadow = sampleCloudShadowExt(vWorldPos.xz, uTime, uCloudCover, uCloudShadowStrength, uCloudDriftSpeed);
        vec3 N = normalize(vNormalW);
        float ndl = max(dot(N, uSunDir), 0.0);
        vec3 amb = mix(vec3(0.05, 0.06, 0.07), uSkyZenith * 0.25 + uHazeColor * 0.22, 0.65) * uAmbientIntensity;
        float crownShadow = 1.0 - smoothstep(1.8, 6.5, vWorldPos.y) * 0.45;
        vec3 col = bark * (amb + uSunColor * ndl * cloudShadow * 1.05) * crownShadow;
        col = applyAerialPerspectiveExt(col, vWorldPos, cameraPosition, uSunDir, uHazeColor, uSunHazeColor, uMistDensity, uFogStartDist);
        gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(8.0)), 1.0);
      }
    `,
  });

  const boughMat = new THREE.ShaderMaterial({
    uniforms: {
      ...sharedUniforms,
      uBoughMap: { value: boughTex },
    },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec4 aBoughInst;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vNormalW;
      varying float vCanopyAO;
      varying vec2 vTreeOrigin;

      uniform float uTime;
      uniform float uWindPhase;
      uniform float uWindSpeed;
      uniform float uFlutterAmount;
      uniform vec2 uWindDir;

      ${GLSL_SCENERY_COMMON}

      void main() {
        vUv = uv;
        vCanopyAO = aBoughInst.w;
        vTreeOrigin = aBoughInst.xy;

        vec3 local = position;
        float crossArch = (uv.x - 0.5) * (uv.x - 0.5);
        local.z -= crossArch * 0.22 + uv.y * uv.y * 0.16;

        vec4 wp = instanceMatrix * vec4(local, 1.0);
        wp = modelMatrix * wp;

        float phase = aBoughInst.z;
        float h = max(0.0, wp.y);
        float trunkSway = sin(uTime * 1.15 + aBoughInst.x * 0.35 + aBoughInst.y * 0.25) * (0.003 + uWindSpeed * 0.007) * h * h * 0.07;
        float tipFlutter = sin(uWindPhase * 2.3 + phase + uv.y * 2.4) * (0.025 + uWindSpeed * 0.08) * uFlutterAmount * safePow(uv.y, 1.35);

        wp.xz += uWindDir * (trunkSway + tipFlutter);
        wp.y -= abs(tipFlutter) * 0.18;

        vWorldPos = wp.xyz;
        vec2 radDir = wp.xz - aBoughInst.xy;
        float radLen = length(radDir);
        vec2 radN = radLen > 0.01 ? radDir / radLen : vec2(0.0, 1.0);
        vNormalW = normalize(vec3(radN.x * 0.55, 0.84, radN.y * 0.55));
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vNormalW;
      varying float vCanopyAO;
      varying vec2 vTreeOrigin;

      uniform sampler2D uBoughMap;
      uniform float uTime;
      uniform float uCloudCover;
      uniform float uCloudShadowStrength;
      uniform float uCloudDriftSpeed;
      uniform float uMistDensity;
      uniform float uFogStartDist;
      uniform float uAmbientIntensity;
      uniform vec3 uPineFoliageTint;
      uniform float uPineCoreShadow;
      uniform float uPineBackscatter;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyZenith;
      uniform vec3 uHazeColor;
      uniform vec3 uSunHazeColor;

      ${GLSL_SCENERY_COMMON}

      void main() {
        vec4 tex = texture2D(uBoughMap, vUv);
        if (tex.a < 0.42) discard;

        vec3 albedo = tex.rgb * uPineFoliageTint;
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        vec3 N = normalize(vNormalW);
        float cloudShadow = sampleCloudShadowExt(vWorldPos.xz, uTime, uCloudCover, uCloudShadowStrength, uCloudDriftSpeed);

        float coreMin = clamp(1.0 - uPineCoreShadow, 0.04, 1.0);
        float coreAO = mix(coreMin, 1.0, smoothstep(0.05, 0.82, vUv.y)) * vCanopyAO;

        vec2 fromTrunk = vWorldPos.xz - vTreeOrigin;
        float sunSide = clamp(dot(normalize(fromTrunk + vec2(0.001)), normalize(uSunDir.xz + vec2(0.001))) * 0.5 + 0.5, 0.18, 1.0);

        float wrapDiff = clamp(dot(N, uSunDir) * 0.62 + 0.30, 0.0, 1.0) * sunSide;
        float backScatter = safePow(clamp(dot(viewDir, -uSunDir), 0.0, 1.0), 4.0) * smoothstep(0.45, 0.98, vUv.y);

        vec3 amb = mix(vec3(0.03, 0.05, 0.04), uSkyZenith * 0.28 + uHazeColor * 0.22, 0.62) * uAmbientIntensity;
        vec3 col = albedo * (amb * coreAO + uSunColor * wrapDiff * cloudShadow * coreAO * 1.28);
        col += albedo * uSunColor * backScatter * uPineBackscatter * (0.35 + 0.65 * cloudShadow);

        col = applyAerialPerspectiveExt(col, vWorldPos, cameraPosition, uSunDir, uHazeColor, uSunHazeColor, uMistDensity, uFogStartDist);
        gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(8.0)), 1.0);
      }
    `,
  });

  const rand = createPrng(0x54524545);
  const heroTrees = [];
  const zSlots = [
    4.2, 1.8, -0.8, -3.2, -5.8, -8.5, -11.4, -14.5, -17.8,
    -21.2, -24.8, -28.6, -32.8, -37.2, -42.0, -47.5, -53.0,
  ];

  for (let i = 0; i < zSlots.length; i++) {
    for (const side of [-1, 1]) {
      const z = zSlots[i] + (rand() - 0.5) * 2.2;
      const { centerX, halfWidth } = getRiverChannel(z);
      const bankOffset = halfWidth * (1.36 + rand() * 1.35);
      const x = centerX + side * bankOffset;
      const y = sampleTerrainHeight('sawtooth', x, z);
      if (y < SCENERY_SETTINGS.sawtooth.waterLevel + 0.28) continue;

      let nearBoulder = false;
      for (const b of boulders) {
        if (Math.hypot(x - b.x, z - b.z) < b.radius + 0.75) {
          nearBoulder = true;
          break;
        }
      }
      if (nearBoulder) continue;

      const height = (7.4 + rand() * 6.2) * (1.0 + Math.max(0, -z) * 0.005);
      const species = rand() < 0.55 ? 'spruce' : 'ponderosa';
      heroTrees.push({
        x,
        y,
        z,
        height,
        species,
        trunkRadius: height * (0.024 + rand() * 0.008),
        leanX: (rand() - 0.5) * 0.045,
        leanZ: (rand() - 0.5) * 0.045,
        seed: rand() * 100,
      });
    }
  }

  const trunkGeoms = [];
  const boughMatrices = [];
  const boughInstMeta = [];
  const dummy = new THREE.Object3D();

  for (const t of heroTrees) {
    const trunkGeo = new THREE.CylinderGeometry(
      t.trunkRadius * 0.14,
      t.trunkRadius * 1.28,
      t.height * 0.96,
      8,
      6
    );
    const pos = trunkGeo.attributes.position;
    for (let v = 0; v < pos.count; v++) {
      const vy = pos.getY(v) + t.height * 0.48;
      const frac = clamp(vy / t.height, 0, 1);
      const crook = Math.sin(frac * 3.8 + t.seed) * 0.11 * frac;
      pos.setX(v, pos.getX(v) + t.x + t.leanX * vy + crook);
      pos.setY(v, vy + t.y - 0.25);
      pos.setZ(v, pos.getZ(v) + t.z + t.leanZ * vy);
    }
    trunkGeo.computeVertexNormals();
    trunkGeoms.push(trunkGeo);

    const isSpruce = t.species === 'spruce';
    const boughCount = isSpruce ? 72 : 58;
    const minCrownFrac = isSpruce ? 0.14 : 0.26;

    for (let b = 0; b < boughCount; b++) {
      const f = b / (boughCount - 1);
      const hFrac = clamp(lerp(minCrownFrac, 0.975, f) + (rand() - 0.5) * 0.018, 0.10, 0.985);
      const wy = t.y + t.height * hFrac;
      const crook = Math.sin(hFrac * 3.8 + t.seed) * 0.11 * hFrac;
      const wx = t.x + t.leanX * (t.height * hFrac) + crook;
      const wz = t.z + t.leanZ * (t.height * hFrac);

      const azimuth = b * 2.399963 + t.seed + (rand() - 0.5) * 0.35;
      const rawTaper = Math.pow(1.0 - f, isSpruce ? 0.88 : 0.72);
      const baseCut = smoothstep(0.0, 0.10, f);
      const reachJitter = 0.78 + rand() * 0.38;
      const boughLen = t.height * (isSpruce ? 0.22 : 0.26) * (0.15 + 0.85 * rawTaper * baseCut) * reachJitter;
      const boughWidth = boughLen * (0.86 + rand() * 0.32);

      dummy.position.set(wx, wy, wz);
      dummy.rotation.set(0, 0, 0);
      dummy.rotateY(azimuth);
      const tiltOut = lerp(1.38, 0.88, f) + (rand() - 0.5) * 0.09;
      dummy.rotateX(tiltOut);
      dummy.rotateZ((rand() - 0.5) * 0.22);
      dummy.scale.set(boughWidth, boughLen, 1);
      dummy.updateMatrix();

      boughMatrices.push(dummy.matrix.clone());
      const canopyAO = clamp(0.32 + f * 0.68, 0.28, 1.0);
      boughInstMeta.push(t.x, t.z, t.seed + b * 0.71, canopyAO);
    }
  }

  if (trunkGeoms.length > 0) {
    let totalVerts = 0;
    let totalIdx = 0;
    for (const g of trunkGeoms) {
      totalVerts += g.attributes.position.count;
      totalIdx += g.index.count;
    }
    const mPos = new Float32Array(totalVerts * 3);
    const mNorm = new Float32Array(totalVerts * 3);
    const mUv = new Float32Array(totalVerts * 2);
    const mIdx = new Uint32Array(totalIdx);

    let vOff = 0;
    let iOff = 0;
    for (const g of trunkGeoms) {
      mPos.set(g.attributes.position.array, vOff * 3);
      mNorm.set(g.attributes.normal.array, vOff * 3);
      mUv.set(g.attributes.uv.array, vOff * 2);
      const idxArr = g.index.array;
      for (let k = 0; k < idxArr.length; k++) {
        mIdx[iOff + k] = idxArr[k] + vOff;
      }
      vOff += g.attributes.position.count;
      iOff += idxArr.length;
      g.dispose();
    }

    const mergedTrunkGeo = new THREE.BufferGeometry();
    mergedTrunkGeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3));
    mergedTrunkGeo.setAttribute('normal', new THREE.BufferAttribute(mNorm, 3));
    mergedTrunkGeo.setAttribute('uv', new THREE.BufferAttribute(mUv, 2));
    mergedTrunkGeo.setIndex(new THREE.BufferAttribute(mIdx, 1));
    const trunkMesh = new THREE.Mesh(mergedTrunkGeo, barkMat);
    trunkMesh.frustumCulled = false;
    group.add(trunkMesh);
  }

  const cardGeo = new THREE.PlaneGeometry(1, 1, 4, 4);
  cardGeo.translate(0, 0.5, 0);

  const boughInstMesh = new THREE.InstancedMesh(cardGeo, boughMat, boughMatrices.length);
  for (let i = 0; i < boughMatrices.length; i++) {
    boughInstMesh.setMatrixAt(i, boughMatrices[i]);
  }
  boughInstMesh.instanceMatrix.needsUpdate = true;
  cardGeo.setAttribute(
    'aBoughInst',
    new THREE.InstancedBufferAttribute(new Float32Array(boughInstMeta), 4)
  );
  boughInstMesh.frustumCulled = false;
  group.add(boughInstMesh);

  return { group };
}

// ============================================================================
// 4. Skimming Wind-Mist Ribbons & Golden Chaff/Pollen Motes
// ============================================================================
export function createAtmosphericParticles(sharedUniforms) {
  const group = new THREE.Group();
  const rand = createPrng(0x4d495354);

  const RIBBON_COUNT = 24;
  const ribbonGeo = new THREE.PlaneGeometry(11.0, 2.0, 20, 2);
  const ribbonInstGeo = new THREE.InstancedBufferGeometry();
  ribbonInstGeo.index = ribbonGeo.index;
  ribbonInstGeo.attributes.position = ribbonGeo.attributes.position;
  ribbonInstGeo.attributes.uv = ribbonGeo.attributes.uv;

  const ribbonData = new Float32Array(RIBBON_COUNT * 4);
  for (let i = 0; i < RIBBON_COUNT; i++) {
    ribbonData[i * 4] = (rand() - 0.5) * 30;
    ribbonData[i * 4 + 1] = 0.35 + rand() * 0.85;
    ribbonData[i * 4 + 2] = 5.5 - rand() * 34;
    ribbonData[i * 4 + 3] = rand() * 10;
  }
  const ribbonAttr = new THREE.InstancedBufferAttribute(ribbonData, 4);
  ribbonInstGeo.setAttribute('aRibbon', ribbonAttr);
  ribbonInstGeo.instanceCount = RIBBON_COUNT;

  const ribbonMat = new THREE.ShaderMaterial({
    uniforms: { ...sharedUniforms },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec4 aRibbon;
      varying vec2 vUv;
      varying float vFade;
      uniform float uWindPhase;
      uniform float uWindSpeed;
      uniform float uMistDensity;
      uniform vec2 uWindDir;

      void main() {
        vUv = uv;
        float cycle = fract(aRibbon.w * 0.1 + uWindPhase * 0.085);
        vec2 drift = uWindDir * ((cycle - 0.5) * 26.0);
        vec3 center = vec3(aRibbon.x + drift.x, aRibbon.y, aRibbon.z + drift.y);

        vec3 right = normalize(vec3(uWindDir.x, 0.06, uWindDir.y));
        vec3 up = vec3(0.0, 1.0, 0.25);
        vec3 worldPos = center + right * position.x + up * position.y * (0.45 + uWindSpeed * 0.35);
        worldPos.y += sin(uv.x * 6.283 + uWindPhase * 1.8 + aRibbon.w) * 0.22;

        float lifeBell = sin(cycle * 3.14159265);
        vFade = lifeBell * clamp(uMistDensity * 0.65 + uWindSpeed * 0.28, 0.0, 0.85);
        gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      varying float vFade;
      uniform float uTime;
      uniform float uRibbonOpacity;
      uniform vec3 uSunColor;
      uniform vec3 uHazeColor;

      ${GLSL_SCENERY_COMMON}

      void main() {
        float edgeX = sin(vUv.x * 3.14159265);
        float edgeY = sin(vUv.y * 3.14159265);
        float wisp = fbm2(vec2(vUv.x * 3.5 - uTime * 0.45, vUv.y * 2.2)) * 0.5 + 0.5;
        float alpha = edgeX * edgeX * edgeY * smoothstep(0.32, 0.88, wisp) * vFade * uRibbonOpacity;
        if (alpha < 0.003) discard;
        vec3 col = clamp(mix(uHazeColor, uSunColor * 0.95, 0.42), vec3(0.0), vec3(4.0));
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const ribbonMesh = new THREE.Mesh(ribbonInstGeo, ribbonMat);
  ribbonMesh.frustumCulled = false;
  group.add(ribbonMesh);

  const MOTE_COUNT = 280;
  const moteGeo = new THREE.BufferGeometry();
  const motePos = new Float32Array(MOTE_COUNT * 3);
  const moteSeed = new Float32Array(MOTE_COUNT * 3);
  for (let i = 0; i < MOTE_COUNT; i++) {
    motePos[i * 3] = (rand() - 0.5) * 24;
    motePos[i * 3 + 1] = 0.4 + rand() * 3.6;
    motePos[i * 3 + 2] = 6.5 - rand() * 28;
    moteSeed[i * 3] = rand();
    moteSeed[i * 3 + 1] = 0.5 + rand() * 1.2;
    moteSeed[i * 3 + 2] = rand() * Math.PI * 2;
  }
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  moteGeo.setAttribute('aSeed', new THREE.BufferAttribute(moteSeed, 3));

  const moteMat = new THREE.ShaderMaterial({
    uniforms: { ...sharedUniforms },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec3 aSeed;
      varying float vAlpha;
      uniform float uTime;
      uniform float uWindPhase;
      uniform float uWindSpeed;
      uniform float uMoteIntensity;
      uniform vec2 uWindDir;

      void main() {
        vec3 p = position;
        float travel = uWindPhase * (1.2 + aSeed.y * 0.9);
        p.xz += uWindDir * travel;
        p.x = mod(p.x + 13.0, 26.0) - 13.0;
        p.z = mod(p.z + 23.0, 30.0) - 23.0;
        p.y += sin(uTime * 1.4 + aSeed.z) * 0.28 + uWindSpeed * 0.18;

        vec4 mv = viewMatrix * vec4(p, 1.0);
        float dist = max(1.5, -mv.z);
        gl_PointSize = clamp((14.0 + aSeed.x * 12.0) / dist, 1.5, 5.5);
        float twinkle = 0.55 + 0.45 * sin(uTime * 3.2 + aSeed.z * 3.0);
        vAlpha = twinkle * smoothstep(26.0, 6.0, dist) * (0.28 + min(1.0, uWindSpeed) * 0.42) * uMoteIntensity;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying float vAlpha;
      uniform vec3 uSunColor;

      void main() {
        if (vAlpha < 0.005) discard;
        vec2 d = gl_PointCoord - 0.5;
        float r2 = dot(d, d);
        if (r2 > 0.25) discard;
        float glow = exp(-r2 * 14.0);
        vec3 c = clamp(mix(vec3(1.0, 0.95, 0.80), uSunColor, 0.45), vec3(0.0), vec3(3.0));
        gl_FragColor = vec4(c, glow * vAlpha * 0.65);
      }
    `,
  });

  const motePoints = new THREE.Points(moteGeo, moteMat);
  motePoints.frustumCulled = false;
  group.add(motePoints);

  function syncRibbonHeights(settingId) {
    for (let i = 0; i < RIBBON_COUNT; i++) {
      const rx = ribbonData[i * 4];
      const rz = ribbonData[i * 4 + 2];
      const groundY = sampleTerrainHeight(settingId, rx, rz);
      const minSurface =
        settingId === 'sawtooth'
          ? Math.max(groundY, SCENERY_SETTINGS.sawtooth.waterLevel)
          : groundY;
      ribbonData[i * 4 + 1] = minSurface + 0.48 + (i % 5) * 0.16;
    }
    ribbonAttr.needsUpdate = true;
  }

  return { group, syncRibbonHeights };
}
