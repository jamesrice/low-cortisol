import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.172.0/build/three.module.js';
import { BONFIRE_SETTINGS, clamp, lerp } from './bonfireLogic.js';

// ============================================================================
// Shared GLSL Simplex 3D Noise + FBM + Warped Char Voronoi Helpers
// ============================================================================
const GLSL_NOISE_3D = /* glsl */ `
vec3 mod289v3(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289v4(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute4(vec4 x) { return mod289v4(((x * 34.0) + 1.0) * x); }
vec4 taylorInvSqrt4(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289v3(i);
  vec4 p = permute4(permute4(permute4(
             i.z + vec4(0.0, i1.z, i2.z, 1.0))
           + i.y + vec4(0.0, i1.y, i2.y, 1.0))
           + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt4(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x;
  p1 *= norm.y;
  p2 *= norm.z;
  p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}

float fbm3(vec3 p) {
  float v = 0.0;
  float a = 0.52;
  v += a * snoise(p); p = p * 2.03 + vec3(17.1, 31.7, 11.3); a *= 0.5;
  v += a * snoise(p); p = p * 2.07 + vec3(9.4, 23.2, 41.9); a *= 0.5;
  v += a * snoise(p);
  return v;
}

vec3 hash33(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}

// Irregular domain-warped 3D Voronoi for organic cracked bark & glowing coal crevices
vec2 voronoiCrack3D(vec3 x) {
  vec3 n = floor(x);
  vec3 f = fract(x);
  float f1 = 8.0;
  float f2 = 8.0;
  for (int k = -1; k <= 1; k++) {
    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        vec3 g = vec3(float(i), float(j), float(k));
        vec3 o = hash33(n + g);
        vec3 r = g + o - f;
        float d = dot(r, r);
        if (d < f1) {
          f2 = f1;
          f1 = d;
        } else if (d < f2) {
          f2 = d;
        }
      }
    }
  }
  return vec2(sqrt(f1), sqrt(f2) - sqrt(f1));
}
`;

function smoothNoise3(x, y, z) {
  return (
    Math.sin(x * 1.7 + y * 0.9) * Math.cos(z * 1.5 - y * 1.2) * 0.5 +
    Math.sin(x * 3.3 - z * 2.8 + y * 2.1) * 0.3 +
    Math.cos(y * 5.1 + x * 4.2 + z * 3.9) * 0.2
  );
}

function smoothstepJs(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

// ============================================================================
// 1. Volumetric 3D Raymarched Flames (Wraps organically AROUND & THROUGH logs!)
// ============================================================================
export function createVolumetricFlame() {
  const group = new THREE.Group();

  // Bounding volume enclosing the hearth flames (from coal bed y=0.05 up to y=2.35)
  // Rendered with depthTest: false + soft analytical hearth-base masking so flames truly
  // lick UP and AROUND the front edges of the logs instead of clipping flatly behind them!
  const boxSize = new THREE.Vector3(1.95, 2.32, 1.95);
  const boxCenter = new THREE.Vector3(0, 1.18, 0);
  const boxHalf = boxSize.clone().multiplyScalar(0.5);
  const boxGeom = new THREE.BoxGeometry(boxSize.x, boxSize.y, boxSize.z);

  const uniforms = {
    uTime: { value: 0 },
    uCoalHeat: { value: 0.72 },
    uFlameHeight: { value: 1.0 },
    uOxygen: { value: 0.0 },
    uBlueFlare: { value: 0.0 },
    uDraft: { value: new THREE.Vector2(0, 0) },
    uSwirlPos: { value: new THREE.Vector3(0, 0.75, 0) },
    uSwirlVel: { value: new THREE.Vector3(0, 0, 0) },
    uSwirlActive: { value: 0.0 },
    uBoxMin: { value: boxCenter.clone().sub(boxHalf) },
    uBoxMax: { value: boxCenter.clone().add(boxHalf) },
  };

  const flameMat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    // Premultiplied alpha blending: rich glowing flame emission + soft dark smoke veils
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;

      varying vec3 vWorldPos;

      uniform float uTime;
      uniform float uCoalHeat;
      uniform float uFlameHeight;
      uniform float uOxygen;
      uniform float uBlueFlare;
      uniform vec2 uDraft;
      uniform vec3 uSwirlPos;
      uniform vec3 uSwirlVel;
      uniform float uSwirlActive;
      uniform vec3 uBoxMin;
      uniform vec3 uBoxMax;

      ${GLSL_NOISE_3D}

      vec2 intersectBox(vec3 ro, vec3 rd, vec3 bmin, vec3 bmax) {
        vec3 invD = 1.0 / rd;
        vec3 t0s = (bmin - ro) * invD;
        vec3 t1s = (bmax - ro) * invD;
        vec3 tsmaller = min(t0s, t1s);
        vec3 tbigger = max(t0s, t1s);
        float tmin = max(max(tsmaller.x, tsmaller.y), tsmaller.z);
        float tmax = min(min(tbigger.x, tbigger.y), tbigger.z);
        return vec2(tmin, tmax);
      }

      // Film-grade blackbody fire ramp: deep velvet crimson -> rich molten orange -> amber gold -> creamy yellow-white core
      vec3 blackbodyFire(float temp, float blueZone) {
        vec3 deepCrim  = vec3(0.72, 0.035, 0.004);
        vec3 moltenOrg = vec3(1.65, 0.28, 0.014);
        vec3 richAmber = vec3(2.25, 0.88, 0.09);
        vec3 paleGold  = vec3(2.65, 1.92, 0.78);
        vec3 whiteCore = vec3(2.95, 2.65, 1.98);
        vec3 blueGas   = vec3(0.22, 0.56, 2.65);

        vec3 col = mix(deepCrim, moltenOrg, smoothstep(0.06, 0.34, temp));
        col = mix(col, richAmber, smoothstep(0.32, 0.62, temp));
        col = mix(col, paleGold, smoothstep(0.60, 0.86, temp));
        col = mix(col, whiteCore, smoothstep(0.84, 1.06, temp));
        col = mix(col, blueGas, clamp(blueZone, 0.0, 0.68));
        return col;
      }

      // Evaluate lush multi-tongue asymmetric wood-fire field in a single fast domain-warped pass
      vec4 sampleFireField(vec3 p) {
        float yBase = 0.08;
        float heightScale = max(0.55, uFlameHeight);
        float h = (p.y - yBase) / (1.56 * heightScale);
        if (h < -0.05 || h > 1.38) return vec4(0.0);

        float hc = clamp(h, 0.0, 1.25);
        float speed = 2.0 + uOxygen * 1.45;
        float t = uTime * speed;

        vec3 q = p;
        q.xz -= uDraft * (hc * hc * 0.78);

        // Interactive touch / mouse / webcam hand aerodynamic vortex
        if (uSwirlActive > 0.01) {
          vec3 toSwirl = q - uSwirlPos;
          float d2 = dot(toSwirl, toSwirl);
          float infl = exp(-d2 * 1.95) * uSwirlActive;
          vec2 tang = vec2(-toSwirl.z, toSwirl.x);
          float swirlSpin = clamp(length(uSwirlVel) * 0.45 + 0.35, 0.0, 1.65);
          q.xz -= (uSwirlVel.xz * 0.16 + tang * swirlSpin * 0.28) * infl * smoothstep(0.04, 0.42, hc);
          q.y -= uSwirlVel.y * 0.07 * infl;
        }

        // Domain-warped rising Kelvin-Helmholtz buoyancy curl (incommensurate aperiodic frequencies)
        vec3 flow = vec3(q.x * 2.25, q.y * 1.65 - t * 1.02, q.z * 2.25);
        vec3 warp = vec3(
          snoise(flow * 0.85 + vec3(0.0, -t * 0.32, 3.14159)),
          snoise(flow * 0.85 + vec3(4.12, -t * 0.41, 1.61803)),
          snoise(flow * 0.85 + vec3(2.718, -t * 0.36, 6.28318))
        );
        float curlAmp = mix(0.08, 0.40, smoothstep(0.02, 0.86, hc));
        vec3 w = q + warp * curlAmp;

        // 4 interlocking asymmetric flame-root envelopes emerging from between the cribbed logs
        float dMain  = length((w.xz - vec2( 0.00, -0.03)) / max(0.04, (0.37 + uOxygen * 0.06) * pow(max(0.0, 1.0 - hc * 0.88), 0.76)));
        float dLeft  = length((w.xz - vec2(-0.23,  0.07)) / max(0.035, (0.24 + uOxygen * 0.04) * pow(max(0.0, 1.0 - hc * 1.18), 0.78)));
        float dRight = length((w.xz - vec2( 0.24,  0.04)) / max(0.035, (0.23 + uOxygen * 0.04) * pow(max(0.0, 1.0 - hc * 1.24), 0.78)));
        float dFront = length((w.xz - vec2(-0.04,  0.21)) / max(0.03,  (0.18 + uOxygen * 0.03) * pow(max(0.0, 1.0 - hc * 1.48), 0.82)));

        // Smooth-min blend of the 4 roots creates organic splitting & merging tongues
        float distNorm = min(min(dMain, dLeft), min(dRight, dFront));

        float nMid = fbm3(vec3(w.x * 3.5, w.y * 2.5 - t * 1.44, w.z * 3.5));
        float nFine = snoise(vec3(w.x * 7.6, w.y * 5.8 - t * 2.2, w.z * 7.6));

        float body = (1.0 - distNorm) + nMid * (0.56 + hc * 0.36) + nFine * 0.18;
        float baseIn = smoothstep(-0.02, 0.13, hc);
        float tipOut = 1.0 - smoothstep(0.56, 1.08, hc + nMid * 0.28);
        float rawFlame = max(0.0, body * baseIn * tipOut);

        float flameDensity = smoothstep(0.22, 0.86, rawFlame);
        float rimDetail = smoothstep(0.16, 0.54, rawFlame) * (1.0 - flameDensity * 0.65);

        float radial = length(q.xz);
        float coreHot = clamp(1.0 - radial / 0.40, 0.0, 1.0) * (1.0 - hc * 0.70);
        float temp = clamp(
          flameDensity * 0.68 + coreHot * (0.34 + uCoalHeat * 0.16) + uOxygen * 0.20 - rimDetail * 0.20,
          0.0,
          1.12
        );

        // Delicate sapphire-violet pyrolysis gas tongues hugging the bottom log bark crevices
        float blueBand = smoothstep(0.0, 0.06, hc) * (1.0 - smoothstep(0.08, 0.26, hc));
        float blueMask = blueBand * smoothstep(0.14, 0.62, flameDensity) * (0.28 + uBlueFlare * 0.95) * smoothstep(0.14, 0.36, radial);

        // Wispy fire-underlit smoke ribbons curling off the dying tips
        float smokeZone = smoothstep(0.46, 0.92, hc) * (1.0 - smoothstep(0.95, 1.36, hc));
        float smokeShape = max(0.0, 1.0 - length(w.xz) / (0.35 + hc * 0.36) + nMid * 0.55);
        float smokeDensity = smokeZone * smoothstep(0.22, 0.85, smokeShape) * 0.14;

        return vec4(flameDensity + rimDetail * 0.32, temp, blueMask, smokeDensity);
      }

      void main() {
        vec3 ro = cameraPosition;
        vec3 rd = normalize(vWorldPos - cameraPosition);

        vec2 hit = intersectBox(ro, rd, uBoxMin, uBoxMax);
        float tNear = max(hit.x, 0.0);
        float tFar = hit.y;
        if (tFar <= tNear) discard;

        const int STEPS = 36;
        float stepLen = (tFar - tNear) / float(STEPS);

        // Smooth temporal-aware IGN dithering eliminates slicing without static stipple
        float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy + fract(uTime * 13.7) * 5.0, vec2(0.06711056, 0.00583715))));
        float t = tNear + stepLen * ign;

        vec3 accumRgb = vec3(0.0);
        float accumAlpha = 0.0;

        for (int i = 0; i < STEPS; i++) {
          vec3 p = ro + rd * t;
          vec4 f = sampleFireField(p);
          float dFlame = f.x;
          float temp = f.y;
          float blueMask = f.z;
          float dSmoke = f.w;

          if (dFlame > 0.004 || dSmoke > 0.002) {
            float trans = 1.0 - accumAlpha;

            if (dFlame > 0.004) {
              vec3 fireCol = blackbodyFire(temp, blueMask);
              // Balanced optical weight so internal swirling ribbons stay richly colored & legible
              float emitWeight = dFlame * stepLen * (1.72 + uOxygen * 0.65);
              float fireOpacity = clamp(dFlame * stepLen * 1.18, 0.0, 0.38);
              accumRgb += trans * fireCol * emitWeight;
              accumAlpha += trans * fireOpacity;
            }

            if (dSmoke > 0.002) {
              float sAlpha = clamp(dSmoke * stepLen * 1.05, 0.0, 0.18);
              vec3 smokeCol = mix(vec3(0.22, 0.09, 0.03), vec3(0.04, 0.055, 0.085), smoothstep(0.75, 1.95, p.y));
              accumRgb += (1.0 - accumAlpha) * smokeCol * sAlpha;
              accumAlpha += (1.0 - accumAlpha) * sAlpha;
            }

            if (accumAlpha > 0.95) break;
          }

          t += stepLen;
        }

        if (accumAlpha < 0.003 && length(accumRgb) < 0.003) discard;

        // Soft filmic shoulder on flame volume itself to preserve deep oranges & glowing yellow ribs
        vec3 toned = accumRgb / (1.0 + accumRgb * 0.22);
        gl_FragColor = vec4(toned, clamp(accumAlpha, 0.0, 0.96));
      }
    `,
  });

  const volumeMesh = new THREE.Mesh(boxGeom, flameMat);
  volumeMesh.position.copy(boxCenter);
  volumeMesh.renderOrder = 10;
  group.add(volumeMesh);

  // Soft warm atmospheric night-air aura halo around the hearth
  const haloGeom = new THREE.PlaneGeometry(3.8, 3.8);
  const haloUniforms = {
    uFlicker: { value: 1.0 },
    uOxygen: { value: 0.0 },
  };
  const haloMat = new THREE.ShaderMaterial({
    uniforms: haloUniforms,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 mvCenter = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        mvCenter.xy += position.xy;
        gl_Position = projectionMatrix * mvCenter;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      uniform float uFlicker;
      uniform float uOxygen;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float glow = exp(-r * r * 3.4) * 0.17 + exp(-r * r * 10.0) * 0.11;
        glow *= smoothstep(1.0, 0.18, r);
        vec3 col = mix(vec3(1.0, 0.30, 0.04), vec3(1.0, 0.56, 0.18), exp(-r * 2.6));
        gl_FragColor = vec4(col * glow * (0.82 + uFlicker * 0.24 + uOxygen * 0.34), 1.0);
      }
    `,
  });
  const haloMesh = new THREE.Mesh(haloGeom, haloMat);
  haloMesh.position.set(0, 0.65, 0);
  haloMesh.renderOrder = 12;
  group.add(haloMesh);

  function update(state) {
    uniforms.uTime.value = state.time;
    uniforms.uCoalHeat.value = state.coalHeat;
    uniforms.uFlameHeight.value = state.flameHeight;
    uniforms.uOxygen.value = state.oxygen;
    uniforms.uBlueFlare.value = state.blueFlare;
    uniforms.uDraft.value.set(state.draftX, state.draftZ);
    uniforms.uSwirlPos.value.set(state.swirlX, state.swirlY, state.swirlZ);
    uniforms.uSwirlVel.value.set(state.swirlVx, state.swirlVy, state.swirlVz);
    uniforms.uSwirlActive.value = state.swirlActive;

    haloUniforms.uFlicker.value = state.flicker;
    haloUniforms.uOxygen.value = state.oxygen;
    haloMesh.position.set(state.lightOffsetX * 0.45, 0.64 + state.flameHeight * 0.14, state.lightOffsetZ * 0.45);
  }

  return { group, update };
}

// ============================================================================
// 2. Sculpted Split Hardwood Logs with Natural Charred Bark & Breathing Embers
// ============================================================================
function buildSplitLogGeometry({ length = 1.08, radius = 0.105, split = true, seed = 1.0 }) {
  const radialSegs = 28;
  const heightSegs = 32;
  const geom = new THREE.CylinderGeometry(radius * 0.82, radius * 1.06, length, radialSegs, heightSegs, false);

  const pos = geom.attributes.position;
  const burnAttr = new Float32Array(pos.count);
  const splitAttr = new Float32Array(pos.count);

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const hNorm = y / length + 0.5; // 0 = outer butt, 1 = inner charred end
    const ang = Math.atan2(z, x);
    const r = Math.hypot(x, z);

    // Split wedge flat face for authentic hand-split oak firewood
    let isSplit = 0;
    if (split && Math.cos(ang + seed) > 0.16) {
      const flat = radius * 0.32;
      const proj = x * Math.cos(-seed) - z * Math.sin(-seed);
      if (proj > flat) {
        const pull = (proj - flat) * 0.84;
        x -= Math.cos(-seed) * pull;
        z -= Math.sin(-seed) * pull;
        isSplit = 1;
      }
    }

    const bendX = Math.sin(hNorm * Math.PI + seed) * 0.036;
    const bendZ = Math.cos(hNorm * Math.PI * 0.85 + seed * 1.7) * 0.026;

    const ridgeFreq = isSplit > 0.5 ? 5.0 : 13.0;
    const ridgeAmp = isSplit > 0.5 ? 0.004 : 0.015;
    const bark =
      Math.sin(ang * ridgeFreq + y * 4.8 + seed * 3.1) * ridgeAmp +
      smoothNoise3(x * 11 + seed, y * 4.5, z * 11) * 0.009;

    // Charred erosion on the inner burning end
    const tipBurn = clamp((hNorm - 0.50) / 0.50, 0, 1);
    const charShrink = 1.0 - tipBurn * tipBurn * 0.36;
    const charBite = tipBurn * smoothNoise3(x * 18 + seed, y * 14, z * 18) * 0.018;

    if (r > 0.001) {
      const scale = Math.max(0.22, (r * charShrink + bark - charBite) / r);
      x *= scale;
      z *= scale;
    }

    pos.setXYZ(i, x + bendX, y, z + bendZ);
    burnAttr[i] = clamp(Math.pow(hNorm, 1.45), 0, 1);
    splitAttr[i] = isSplit;
  }

  geom.setAttribute('aBurn', new THREE.BufferAttribute(burnAttr, 1));
  geom.setAttribute('aSplit', new THREE.BufferAttribute(splitAttr, 1));
  geom.computeVertexNormals();
  return geom;
}

export function createLogHearth() {
  const group = new THREE.Group();

  const logUniforms = {
    uTime: { value: 0 },
    uCoalHeat: { value: 0.72 },
    uOxygen: { value: 0.0 },
    uFlicker: { value: 1.0 },
    uFireLightPos: { value: new THREE.Vector3(0, 0.65, 0) },
    uMoonColor: { value: new THREE.Color(0x7b98c4) },
    uMoonDir: { value: new THREE.Vector3(-0.45, 0.72, -0.52).normalize() },
    uWetness: { value: 0.0 },
  };

  const logMat = new THREE.ShaderMaterial({
    uniforms: logUniforms,
    vertexShader: /* glsl */ `
      attribute float aBurn;
      attribute float aSplit;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vLocalPos;
      varying float vBurn;
      varying float vSplit;

      void main() {
        vLocalPos = position;
        vBurn = aBurn;
        vSplit = aSplit;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vLocalPos;
      varying float vBurn;
      varying float vSplit;

      uniform float uTime;
      uniform float uCoalHeat;
      uniform float uOxygen;
      uniform float uFlicker;
      uniform vec3 uFireLightPos;
      uniform vec3 uMoonColor;
      uniform vec3 uMoonDir;
      uniform float uWetness;

      ${GLSL_NOISE_3D}

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);

        // Distance from the incandescent coal heart
        float coreDist = length((vWorldPos - vec3(0.0, 0.22, 0.0)) * vec3(1.12, 1.35, 1.12));
        float heatZone = clamp(1.0 - smoothstep(0.16, 0.78, coreDist), 0.0, 1.0);
        // Inner-facing and underside faces burn far hotter than camera-facing outer bark
        vec3 toCore = normalize(vec3(0.0, 0.24, 0.0) - vWorldPos);
        float facesFire = clamp(dot(N, toCore) * 0.65 + 0.35, 0.0, 1.0);
        float undersideBoost = smoothstep(0.25, -0.75, N.y) * smoothstep(0.9, 0.2, coreDist) * 0.55;
        float charAmount = clamp(max(vBurn * 0.82, heatZone * 1.15) + undersideBoost * 0.3, 0.0, 1.0);

        // Anisotropic wood grain + domain-warped organic charcoal fissures (NEVER uniform honeycomb!)
        vec3 grainP = vec3(vLocalPos.x * 26.0, vLocalPos.y * 4.2, vLocalPos.z * 26.0);
        float grain = fbm3(grainP) * 0.5 + 0.5;
        float fineBark = snoise(vec3(vLocalPos.x * 48.0, vLocalPos.y * 12.0, vLocalPos.z * 48.0)) * 0.5 + 0.5;

        // Warp Voronoi space with 3D noise & stretch along wood fiber axis (y)
        vec3 crackWarp = vec3(
          snoise(vLocalPos * 14.0),
          snoise(vLocalPos * 14.0 + 7.3),
          snoise(vLocalPos * 14.0 + 19.1)
        ) * 0.48;
        vec2 vor = voronoiCrack3D(vLocalPos * vec3(24.0, 11.5, 24.0) + crackWarp);
        float microCrack = 1.0 - smoothstep(0.015, 0.095, vor.y);
        float grainSplit = smoothstep(0.68, 0.92, snoise(vec3(vLocalPos.x * 32.0, vLocalPos.y * 5.0, vLocalPos.z * 32.0)) * 0.5 + 0.5);

        // Subtle tactile normal perturbation
        float bump = mix(grain * 0.30 + fineBark * 0.14, -microCrack * 0.42, smoothstep(0.28, 0.72, charAmount));
        vec3 dPdx = dFdx(vWorldPos);
        vec3 dPdy = dFdy(vWorldPos);
        vec3 nPerturb = normalize(N + (dPdx * dFdx(bump) + dPdy * dFdy(bump)) * 2.2);
        if (length(nPerturb) > 0.1) N = nPerturb;

        // Authentic weathered oak bark / split heartwood -> deep matte velvet charcoal -> feathery grey ash
        vec3 barkCol = mix(vec3(0.085, 0.058, 0.042), vec3(0.165, 0.112, 0.075), grain);
        vec3 splitCol = mix(vec3(0.22, 0.145, 0.092), vec3(0.32, 0.215, 0.135), grain);
        vec3 rawWood = mix(barkCol, splitCol, vSplit);
        vec3 charCol = vec3(0.022, 0.020, 0.021);
        vec3 ashEdge = vec3(0.24, 0.225, 0.218);

        vec3 albedo = mix(rawWood, charCol, smoothstep(0.18, 0.64, charAmount));
        float ashPatch = smoothstep(0.48, 0.86, fbm3(vWorldPos * 8.5 + 3.1) * 0.5 + 0.5);
        albedo = mix(albedo, ashEdge, smoothstep(0.45, 0.9, charAmount) * ashPatch * 0.48);

        // Flickering firelight illumination
        vec3 toFire = uFireLightPos - vWorldPos;
        float distFire = max(0.24, length(toFire));
        vec3 Lfire = toFire / distFire;
        float attenFire = 1.0 / (0.36 + distFire * distFire * 1.9);
        float wrapFire = max(0.0, (dot(N, Lfire) + 0.22) / 1.22);

        vec3 Hfire = normalize(Lfire + V);
        float rough = mix(0.84, 0.95, charAmount) * (1.0 - uWetness * 0.42);
        float specPow = mix(10.0, 44.0, 1.0 - rough);
        float specFire = pow(max(dot(N, Hfire), 0.0), specPow) * (0.12 + uWetness * 0.24);

        vec3 fireLightCol = vec3(1.0, 0.42, 0.10) * (2.15 * uFlicker + uOxygen * 0.85);
        vec3 lit = albedo * fireLightCol * wrapFire * attenFire + fireLightCol * specFire * attenFire * max(dot(N, Lfire), 0.0);

        // Warm coal-bed under-glow
        float coalBounce = max(0.0, -N.y * 0.65 + 0.35) * smoothstep(1.05, 0.14, coreDist);
        lit += albedo * vec3(1.15, 0.25, 0.03) * coalBounce * (0.52 + uCoalHeat * 0.52);

        // Cool moonlight rim on outer bark edges
        float NdotMoon = max(dot(N, uMoonDir), 0.0);
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.4);
        lit += albedo * uMoonColor * (0.16 + NdotMoon * 0.48) + uMoonColor * fresnel * (0.10 + uWetness * 0.14);

        // Selective, deeply realistic incandescent ember pockets & breathing fissures!
        // Large-scale patches mask out ~55% of charred wood so only living hot pockets glow!
        float patchMask = smoothstep(0.32, 0.78, fbm3(vWorldPos * 3.8 + vec3(0.0, 1.7, 0.0)) * 0.5 + 0.5);
        float breathWave = 0.5 + 0.5 * snoise(vec3(vWorldPos.x * 2.8 - uTime * 0.5, vWorldPos.y * 2.8 - uTime * 0.78, vWorldPos.z * 2.8));

        float hotMask = smoothstep(0.34, 0.92, heatZone * (0.55 + facesFire * 0.65) + undersideBoost * 0.9) *
                        smoothstep(0.40, 0.74, charAmount);
        float fissurePattern = microCrack * 0.72 + grainSplit * 0.48;
        float emberEnergy = hotMask * (patchMask * 0.82 + 0.18 + uOxygen * 0.45) *
          (fissurePattern * 0.85 + 0.12 * patchMask) *
          (0.38 + breathWave * 0.62) * (0.48 + uCoalHeat * 0.62 + uOxygen * 1.25);

        // Deep arterial crimson -> glowing ember orange -> hot gold-white only on stoke peaks
        vec3 emberCol = mix(vec3(0.75, 0.035, 0.004), vec3(1.95, 0.34, 0.02), smoothstep(0.16, 0.68, emberEnergy));
        emberCol = mix(emberCol, vec3(3.0, 1.65, 0.48), smoothstep(0.78, 1.52, emberEnergy));

        vec3 finalCol = lit + emberCol * emberEnergy * 1.15;
        gl_FragColor = vec4(finalCol, 1.0);
      }
    `,
  });

  // Natural, authentic open-hearth campfire lay (low asymmetric crib with glowing central coal cavern!)
  const logSpecs = [
    // Two sturdy split base logs framing the glowing coal cradle
    { pos: [-0.36, 0.12, 0.04], rot: [1.46, 0.14, 0.54], len: 1.18, rad: 0.112, split: true, seed: 1.3 },
    { pos: [0.38, 0.13, 0.02], rot: [1.50, -0.16, -0.58], len: 1.16, rad: 0.108, split: true, seed: 2.7 },
    // Rear anchor log cradling the back of the fire
    { pos: [0.02, 0.14, -0.36], rot: [0.08, 0.12, 1.48], len: 1.24, rad: 0.115, split: false, seed: 3.9 },
    // Crossed upper hardwood logs resting diagonally into the coal bed (NO pointy volcano cone!)
    { pos: [-0.28, 0.25, -0.14], rot: [0.36, 0.42, -1.04], len: 1.14, rad: 0.094, split: true, seed: 4.8 },
    { pos: [0.30, 0.24, -0.18], rot: [0.32, -0.48, 1.08], len: 1.08, rad: 0.090, split: true, seed: 6.1 },
    // Front-angled split log showing charred inner tip pointing into the heart
    { pos: [-0.42, 0.18, 0.34], rot: [-0.24, 0.84, -1.24], len: 0.96, rad: 0.084, split: true, seed: 7.4 },
    { pos: [0.44, 0.17, 0.30], rot: [-0.20, -0.78, 1.26], len: 0.92, rad: 0.082, split: false, seed: 8.9 },
    // Smaller charred kindling branches nested inside the coal cavern
    { pos: [0.04, 0.11, 0.20], rot: [1.48, 0.18, 1.08], len: 0.66, rad: 0.044, split: false, seed: 10.2 },
    { pos: [-0.14, 0.18, 0.02], rot: [1.26, -0.38, -0.74], len: 0.62, rad: 0.040, split: true, seed: 11.6 },
  ];

  const logMeshes = [];
  for (const spec of logSpecs) {
    const geom = buildSplitLogGeometry({
      length: spec.len,
      radius: spec.rad,
      split: spec.split,
      seed: spec.seed,
    });
    const mesh = new THREE.Mesh(geom, logMat);
    mesh.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
    mesh.rotation.set(spec.rot[0], spec.rot[1], spec.rot[2]);
    mesh.userData.baseY = spec.pos[1];
    mesh.userData.baseRotZ = spec.rot[2];
    mesh.userData.phase = spec.seed;
    group.add(mesh);
    logMeshes.push(mesh);
  }

  function applySetting(settingDef) {
    logUniforms.uMoonColor.value.setHex(settingDef.moonColor);
    logUniforms.uWetness.value = settingDef.id === 'rain' ? 0.55 : settingDef.id === 'beach' ? 0.22 : 0.0;
  }

  function update(state) {
    logUniforms.uTime.value = state.time;
    logUniforms.uCoalHeat.value = state.coalHeat;
    logUniforms.uOxygen.value = state.oxygen;
    logUniforms.uFlicker.value = state.flicker;
    logUniforms.uFireLightPos.value.set(state.lightOffsetX, state.lightOffsetY, state.lightOffsetZ);

    const settle = state.logSettlePulse;
    if (settle > 0.004) {
      for (let i = 0; i < logMeshes.length; i++) {
        const m = logMeshes[i];
        const j = Math.sin(state.time * 38.0 + m.userData.phase * 5.0) * settle;
        m.position.y = m.userData.baseY - settle * 0.008 + j * 0.004;
        m.rotation.z = m.userData.baseRotZ + j * 0.012;
      }
    } else {
      for (let i = 0; i < logMeshes.length; i++) {
        const m = logMeshes[i];
        m.position.y = m.userData.baseY;
        m.rotation.z = m.userData.baseRotZ;
      }
    }
  }

  return { group, logMeshes, applySetting, update };
}

// ============================================================================
// 3. Organic Breathing Coal & Ash Bed (Warped Smoldering Pockets + 3D Coals)
// ============================================================================
export function createCoalBed() {
  const group = new THREE.Group();

  const bedGeom = new THREE.CircleGeometry(1.12, 64);
  bedGeom.rotateX(-Math.PI / 2);
  const pos = bedGeom.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    const dome = Math.max(0, 1 - (r / 1.12) ** 2);
    const lump = smoothNoise3(x * 8.5, 0.4, z * 8.5) * 0.028 * dome;
    pos.setY(i, 0.012 + dome * 0.095 + lump);
  }
  bedGeom.computeVertexNormals();

  const coalUniforms = {
    uTime: { value: 0 },
    uCoalHeat: { value: 0.72 },
    uOxygen: { value: 0.0 },
  };

  const coalMat = new THREE.ShaderMaterial({
    uniforms: coalUniforms,
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vNormal;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vWorldPos;
      varying vec3 vNormal;
      uniform float uTime;
      uniform float uCoalHeat;
      uniform float uOxygen;

      ${GLSL_NOISE_3D}

      void main() {
        float r = length(vWorldPos.xz);
        float centerMask = 1.0 - smoothstep(0.14, 0.86, r);

        // Strongly warped multi-scale noise so coals look like REAL messy charcoal chunks & ash, never tiles!
        vec3 warp = vec3(
          fbm3(vWorldPos * 4.2 + 1.3),
          0.0,
          fbm3(vWorldPos * 4.2 + 9.7)
        ) * 0.35;
        vec2 vor = voronoiCrack3D((vWorldPos + warp) * 16.0);
        float fineGrain = fbm3(vWorldPos * 19.0) * 0.5 + 0.5;
        float chunkDark = smoothstep(0.06, 0.38, vor.y);
        float crevice = 1.0 - smoothstep(0.01, 0.14, vor.y);

        // Large-scale smoldering hotspots vs dark cooling ash patches
        float hotspot = smoothstep(0.24, 0.82, fbm3(vWorldPos * 2.8 + vec3(0.0, 4.1, 0.0)) * 0.5 + 0.5);
        float breezeWave = 0.5 + 0.5 * snoise(vec3(vWorldPos.x * 2.2 - uTime * 0.55, uTime * 0.32, vWorldPos.z * 2.2 + uTime * 0.36));

        float emberSignal = centerMask * (hotspot * 0.78 + 0.22 + uOxygen * 0.35) *
          (crevice * 0.92 + (1.0 - chunkDark) * 0.48 + fineGrain * 0.18) *
          (0.36 + breezeWave * 0.64) * (0.48 + uCoalHeat * 0.64 + uOxygen * 1.25);

        // Velvety dark soot & fluffy silvery-white wood ash on top of outer coals
        float ashDrift = smoothstep(0.35, 0.88, fbm3(vWorldPos * 6.5 + 2.0) * 0.5 + 0.5);
        vec3 soot = vec3(0.025, 0.022, 0.023);
        vec3 paleAsh = vec3(0.21, 0.195, 0.188);
        vec3 baseCol = mix(soot, paleAsh, smoothstep(0.32, 0.96, r) * (0.42 + ashDrift * 0.58) + ashDrift * chunkDark * 0.22);
        baseCol *= (0.45 + 0.55 * max(vNormal.y, 0.2));

        // Subtle warm bounce illumination on dark soot
        baseCol += vec3(0.22, 0.06, 0.01) * centerMask * (0.5 + uCoalHeat * 0.5);

        vec3 ember = mix(vec3(0.78, 0.04, 0.004), vec3(2.05, 0.38, 0.025), smoothstep(0.14, 0.66, emberSignal));
        ember = mix(ember, vec3(3.2, 1.95, 0.72), smoothstep(0.78, 1.48, emberSignal));

        vec3 col = baseCol + ember * emberSignal * 1.18;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const bedMesh = new THREE.Mesh(bedGeom, coalMat);
  group.add(bedMesh);

  // 56 sculpted 3D irregular charcoal chunks (indexed SphereGeometry so normals are smooth!)
  const lumpGeom = new THREE.SphereGeometry(0.048, 10, 8);
  const lPos = lumpGeom.attributes.position;
  for (let i = 0; i < lPos.count; i++) {
    const x = lPos.getX(i);
    const y = lPos.getY(i);
    const z = lPos.getZ(i);
    const s = 0.78 + 0.36 * smoothNoise3(x * 28, y * 28, z * 28);
    lPos.setXYZ(i, x * s * 1.25, y * s * 0.58, z * s * 1.12);
  }
  lumpGeom.computeVertexNormals();

  const lumpCount = 56;
  const lumpInst = new THREE.InstancedMesh(lumpGeom, coalMat, lumpCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < lumpCount; i++) {
    const a = i * 2.3999632;
    const rad = Math.sqrt((i + 0.5) / lumpCount) * 0.74;
    const scale = 0.6 + ((i * 37) % 100) / 105;
    dummy.position.set(Math.cos(a) * rad, 0.042 + (1 - rad / 0.88) * 0.062, Math.sin(a) * rad);
    dummy.rotation.set(i * 0.7, i * 1.3, i * 0.5);
    dummy.scale.set(scale, scale * 0.85, scale * 1.15);
    dummy.updateMatrix();
    lumpInst.setMatrixAt(i, dummy.matrix);
  }
  lumpInst.instanceMatrix.needsUpdate = true;
  group.add(lumpInst);

  function update(state) {
    coalUniforms.uTime.value = state.time;
    coalUniforms.uCoalHeat.value = state.coalHeat;
    coalUniforms.uOxygen.value = state.oxygen;
  }

  return { group, update };
}

// ============================================================================
// 4. Smooth Sculpted River/Basalt Stone Ring (Indexed Smooth Geometry + Mineral Shader!)
// ============================================================================
function buildSmoothBoulderGeometry(seed, radiusX, radiusY, radiusZ) {
  // Indexed SphereGeometry ensures seamless smooth normals (zero origami triangles!)
  const geom = new THREE.SphereGeometry(1, 32, 24);
  const pos = geom.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    // Low-frequency natural river-worn boulder contour + subtle mineral ridges
    const n1 = smoothNoise3(x * 1.6 + seed, y * 1.8 + seed * 0.7, z * 1.5 - seed);
    const n2 = smoothNoise3(x * 3.6 - seed, y * 3.4, z * 3.8 + seed) * 0.28;
    const disp = 1.0 + n1 * 0.18 + n2 * 0.08;
    x *= radiusX * disp;
    y *= radiusY * disp;
    z *= radiusZ * disp;
    // Softly flatten base so boulders sit naturally embedded in soil/sand
    if (y < -radiusY * 0.36) {
      y = lerp(y, -radiusY * 0.36, 0.78);
    }
    pos.setXYZ(i, x, y, z);
  }
  geom.computeVertexNormals();
  return geom;
}

export function createRockRing() {
  const group = new THREE.Group();

  const rockUniforms = {
    uRockTint: { value: new THREE.Color(BONFIRE_SETTINGS.forest.rockTint) },
    uMoonColor: { value: new THREE.Color(BONFIRE_SETTINGS.forest.moonColor) },
    uMoonDir: { value: new THREE.Vector3(-0.38, 0.65, -0.66).normalize() },
    uFirePos: { value: new THREE.Vector3(0, 0.62, 0) },
    uFlicker: { value: 1.0 },
    uCoalHeat: { value: 0.72 },
    uOxygen: { value: 0.0 },
    uWetness: { value: 0.0 },
    uFrost: { value: 0.0 },
    uMoss: { value: 1.0 },
  };

  const rockMat = new THREE.ShaderMaterial({
    uniforms: rockUniforms,
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vLocalPos;

      uniform vec3 uRockTint;
      uniform vec3 uMoonColor;
      uniform vec3 uMoonDir;
      uniform vec3 uFirePos;
      uniform float uFlicker;
      uniform float uCoalHeat;
      uniform float uOxygen;
      uniform float uWetness;
      uniform float uFrost;
      uniform float uMoss;

      ${GLSL_NOISE_3D}

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);

        // Rich procedural basalt/granite mineral speckle & micro-roughness normal
        float macroStone = fbm3(vWorldPos * 3.8) * 0.5 + 0.5;
        float grain = snoise(vWorldPos * 26.0) * 0.5 + 0.5;
        float micro = snoise(vWorldPos * 62.0) * 0.5 + 0.5;

        float bump = macroStone * 0.35 + grain * 0.25 + micro * 0.12;
        vec3 dPdx = dFdx(vWorldPos);
        vec3 dPdy = dFdy(vWorldPos);
        vec3 nPerturb = normalize(N + (dPdx * dFdx(bump) + dPdy * dFdy(bump)) * 2.4);
        if (length(nPerturb) > 0.1) N = nPerturb;

        // Inner fire-facing stone sides get warm soot-darkening; outer shoulders carry setting patina
        vec3 toCenter = normalize(vec3(0.0, 0.2, 0.0) - vWorldPos);
        float innerFace = clamp(dot(N, toCenter), 0.0, 1.0);

        vec3 baseRock = uRockTint * (0.68 + macroStone * 0.52 + grain * 0.18);
        // Soot kiss on fire-facing rock facets
        baseRock = mix(baseRock, baseRock * 0.42, innerFace * 0.52);

        // Subtle forest moss on upper outer faces
        float mossMask = uMoss * smoothstep(0.32, 0.85, N.y) * (1.0 - innerFace * 0.85) * smoothstep(0.45, 0.78, macroStone);
        baseRock = mix(baseRock, vec3(0.09, 0.14, 0.075), mossMask * 0.65);

        // Soft wind-dusted alpine snow resting on upper outer boulder crowns
        float snowCap = uFrost * smoothstep(0.56, 0.92, N.y) * (1.0 - innerFace * 0.78) * smoothstep(0.32, 0.74, macroStone);
        baseRock = mix(baseRock, vec3(0.66, 0.75, 0.86), snowCap * 0.72);

        // Ground-contact ambient occlusion
        float groundAO = smoothstep(-0.02, 0.16, vWorldPos.y);
        baseRock *= (0.52 + 0.48 * groundAO);

        // Warm dancing firelight + glistening wet/mineral specular highlights
        vec3 toFire = uFirePos - vWorldPos;
        float distFire = max(0.35, length(toFire));
        vec3 Lfire = toFire / distFire;
        float atten = 1.0 / (0.28 + distFire * distFire * 1.45);
        float NdotFire = max(dot(N, Lfire), 0.0);
        float wrapFire = max(0.0, (dot(N, Lfire) + 0.18) / 1.18);

        vec3 Hfire = normalize(Lfire + V);
        float specPow = mix(14.0, 64.0, uWetness * 0.82 + (1.0 - grain) * 0.15);
        float specAmp = mix(0.10, 0.52, uWetness) * (0.6 + micro * 0.5);
        float specFire = pow(max(dot(N, Hfire), 0.0), specPow) * specAmp * NdotFire;

        vec3 fireCol = vec3(1.0, 0.43, 0.11) * (2.25 * uFlicker + uOxygen * 0.85);
        vec3 lit = baseRock * fireCol * wrapFire * atten + fireCol * specFire * atten;

        // Deep ruby coal-bed glow grazing lower inner stone faces
        vec3 Lcoal = normalize(vec3(0.0, 0.14, 0.0) - vWorldPos);
        float coalWrap = max(0.0, dot(N, Lcoal)) * smoothstep(1.6, 0.8, length(vWorldPos.xz));
        lit += baseRock * vec3(1.1, 0.24, 0.03) * coalWrap * (0.48 + uCoalHeat * 0.45);

        // Cool twilight sky & moonlight rim on outer rock backs
        float NdotMoon = max(dot(N, uMoonDir), 0.0);
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.6);
        lit += baseRock * uMoonColor * (0.14 + NdotMoon * 0.42) + uMoonColor * fresnel * (0.09 + uWetness * 0.18);

        gl_FragColor = vec4(lit, 1.0);
      }
    `,
  });

  const rockCount = 15;
  for (let i = 0; i < rockCount; i++) {
    const t = i / rockCount;
    const angle = t * Math.PI * 2 + 0.16 + Math.sin(i * 3.7) * 0.05;
    const ringRadius = 1.12 + Math.cos(i * 2.9) * 0.07;

    // Keep front-facing rim stones slightly lower so close-up view peeks warmly over them into the coals
    const frontFactor = Math.max(0, Math.sin(angle));
    const rx = 0.22 + ((i * 29) % 10) * 0.011;
    const ry = (0.15 + ((i * 17) % 10) * 0.011) * (1.0 - frontFactor * 0.28);
    const rz = 0.20 + ((i * 43) % 10) * 0.01;

    const geom = buildSmoothBoulderGeometry(i * 4.17 + 1.3, rx, ry, rz);
    const mesh = new THREE.Mesh(geom, rockMat);
    mesh.position.set(Math.cos(angle) * ringRadius, ry * 0.36, Math.sin(angle) * ringRadius);
    mesh.rotation.set(
      Math.sin(i * 2.1) * 0.14,
      -angle + Math.cos(i * 1.7) * 0.32,
      Math.cos(i * 2.5) * 0.12
    );
    group.add(mesh);
  }

  function applySetting(settingDef) {
    rockUniforms.uRockTint.value.setHex(settingDef.rockTint);
    rockUniforms.uMoonColor.value.setHex(settingDef.moonColor);
    rockUniforms.uWetness.value = settingDef.id === 'rain' ? 0.85 : settingDef.id === 'beach' ? 0.35 : 0.08;
    rockUniforms.uFrost.value = settingDef.id === 'alpine' ? 0.85 : 0.0;
    rockUniforms.uMoss.value = settingDef.id === 'forest' ? 0.9 : settingDef.id === 'rain' ? 0.65 : 0.0;
  }

  function update(state) {
    rockUniforms.uFirePos.value.set(state.lightOffsetX, state.lightOffsetY, state.lightOffsetZ);
    rockUniforms.uFlicker.value = state.flicker;
    rockUniforms.uCoalHeat.value = state.coalHeat;
    rockUniforms.uOxygen.value = state.oxygen;
  }

  return { group, applySetting, update };
}

// ============================================================================
// 5. Luminous Velocity-Stretched 3D Sparks, Glowing Embers & Foreground Bokeh
// ============================================================================
export function createSparkSystem(count = 540) {
  const baseQuad = new THREE.PlaneGeometry(1, 1);
  const instGeom = new THREE.InstancedBufferGeometry();
  instGeom.index = baseQuad.index;
  instGeom.attributes.position = baseQuad.attributes.position;
  instGeom.attributes.uv = baseQuad.attributes.uv;
  instGeom.instanceCount = count;

  const posArr = new Float32Array(count * 3);
  const velArr = new Float32Array(count * 3);
  const lifeArr = new Float32Array(count);
  const maxLifeArr = new Float32Array(count);
  const sizeArr = new Float32Array(count);
  const seedArr = new Float32Array(count);

  const posAttr = new THREE.InstancedBufferAttribute(posArr, 3);
  const velAttr = new THREE.InstancedBufferAttribute(velArr, 3);
  const lifeAttr = new THREE.InstancedBufferAttribute(lifeArr, 1);
  const sizeAttr = new THREE.InstancedBufferAttribute(sizeArr, 1);
  const seedAttr = new THREE.InstancedBufferAttribute(seedArr, 1);

  posAttr.setUsage(THREE.DynamicDrawUsage);
  velAttr.setUsage(THREE.DynamicDrawUsage);
  lifeAttr.setUsage(THREE.DynamicDrawUsage);
  sizeAttr.setUsage(THREE.DynamicDrawUsage);

  instGeom.setAttribute('aPos', posAttr);
  instGeom.setAttribute('aVel', velAttr);
  instGeom.setAttribute('aLife', lifeAttr);
  instGeom.setAttribute('aSize', sizeAttr);
  instGeom.setAttribute('aSeed', seedAttr);

  function respawnSpark(i, origin = null, boost = 1.0) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * 0.44;
    const ox = origin ? origin.x + (Math.random() - 0.5) * 0.14 : Math.cos(a) * r;
    const oy = origin ? origin.y + Math.random() * 0.12 : 0.16 + Math.random() * 0.52;
    const oz = origin ? origin.z + (Math.random() - 0.5) * 0.14 : Math.sin(a) * r;

    posArr[i * 3] = ox;
    posArr[i * 3 + 1] = oy;
    posArr[i * 3 + 2] = oz;

    const spread = (0.38 + Math.random() * 0.72) * boost;
    velArr[i * 3] = (Math.random() - 0.5) * 0.75 * spread;
    velArr[i * 3 + 1] = (0.85 + Math.random() * 1.65) * boost;
    velArr[i * 3 + 2] = (Math.random() - 0.5) * 0.75 * spread;

    const ml = 1.8 + Math.random() * 3.8;
    maxLifeArr[i] = ml;
    lifeArr[i] = 1.0;
    // Delicate, photographic pinprick sparks & gossamer hairline trails (never chunky ovals)
    const isHeroEmber = Math.random() < 0.14;
    sizeArr[i] = (isHeroEmber ? 0.013 + Math.random() * 0.007 : 0.0055 + Math.random() * 0.0065) * (boost > 1.2 ? 1.15 : 1.0);
    seedArr[i] = Math.random() * 100.0;
  }

  // Pre-seed staggered heights so first frame has a rich constellation of ascending embers
  for (let i = 0; i < count; i++) {
    respawnSpark(i);
    const frac = Math.random();
    posArr[i * 3 + 1] += frac * 3.1;
    posArr[i * 3] += (Math.random() - 0.5) * frac * 1.5;
    posArr[i * 3 + 2] += (Math.random() - 0.5) * frac * 1.4;
    lifeArr[i] = 1.0 - frac * 0.92;
  }

  let burstCursor = 0;
  function emitBurst(x, y, z, n = 12, intensity = 0.85) {
    const clamped = Math.min(n, 36);
    for (let k = 0; k < clamped; k++) {
      const idx = burstCursor % count;
      burstCursor++;
      respawnSpark(idx, { x, y, z }, 1.2 + intensity * 1.05);
    }
  }

  const uniforms = {
    uTime: { value: 0 },
  };

  const sparkMat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec3 aPos;
      attribute vec3 aVel;
      attribute float aLife;
      attribute float aSize;
      attribute float aSeed;

      varying vec2 vUv;
      varying float vLife;
      varying float vSeed;
      varying float vSpeed;

      void main() {
        vUv = uv;
        vLife = aLife;
        vSeed = aSeed;

        vec4 mvPos = modelViewMatrix * vec4(aPos, 1.0);
        vec3 mvVel = (modelViewMatrix * vec4(aVel, 0.0)).xyz;
        float speed = length(mvVel.xy);
        vSpeed = speed;

        vec2 dir = speed > 0.02 ? normalize(mvVel.xy) : vec2(0.0, 1.0);
        // Right-handed perpendicular vector preserves front-facing quad winding
        vec2 perp = vec2(dir.y, -dir.x);

        float width = aSize * (0.55 + 0.55 * aLife);
        float streak = width * (1.15 + clamp(speed * 1.85, 0.0, 3.6));

        vec2 offset = perp * (position.x * width) + dir * (position.y * streak);
        mvPos.xy += offset;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      varying float vLife;
      varying float vSeed;
      varying float vSpeed;
      uniform float uTime;

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r2 = dot(p, p);
        if (r2 > 1.0) discard;

        float core = exp(-r2 * 7.5);
        float halo = exp(-r2 * 2.4) * 0.34;
        float twinkle = 0.65 + 0.35 * sin(uTime * 11.5 + vSeed * 4.3);

        vec3 hot  = vec3(3.6, 2.75, 1.45);
        vec3 mid  = vec3(2.8, 0.85, 0.10);
        vec3 cool = vec3(1.35, 0.16, 0.02);

        vec3 col = mix(cool, mid, smoothstep(0.06, 0.48, vLife));
        col = mix(col, hot, smoothstep(0.55, 0.94, vLife) * clamp(0.65 + vSpeed * 0.35, 0.65, 1.25));

        float fade = smoothstep(0.0, 0.16, vLife) * smoothstep(1.0, 0.92, vLife);
        gl_FragColor = vec4(col * (core + halo) * twinkle * fade, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(instGeom, sparkMat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 14;

  function update(state, dt) {
    uniforms.uTime.value = state.time;
    const t = state.time;
    const buoyancy = 0.54 + state.coalHeat * 0.64 + state.oxygen * 1.2;
    const driftScale = 0.48 + state.emberDrift * 0.98;

    for (let i = 0; i < count; i++) {
      lifeArr[i] -= dt / maxLifeArr[i];
      if (lifeArr[i] <= 0 || posArr[i * 3 + 1] > 5.4) {
        respawnSpark(i, null, 0.78 + state.baseIntensity * 0.45 + state.oxygen * 0.75);
        continue;
      }

      const i3 = i * 3;
      const px = posArr[i3];
      const py = posArr[i3 + 1];
      const pz = posArr[i3 + 2];
      const seed = seedArr[i];

      const curlX = Math.sin(py * 2.4 + t * 1.85 + seed) * 0.9 + Math.cos(pz * 3.1 - t * 1.2 + seed * 0.5) * 0.6;
      const curlZ = Math.cos(py * 2.2 - t * 1.65 + seed * 1.3) * 0.9 + Math.sin(px * 3.3 + t * 1.35) * 0.6;

      let ax = (state.draftX * 1.35 + curlX * driftScale) * 1.22;
      let ay = buoyancy * (0.45 + 0.55 * lifeArr[i]) - 0.18;
      let az = (state.draftZ * 1.35 + curlZ * driftScale) * 1.22;

      if (state.swirlActive > 0.02) {
        const dx = px - state.swirlX;
        const dy = py - state.swirlY;
        const dz = pz - state.swirlZ;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < 2.4) {
          const infl = Math.exp(-d2 * 1.75) * state.swirlActive;
          const invD = 1.0 / Math.max(0.18, Math.sqrt(d2));
          ax += (-dz * invD * 2.6 + state.swirlVx * 1.4 - dx * 0.55) * infl;
          ay += (0.88 + state.swirlVy * 0.95) * infl;
          az += (dx * invD * 2.6 + state.swirlVz * 1.4 - dz * 0.55) * infl;
        }
      }

      const drag = Math.exp(-1.42 * dt);
      velArr[i3] = (velArr[i3] + ax * dt) * drag;
      velArr[i3 + 1] = (velArr[i3 + 1] + ay * dt) * drag;
      velArr[i3 + 2] = (velArr[i3 + 2] + az * dt) * drag;

      posArr[i3] = px + velArr[i3] * dt;
      posArr[i3 + 1] = py + velArr[i3 + 1] * dt;
      posArr[i3 + 2] = pz + velArr[i3 + 2] * dt;
    }

    posAttr.needsUpdate = true;
    velAttr.needsUpdate = true;
    lifeAttr.needsUpdate = true;
    sizeAttr.needsUpdate = true;
  }

  return { mesh, emitBurst, update };
}

// ============================================================================
// 6. Switchable Atmospheric Worlds: Forest, Beach, Alpine, Rain
// ============================================================================
function buildOrganicPineTree(seed, height, trunkMat, boughMat) {
  const tree = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.22, height * 0.72, 8), trunkMat);
  trunk.position.y = height * 0.36;
  tree.add(trunk);

  // 7 staggered irregular ruffled bough tiers (looks like real conifers in twilight, never toy cones!)
  const tiers = 7;
  for (let t = 0; t < tiers; t++) {
    const frac = t / (tiers - 1);
    const radius = lerp(1.55, 0.28, Math.pow(frac, 0.85)) * (0.86 + ((Math.sin(seed + t * 2.3) + 1) * 0.14));
    const coneH = height * lerp(0.24, 0.13, frac);
    const geom = new THREE.ConeGeometry(radius, coneH, 14, 2, true);
    const p = geom.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      const ang = Math.atan2(z, x);
      const edge = clamp(0.5 - y / coneH, 0, 1);
      // Irregular branch clumps drooping gently at tips
      const clump = 0.76 + 0.32 * Math.sin(ang * 5.0 + seed + t * 1.9) + 0.16 * Math.cos(ang * 9.0 - t);
      p.setXYZ(i, x * lerp(1, clump, edge), y - edge * edge * 0.18 * (0.6 + 0.4 * Math.sin(ang * 4 + t)), z * lerp(1, clump, edge));
    }
    geom.computeVertexNormals();
    const bough = new THREE.Mesh(geom, boughMat);
    bough.position.y = height * (0.28 + frac * 0.64);
    bough.rotation.y = seed + t * 1.1;
    tree.add(bough);
  }
  return tree;
}

export function createEnvironmentWorlds() {
  const root = new THREE.Group();

  // --- A. Starry Night Sky Dome with Moon Halo & Alpine Aurora Veil ---
  const skyUniforms = {
    uTime: { value: 0 },
    uZenith: { value: new THREE.Color(BONFIRE_SETTINGS.forest.skyZenith) },
    uHorizon: { value: new THREE.Color(BONFIRE_SETTINGS.forest.skyHorizon) },
    uMoonColor: { value: new THREE.Color(BONFIRE_SETTINGS.forest.moonColor) },
    uMoonDir: { value: new THREE.Vector3(-0.36, 0.34, -0.87).normalize() },
    uAuroraStrength: { value: 0.0 },
    uStarVisibility: { value: 1.0 },
  };

  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vDir;
      uniform float uTime;
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uMoonColor;
      uniform vec3 uMoonDir;
      uniform float uAuroraStrength;
      uniform float uStarVisibility;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      void main() {
        vec3 d = normalize(vDir);
        float elev = clamp(d.y, 0.0, 1.0);
        vec3 col = mix(uHorizon, uZenith, pow(elev, 0.52));

        // Soft moon atmospheric halo + crisp moon disc
        float mDot = max(dot(d, uMoonDir), 0.0);
        col += uMoonColor * pow(mDot, 10.0) * 0.25;
        col += uMoonColor * pow(mDot, 140.0) * 0.55;
        col += vec3(1.15, 1.2, 1.32) * smoothstep(0.9985, 0.9994, mDot) * uStarVisibility * 0.92;

        // Delicate twinkling starfield
        if (elev > 0.05 && uStarVisibility > 0.05) {
          vec2 uv = vec2(atan(d.z, d.x), asin(clamp(d.y, -1.0, 1.0))) * vec2(44.0, 44.0);
          vec2 cell = floor(uv);
          vec2 f = fract(uv) - 0.5;
          float rnd = hash21(cell);
          if (rnd > 0.905) {
            float starD = length(f - (vec2(hash21(cell + 7.1), hash21(cell + 19.3)) - 0.5) * 0.55);
            float twinkle = 0.65 + 0.35 * sin(uTime * (1.2 + rnd * 3.5) + rnd * 60.0);
            float star = smoothstep(0.11, 0.015, starD) * smoothstep(0.05, 0.26, elev) * twinkle;
            col += mix(vec3(0.84, 0.92, 1.0), vec3(1.0, 0.92, 0.78), fract(rnd * 17.0)) * star * 0.85 * uStarVisibility;
          }
        }

        // Ethereal emerald-indigo aurora veil in Alpine setting
        if (uAuroraStrength > 0.01 && elev > 0.05) {
          float az = atan(d.x, -d.z);
          float ribbon = sin(az * 2.4 + uTime * 0.14 + sin(az * 5.2 - uTime * 0.09) * 0.6);
          float curtain = exp(-pow((elev - 0.27 - ribbon * 0.08) * 6.0, 2.0));
          float rays = 0.55 + 0.45 * sin(az * 19.0 + uTime * 0.45 + elev * 12.0);
          vec3 aurCol = mix(vec3(0.08, 0.72, 0.52), vec3(0.18, 0.38, 0.88), smoothstep(0.18, 0.45, elev));
          col += aurCol * curtain * rays * uAuroraStrength * 0.42;
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(88, 32, 20), skyMat);
  root.add(skyDome);

  // --- B. Ground Terrain with Procedural Earth/Sand/Rain-Puddle Shader ---
  const groundGeom = new THREE.CircleGeometry(38, 72);
  groundGeom.rotateX(-Math.PI / 2);
  const gPos = groundGeom.attributes.position;
  for (let i = 0; i < gPos.count; i++) {
    const x = gPos.getX(i);
    const z = gPos.getZ(i);
    const r = Math.hypot(x, z);
    const outer = smoothstepJs(1.3, 4.2, r);
    // Gently slope down toward ocean (-Z) behind z < -4.2 so ocean plane never intersects/pokes!
    const shoreSlope = z < -3.8 ? Math.min(1.6, (-z - 3.8) * 0.16) : 0;
    const h = outer * smoothNoise3(x * 0.42, 0, z * 0.42) * 0.14 - shoreSlope;
    gPos.setY(i, h);
  }
  groundGeom.computeVertexNormals();

  const groundUniforms = {
    uTime: { value: 0 },
    uGroundColor: { value: new THREE.Color(BONFIRE_SETTINGS.forest.groundColor) },
    uFogColor: { value: new THREE.Color(BONFIRE_SETTINGS.forest.fogColor) },
    uFogDensity: { value: BONFIRE_SETTINGS.forest.fogDensity },
    uFirePos: { value: new THREE.Vector3(0, 0.65, 0) },
    uFlicker: { value: 1.0 },
    uOxygen: { value: 0.0 },
    uRainMode: { value: 0.0 },
    uBeachMode: { value: 0.0 },
  };

  const groundMat = new THREE.ShaderMaterial({
    uniforms: groundUniforms,
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vNormal;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vWorldPos;
      varying vec3 vNormal;

      uniform float uTime;
      uniform vec3 uGroundColor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform vec3 uFirePos;
      uniform float uFlicker;
      uniform float uOxygen;
      uniform float uRainMode;
      uniform float uBeachMode;

      ${GLSL_NOISE_3D}

      void main() {
        vec3 N = normalize(vWorldPos.y > -2.0 ? vNormal : vec3(0.0, 1.0, 0.0));
        vec3 V = normalize(cameraPosition - vWorldPos);

        // Micro ground texture (pine duff / beach sand ripples / frosted gravel / wet stone)
        float n1 = fbm3(vec3(vWorldPos.x * 2.2, 0.0, vWorldPos.z * 2.2)) * 0.5 + 0.5;
        float n2 = snoise(vec3(vWorldPos.x * 16.0, 0.0, vWorldPos.z * 16.0)) * 0.5 + 0.5;
        float sandRipple = sin(vWorldPos.z * 7.5 + n1 * 4.0) * 0.5 + 0.5;

        vec3 albedo = uGroundColor * (0.68 + n1 * 0.45 + n2 * 0.22);
        albedo = mix(albedo, albedo * (0.85 + sandRipple * 0.3), uBeachMode);

        // Firelight radial illumination
        vec3 toFire = uFirePos - vWorldPos;
        float dist = max(0.4, length(toFire));
        vec3 Lfire = toFire / dist;
        float atten = 1.0 / (0.45 + dist * dist * 1.15);
        float NdotFire = max(dot(N, Lfire), 0.0);

        // Wet specular reflection in Rain & Beach modes
        float wetPool = uRainMode * smoothstep(1.35, 2.1, length(vWorldPos.xz)) * smoothstep(0.35, 0.72, n1);
        float wetSand = uBeachMode * smoothstep(-2.4, -5.8, vWorldPos.z);
        float gloss = clamp(wetPool * 0.92 + wetSand * 0.65, 0.0, 1.0);

        // Animated expanding raindrop ripples in outer wet puddles during Rain setting!
        vec3 rippleN = N;
        if (wetPool > 0.05) {
          vec2 cell = floor(vWorldPos.xz * 2.2);
          vec2 f = fract(vWorldPos.xz * 2.2) - 0.5;
          float h = fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
          float phase = fract(uTime * (0.65 + h * 0.45) + h * 10.0);
          float ring = exp(-pow((length(f) - phase * 0.44) * 26.0, 2.0)) * (1.0 - phase);
          rippleN = normalize(N + vec3(f.x, 0.0, f.y) * ring * 0.45 * wetPool);
        }

        vec3 Hfire = normalize(Lfire + V);
        float spec = pow(max(dot(rippleN, Hfire), 0.0), mix(12.0, 72.0, gloss)) * (0.08 + gloss * 0.75);

        vec3 fireCol = vec3(1.0, 0.42, 0.10) * (2.15 * uFlicker + uOxygen * 0.85);
        vec3 col = albedo * (vec3(0.24, 0.28, 0.36) + fireCol * NdotFire * atten) + fireCol * spec * atten;

        // Match scene exponential squared fog seamlessly
        float camDist = length(cameraPosition - vWorldPos);
        float fogFactor = 1.0 - exp(-pow(camDist * uFogDensity, 2.0));
        col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const groundMesh = new THREE.Mesh(groundGeom, groundMat);
  root.add(groundMesh);

  // --- C. FOREST SETTING: Organic Ruffled Pines, Soft Reeds & Drifting Fireflies ---
  const forestGroup = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x110e0c, roughness: 0.96 });
  const boughMat = new THREE.MeshStandardMaterial({ color: 0x0a1310, roughness: 0.94, side: THREE.DoubleSide });

  const treeCount = 36;
  for (let i = 0; i < treeCount; i++) {
    const angle = (i / treeCount) * Math.PI * 2 + Math.sin(i * 4.3) * 0.07;
    const dist = 7.2 + ((i * 37) % 100) * 0.11;
    if (Math.sin(angle) > 0.75 && dist < 10.5) continue;

    const h = 8.0 + ((i * 23) % 10) * 0.82;
    const tree = buildOrganicPineTree(i * 3.1, h, trunkMat, boughMat);
    tree.position.set(Math.cos(angle) * dist, -0.1, Math.sin(angle) * dist);
    forestGroup.add(tree);
  }

  // Distant warm forest fireflies drifting softly among the cedar clearing
  const fireflyCount = 48;
  const ffPositions = new Float32Array(fireflyCount * 3);
  const ffPhases = new Float32Array(fireflyCount);
  for (let i = 0; i < fireflyCount; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 2.8 + Math.random() * 8.5;
    ffPositions[i * 3] = Math.cos(a) * r;
    ffPositions[i * 3 + 1] = 0.45 + Math.random() * 2.6;
    ffPositions[i * 3 + 2] = Math.sin(a) * r;
    ffPhases[i] = Math.random() * Math.PI * 2;
  }
  const ffGeom = new THREE.BufferGeometry();
  ffGeom.setAttribute('position', new THREE.BufferAttribute(ffPositions, 3));
  ffGeom.setAttribute('aPhase', new THREE.BufferAttribute(ffPhases, 1));
  const ffUniforms = { uTime: { value: 0 } };
  const ffMat = new THREE.ShaderMaterial({
    uniforms: ffUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float aPhase;
      varying float vPulse;
      uniform float uTime;
      void main() {
        vec3 p = position;
        p.x += sin(uTime * 0.42 + aPhase * 2.1) * 0.35;
        p.y += sin(uTime * 0.65 + aPhase * 1.7) * 0.22;
        p.z += cos(uTime * 0.38 + aPhase * 2.7) * 0.35;
        vPulse = pow(0.5 + 0.5 * sin(uTime * 1.15 + aPhase * 5.0), 2.6);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp((42.0 / max(1.5, -mv.z)) * (0.6 + 0.6 * vPulse), 2.5, 16.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying float vPulse;
      void main() {
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        float r2 = dot(p, p);
        if (r2 > 1.0) discard;
        float g = exp(-r2 * 4.2);
        gl_FragColor = vec4(vec3(0.92, 0.96, 0.40) * g * vPulse * 0.82, 1.0);
      }
    `,
  });
  forestGroup.add(new THREE.Points(ffGeom, ffMat));
  root.add(forestGroup);

  // --- D. MOONLIT BEACH SETTING: Ocean Swell, Moonpath, Rolling Surf & Driftwood ---
  const beachGroup = new THREE.Group();
  beachGroup.visible = false;

  const oceanUniforms = {
    uTime: { value: 0 },
    uFlicker: { value: 1.0 },
    uMoonDir: { value: new THREE.Vector3(-0.36, 0.34, -0.87).normalize() },
  };
  const oceanGeom = new THREE.PlaneGeometry(120, 66, 64, 48);
  oceanGeom.rotateX(-Math.PI / 2);
  const oceanMat = new THREE.ShaderMaterial({
    uniforms: oceanUniforms,
    transparent: true,
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec2 vUv;
      uniform float uTime;
      void main() {
        vUv = uv;
        vec3 p = position;
        float swell = sin(p.z * 0.45 + uTime * 0.85) * 0.08 + cos(p.x * 0.28 - uTime * 0.55) * 0.04;
        p.y += swell * smoothstep(0.0, 0.25, 1.0 - uv.y);
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vWorldPos;
      varying vec2 vUv;
      uniform float uTime;
      uniform float uFlicker;
      uniform vec3 uMoonDir;

      void main() {
        vec2 p = vWorldPos.xz;
        float w1 = sin(p.x * 1.4 + p.y * 2.1 + uTime * 1.4);
        float w2 = cos(p.x * 2.9 - p.y * 3.4 - uTime * 1.95);
        float w3 = sin(p.x * 6.2 + p.y * 5.8 + uTime * 2.7) * 0.4;
        vec3 N = normalize(vec3((w1 + w2 * 0.6 + w3) * 0.075, 1.0, (w1 * 0.7 - w2 + w3) * 0.085));
        vec3 V = normalize(cameraPosition - vWorldPos);

        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 4.0);
        vec3 waterCol = mix(vec3(0.015, 0.036, 0.068), vec3(0.07, 0.145, 0.24), fresnel);

        vec3 Hmoon = normalize(uMoonDir + V);
        float moonSpec = pow(max(dot(N, Hmoon), 0.0), 85.0);
        float moonBroad = pow(max(dot(N, Hmoon), 0.0), 14.0) * 0.18;
        waterCol += vec3(0.75, 0.88, 1.06) * (moonSpec * 1.4 + moonBroad);

        vec3 toFire = normalize(vec3(0.0, 0.8, 0.0) - vWorldPos);
        vec3 Hfire = normalize(toFire + V);
        float fireDist = length(vWorldPos.xz);
        float fireSpec = pow(max(dot(N, Hfire), 0.0), 34.0) * exp(-fireDist * 0.14) * uFlicker;
        waterCol += vec3(1.0, 0.46, 0.12) * fireSpec * 1.2;

        float wavePhase = sin(uTime * 0.78 + sin(p.x * 0.16) * 1.2);
        float shoreLine = -6.2 + wavePhase * 1.3 + sin(p.x * 0.45 + uTime * 0.35) * 0.32;
        float distFromEdge = vWorldPos.z - shoreLine;
        float foam = exp(-pow(distFromEdge * 2.2, 2.0)) * (0.45 + 0.55 * (sin(p.x * 3.8 + uTime * 1.2) * 0.5 + 0.5));
        float secondaryFoam = exp(-pow((distFromEdge + 2.4) * 1.6, 2.0)) * 0.28;
        vec3 foamCol = mix(vec3(0.45, 0.55, 0.72), vec3(0.95, 0.56, 0.28), exp(-fireDist * 0.16) * 0.65);
        waterCol += foamCol * (foam + secondaryFoam) * 0.74;

        float alpha = smoothstep(1.1, -0.4, distFromEdge);
        float fogFade = exp(-max(0.0, -vWorldPos.z - 9.0) * 0.032);
        waterCol = mix(vec3(0.05, 0.085, 0.15), waterCol, fogFade);
        gl_FragColor = vec4(waterCol, alpha);
      }
    `,
  });
  const oceanMesh = new THREE.Mesh(oceanGeom, oceanMat);
  oceanMesh.position.set(0, -0.14, -36.0);
  beachGroup.add(oceanMesh);

  // Sun-bleached driftwood resting softly on the sand
  const driftMat = new THREE.MeshStandardMaterial({ color: 0x5c554c, roughness: 0.92 });
  const drift1 = new THREE.Mesh(buildSplitLogGeometry({ length: 1.85, radius: 0.088, split: false, seed: 14.2 }), driftMat);
  drift1.position.set(-2.3, 0.06, -1.7);
  drift1.rotation.set(1.48, 0.1, 0.82);
  beachGroup.add(drift1);

  const drift2 = new THREE.Mesh(buildSplitLogGeometry({ length: 1.45, radius: 0.072, split: true, seed: 19.8 }), driftMat);
  drift2.position.set(2.4, 0.05, -1.95);
  drift2.rotation.set(1.52, -0.1, -0.58);
  beachGroup.add(drift2);

  root.add(beachGroup);

  // --- E. ALPINE RIDGE SETTING: Jagged Distant Mountain Range, Smooth Outcrops & Snow ---
  const alpineGroup = new THREE.Group();
  alpineGroup.visible = false;

  // Sculpted continuous jagged alpine horizon ridge silhouette
  const ridgeSegs = 96;
  const ridgeGeom = new THREE.CylinderGeometry(34, 38, 12, ridgeSegs, 6, true, Math.PI * 0.52, Math.PI * 0.96);
  const rPos = ridgeGeom.attributes.position;
  for (let i = 0; i < rPos.count; i++) {
    const x = rPos.getX(i);
    const y = rPos.getY(i);
    const z = rPos.getZ(i);
    const topMask = smoothstepJs(-4.5, 6.0, y);
    const az = Math.atan2(x, -z);
    const peak =
      Math.abs(Math.sin(az * 3.1 + 0.6)) * 5.8 +
      Math.abs(Math.cos(az * 7.4 - 0.9)) * 2.4 +
      Math.sin(az * 15.2) * 0.85;
    rPos.setY(i, y + topMask * peak - 2.6);
  }
  ridgeGeom.computeVertexNormals();
  const ridgeMat = new THREE.MeshStandardMaterial({
    color: 0x0c1522,
    roughness: 0.94,
    side: THREE.BackSide,
  });
  alpineGroup.add(new THREE.Mesh(ridgeGeom, ridgeMat));

  // Smooth frosted granite outcrops outside the fire ring
  const outcropMat = new THREE.MeshStandardMaterial({ color: 0x35404e, roughness: 0.84 });
  for (let i = 0; i < 6; i++) {
    const a = -Math.PI * 0.86 + (i / 5) * Math.PI * 0.76;
    const d = 3.4 + (i % 2) * 1.5;
    const rMesh = new THREE.Mesh(buildSmoothBoulderGeometry(30 + i * 3.1, 0.62, 0.36, 0.52), outcropMat);
    rMesh.position.set(Math.cos(a) * d, 0.12, Math.sin(a) * d);
    alpineGroup.add(rMesh);
  }

  // 420 gentle alpine snowflakes that catch amber firelight and vaporize near the flame column
  const snowCount = 420;
  const snowPos = new Float32Array(snowCount * 3);
  const snowSeed = new Float32Array(snowCount);
  for (let i = 0; i < snowCount; i++) {
    snowPos[i * 3] = (Math.random() - 0.5) * 14;
    snowPos[i * 3 + 1] = Math.random() * 6.5;
    snowPos[i * 3 + 2] = (Math.random() - 0.5) * 14 - 1.5;
    snowSeed[i] = Math.random() * 100;
  }
  const snowGeom = new THREE.BufferGeometry();
  snowGeom.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
  snowGeom.setAttribute('aSeed', new THREE.BufferAttribute(snowSeed, 1));
  const snowUniforms = { uTime: { value: 0 }, uDraft: { value: new THREE.Vector2(0, 0) } };
  const snowMat = new THREE.ShaderMaterial({
    uniforms: snowUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float aSeed;
      varying float vFireWarmth;
      varying float vMelt;
      uniform float uTime;
      uniform vec2 uDraft;
      void main() {
        vec3 p = position;
        float fall = mod(p.y - uTime * (0.42 + fract(aSeed) * 0.25), 6.5);
        p.y = fall;
        p.x += sin(uTime * 0.65 + aSeed) * 0.45 + uDraft.x * 0.8;
        p.z += cos(uTime * 0.55 + aSeed * 1.3) * 0.45 + uDraft.y * 0.8;

        float fireDist = length(p - vec3(0.0, 0.9, 0.0));
        vFireWarmth = exp(-fireDist * 0.48);
        vMelt = smoothstep(0.68, 1.35, fireDist);

        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp((32.0 / max(1.2, -mv.z)) * (0.65 + 0.55 * fract(aSeed * 3.7)), 2.2, 12.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying float vFireWarmth;
      varying float vMelt;
      void main() {
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        float r2 = dot(p, p);
        if (r2 > 1.0) discard;
        float a = exp(-r2 * 3.5) * vMelt;
        vec3 col = mix(vec3(0.68, 0.82, 0.98), vec3(1.35, 0.76, 0.36), vFireWarmth);
        gl_FragColor = vec4(col * a * 0.78, 1.0);
      }
    `,
  });
  alpineGroup.add(new THREE.Points(snowGeom, snowMat));
  root.add(alpineGroup);

  // --- F. RAIN SHELTER SETTING: Misty Pines, Overhang Silhouette & Fire-Lit Rain Streaks ---
  const rainGroup = new THREE.Group();
  rainGroup.visible = false;

  // Misty twilight pines in the wet distance so the horizon has rich cozy depth
  const rainPineMat = new THREE.MeshStandardMaterial({ color: 0x0b1015, roughness: 0.9, side: THREE.DoubleSide });
  for (let i = 0; i < 18; i++) {
    const a = -Math.PI * 0.95 + (i / 17) * Math.PI * 0.9;
    const d = 8.5 + (i % 3) * 2.6;
    const tree = buildOrganicPineTree(50 + i * 2.7, 8.5 + (i % 4) * 0.9, trunkMat, rainPineMat);
    tree.position.set(Math.cos(a) * d, -0.1, Math.sin(a) * d);
    rainGroup.add(tree);
  }

  // 520 shimmering fire-backlit rain streaks outside the dry hearth radius
  const rainCount = 520;
  const rainPos = new Float32Array(rainCount * 6);
  const rainSeed = new Float32Array(rainCount * 2);
  const rainTip = new Float32Array(rainCount * 2);
  for (let i = 0; i < rainCount; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 1.95 + Math.random() * 8.2;
    const x = Math.cos(a) * r;
    const y = Math.random() * 6.0;
    const z = Math.sin(a) * r - 1.1;
    const s = Math.random() * 100;
    rainPos[i * 6] = x;
    rainPos[i * 6 + 1] = y;
    rainPos[i * 6 + 2] = z;
    rainPos[i * 6 + 3] = x;
    rainPos[i * 6 + 4] = y;
    rainPos[i * 6 + 5] = z;
    rainSeed[i * 2] = s;
    rainSeed[i * 2 + 1] = s;
    rainTip[i * 2] = 1.0;
    rainTip[i * 2 + 1] = 0.0;
  }
  const rainGeom = new THREE.BufferGeometry();
  rainGeom.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  rainGeom.setAttribute('aSeed', new THREE.BufferAttribute(rainSeed, 1));
  rainGeom.setAttribute('aTip', new THREE.BufferAttribute(rainTip, 1));
  const rainUniforms = { uTime: { value: 0 }, uFlicker: { value: 1.0 } };
  const rainMat = new THREE.ShaderMaterial({
    uniforms: rainUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float aSeed;
      attribute float aTip;
      varying float vGlow;
      uniform float uTime;
      void main() {
        vec3 p = position;
        float speed = 5.4 + fract(aSeed) * 2.2;
        float baseY = mod(p.y - uTime * speed - aSeed, 6.2);
        p.y = baseY + aTip * 0.34;
        p.x += (1.0 - aTip) * 0.03;
        float fireDist = length(p - vec3(0.0, 0.8, 0.0));
        vGlow = exp(-fireDist * 0.30);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying float vGlow;
      uniform float uFlicker;
      void main() {
        vec3 col = mix(vec3(0.42, 0.54, 0.72), vec3(1.45, 0.76, 0.32), vGlow * 0.88);
        gl_FragColor = vec4(col * (0.22 + vGlow * 0.62 * uFlicker), 1.0);
      }
    `,
  });
  rainGroup.add(new THREE.LineSegments(rainGeom, rainMat));
  root.add(rainGroup);

  function applySetting(settingDef) {
    skyUniforms.uZenith.value.setHex(settingDef.skyZenith);
    skyUniforms.uHorizon.value.setHex(settingDef.skyHorizon);
    skyUniforms.uMoonColor.value.setHex(settingDef.moonColor);
    skyUniforms.uAuroraStrength.value = settingDef.id === 'alpine' ? 1.0 : 0.0;
    skyUniforms.uStarVisibility.value = settingDef.id === 'rain' ? 0.16 : 1.0;

    groundUniforms.uGroundColor.value.setHex(settingDef.groundColor);
    groundUniforms.uFogColor.value.setHex(settingDef.fogColor);
    groundUniforms.uFogDensity.value = settingDef.fogDensity;
    groundUniforms.uRainMode.value = settingDef.id === 'rain' ? 1.0 : 0.0;
    groundUniforms.uBeachMode.value = settingDef.id === 'beach' ? 1.0 : 0.0;

    forestGroup.visible = settingDef.id === 'forest';
    beachGroup.visible = settingDef.id === 'beach';
    alpineGroup.visible = settingDef.id === 'alpine';
    rainGroup.visible = settingDef.id === 'rain';
  }

  function update(state) {
    skyUniforms.uTime.value = state.time;
    groundUniforms.uTime.value = state.time;
    groundUniforms.uFirePos.value.set(state.lightOffsetX, state.lightOffsetY, state.lightOffsetZ);
    groundUniforms.uFlicker.value = state.flicker;
    groundUniforms.uOxygen.value = state.oxygen;

    ffUniforms.uTime.value = state.time;
    oceanUniforms.uTime.value = state.time;
    oceanUniforms.uFlicker.value = state.flicker;
    snowUniforms.uTime.value = state.time;
    snowUniforms.uDraft.value.set(state.draftX, state.draftZ);
    rainUniforms.uTime.value = state.time;
    rainUniforms.uFlicker.value = state.flicker;
  }

  return { root, applySetting, update };
}
