/**
 * Pure Bonfire Thermodynamics, Chaotic Drafts, Stochastic Crackle Events & Camera Parallax Logic.
 * Zero Three.js or DOM dependencies so every physical invariant is unit-testable in Node.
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

/**
 * Four switchable background environments around the stone-ring hearth.
 * Each preset coordinates sky dome, fog, moonlight, terrain material tint,
 * rock accent (moss / salt-wet / frost / rain-sheen), and ambient soundscape.
 */
export const BONFIRE_SETTINGS = Object.freeze({
  forest: Object.freeze({
    id: 'forest',
    label: 'Pine Forest',
    phrase: 'Pine Forest · Cedar silhouettes & night clearing',
    skyZenith: 0x050911,
    skyHorizon: 0x101826,
    fogColor: 0x0b1019,
    fogDensity: 0.042,
    moonColor: 0x7b98c4,
    moonIntensity: 0.48,
    hemiSky: 0x263956,
    hemiGround: 0x1a130e,
    hemiIntensity: 0.42,
    groundColor: 0x1c1712,
    rockTint: 0x3b3936,
    rockRoughness: 0.88,
    ambientWindBase: 0.22,
  }),
  beach: Object.freeze({
    id: 'beach',
    label: 'Moonlit Beach',
    phrase: 'Moonlit Beach · Rolling surf & driftwood embers',
    skyZenith: 0x050b18,
    skyHorizon: 0x142238,
    fogColor: 0x0d1626,
    fogDensity: 0.026,
    moonColor: 0xa8c6ed,
    moonIntensity: 0.68,
    hemiSky: 0x3a5478,
    hemiGround: 0x241d17,
    hemiIntensity: 0.52,
    groundColor: 0x2d261e,
    rockTint: 0x454341,
    rockRoughness: 0.72,
    ambientWindBase: 0.34,
  }),
  alpine: Object.freeze({
    id: 'alpine',
    label: 'Alpine Ridge',
    phrase: 'Alpine Ridge · Starlight, aurora veil & melting snow',
    skyZenith: 0x040712,
    skyHorizon: 0x0f1f2c,
    fogColor: 0x09131e,
    fogDensity: 0.032,
    moonColor: 0x9ec8e8,
    moonIntensity: 0.62,
    hemiSky: 0x345973,
    hemiGround: 0x1c2128,
    hemiIntensity: 0.48,
    groundColor: 0x252c36,
    rockTint: 0x4c525c,
    rockRoughness: 0.78,
    ambientWindBase: 0.38,
  }),
  rain: Object.freeze({
    id: 'rain',
    label: 'Rain Shelter',
    phrase: 'Rain Shelter · Dry stone hearth beneath twilight rain',
    skyZenith: 0x06090f,
    skyHorizon: 0x131a23,
    fogColor: 0x0d1219,
    fogDensity: 0.052,
    moonColor: 0x6f849c,
    moonIntensity: 0.36,
    hemiSky: 0x253242,
    hemiGround: 0x181411,
    hemiIntensity: 0.38,
    groundColor: 0x1a1715,
    rockTint: 0x333538,
    rockRoughness: 0.48,
    ambientWindBase: 0.26,
  }),
});

export const SETTING_IDS = Object.freeze(['forest', 'beach', 'alpine', 'rain']);

/**
 * Deterministic-capable PRNG (Mulberry32) so tests can verify reproducibility,
 * while live sessions seed from Math.random() for genuine organic chaos.
 */
export function createPrng(seed = 0x5f3759df) {
  let a = seed >>> 0;
  return function nextRandom() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Classify raw 48 kHz breath AudioWorklet metrics into a smooth 0..1 stoke force.
 * Deliberate steady blowing has broadband low+high turbulence and low crest factor;
 * normal voiced speech concentrates strongly in mid-band (350-2400Hz) with higher crest.
 */
export function evaluateBreathStoke(metrics, sensitivity = 0.65) {
  if (!metrics || typeof metrics.rms !== 'number') return 0;
  const floor = Math.max(0.004, metrics.noiseFloor || 0.012);
  const sens = clamp(sensitivity, 0.15, 1.0);
  const gate = floor * lerp(3.4, 1.65, sens);

  if (metrics.rms <= gate) return 0;

  const totalBand = Math.max(1e-5, (metrics.lowRms || 0) + (metrics.midRms || 0) + (metrics.highRms || 0));
  const lowRatio = (metrics.lowRms || 0) / totalBand;
  const midRatio = (metrics.midRms || 0) / totalBand;
  const highRatio = (metrics.highRms || 0) / totalBand;
  const crest = metrics.crest || 2.5;

  // Breath into a mic creates strong low-frequency air rumble AND airy high hiss,
  // whereas speech peaks in the mid vocal band with sharp plosive crest factors.
  const breathShape = clamp((lowRatio * 1.15 + highRatio * 1.1) - midRatio * 0.55 + 0.35, 0, 1);
  const steadiness = 1 - smoothstep(4.6, 8.2, crest);

  const overGate = (metrics.rms - gate) / Math.max(0.02, floor * 4.5 + 0.045);
  const raw = clamp(overGate, 0, 1) * breathShape * (0.45 + 0.55 * steadiness);
  return clamp(raw * (0.75 + sens * 0.65), 0, 1);
}

/**
 * Create the complete live bonfire simulation state.
 */
export function createBonfireState(options = {}) {
  const rng = options.rng || createPrng((Math.random() * 0xffffffff) >>> 0);
  const setting = BONFIRE_SETTINGS[options.setting] ? options.setting : 'forest';

  return {
    time: 0,
    setting,
    // User sliders
    baseIntensity: clamp(options.baseIntensity ?? 0.68, 0.25, 1.0),
    emberDrift: clamp(options.emberDrift ?? 0.52, 0.1, 1.0),

    // Thermodynamics
    stokeInput: 0, // raw instantaneous breath / spacebar / hold input (0..1)
    prevStokeInput: 0,
    stokeSurgeCooldown: 0,
    tendingEnergy: 0, // living hearth memory built slowly over minutes of tending (0..1)
    oxygen: 0, // smoothed oxygen surge in coal bed (0..1)
    coalHeat: 0.68, // radiant ember bed temperature (0.3..1.45)
    flameHeight: 1.0, // live dynamic height multiplier (0.55..1.65)
    blueFlare: 0, // pyrolysis blue-gas lick intensity at base (0..1)
    flicker: 1.0, // organic multi-octave illumination flicker (0.72..1.35)
    lightOffsetX: 0,
    lightOffsetY: 0,
    lightOffsetZ: 0,

    // Chaotic atmospheric draft (never repeats)
    draftX: 0,
    draftZ: 0,
    gustTargetX: 0,
    gustTargetZ: 0,
    gustTimer: 1.4,

    // Interactive touch / mouse / webcam hand air-vortex field (world space around fire)
    swirlActive: 0, // 0..1 smooth presence
    swirlX: 0,
    swirlY: 0.7,
    swirlZ: 0,
    swirlVx: 0,
    swirlVy: 0,
    swirlVz: 0,
    swirlSpeed: 0,

    // Camera parallax + touch orbit/zoom (close-up intimate framing)
    camYaw: 0,
    camPitch: 0.24,
    camZoom: 1.0, // 0.68 (ultra close-up on coals) .. 1.38 (wider setting vista)
    targetYaw: 0,
    targetPitch: 0.24,
    targetZoom: 1.0,
    parallaxX: 0,
    parallaxY: 0,

    // Log settle micro-impulse (visual shudder + ember burst)
    logSettlePulse: 0,
    nextTickCooldown: 0.08,
    nextPopCooldown: 0.9,
    nextSettleCooldown: 14.0,

    _rng: rng,
  };
}

/**
 * Trigger a deliberate log settle / poke impulse (e.g., tapping a log or pressing 'Settle Log').
 * Returns an array of synchronized crackle + spark events.
 */
export function triggerLogSettle(state, originX = 0, originZ = 0) {
  const rng = state._rng;
  state.logSettlePulse = 1.0;
  state.oxygen = clamp(state.oxygen + 0.32, 0, 1);
  state.coalHeat = clamp(state.coalHeat + 0.22, 0.3, 1.45);
  state.tendingEnergy = clamp((state.tendingEnergy || 0) + 0.14, 0, 1);
  state.nextSettleCooldown = 12 + rng() * 14;

  const events = [
    {
      type: 'settle',
      intensity: 0.85 + rng() * 0.15,
      x: clamp(originX, -0.45, 0.45),
      y: 0.22 + rng() * 0.15,
      z: clamp(originZ, -0.45, 0.45),
      sparkCount: 16 + Math.floor(rng() * 10),
    },
    {
      type: 'pop',
      intensity: 0.7 + rng() * 0.28,
      x: clamp(originX + (rng() - 0.5) * 0.35, -0.5, 0.5),
      y: 0.26 + rng() * 0.22,
      z: clamp(originZ + (rng() - 0.5) * 0.35, -0.5, 0.5),
      sparkCount: 10 + Math.floor(rng() * 8),
    },
  ];
  return events;
}

/**
 * Advance the bonfire thermodynamics, aperiodic draft turbulence, camera rig,
 * and synchronized audio/spark micro-events by dt seconds.
 *
 * Returns `{ events }` where each event has `{ type, intensity, x, y, z, sparkCount }`.
 */
export function stepBonfireState(state, rawDt, inputs = {}) {
  const dt = clamp(rawDt || 0.016, 0.001, 0.05);
  const rng = state._rng;
  state.time += dt;
  const t = state.time;

  const settingDef = BONFIRE_SETTINGS[state.setting] || BONFIRE_SETTINGS.forest;

  // 1. Breath / Hold-to-Stoke oxygen thermodynamics + Living Hearth Memory
  const breathForce = clamp(inputs.stoke ?? 0, 0, 1);
  const prevStoke = state.stokeInput || 0;
  state.prevStokeInput = prevStoke;
  state.stokeInput = breathForce;
  state.stokeSurgeCooldown = Math.max(0, (state.stokeSurgeCooldown || 0) - dt);

  // Tending memory builds gradually as the visitor breathes on or stirs the fire, decaying ultra-slowly
  const tendingGain =
    (breathForce > 0.2 ? breathForce * 0.055 : 0) +
    (state.swirlSpeed > 0.45 ? Math.min(0.025, state.swirlSpeed * 0.012) : 0);
  state.tendingEnergy = clamp(
    (state.tendingEnergy || 0) + (tendingGain - 0.0028) * dt,
    0,
    1
  );

  // Oxygen surges rapidly when blown, decays gracefully so the embers stay bright for seconds
  const oxyRate = breathForce > state.oxygen ? 5.2 : 1.15;
  state.oxygen = lerp(state.oxygen, breathForce, 1 - Math.exp(-oxyRate * dt));

  // Coal bed has thermal inertia: glows hotter when stoked, enriched subtly by living hearth memory
  const naturalCoalWave =
    0.045 * Math.sin(t * 0.47) +
    0.03 * Math.sin(t * 1.13 + 1.7) +
    0.02 * Math.cos(t * 2.31);
  const targetCoalHeat = clamp(
    0.42 + state.baseIntensity * 0.52 + state.oxygen * 0.58 + (state.tendingEnergy || 0) * 0.18 + naturalCoalWave,
    0.3,
    1.45
  );
  const coalRate = targetCoalHeat > state.coalHeat ? 2.6 : 0.65;
  state.coalHeat = lerp(state.coalHeat, targetCoalHeat, 1 - Math.exp(-coalRate * dt));

  // Blue pyrolysis gas flare flashes briefly at the wood base on fresh oxygen surges
  const freshStokeOnset = breathForce > 0.34 && prevStoke <= 0.34 && state.stokeSurgeCooldown <= 0;
  const oxyRising = Math.max(0, breathForce - state.oxygen * 0.72);
  const naturalBluePulse = Math.max(0, Math.sin(t * 1.91) * Math.sin(t * 3.17) - 0.62) * 0.55;
  const targetBlue = clamp(
    oxyRising * 1.8 + state.oxygen * 0.45 + naturalBluePulse + (freshStokeOnset ? 0.65 : 0),
    0,
    1
  );
  state.blueFlare = lerp(state.blueFlare, targetBlue, 1 - Math.exp(-6.5 * dt));
  if (freshStokeOnset) {
    state.blueFlare = Math.max(state.blueFlare, 0.92);
    state.coalHeat = clamp(state.coalHeat + 0.14, 0.3, 1.45);
    state.stokeSurgeCooldown = 1.35;
  }

  // 2. Aperiodic chaotic draft & micro-flicker (incommensurate frequencies + stochastic gusts)
  state.gustTimer -= dt;
  if (state.gustTimer <= 0) {
    state.gustTimer = 1.6 + rng() * 3.8;
    const windMag = (settingDef.ambientWindBase + state.emberDrift * 0.42) * (0.35 + rng() * 0.95);
    const angle = rng() * Math.PI * 2;
    state.gustTargetX = Math.cos(angle) * windMag;
    state.gustTargetZ = Math.sin(angle) * windMag;
  }

  const gustSmooth = 1 - Math.exp(-0.95 * dt);
  state.draftX = lerp(state.draftX, state.gustTargetX, gustSmooth);
  state.draftZ = lerp(state.draftZ, state.gustTargetZ, gustSmooth);

  // Add subtle non-repeating turbulent wander on top of slow gust
  const turbX = 0.08 * Math.sin(t * 1.618) + 0.05 * Math.cos(t * 2.718 + 0.9);
  const turbZ = 0.08 * Math.cos(t * 1.414 + 0.4) + 0.05 * Math.sin(t * 3.14159);

  // Flame height & organic illumination flicker
  const flickerWave =
    0.11 * Math.sin(t * 5.73) +
    0.08 * Math.sin(t * 9.17 + 1.3) +
    0.05 * Math.sin(t * 15.4 + 2.8) +
    0.035 * Math.cos(t * 23.1);

  const swirlBoost = state.swirlActive * clamp(state.swirlSpeed * 0.08, 0, 0.14);
  const targetHeight = clamp(
    0.58 + state.baseIntensity * 0.56 + state.oxygen * 0.48 + swirlBoost + flickerWave * 0.45,
    0.52,
    1.68
  );
  state.flameHeight = lerp(state.flameHeight, targetHeight, 1 - Math.exp(-8.0 * dt));

  const targetFlicker = clamp(
    0.82 + state.baseIntensity * 0.24 + state.oxygen * 0.26 + flickerWave * (0.75 + state.oxygen * 0.4),
    0.68,
    1.45
  );
  state.flicker = lerp(state.flicker, targetFlicker, 1 - Math.exp(-18.0 * dt));

  // Dancing light centroid follows chaotic flame lean
  state.lightOffsetX = (state.draftX + turbX) * 0.24 + 0.05 * Math.sin(t * 7.3);
  state.lightOffsetY = 0.55 + state.flameHeight * 0.28 + 0.04 * Math.cos(t * 11.1);
  state.lightOffsetZ = (state.draftZ + turbZ) * 0.24 + 0.05 * Math.cos(t * 6.4);

  // 3. Interactive touch / mouse / webcam swirl field
  const hasSwirl = Boolean(inputs.swirlActive);
  const swirlLerp = 1 - Math.exp(-(hasSwirl ? 11.0 : 3.2) * dt);
  state.swirlActive = lerp(state.swirlActive, hasSwirl ? 1 : 0, swirlLerp);
  if (hasSwirl) {
    const nx = clamp(inputs.swirlX ?? 0, -1.8, 1.8);
    const ny = clamp(inputs.swirlY ?? 0.7, 0.12, 2.2);
    const nz = clamp(inputs.swirlZ ?? 0, -1.8, 1.8);
    const invDt = 1 / dt;
    const rawVx = clamp((nx - state.swirlX) * invDt, -6, 6);
    const rawVy = clamp((ny - state.swirlY) * invDt, -6, 6);
    const rawVz = clamp((nz - state.swirlZ) * invDt, -6, 6);
    const velLerp = 1 - Math.exp(-10 * dt);
    state.swirlVx = lerp(state.swirlVx, rawVx, velLerp);
    state.swirlVy = lerp(state.swirlVy, rawVy, velLerp);
    state.swirlVz = lerp(state.swirlVz, rawVz, velLerp);
    state.swirlX = lerp(state.swirlX, nx, 1 - Math.exp(-18 * dt));
    state.swirlY = lerp(state.swirlY, ny, 1 - Math.exp(-18 * dt));
    state.swirlZ = lerp(state.swirlZ, nz, 1 - Math.exp(-18 * dt));
  } else {
    const decay = Math.exp(-4.5 * dt);
    state.swirlVx *= decay;
    state.swirlVy *= decay;
    state.swirlVz *= decay;
  }
  state.swirlSpeed = Math.hypot(state.swirlVx, state.swirlVy, state.swirlVz);

  // Decay log settle pulse
  state.logSettlePulse *= Math.exp(-3.8 * dt);

  // 4. Camera parallax tilt/yaw + touch orbit damping
  const px = clamp(inputs.parallaxX ?? 0, -1, 1);
  const py = clamp(inputs.parallaxY ?? 0, -1, 1);
  const paraLerp = 1 - Math.exp(-4.2 * dt);
  state.parallaxX = lerp(state.parallaxX, px, paraLerp);
  state.parallaxY = lerp(state.parallaxY, py, paraLerp);

  const camLerp = 1 - Math.exp(-6.0 * dt);
  state.targetPitch = clamp(state.targetPitch, 0.08, 0.62);
  state.targetZoom = clamp(state.targetZoom, 0.68, 1.38);
  state.camYaw = lerp(state.camYaw, state.targetYaw, camLerp);
  state.camPitch = lerp(state.camPitch, state.targetPitch, camLerp);
  state.camZoom = lerp(state.camZoom, state.targetZoom, camLerp);

  // 5. Synchronized stochastic wood crackles, resin pops, pyrolysis surges & rare organic log settles
  const events = [];
  if (freshStokeOnset) {
    // 4D breath-to-pyrolysis coincidence: ring of rising sparks synced with blue flare & ember draw
    const baseAng = rng() * Math.PI * 2;
    for (let k = 0; k < 3; k++) {
      const a = baseAng + (k * Math.PI * 2) / 3;
      events.push({
        type: k === 0 ? 'pyrolysis' : 'tick',
        intensity: clamp(0.62 + breathForce * 0.36, 0.5, 1.0),
        x: Math.cos(a) * 0.24,
        y: 0.22 + rng() * 0.14,
        z: Math.sin(a) * 0.24,
        sparkCount: 7 + Math.floor(rng() * 5),
      });
    }
  }
  const heatFactor = clamp(0.45 + state.baseIntensity * 0.7 + state.oxygen * 1.15 + (state.tendingEnergy || 0) * 0.25, 0.4, 2.45);

  state.nextTickCooldown -= dt * heatFactor;
  if (state.nextTickCooldown <= 0) {
    state.nextTickCooldown = 0.05 + rng() * 0.22;
    const angle = rng() * Math.PI * 2;
    const r = 0.1 + rng() * 0.42;
    events.push({
      type: 'tick',
      intensity: 0.22 + rng() * 0.55,
      x: Math.cos(angle) * r,
      y: 0.14 + rng() * 0.24,
      z: Math.sin(angle) * r,
      sparkCount: rng() < 0.35 ? 1 + Math.floor(rng() * 2) : 0,
    });
  }

  state.nextPopCooldown -= dt * heatFactor;
  if (state.nextPopCooldown <= 0) {
    state.nextPopCooldown = 0.65 + rng() * 2.4;
    const angle = rng() * Math.PI * 2;
    const r = 0.08 + rng() * 0.38;
    const intensity = 0.48 + rng() * 0.52;
    events.push({
      type: 'pop',
      intensity,
      x: Math.cos(angle) * r,
      y: 0.18 + rng() * 0.28,
      z: Math.sin(angle) * r,
      sparkCount: 5 + Math.floor(intensity * 10),
    });
  }

  state.nextSettleCooldown -= dt * (0.7 + state.oxygen * 0.9);
  if (state.nextSettleCooldown <= 0) {
    state.nextSettleCooldown = 16 + rng() * 22;
    state.logSettlePulse = Math.max(state.logSettlePulse, 0.72);
    const angle = rng() * Math.PI * 2;
    const r = 0.12 + rng() * 0.28;
    events.push({
      type: 'settle',
      intensity: 0.65 + rng() * 0.3,
      x: Math.cos(angle) * r,
      y: 0.2,
      z: Math.sin(angle) * r,
      sparkCount: 10 + Math.floor(rng() * 8),
    });
  }

  return { events };
}
