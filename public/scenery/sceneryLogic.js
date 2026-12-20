/**
 * Pure Scenery Landscape Physics, Shared Heightfields, Wind-Wave Fronts,
 * 8-Slot Grass/Wheat Parting Wake, River Stone-Skip Ripples & Multi-Sensor Fusion.
 *
 * Zero Three.js or DOM dependencies so every physical invariant is deterministic
 * and unit-testable in Node while matching GPU shader math 1:1.
 */

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export const SETTING_IDS = Object.freeze(['camas', 'sawtooth', 'serenity']);

export const SCENERY_SETTINGS = Object.freeze({
  camas: Object.freeze({
    id: 'camas',
    label: 'Camas Prairie',
    subtitle: 'Camas County, Idaho · Rolling Wheat & Soldier Mtns',
    phrase: 'Camas Prairie · Golden bearded wheat rolling toward the Soldier Mountains',
    defaultWind: 0.66,
    defaultSun: 0.28,
    defaultClouds: 0.62,
    defaultWarmth: 0.76,
    waterLevel: -99.0,
    hasRiver: false,
    hasOcean: false,
    hasPines: false,
    bladeCount: 90000,
    camBasePos: Object.freeze({ x: 0.0, y: 2.85, z: 7.8 }),
    camLookAt: Object.freeze({ x: 0.0, y: 1.05, z: -20.0 }),
    fogColor: 0x6f7b88,
  }),
  sawtooth: Object.freeze({
    id: 'sawtooth',
    label: 'Sawtooth River',
    subtitle: 'Sawtooth Valley, Idaho · Freestone River, Pines & Granite',
    phrase: 'Sawtooth River · Snowmelt riffles, Ponderosa pines & batholith granite',
    defaultWind: 0.44,
    defaultSun: 0.36,
    defaultClouds: 0.48,
    defaultWarmth: 0.54,
    waterLevel: -0.32,
    hasRiver: true,
    hasOcean: false,
    hasPines: true,
    bladeCount: 48000,
    camBasePos: Object.freeze({ x: -0.55, y: 2.55, z: 8.8 }),
    camLookAt: Object.freeze({ x: 0.15, y: 1.45, z: -22.0 }),
    fogColor: 0x5c7288,
  }),
  serenity: Object.freeze({
    id: 'serenity',
    label: 'Camas Spring',
    subtitle: 'Camas County in June · Emerald Prairie, Wild Blue Camas & Storm Sunbeams',
    phrase: 'Camas Spring · Lush June prairie & wild blue camas blooms beneath breaking storm light',
    defaultWind: 0.76,
    defaultSun: 0.20,
    defaultClouds: 0.78,
    defaultWarmth: 0.34,
    waterLevel: -99.0,
    hasRiver: false,
    hasOcean: false,
    hasPines: false,
    bladeCount: 90000,
    camBasePos: Object.freeze({ x: -0.35, y: 3.15, z: 7.8 }),
    camLookAt: Object.freeze({ x: 0.25, y: 1.05, z: -24.0 }),
    fogColor: 0x4b5a58,
  }),
});

export function createPrng(seed = 0x49444148) {
  let a = seed >>> 0;
  return function nextRandom() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Fast deterministic 2D value/gradient noise for shared CPU/GPU terrain & rock placement
function hash2(ix, iz) {
  const h = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return h - Math.floor(h);
}

export function noise2D(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uz) * 2 - 1;
}

export function fbm2D(x, z, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1.0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise2D(x * freq, z * freq);
    freq *= 2.03;
    amp *= 0.5;
  }
  return sum;
}

/**
 * Meandering Sawtooth freestone river centerline X and half-width for a given world Z.
 * Flows from deep Sawtooth valley (z = -90) toward foreground gravel/boulder bank (z = +12).
 */
export function getRiverChannel(z) {
  const centerX =
    Math.sin(z * 0.068 + 0.35) * 3.35 +
    Math.cos(z * 0.029 - 0.4) * 1.75 -
    0.35;
  const halfWidth =
    3.55 +
    Math.sin(z * 0.095 + 1.1) * 0.68 +
    smoothstep(-8, 10, z) * 0.85;
  return { centerX, halfWidth };
}

/**
 * Shared analytical + FBM terrain elevation for all three landscapes.
 */
export function sampleTerrainHeight(settingId, x, z) {
  if (settingId === 'sawtooth') {
    const { centerX, halfWidth } = getRiverChannel(z);
    const dist = Math.abs(x - centerX);
    const bankNorm = dist / Math.max(0.5, halfWidth);

    // Carved freestone riverbed with pools & shallow cobble riffles
    const riffleMod = Math.sin(z * 0.28) * 0.14 + fbm2D(x * 0.22, z * 0.22, 3) * 0.18;
    const bedDepth = -1.18 + riffleMod;

    // Gentle point-bar gravel transition rising into pine & granite canyon banks
    const bankBlend = smoothstep(0.68, 1.42, bankNorm);
    const outerDist = Math.min(48.0, Math.max(0, dist - halfWidth * 0.95));
    const outerRise = Math.pow(outerDist, 1.18) * 0.18;
    const microUndulation =
      fbm2D(x * 0.085 + 4.2, z * 0.085 - 1.7, 4) * 0.85 +
      fbm2D(x * 0.32, z * 0.32, 2) * 0.12;

    const bankHeight = 0.06 + outerRise + microUndulation * smoothstep(0.75, 1.6, bankNorm);
    // Subtle valley floor rise toward the distant Sawtooth foothills
    const valleySlope = smoothstep(-10, -125, z) * 3.4;
    return lerp(bedDepth, bankHeight, bankBlend) + valleySlope * smoothstep(0.55, 1.35, bankNorm);
  }

  if (settingId === 'serenity') {
    // June Camas Prairie — Endless rolling emerald hills & wild camas swales rising to Soldier Mtns (zero lakes)
    const knollRight =
      1.68 * Math.exp(-((x - 4.2) * (x - 4.2) * 0.042 + (z - 1.4) * (z - 1.4) * 0.045));
    const knollLeft =
      1.54 * Math.exp(-((x + 4.6) * (x + 4.6) * 0.038 + (z + 4.2) * (z + 4.2) * 0.038));
    const midMound =
      1.78 * Math.exp(-((x - 2.2) * (x - 2.2) * 0.020 + (z + 14.5) * (z + 14.5) * 0.022));
    const farBench =
      2.20 * Math.exp(-((x + 6.4) * (x + 6.4) * 0.011 + (z + 31.0) * (z + 31.0) * 0.012));
    const rolling =
      Math.sin(x * 0.135 + z * 0.105) * 0.72 +
      Math.cos(x * 0.078 - z * 0.118) * 0.62 +
      fbm2D(x * 0.062, z * 0.062, 4) * 1.15;

    const basinFlatten = 1.0 - smoothstep(-40, -82, z) * 0.42;
    const foothillApron = smoothstep(-62, -140, z) * 4.4;
    return (-0.42 + knollRight + knollLeft + midMound + farBench + rolling) * basinFlatten + foothillApron;
  }

  // Default: 'camas' — Rolling High Prairie Wheat Hills of Camas County, Idaho (dryland basin, zero lakes)
  const fgRightHill =
    1.72 * Math.exp(-((x - 4.8) * (x - 4.8) * 0.036 + (z - 0.8) * (z - 0.8) * 0.042));
  const fgLeftHill =
    1.64 * Math.exp(-((x + 5.2) * (x + 5.2) * 0.032 + (z + 4.8) * (z + 4.8) * 0.034));
  const midBench =
    1.95 * Math.exp(-((x - 2.6) * (x - 2.6) * 0.018 + (z + 15.0) * (z + 15.0) * 0.020));
  const farBench =
    2.45 * Math.exp(-((x + 5.8) * (x + 5.8) * 0.011 + (z + 30.0) * (z + 30.0) * 0.012));

  // Sweeping Camas Prairie loess swells
  const prairieSwell =
    Math.sin(x * 0.125 + z * 0.095) * 0.88 +
    Math.cos(x * 0.072 - z * 0.115 + 0.7) * 0.74 +
    fbm2D(x * 0.058 + 2.1, z * 0.058 - 3.4, 4) * 1.25 +
    fbm2D(x * 0.22, z * 0.22, 2) * 0.09;

  // High-basin gentle flatten before rising seamlessly into the Soldier Mountain foothills
  const basinFlatten = 1.0 - smoothstep(-38, -78, z) * 0.45;
  const foothillApron = smoothstep(-62, -140, z) * 4.5;
  return (-0.52 + fgRightHill + fgLeftHill + midBench + farBench + prairieSwell) * basinFlatten + foothillApron;
}

export function sampleTerrainNormal(settingId, x, z, eps = 0.22) {
  const hL = sampleTerrainHeight(settingId, x - eps, z);
  const hR = sampleTerrainHeight(settingId, x + eps, z);
  const hD = sampleTerrainHeight(settingId, x, z - eps);
  const hU = sampleTerrainHeight(settingId, x, z + eps);
  const nx = hL - hR;
  const ny = 2 * eps;
  const nz = hD - hU;
  const len = Math.hypot(nx, ny, nz) || 1;
  return { x: nx / len, y: ny / len, z: nz / len };
}

/**
 * Deterministic hero Sawtooth batholith granite boulders placed in riffles & along banks.
 * Shared between 3D rock meshes and the river water wake/foam shader!
 */
export function generateSawtoothBoulders(count = 14, seed = 0x53415754) {
  const rand = createPrng(seed);
  const boulders = [];

  // Curated mid-stream & bank hero granite erratics for unmistakable foreground composition
  const anchors = [
    { z: 3.4, offsetFrac: -0.42, r: 0.78 },
    { z: 1.8, offsetFrac: 0.52, r: 0.96 },
    { z: -0.8, offsetFrac: -0.18, r: 0.68 },
    { z: -3.6, offsetFrac: 0.34, r: 1.12 },
    { z: -6.4, offsetFrac: -0.58, r: 1.24 },
    { z: -9.5, offsetFrac: 0.14, r: 0.82 },
    { z: -13.2, offsetFrac: -0.36, r: 1.18 },
    { z: -17.5, offsetFrac: 0.48, r: 1.35 },
    { z: 4.8, offsetFrac: 1.32, r: 1.18 },
    { z: -2.2, offsetFrac: -1.38, r: 1.42 },
    { z: -7.8, offsetFrac: 1.44, r: 1.54 },
    { z: -15.0, offsetFrac: -1.48, r: 1.62 },
    { z: -22.5, offsetFrac: 0.28, r: 1.26 },
    { z: -27.0, offsetFrac: -1.42, r: 1.58 },
  ];

  for (let i = 0; i < Math.min(count, anchors.length); i++) {
    const a = anchors[i];
    const { centerX, halfWidth } = getRiverChannel(a.z);
    const x = centerX + a.offsetFrac * halfWidth + (rand() - 0.5) * 0.35;
    const z = a.z + (rand() - 0.5) * 0.4;
    const groundY = sampleTerrainHeight('sawtooth', x, z);
    const radius = a.r * (0.9 + rand() * 0.22);
    const squashY = 0.58 + rand() * 0.24;
    const stretchZ = 0.84 + rand() * 0.34;
    // Embed boulder 35% into riverbed/bank so it looks glacially seated, never floating
    const y = groundY + radius * squashY * 0.44;
    boulders.push({
      x,
      y,
      z,
      radius,
      scaleX: radius * (0.92 + rand() * 0.26),
      scaleY: radius * squashY,
      scaleZ: radius * stretchZ,
      rotY: rand() * Math.PI * 2,
      rotZ: (rand() - 0.5) * 0.22,
      seed: rand() * 100,
      inWater: groundY < SCENERY_SETTINGS.sawtooth.waterLevel + 0.25,
    });
  }
  return boulders;
}

/**
 * Evaluate raw 48kHz breath/sound AudioWorklet metrics into smooth 0..1 prairie wind force.
 */
export function evaluateBreathWind(metrics, sensitivity = 0.72) {
  if (!metrics) return 0;
  const rms = Math.max(0, metrics.rms || 0);
  const floor = Math.max(0.002, metrics.noiseFloor || 0.01);
  const snr = rms / floor;
  if (snr < 1.35) return 0;

  const lowE = Math.max(0, metrics.lowBand || 0);
  const midE = Math.max(1e-6, metrics.midBand || 1e-6);
  const highE = Math.max(0, metrics.highBand || 0);
  const crest = Math.max(1, metrics.crest || 3.0);

  const breathRatio = (lowE * 1.35 + highE * 1.75) / (midE + 1e-5);
  const crestFactorScore = clamp((4.8 - crest) / 2.8, 0.22, 1.0);
  const toneGate = clamp(breathRatio * 0.65, 0.28, 1.18) * crestFactorScore;

  const gain = lerp(0.55, 1.65, clamp(sensitivity, 0, 1));
  const level = smoothstep(1.35, 8.2 / gain, snr) * toneGate;
  return clamp(level, 0, 1);
}

export const MAX_WAKE_POINTS = 8;
export const MAX_WATER_RIPPLES = 8;

export function createSceneryState(options = {}) {
  const settingId = SETTING_IDS.includes(options.setting) ? options.setting : 'camas';
  const preset = SCENERY_SETTINGS[settingId];

  const wakePoints = [];
  for (let i = 0; i < MAX_WAKE_POINTS; i++) {
    wakePoints.push({ x: 0, z: 999, vx: 0, vz: 0, radius: 1.8, strength: 0 });
  }

  const ripples = [];
  for (let i = 0; i < MAX_WATER_RIPPLES; i++) {
    ripples.push({ x: 0, z: 999, age: 99, maxAge: 3.2, strength: 0 });
  }

  return {
    setting: settingId,
    time: 0,
    windPhase: 0,

    // User / UI base parameters
    baseWind: preset.defaultWind,
    baseSun: preset.defaultSun,
    baseClouds: preset.defaultClouds,
    baseWarmth: preset.defaultWarmth,

    // Live fused atmospheric parameters
    effectiveWind: preset.defaultWind,
    windAngle: 0.32, // radians (sweeping across hills from right-front toward left-horizon)
    sunElevation: preset.defaultSun,
    cloudCover: preset.defaultClouds,
    mistDensity: settingId === 'serenity' ? 0.58 : 0.28,
    seasonWarmth: preset.defaultWarmth,
    riverFlow: 1.0,
    sunbeamBoost: 0.35,
    aurora: 0.0,
    skyTintStrength: 0.0,
    skyTintRgb: [1, 1, 1],

    // Traveling Chinook wind gust wavefront (z travels from +12 -> -85)
    gustWaveZ: -999,
    gustWaveStrength: 0,
    gustSurge: 0,

    // Interactive 8-slot wheat/grass parting wake & 8-slot river ripple rings
    wakePoints,
    wakeCursor: 0,
    wakeDepositTimer: 0,
    ripples,
    rippleCursor: 0,
    pendingStoneHops: [],

    // Acoustic modulation outputs
    brushIntensity: 0,
    waterTouchIntensity: 0,

    // Smooth camera orbit, zoom & parallax
    camYaw: 0,
    camPitch: 0.12,
    camZoom: 1.0,
    targetYaw: 0,
    targetPitch: 0.12,
    targetZoom: 1.0,
    parallaxX: 0,
    parallaxY: 0,

    prng: createPrng(options.seed ?? 0x49444148),
    birdTimer: 5.5,
  };
}

/**
 * Deposit or reinforce a world-space wind-parting wake node in the wheat/grass field.
 */
export function depositWakePoint(state, x, z, vx = 0, vz = 0, radius = 2.1, strength = 0.85) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return;
  const clampedStrength = clamp(strength, 0, 1.5);
  if (clampedStrength <= 0.01) return;

  // Reuse nearest active wake point if close so smooth sweeps form a continuous ribbon
  for (let i = 0; i < state.wakePoints.length; i++) {
    const wp = state.wakePoints[i];
    if (wp.strength > 0.08 && Math.hypot(wp.x - x, wp.z - z) < radius * 0.52) {
      wp.x = lerp(wp.x, x, 0.55);
      wp.z = lerp(wp.z, z, 0.55);
      wp.vx = lerp(wp.vx, clamp(vx, -12, 12), 0.6);
      wp.vz = lerp(wp.vz, clamp(vz, -12, 12), 0.6);
      wp.radius = Math.max(wp.radius, radius);
      wp.strength = Math.max(wp.strength, clampedStrength);
      return;
    }
  }

  const slot = state.wakePoints[state.wakeCursor % MAX_WAKE_POINTS];
  state.wakeCursor = (state.wakeCursor + 1) % MAX_WAKE_POINTS;
  slot.x = x;
  slot.z = z;
  slot.vx = clamp(vx, -12, 12);
  slot.vz = clamp(vz, -12, 12);
  slot.radius = clamp(radius, 0.8, 5.5);
  slot.strength = clampedStrength;
}

/**
 * Spawn an expanding circular surface ripple on the river or coastal sea.
 */
export function spawnWaterRipple(state, x, z, strength = 0.85) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return;
  const slot = state.ripples[state.rippleCursor % MAX_WATER_RIPPLES];
  state.rippleCursor = (state.rippleCursor + 1) % MAX_WATER_RIPPLES;
  slot.x = x;
  slot.z = z;
  slot.age = 0;
  slot.maxAge = 2.6 + clamp(strength, 0.2, 1.4) * 1.1;
  slot.strength = clamp(strength, 0.1, 1.4);
}

/**
 * Launch a multi-hop skipping stone across the Sawtooth River (or Coastal water),
 * scheduling 4 realistic Decreasing-interval surface hops!
 */
export function triggerStoneSkip(state, startX = 0, startZ = 2.5, dirX = 0.12, dirZ = -1.0) {
  const preset = SCENERY_SETTINGS[state.setting] || SCENERY_SETTINGS.camas;
  if (!preset.hasRiver && !preset.hasOcean) {
    return triggerChinookGust(state, 0.95, 'tap');
  }

  const len = Math.hypot(dirX, dirZ) || 1;
  const nx = dirX / len;
  const nz = dirZ / len;

  const hops = 4;
  let dist = 0;
  let delay = 0;
  for (let h = 0; h < hops; h++) {
    const stepDist = h === 0 ? 0 : 2.6 - h * 0.42;
    dist += stepDist;
    delay += h === 0 ? 0 : 0.26 - h * 0.035;
    let hx = startX + nx * dist;
    const hz = startZ + nz * dist;
    if (state.setting === 'sawtooth') {
      const { centerX, halfWidth } = getRiverChannel(hz);
      hx = clamp(hx, centerX - halfWidth * 0.72, centerX + halfWidth * 0.72);
    }
    const strength = clamp(1.05 - h * 0.21, 0.28, 1.1);
    if (h === 0) {
      spawnWaterRipple(state, hx, hz, strength);
    } else {
      state.pendingStoneHops.push({ timer: delay, x: hx, z: hz, hop: h, strength });
    }
  }

  return [
    {
      type: 'stone-skip',
      hop: 0,
      x: startX,
      z: startZ,
      intensity: 1.0,
    },
  ];
}

/**
 * Unleash a sweeping Chinook wind gust wavefront rolling from foreground to horizon.
 */
export function triggerChinookGust(state, strength = 1.0, source = 'manual') {
  const clamped = clamp(strength, 0.25, 1.5);
  state.gustWaveZ = 11.5;
  state.gustWaveStrength = Math.max(state.gustWaveStrength, clamped);
  state.gustSurge = clamp(state.gustSurge + clamped * 0.65, 0, 1.35);
  return [
    {
      type: 'gust',
      source,
      intensity: clamped,
    },
  ];
}

/**
 * Advance Scenery physics, wind-waves, wake decay, water ripples, and multi-sensor inputs.
 */
export function stepSceneryState(state, rawDt, inputs = {}) {
  const dt = clamp(rawDt, 0.001, 0.1);
  state.time += dt;
  const events = [];
  const preset = SCENERY_SETTINGS[state.setting] || SCENERY_SETTINGS.camas;
  const tuning = inputs.tuning || null;

  // 1. Fuse Breath / Sound / Databot / Manual Gust inputs
  const breathInput = clamp(inputs.breath || 0, 0, 1.2);
  const voiceLevel = clamp(inputs.voiceLevel || 0, 0, 1.2);
  const manualGust = inputs.manualGust ? 0.95 : 0;
  const db = inputs.databot || null;

  // Launch traveling gust wave when strong breath begins and no wave is near foreground
  const breathDrive = Math.max(breathInput, manualGust);
  if (breathDrive > 0.38 && (state.gustWaveZ < -12 || state.gustWaveStrength < 0.25)) {
    state.gustWaveZ = 11.0;
    state.gustWaveStrength = Math.max(state.gustWaveStrength, breathDrive);
  }

  state.gustSurge = lerp(
    state.gustSurge,
    breathDrive * 0.95 + voiceLevel * 0.28,
    1 - Math.exp(-dt * (breathDrive > state.gustSurge ? 4.2 : 1.4))
  );

  // Propagate Chinook wavefront across hills toward distant mountains
  if (state.gustWaveStrength > 0.01) {
    const waveSpeed = 16.5 + state.effectiveWind * 6.5;
    state.gustWaveZ -= waveSpeed * dt;
    state.gustWaveStrength *= Math.exp(-dt * 0.26);
    if (state.gustWaveZ < -95 || state.gustWaveStrength < 0.02) {
      state.gustWaveStrength = 0;
      state.gustWaveZ = -999;
    }
  }

  // 2. Smoothly blend atmospheric targets (UI/Tuner base + Databot + Voice)
  const baseWind = tuning && typeof tuning.windSpeed === 'number' ? tuning.windSpeed : state.baseWind;
  const dbWind = db && typeof db.windSpeed === 'number' ? db.windSpeed : 1.0;
  const targetWind = clamp(
    baseWind * dbWind + state.gustSurge * 0.72 + voiceLevel * 0.18,
    0.05,
    2.5
  );
  state.effectiveWind = lerp(state.effectiveWind, targetWind, 1 - Math.exp(-dt * 3.2));

  // Advance continuous wind phase seamlessly without jumps when wind speed changes
  state.windPhase += dt * (0.55 + state.effectiveWind * 1.42);

  const baseWindRad =
    tuning && typeof tuning.windDirectionDeg === 'number'
      ? (tuning.windDirectionDeg * Math.PI) / 180
      : 0.32;
  const dbSteer = db && typeof db.windSteer === 'number' ? clamp(db.windSteer, -1, 1) : 0;
  const targetAngle = baseWindRad + dbSteer * 0.78 + Math.sin(state.time * 0.11) * 0.14;
  state.windAngle = lerp(state.windAngle, targetAngle, 1 - Math.exp(-dt * 2.4));

  const baseSun = tuning && typeof tuning.sunElevation === 'number' ? tuning.sunElevation : state.baseSun;
  const targetSun =
    db && typeof db.sunLight === 'number' ? clamp(db.sunLight, 0.03, 0.98) : baseSun;
  state.sunElevation = lerp(state.sunElevation, targetSun, 1 - Math.exp(-dt * 4.0));

  const baseClouds = tuning && typeof tuning.cloudCover === 'number' ? tuning.cloudCover : state.baseClouds;
  const dbMist = db && typeof db.mist === 'number' ? clamp(db.mist, 0, 1) : 0;
  const targetClouds = clamp(baseClouds + dbMist * 0.32, 0.0, 0.98);
  state.cloudCover = lerp(state.cloudCover, targetClouds, 1 - Math.exp(-dt * 3.5));

  const defaultMist = state.setting === 'serenity' ? 0.28 : state.setting === 'sawtooth' ? 0.14 : 0.12;
  const baseMist = tuning && typeof tuning.mistDensity === 'number' ? tuning.mistDensity : defaultMist;
  const targetMist = clamp(
    baseMist + dbMist * 0.55 + state.gustSurge * 0.20,
    0.0,
    0.96
  );
  state.mistDensity = lerp(state.mistDensity, targetMist, 1 - Math.exp(-dt * 3.5));

  const baseWarmth = tuning && typeof tuning.seasonWarmth === 'number' ? tuning.seasonWarmth : state.baseWarmth;
  const targetWarmth =
    db && typeof db.warmth === 'number' ? clamp(db.warmth, 0, 1) : baseWarmth;
  state.seasonWarmth = lerp(state.seasonWarmth, targetWarmth, 1 - Math.exp(-dt * 3.5));

  const targetFlow =
    db && typeof db.riverFlow === 'number'
      ? clamp(db.riverFlow, 0.3, 2.4)
      : 1.0 + state.gustSurge * 0.35;
  state.riverFlow = lerp(state.riverFlow, targetFlow, 1 - Math.exp(-dt * 2.5));

  const dbUv = db && typeof db.uvSunbeams === 'number' ? clamp(db.uvSunbeams, 0, 1) : 0;
  const targetBeams = clamp(0.35 + dbUv * 0.65 + voiceLevel * 0.28, 0.1, 1.2);
  state.sunbeamBoost = lerp(state.sunbeamBoost, targetBeams, 1 - Math.exp(-dt * 2.8));

  const dbAurora = db && typeof db.aurora === 'number' ? clamp(db.aurora, 0, 1) : 0;
  state.aurora = lerp(state.aurora, dbAurora, 1 - Math.exp(-dt * 2.5));

  if (db && Array.isArray(db.rgbColor) && db.rgbColor.length === 3 && (db.skyTint || 0) > 0.02) {
    const tintAmt = clamp((db.skyTint || 0) * (db.rgbStrength ?? 0.8), 0, 0.85);
    state.skyTintStrength = lerp(state.skyTintStrength, tintAmt, 1 - Math.exp(-dt * 3.0));
    state.skyTintRgb[0] = lerp(state.skyTintRgb[0], clamp(db.rgbColor[0], 0, 1), 1 - Math.exp(-dt * 3.5));
    state.skyTintRgb[1] = lerp(state.skyTintRgb[1], clamp(db.rgbColor[1], 0, 1), 1 - Math.exp(-dt * 3.5));
    state.skyTintRgb[2] = lerp(state.skyTintRgb[2], clamp(db.rgbColor[2], 0, 1), 1 - Math.exp(-dt * 3.5));
  } else {
    state.skyTintStrength = lerp(state.skyTintStrength, 0, 1 - Math.exp(-dt * 2.5));
  }

  // Databot ToF hand proximity parts the foreground wheat / ripples foreground river directly in front of viewer!
  if (db && typeof db.riverFlow === 'number' && db.riverFlow > 1.22) {
    const proxStrength = clamp((db.riverFlow - 1.15) * 0.85, 0, 1.15);
    const sweepX = Math.sin(state.time * 1.6) * 1.8 + dbSteer * 2.4;
    const sweepZ = 2.4 - proxStrength * 2.2;
    depositWakePoint(state, sweepX, sweepZ, Math.cos(state.time * 1.6) * 2.5, -1.8, 2.4, proxStrength);
  }

  // 3. Process active pointer + webcam hand interactors (up to 3 simultaneous points)
  let frameBrush = 0;
  let frameWater = 0;
  const interactors = Array.isArray(inputs.interactors) ? inputs.interactors : [];
  state.wakeDepositTimer += dt;

  const wakeRadScale = tuning && typeof tuning.wakeRadiusScale === 'number' ? tuning.wakeRadiusScale : 1.0;
  const wakeForceScale = tuning && typeof tuning.wakeForce === 'number' ? tuning.wakeForce : 1.0;
  const wakeDecay = tuning && typeof tuning.wakeDecayRate === 'number' ? tuning.wakeDecayRate : 1.15;

  for (let i = 0; i < interactors.length; i++) {
    const it = interactors[i];
    if (!it || !it.active) continue;
    const speed = Math.hypot(it.vx || 0, it.vz || 0);
    const radius = clamp((it.radius || 2.0) * wakeRadScale, 0.6, 6.5);
    const strength = clamp(
      (it.strength ?? 0.75) * (0.45 + Math.min(1.0, speed * 0.14)) * wakeForceScale,
      0.0,
      2.2
    );

    if (strength > 0.02) {
      depositWakePoint(state, it.x, it.z, it.vx || 0, it.vz || 0, radius, strength);
    }

    // Check if interactor is touching Sawtooth River or Coastal Bluff water
    let overWater = false;
    if (preset.hasRiver) {
      const { centerX, halfWidth } = getRiverChannel(it.z);
      overWater = Math.abs(it.x - centerX) < halfWidth * 0.92;
    } else if (preset.hasOcean) {
      overWater = it.z < -17.0;
    }

    if (overWater) {
      frameWater = Math.max(frameWater, clamp(0.25 + speed * 0.08, 0, 1));
      if (state.wakeDepositTimer >= 0.11 && speed > 0.6) {
        spawnWaterRipple(state, it.x, it.z, clamp(0.32 + speed * 0.06, 0.25, 0.95));
      }
    } else {
      frameBrush = Math.max(frameBrush, clamp(0.18 + speed * 0.09, 0, 1));
    }
  }
  if (state.wakeDepositTimer >= 0.11) {
    state.wakeDepositTimer = 0;
  }

  state.brushIntensity = lerp(state.brushIntensity, frameBrush, 1 - Math.exp(-dt * 6.5));
  state.waterTouchIntensity = lerp(state.waterTouchIntensity, frameWater, 1 - Math.exp(-dt * 6.5));

  // 4. Decay wake points & advance expanding water ripples
  for (let i = 0; i < state.wakePoints.length; i++) {
    const wp = state.wakePoints[i];
    if (wp.strength > 0.001) {
      wp.strength *= Math.exp(-dt * wakeDecay);
      wp.vx *= Math.exp(-dt * 2.5);
      wp.vz *= Math.exp(-dt * 2.5);
      if (wp.strength < 0.008) {
        wp.strength = 0;
        wp.z = 999;
      }
    }
  }

  for (let i = 0; i < state.ripples.length; i++) {
    const rp = state.ripples[i];
    if (rp.strength > 0.001) {
      rp.age += dt;
      if (rp.age >= rp.maxAge) {
        rp.strength = 0;
        rp.z = 999;
      }
    }
  }

  // 5. Fire scheduled stone-skip hops
  for (let i = state.pendingStoneHops.length - 1; i >= 0; i--) {
    const hop = state.pendingStoneHops[i];
    hop.timer -= dt;
    if (hop.timer <= 0) {
      spawnWaterRipple(state, hop.x, hop.z, hop.strength);
      events.push({
        type: 'stone-skip',
        hop: hop.hop,
        x: hop.x,
        z: hop.z,
        intensity: hop.strength,
      });
      state.pendingStoneHops.splice(i, 1);
    }
  }

  // 6. Occasional organic Idaho bird song cue (Western Meadowlark on Camas Prairie, White-crowned Sparrow / Osprey in Sawtooths)
  state.birdTimer -= dt;
  if (state.birdTimer <= 0) {
    state.birdTimer = 9.0 + state.prng() * 13.0;
    if (state.sunElevation > 0.14) {
      events.push({
        type: 'bird-call',
        setting: state.setting,
        pan: (state.prng() - 0.5) * 1.4,
        intensity: 0.45 + state.prng() * 0.4,
      });
    }
  }

  // 7. Smooth camera spring-damper + Databot orientation offset
  const damping = tuning && typeof tuning.orbitDamping === 'number' ? tuning.orbitDamping : 5.2;
  const dbElev = db && typeof db.elevation === 'number' ? clamp(db.elevation, -1, 1) : 0;
  const desiredYaw = clamp(state.targetYaw + dbSteer * 0.28, -0.95, 0.95);
  const desiredPitch = clamp(state.targetPitch - dbElev * 0.18, -0.35, 0.55);

  const camEase = 1 - Math.exp(-dt * damping);
  state.camYaw = lerp(state.camYaw, desiredYaw, camEase);
  state.camPitch = lerp(state.camPitch, desiredPitch, camEase);
  state.camZoom = lerp(state.camZoom, state.targetZoom, camEase);
  state.parallaxX = lerp(state.parallaxX, clamp(inputs.parallaxX || 0, -1, 1), 1 - Math.exp(-dt * 4.5));
  state.parallaxY = lerp(state.parallaxY, clamp(inputs.parallaxY || 0, -1, 1), 1 - Math.exp(-dt * 4.5));

  return { events };
}
