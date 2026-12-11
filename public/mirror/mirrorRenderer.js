/**
 * 60fps WebGL2 Multi-Pass Optical Condensation & Refractive Gravity Droplet Renderer.
 *
 * Pipeline:
 *   Pass 1 (Ping-Pong 512x288): Condensation field simulation (R=fog, G=dampStreak, B=heat, A=doodle)
 *     - Organic FBM thermal breath plume injection from 3D mouth projection
 *     - Up to 12 swept-capsule wipe/doodle/droplet-trail brushes per frame with streaky physics
 *     - Natural edge-inward evaporation & dampness drying
 *   Pass 2 (Half-res -> Quarter-res): Multi-tap creamy Kawase optical scatter blur of live video / studio mirror
 *   Pass 3 (Full-res): Physical mirror composite:
 *     - Sharp live webcam <-> silky multi-tap steam scatter blended by fogDensity
 *     - High-frequency micro-droplet normal refraction & cool humid scattering
 *     - Spatial gradient meniscus specular catchlights along every hand-wiped rim
 *     - Up to 48 live 3D hemispherical refractive gravity water beads with caustic glow & specular highlight
 */

const MAX_BRUSHES = 12;
const MAX_DROPLETS_GPU = 48;

const FULLSCREEN_VERT = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[3](
  vec2(-1.0, -1.0),
  vec2( 3.0, -1.0),
  vec2(-1.0,  3.0)
);
out vec2 vUv;
void main() {
  vec2 p = POS[gl_VertexID];
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}
`;

// Pass 1: Condensation field simulation (ping-pong)
const SIM_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uPrevField;
uniform float uDt;
uniform float uTime;
uniform float uAspect;
uniform float uEvapRate;
uniform float uClearAll;
uniform float uSeedFog;

// Breath plume: xy = origin, z = radius, w = intensity
uniform vec4 uBreath;
uniform float uBreathWarmth;

// Swept wipe capsules:
// uBrushA[i] = (x0, y0, x1, y1) in top-left UV (y=0 top, y=1 bottom) -> converted to GL UV
// uBrushB[i] = (radius, strength, streak, isDoodle)
uniform int uBrushCount;
uniform vec4 uBrushA[${MAX_BRUSHES}];
uniform vec4 uBrushB[${MAX_BRUSHES}];

float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i + vec2(0.0, 0.0)), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = rot * p * 2.04 + vec2(17.1, 31.7);
    a *= 0.5;
  }
  return v;
}

float sdSegmentAspect(vec2 p, vec2 a, vec2 b, float aspect, out float along, out vec2 dir) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  vec2 paA = vec2(pa.x * aspect, pa.y);
  vec2 baA = vec2(ba.x * aspect, ba.y);
  float denom = dot(baA, baA);
  along = denom > 1e-6 ? clamp(dot(paA, baA) / denom, 0.0, 1.0) : 0.0;
  dir = denom > 1e-6 ? normalize(baA) : vec2(1.0, 0.0);
  return length(paA - baA * along);
}

void main() {
  if (uClearAll > 0.5) {
    fragColor = vec4(0.0, 0.0, 0.0, 0.0);
    return;
  }

  vec2 uv = vUv;
  // Screen-space top-down coordinate (matches MediaPipe & pointer coordinates: y=0 top, y=1 bottom)
  vec2 screenUv = vec2(uv.x, 1.0 - uv.y);

  // Subtle thermal upward & outward billow while fresh breath is warm
  vec4 prev = texture(uPrevField, uv);
  if (prev.b > 0.08) {
    vec2 advect = vec2(
      (noise(uv * 9.0 + vec2(uTime * 0.45, 0.0)) - 0.5) * 0.0022,
      0.0014 * prev.b
    ) * (uDt * 60.0);
    vec4 advected = texture(uPrevField, clamp(uv - advect, 0.002, 0.998));
    prev.r = mix(prev.r, advected.r, 0.28 * prev.b);
    prev.b = mix(prev.b, advected.b, 0.25);
  }

  float fog = prev.r;
  float streak = prev.g;
  float heat = prev.b;
  float doodle = prev.a;

  // Initial cozy steamed-mirror state when requested
  if (uSeedFog > 0.5) {
    float n = fbm(vec2(screenUv.x * uAspect, screenUv.y) * 3.4 + vec2(2.3, 1.1));
    float vignette = smoothstep(0.92, 0.22, length((screenUv - vec2(0.5, 0.52)) * vec2(1.05, 1.15)));
    fog = clamp(0.46 + 0.42 * vignette + (n - 0.5) * 0.24, 0.22, 0.94);
    streak = 0.06;
    heat = 0.25;
    doodle = 0.0;
    fragColor = vec4(fog, streak, heat, doodle);
    return;
  }

  // 1. Directional Breath Plume Injection
  if (uBreath.w > 0.01) {
    vec2 delta = (screenUv - uBreath.xy) * vec2(uAspect, 1.0);
    float dist = length(delta);
    float plumeNoise = fbm(delta * 4.5 + vec2(uTime * 0.6, -uTime * 0.85));
    float organicRadius = uBreath.z * (0.78 + 0.48 * plumeNoise);
    float core = smoothstep(organicRadius * 1.45, 0.0, dist);
    // Warm breath billows slightly faster near center, with misty outer halo.
    // Thermal ghost-memory: paths previously traced by warm skin oils resist fresh micro-droplets,
    // causing earlier doodles & handprints to softly reappear as ghost outlines when re-fogged!
    float deposit = (core * core * 0.85 + smoothstep(organicRadius * 2.1, 0.0, dist) * 0.28)
      * uBreath.w * uDt * 1.65;
    float thermalResist = smoothstep(0.05, 0.86, doodle) * 0.48;
    fog = clamp(fog + deposit * (1.0 - fog * 0.25) * (1.0 - thermalResist), 0.0, 1.0);
    heat = clamp(heat + core * uBreathWarmth * uBreath.w * uDt * 2.4, 0.0, 1.0);
    // Fresh steam gently softens old damp streaks
    streak = max(0.0, streak - deposit * 0.45);
  }

  // 2. Swept Hand Palm / Finger Doodle / Sliding Droplet Wipe Brushes
  for (int i = 0; i < ${MAX_BRUSHES}; i++) {
    if (i >= uBrushCount) break;
    vec4 bA = uBrushA[i];
    vec4 bB = uBrushB[i];
    float along;
    vec2 moveDir;
    float d = sdSegmentAspect(screenUv, bA.xy, bA.zw, uAspect, along, moveDir);
    float r = max(0.003, bB.x);

    if (d < r * 1.45) {
      // Cross-direction coordinate for realistic finger/palm squeegee streaks
      vec2 rel = (screenUv - mix(bA.xy, bA.zw, along)) * vec2(uAspect, 1.0);
      vec2 perp = vec2(-moveDir.y, moveDir.x);
      float across = dot(rel, perp) / r;
      float streakRibs = 0.5 + 0.5 * sin(across * 19.0 + noise(screenUv * 26.0) * 4.0);

      float edgeSoft = bB.w > 0.5 ? 0.35 : 0.48;
      float mask = 1.0 - smoothstep(r * (1.0 - edgeSoft), r * 1.06, d);

      // Fast palm wipes leave faint ribbed damp streaks; slow wipes or index doodles clear crisp
      float streakMod = mix(1.0, 0.72 + 0.28 * streakRibs, bB.z);
      float clearAmt = mask * bB.y * streakMod;

      float prevFog = fog;
      fog = max(0.0, fog * (1.0 - clearAmt * 0.94) - clearAmt * 0.14);

      // Push a tiny ridge of condensed moisture right at the outer rim of a palm wipe!
      float rim = smoothstep(r * 0.85, r * 1.08, d) * (1.0 - smoothstep(r * 1.08, r * 1.38, d));
      if (bB.w < 0.5 && prevFog > 0.08) {
        fog = min(1.0, fog + rim * 0.065 * prevFog);
      }

      // Damp streak sheen left behind where fog was just wiped away
      float wipedAway = max(0.0, prevFog - fog);
      streak = clamp(streak + wipedAway * (0.45 + 0.55 * bB.z) * (0.6 + 0.4 * streakRibs), 0.0, 1.0);

      if (bB.w > 0.5 && mask > 0.35) {
        // Finger doodle leaves crisp thermal & skin-oil ghost memory
        doodle = max(doodle, mask * 0.96);
      } else if (mask > 0.45) {
        // Palm swipe softens previous sharp doodles while imprinting a softer warm handprint ghost
        doodle = max(doodle * 0.62, mask * 0.44);
      }
    }
  }

  // 3. Natural thermal cooling & slow edge-inward evaporation
  heat = max(0.0, heat - uDt * 0.22);
  // Thin mist evaporates noticeably faster than thick saturated condensation
  float thinBoost = mix(1.8, 0.45, smoothstep(0.08, 0.72, fog));
  float evap = uEvapRate * thinBoost * (1.0 - heat * 0.65) * uDt;
  fog = max(0.0, fog - evap);
  streak = max(0.0, streak - uDt * 0.085);
  // Slow thermal ghost cooling (~3 minutes of lingering phantom drawing memory)
  doodle = max(0.0, doodle - uDt * 0.0055);

  fragColor = vec4(fog, streak, heat, doodle);
}
`;

// Pass 2: Source / Studio Mirror Backdrop + Aspect Cover + Optional Mirror Flip
const SOURCE_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uVideoTex;
uniform float uHasVideo;
uniform float uMirrorVideo;
uniform vec2 uViewportSize;
uniform vec2 uVideoSize;
uniform float uTime;

// Atmospheric studio bathroom mirror fallback before camera is turned on
vec3 renderStudioMirror(vec2 uv) {
  vec2 aspectUv = (uv - 0.5) * vec2(uViewportSize.x / max(1.0, uViewportSize.y), 1.0);

  // Deep slate-teal tiled architectural studio backdrop with soft warm vanity sconces
  vec3 base = mix(vec3(0.07, 0.10, 0.14), vec3(0.14, 0.19, 0.25), smoothstep(-0.55, 0.65, aspectUv.y));

  // Subtle architectural tile grid in soft depth-of-field
  vec2 tileUv = aspectUv * 6.5;
  vec2 tileEdge = smoothstep(0.04, 0.0, abs(fract(tileUv) - 0.5) - 0.46);
  float grout = max(tileEdge.x, tileEdge.y);
  base -= grout * 0.025;

  // Warm tungsten vanity glow orbs (left & right mirror sconces)
  float leftLamp = exp(-dot(aspectUv - vec2(-0.52, 0.16), aspectUv - vec2(-0.52, 0.16)) * 5.2);
  float rightLamp = exp(-dot(aspectUv - vec2(0.52, 0.16), aspectUv - vec2(0.52, 0.16)) * 5.2);
  float overhead = exp(-dot(aspectUv - vec2(0.0, 0.58), aspectUv - vec2(0.0, 0.58)) * 3.0);

  vec3 warmGlow = vec3(1.0, 0.78, 0.56) * (leftLamp + rightLamp) * 0.55;
  vec3 coolRim = vec3(0.38, 0.76, 0.98) * overhead * 0.32;

  // Subtle floating studio dust/bokeh reflections
  float b1 = smoothstep(0.18, 0.0, length(aspectUv - vec2(-0.24 + sin(uTime * 0.25) * 0.02, -0.05)));
  float b2 = smoothstep(0.24, 0.0, length(aspectUv - vec2(0.28 + cos(uTime * 0.2) * 0.02, -0.14)));
  vec3 bokeh = vec3(0.32, 0.68, 0.92) * b1 * 0.16 + vec3(0.95, 0.68, 0.46) * b2 * 0.18;

  // Subtle mirror silhouette frame hint
  float centerSheen = exp(-dot(aspectUv * vec2(0.8, 1.2), aspectUv * vec2(0.8, 1.2)) * 2.2);
  vec3 col = base + warmGlow + coolRim + bokeh + vec3(0.06, 0.09, 0.13) * centerSheen;

  // Gentle diagonal mirror glass sheen
  float diag = smoothstep(0.18, 0.0, abs(aspectUv.x * 0.7 - aspectUv.y - 0.12));
  col += vec3(0.12, 0.17, 0.22) * diag * 0.28;

  return col;
}

void main() {
  if (uHasVideo < 0.5) {
    fragColor = vec4(renderStudioMirror(vUv), 1.0);
    return;
  }

  // Cover-fit webcam into viewport without stretching
  float vpAspect = uViewportSize.x / max(1.0, uViewportSize.y);
  float vidAspect = uVideoSize.x / max(1.0, uVideoSize.y);

  vec2 uv = vec2(vUv.x, 1.0 - vUv.y);
  if (uMirrorVideo > 0.5) {
    uv.x = 1.0 - uv.x;
  }

  if (vidAspect > vpAspect) {
    float scale = vpAspect / vidAspect;
    uv.x = (uv.x - 0.5) * scale + 0.5;
  } else {
    float scale = vidAspect / vpAspect;
    uv.y = (uv.y - 0.5) * scale + 0.5;
  }

  vec3 col = texture(uVideoTex, clamp(uv, 0.001, 0.999)).rgb;
  fragColor = vec4(col, 1.0);
}
`;

// Pass 3: Kawase-style 9-tap optical scatter blur (run 2-3 ping-pong passes)
const BLUR_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTex;
uniform vec2 uTexelSize;
uniform float uRadius;

void main() {
  vec2 o = uTexelSize * uRadius;
  vec3 sum = texture(uTex, vUv).rgb * 0.20;
  sum += texture(uTex, vUv + vec2( o.x,  o.y)).rgb * 0.12;
  sum += texture(uTex, vUv + vec2(-o.x,  o.y)).rgb * 0.12;
  sum += texture(uTex, vUv + vec2( o.x, -o.y)).rgb * 0.12;
  sum += texture(uTex, vUv + vec2(-o.x, -o.y)).rgb * 0.12;
  sum += texture(uTex, vUv + vec2( o.x * 1.8, 0.0)).rgb * 0.08;
  sum += texture(uTex, vUv + vec2(-o.x * 1.8, 0.0)).rgb * 0.08;
  sum += texture(uTex, vUv + vec2(0.0,  o.y * 1.8)).rgb * 0.08;
  sum += texture(uTex, vUv + vec2(0.0, -o.y * 1.8)).rgb * 0.08;
  fragColor = vec4(sum, 1.0);
}
`;

// Pass 4: Final Physical Bathroom Mirror Composite + Meniscus Catchlights + Refractive Water Beads
const COMPOSITE_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uSharpTex;
uniform sampler2D uBlurMidTex;
uniform sampler2D uBlurWideTex;
uniform sampler2D uFieldTex;
uniform sampler2D uRevealTex;
uniform float uHasReveal;
uniform vec2 uResolution;
uniform float uTime;

// Active gravity droplets: (x, y, radius, slidingFlag) in screenUv (y=0 top)
uniform int uDropletCount;
uniform vec4 uDroplets[${MAX_DROPLETS_GPU}];

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.5);
  return fract(p.x * p.y);
}

vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

// Fast micro-droplet bead normal field (simulates millions of tiny condensation droplets on glass)
vec2 microBeadNormal(vec2 p) {
  vec2 n = floor(p);
  vec2 f = fract(p);
  float minD = 8.0;
  vec2 bestDelta = vec2(0.0);
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = hash22(n + g) * 0.72 + 0.14;
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < minD) {
        minD = d;
        bestDelta = r;
      }
    }
  }
  return bestDelta;
}

void main() {
  vec2 uv = vUv;
  float aspect = uResolution.x / max(1.0, uResolution.y);
  vec2 screenUv = vec2(uv.x, 1.0 - uv.y);

  vec4 field = texture(uFieldTex, uv);
  float fog = field.r;
  float streak = field.g;
  float heat = field.b;
  float ghostMem = field.a;

  // Spatial gradient of fog field -> raised wet meniscus catchlight along wiped edges!
  vec2 e = vec2(1.0 / 512.0, 1.0 / 288.0) * 1.75;
  float fogR = texture(uFieldTex, uv + vec2(e.x, 0.0)).r;
  float fogL = texture(uFieldTex, uv - vec2(e.x, 0.0)).r;
  float fogU = texture(uFieldTex, uv + vec2(0.0, e.y)).r;
  float fogD = texture(uFieldTex, uv - vec2(0.0, e.y)).r;
  vec2 fogGrad = vec2(fogR - fogL, fogU - fogD);

  // Microscopic condensation bead scattering refraction
  vec2 beadN = microBeadNormal(vec2(uv.x * aspect, uv.y) * 145.0);
  vec2 refractUv = clamp(uv + beadN * (0.0045 * fog + 0.0012 * streak), 0.001, 0.999);

  vec3 sharp = texture(uSharpTex, refractUv).rgb;
  vec3 blurMid = texture(uBlurMidTex, refractUv).rgb;
  vec3 blurWide = texture(uBlurWideTex, uv + beadN * 0.006 * fog).rgb;

  // Optional behind-the-glass reveal card (visible cleanly where fog is wiped away!)
  if (uHasReveal > 0.5) {
    vec4 reveal = texture(uRevealTex, vec2(uv.x, 1.0 - uv.y));
    sharp = mix(sharp, sharp + reveal.rgb * 1.15, reveal.a * 0.92);
    blurMid = mix(blurMid, blurMid + reveal.rgb * 0.45, reveal.a * 0.55);
  }

  // Physically inspired 3-stage optical blend:
  // 0.00 -> 0.35: sharp glass -> soft silky mist
  // 0.35 -> 1.00: soft mist -> deep opaque milky bathroom condensation
  float midMix = smoothstep(0.02, 0.42, fog);
  float wideMix = smoothstep(0.26, 0.92, fog);
  vec3 col = mix(sharp, blurMid, midMix);
  col = mix(col, blurWide, wideMix);

  // Damp wipe streaks introduce subtle micro-haze & glossy sheen
  if (streak > 0.02) {
    col = mix(col, blurMid, streak * 0.24 * (1.0 - fog * 0.6));
    float streakSpec = pow(max(0.0, dot(normalize(vec3(beadN * 2.5, 1.0)), normalize(vec3(-0.4, 0.6, 0.7)))), 14.0);
    col += vec3(0.75, 0.86, 0.96) * streakSpec * streak * 0.14;
  }

  // Real steam scatters cool-white ambient light & desaturates deep colors
  float luma = dot(col, vec3(0.299, 0.587, 0.114));
  vec3 mistTint = mix(vec3(0.78, 0.85, 0.92), vec3(0.88, 0.92, 0.96), clamp(luma * 1.2, 0.0, 1.0));
  vec3 scattered = mix(col, vec3(luma), 0.34 * fog);
  col = mix(scattered, mistTint * (0.58 + 0.48 * luma), smoothstep(0.06, 0.98, fog) * 0.56);

  // Warm fresh breath plume micro-luminance
  col += vec3(0.11, 0.14, 0.17) * heat * fog * 0.45;

  // Subtle translucent glass-clarity ghosting where old skin-oil memory meets fresh steam
  if (ghostMem > 0.06 && fog > 0.12) {
    float ghostReveal = smoothstep(0.06, 0.78, ghostMem) * smoothstep(0.12, 0.55, fog) * (0.35 + 0.65 * heat);
    col = mix(col, sharp, ghostReveal * 0.22);
    col += vec3(0.14, 0.20, 0.26) * ghostReveal * 0.14;
  }

  // Fine frosty crystalline micro-glitter texture inside dense condensation
  float frostSparkle = pow(max(0.0, 1.0 - length(beadN) * 2.1), 3.0);
  col += vec3(0.08, 0.10, 0.12) * frostSparkle * fog * (0.45 + 0.55 * luma);

  // 3D Meniscus rim catchlight where hand/finger wiped clean glass next to thick fog
  vec2 lightDir = normalize(vec2(-0.55, 0.83));
  float meniscus = dot(fogGrad, lightDir);
  float rimMag = length(fogGrad);
  col += vec3(0.72, 0.88, 1.0) * max(0.0, meniscus) * 0.52;
  col -= vec3(0.08, 0.10, 0.12) * max(0.0, -meniscus) * 0.32;
  col += vec3(0.45, 0.62, 0.78) * smoothstep(0.08, 0.35, rimMag) * 0.08;

  // 4. Live 3D Hemispherical Refractive Gravity Water Droplets
  for (int i = 0; i < ${MAX_DROPLETS_GPU}; i++) {
    if (i >= uDropletCount) break;
    vec4 d = uDroplets[i];
    vec2 diff = (screenUv - d.xy) * vec2(aspect, 1.0);
    // Elongate slightly vertically when sliding down glass
    float stretchY = d.w > 0.5 ? 1.28 : 1.06;
    vec2 ell = vec2(diff.x, diff.y / stretchY);
    float r = d.z;
    float dist = length(ell);

    if (dist < r * 1.45) {
      // Soft contact shadow directly beneath droplet
      vec2 shDiff = (screenUv - (d.xy + vec2(0.0018, 0.0032))) * vec2(aspect, 1.0);
      float shMask = 1.0 - smoothstep(r * 0.75, r * 1.32, length(vec2(shDiff.x, shDiff.y / stretchY)));
      col *= (1.0 - shMask * 0.22);

      if (dist < r) {
        float normDist = dist / r;
        float domeZ = sqrt(max(0.001, 1.0 - normDist * normDist));
        vec3 N = normalize(vec3(ell.x / r, -ell.y / r, domeZ));

        // Snell inverted micro-lens refraction sampling the crisp live webcam behind the droplet!
        vec2 refractOffset = -N.xy * r * 1.45;
        vec2 dropSampleUv = clamp(uv + vec2(refractOffset.x / aspect, refractOffset.y), 0.001, 0.999);
        vec3 refracted = texture(uSharpTex, dropSampleUv).rgb;

        // Crisp upper-left vanity specular + lower-right internal caustic focus
        vec3 L = normalize(vec3(-0.48, 0.62, 0.62));
        vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
        float spec = pow(max(0.0, dot(N, H)), 42.0);
        float fresnel = pow(1.0 - domeZ, 3.0);
        float caustic = pow(max(0.0, dot(N, normalize(vec3(0.42, -0.68, 0.45)))), 5.0);

        vec3 dropCol = refracted * 1.04
          + vec3(0.95, 0.98, 1.0) * spec * 0.85
          + vec3(0.55, 0.78, 0.95) * fresnel * 0.28
          + vec3(0.82, 0.92, 1.0) * caustic * 0.26;

        float aa = 1.0 - smoothstep(r * 0.86, r, dist);
        col = mix(col, dropCol, aa);
      }
    }
  }

  // Subtle cool architectural bathroom mirror edge vignette
  vec2 vig = (uv - 0.5) * 2.0;
  float vigMask = 1.0 - dot(vig, vig) * 0.14;
  col *= clamp(vigMask, 0.72, 1.0);

  fragColor = vec4(col, 1.0);
}
`;

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Shader compile error: ${log}`);
  }
  return shader;
}

function createProgram(gl, vertSrc, fragSrc) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vertSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog);
    gl.deleteProgram(prog);
    throw new Error(`Program link error: ${log}`);
  }
  return prog;
}

function createRenderTarget(gl, width, height, useLinear = true) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, useLinear ? gl.LINEAR : gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, useLinear ? gl.LINEAR : gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  return { tex, fbo, width, height };
}

function createDynamicTexture(gl) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA8,
    1,
    1,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    new Uint8Array([0, 0, 0, 0])
  );
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return tex;
}

export function createMirrorRenderer(canvas) {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: true, // enables clean snapshot capture for Gemini Neon Glass & verification
    powerPreference: 'high-performance',
  });

  if (!gl) {
    throw new Error('WebGL2 is required for the Fogged Mirror optical shader.');
  }

  const simProg = createProgram(gl, FULLSCREEN_VERT, SIM_FRAG);
  const srcProg = createProgram(gl, FULLSCREEN_VERT, SOURCE_FRAG);
  const blurProg = createProgram(gl, FULLSCREEN_VERT, BLUR_FRAG);
  const compProg = createProgram(gl, FULLSCREEN_VERT, COMPOSITE_FRAG);

  // Empty VAO for attribute-less gl_VertexID fullscreen triangle
  const vao = gl.createVertexArray();

  // Simulation ping-pong targets (512x288 gives smooth organic condensation & razor-sharp finger doodles)
  const SIM_W = 512;
  const SIM_H = 288;
  let fieldA = createRenderTarget(gl, SIM_W, SIM_H);
  let fieldB = createRenderTarget(gl, SIM_W, SIM_H);

  // Source & progressive blur targets (resized dynamically with viewport)
  let sharpRT = createRenderTarget(gl, 640, 360);
  let blurMidRT = createRenderTarget(gl, 320, 180);
  let blurWideRT = createRenderTarget(gl, 160, 90);
  let blurTempRT = createRenderTarget(gl, 160, 90);

  const videoTex = createDynamicTexture(gl);
  const revealTex = createDynamicTexture(gl);
  let hasReveal = false;

  // Uniform locations
  const simLoc = {
    uPrevField: gl.getUniformLocation(simProg, 'uPrevField'),
    uDt: gl.getUniformLocation(simProg, 'uDt'),
    uTime: gl.getUniformLocation(simProg, 'uTime'),
    uAspect: gl.getUniformLocation(simProg, 'uAspect'),
    uEvapRate: gl.getUniformLocation(simProg, 'uEvapRate'),
    uClearAll: gl.getUniformLocation(simProg, 'uClearAll'),
    uSeedFog: gl.getUniformLocation(simProg, 'uSeedFog'),
    uBreath: gl.getUniformLocation(simProg, 'uBreath'),
    uBreathWarmth: gl.getUniformLocation(simProg, 'uBreathWarmth'),
    uBrushCount: gl.getUniformLocation(simProg, 'uBrushCount'),
    uBrushA: gl.getUniformLocation(simProg, 'uBrushA'),
    uBrushB: gl.getUniformLocation(simProg, 'uBrushB'),
  };

  const srcLoc = {
    uVideoTex: gl.getUniformLocation(srcProg, 'uVideoTex'),
    uHasVideo: gl.getUniformLocation(srcProg, 'uHasVideo'),
    uMirrorVideo: gl.getUniformLocation(srcProg, 'uMirrorVideo'),
    uViewportSize: gl.getUniformLocation(srcProg, 'uViewportSize'),
    uVideoSize: gl.getUniformLocation(srcProg, 'uVideoSize'),
    uTime: gl.getUniformLocation(srcProg, 'uTime'),
  };

  const blurLoc = {
    uTex: gl.getUniformLocation(blurProg, 'uTex'),
    uTexelSize: gl.getUniformLocation(blurProg, 'uTexelSize'),
    uRadius: gl.getUniformLocation(blurProg, 'uRadius'),
  };

  const compLoc = {
    uSharpTex: gl.getUniformLocation(compProg, 'uSharpTex'),
    uBlurMidTex: gl.getUniformLocation(compProg, 'uBlurMidTex'),
    uBlurWideTex: gl.getUniformLocation(compProg, 'uBlurWideTex'),
    uFieldTex: gl.getUniformLocation(compProg, 'uFieldTex'),
    uRevealTex: gl.getUniformLocation(compProg, 'uRevealTex'),
    uHasReveal: gl.getUniformLocation(compProg, 'uHasReveal'),
    uResolution: gl.getUniformLocation(compProg, 'uResolution'),
    uTime: gl.getUniformLocation(compProg, 'uTime'),
    uDropletCount: gl.getUniformLocation(compProg, 'uDropletCount'),
    uDroplets: gl.getUniformLocation(compProg, 'uDroplets'),
  };

  const brushAData = new Float32Array(MAX_BRUSHES * 4);
  const brushBData = new Float32Array(MAX_BRUSHES * 4);
  const dropletData = new Float32Array(MAX_DROPLETS_GPU * 4);

  let vpW = 1280;
  let vpH = 720;
  let pendingClear = false;
  let pendingSeed = true; // Start with an inviting steamed studio mirror

  function destroyRT(rt) {
    if (!rt) return;
    gl.deleteFramebuffer(rt.fbo);
    gl.deleteTexture(rt.tex);
  }

  function resize(cssW, cssH, dpr = Math.min(window.devicePixelRatio || 1, 1.75)) {
    const w = Math.max(2, Math.round(cssW * dpr));
    const h = Math.max(2, Math.round(cssH * dpr));
    if (canvas.width === w && canvas.height === h) return;
    canvas.width = w;
    canvas.height = h;
    vpW = w;
    vpH = h;

    destroyRT(sharpRT);
    destroyRT(blurMidRT);
    destroyRT(blurWideRT);
    destroyRT(blurTempRT);

    sharpRT = createRenderTarget(gl, w, h);
    blurMidRT = createRenderTarget(gl, Math.max(2, w >> 1), Math.max(2, h >> 1));
    blurWideRT = createRenderTarget(gl, Math.max(2, w >> 2), Math.max(2, h >> 2));
    blurTempRT = createRenderTarget(gl, Math.max(2, w >> 2), Math.max(2, h >> 2));
  }

  function setRevealCanvas(sourceCanvas) {
    if (!sourceCanvas) {
      hasReveal = false;
      return;
    }
    gl.bindTexture(gl.TEXTURE_2D, revealTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, sourceCanvas);
    hasReveal = true;
  }

  function clearFog() {
    pendingClear = true;
    pendingSeed = false;
  }

  function seedFog() {
    pendingSeed = true;
    pendingClear = false;
  }

  function render({
    dt = 1 / 60,
    time = 0,
    video = null,
    mirrorVideo = true,
    evapRate = 0.018,
    breath = null,
    brushes = [],
    droplets = [],
  } = {}) {
    const aspect = vpW / Math.max(1, vpH);

    // Upload live webcam frame when ready
    const hasVideo = Boolean(video && video.readyState >= 2 && video.videoWidth > 0);
    if (hasVideo) {
      gl.bindTexture(gl.TEXTURE_2D, videoTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, video);
    }

    gl.bindVertexArray(vao);

    // --- PASS 1: Update Condensation Field (ping-pong) ---
    gl.bindFramebuffer(gl.FRAMEBUFFER, fieldB.fbo);
    gl.viewport(0, 0, fieldB.width, fieldB.height);
    gl.useProgram(simProg);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, fieldA.tex);
    gl.uniform1i(simLoc.uPrevField, 0);
    gl.uniform1f(simLoc.uDt, dt);
    gl.uniform1f(simLoc.uTime, time);
    gl.uniform1f(simLoc.uAspect, aspect);
    gl.uniform1f(simLoc.uEvapRate, evapRate);
    gl.uniform1f(simLoc.uClearAll, pendingClear ? 1.0 : 0.0);
    gl.uniform1f(simLoc.uSeedFog, pendingSeed ? 1.0 : 0.0);
    pendingClear = false;
    pendingSeed = false;

    if (breath && breath.blowing && breath.intensity > 0.01) {
      gl.uniform4f(simLoc.uBreath, breath.originX, breath.originY, breath.radius, breath.intensity);
      gl.uniform1f(simLoc.uBreathWarmth, breath.warmth ?? 0.85);
    } else {
      gl.uniform4f(simLoc.uBreath, 0.5, 0.5, 0.2, 0.0);
      gl.uniform1f(simLoc.uBreathWarmth, 0.0);
    }

    const bCount = Math.min(MAX_BRUSHES, brushes.length);
    gl.uniform1i(simLoc.uBrushCount, bCount);
    for (let i = 0; i < bCount; i++) {
      const b = brushes[i];
      const o = i * 4;
      brushAData[o] = b.x0;
      brushAData[o + 1] = b.y0;
      brushAData[o + 2] = b.x1;
      brushAData[o + 3] = b.y1;
      brushBData[o] = b.radius;
      brushBData[o + 1] = b.strength;
      brushBData[o + 2] = b.streak;
      brushBData[o + 3] = b.isDoodle ? 1.0 : 0.0;
    }
    if (bCount > 0) {
      gl.uniform4fv(simLoc.uBrushA, brushAData);
      gl.uniform4fv(simLoc.uBrushB, brushBData);
    }

    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Swap field ping-pong
    const tmp = fieldA;
    fieldA = fieldB;
    fieldB = tmp;

    // --- PASS 2: Render Cover-Fit Webcam (or Studio Mirror Backdrop) into sharpRT ---
    gl.bindFramebuffer(gl.FRAMEBUFFER, sharpRT.fbo);
    gl.viewport(0, 0, sharpRT.width, sharpRT.height);
    gl.useProgram(srcProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, videoTex);
    gl.uniform1i(srcLoc.uVideoTex, 0);
    gl.uniform1f(srcLoc.uHasVideo, hasVideo ? 1.0 : 0.0);
    gl.uniform1f(srcLoc.uMirrorVideo, mirrorVideo ? 1.0 : 0.0);
    gl.uniform2f(srcLoc.uViewportSize, vpW, vpH);
    gl.uniform2f(srcLoc.uVideoSize, hasVideo ? video.videoWidth : 1280, hasVideo ? video.videoHeight : 720);
    gl.uniform1f(srcLoc.uTime, time);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // --- PASS 3: Progressive Creamy Optical Scatter Blur (sharp -> mid -> wide -> temp -> wide) ---
    gl.useProgram(blurProg);
    gl.uniform1i(blurLoc.uTex, 0);

    // 3a: sharp -> blurMidRT
    gl.bindFramebuffer(gl.FRAMEBUFFER, blurMidRT.fbo);
    gl.viewport(0, 0, blurMidRT.width, blurMidRT.height);
    gl.bindTexture(gl.TEXTURE_2D, sharpRT.tex);
    gl.uniform2f(blurLoc.uTexelSize, 1.0 / sharpRT.width, 1.0 / sharpRT.height);
    gl.uniform1f(blurLoc.uRadius, 2.2);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // 3b: blurMidRT -> blurWideRT
    gl.bindFramebuffer(gl.FRAMEBUFFER, blurWideRT.fbo);
    gl.viewport(0, 0, blurWideRT.width, blurWideRT.height);
    gl.bindTexture(gl.TEXTURE_2D, blurMidRT.tex);
    gl.uniform2f(blurLoc.uTexelSize, 1.0 / blurMidRT.width, 1.0 / blurMidRT.height);
    gl.uniform1f(blurLoc.uRadius, 2.8);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // 3c: blurWideRT -> blurTempRT
    gl.bindFramebuffer(gl.FRAMEBUFFER, blurTempRT.fbo);
    gl.viewport(0, 0, blurTempRT.width, blurTempRT.height);
    gl.bindTexture(gl.TEXTURE_2D, blurWideRT.tex);
    gl.uniform2f(blurLoc.uTexelSize, 1.0 / blurWideRT.width, 1.0 / blurWideRT.height);
    gl.uniform1f(blurLoc.uRadius, 3.6);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // 3d: blurTempRT -> blurWideRT (extra buttery heavy bathroom steam scatter)
    gl.bindFramebuffer(gl.FRAMEBUFFER, blurWideRT.fbo);
    gl.viewport(0, 0, blurWideRT.width, blurWideRT.height);
    gl.bindTexture(gl.TEXTURE_2D, blurTempRT.tex);
    gl.uniform2f(blurLoc.uTexelSize, 1.0 / blurTempRT.width, 1.0 / blurTempRT.height);
    gl.uniform1f(blurLoc.uRadius, 4.4);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // --- PASS 4: Final Physical Bathroom Mirror Composite ---
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, vpW, vpH);
    gl.useProgram(compProg);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sharpRT.tex);
    gl.uniform1i(compLoc.uSharpTex, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, blurMidRT.tex);
    gl.uniform1i(compLoc.uBlurMidTex, 1);

    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, blurWideRT.tex);
    gl.uniform1i(compLoc.uBlurWideTex, 2);

    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, fieldA.tex);
    gl.uniform1i(compLoc.uFieldTex, 3);

    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, revealTex);
    gl.uniform1i(compLoc.uRevealTex, 4);

    gl.uniform1f(compLoc.uHasReveal, hasReveal ? 1.0 : 0.0);
    gl.uniform2f(compLoc.uResolution, vpW, vpH);
    gl.uniform1f(compLoc.uTime, time);

    const dCount = Math.min(MAX_DROPLETS_GPU, droplets.length);
    gl.uniform1i(compLoc.uDropletCount, dCount);
    for (let i = 0; i < dCount; i++) {
      const d = droplets[i];
      const o = i * 4;
      dropletData[o] = d.x;
      dropletData[o + 1] = d.y;
      dropletData[o + 2] = d.radius;
      dropletData[o + 3] = d.sliding ? 1.0 : 0.0;
    }
    if (dCount > 0) {
      gl.uniform4fv(compLoc.uDroplets, dropletData);
    }

    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }

  function dispose() {
    destroyRT(fieldA);
    destroyRT(fieldB);
    destroyRT(sharpRT);
    destroyRT(blurMidRT);
    destroyRT(blurWideRT);
    destroyRT(blurTempRT);
    gl.deleteTexture(videoTex);
    gl.deleteTexture(revealTex);
    gl.deleteProgram(simProg);
    gl.deleteProgram(srcProg);
    gl.deleteProgram(blurProg);
    gl.deleteProgram(compProg);
    gl.deleteVertexArray(vao);
  }

  return {
    resize,
    render,
    clearFog,
    seedFog,
    setRevealCanvas,
    dispose,
  };
}
