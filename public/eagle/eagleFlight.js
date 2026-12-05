/**
 * Pure aerodynamic flight & directional-intent engine for Winter Eagle.
 * Zero Three.js or DOM dependencies — fully unit-testable in Node.
 *
 * Design philosophy ("directional, not immediate intent"):
 * - User input (touch, mouse, or 1-/2-hand webcam) suggests a soft wind/heading
 *   intent in normalized space [-1, 1] x [-1, 1].
 * - The eagle acknowledges the suggestion first with its gaze (head yaw/pitch),
 *   then gradually integrates the intent into a target bank angle and climb pitch.
 * - Actual lateral motion is generated aerodynamically by banking the lift vector,
 *   producing silky momentum, inertia, and sweeping arcs rather than cursor-snapping.
 * - Autonomous forest-corridor awareness gently steers the eagle around nearby
 *   trunks without jolts, keeping flight hypnotic and low-cortisol.
 */

export const GUIDANCE_PROFILES = {
  free: {
    id: 'free',
    label: 'Free Spirit',
    intentTau: 2.05,
    bankTau: 1.05,
    pitchTau: 1.25,
    intentStrength: 0.62,
    wanderStrength: 0.42,
    maxBank: 0.58,
  },
  balanced: {
    id: 'balanced',
    label: 'Balanced',
    intentTau: 1.35,
    bankTau: 0.78,
    pitchTau: 0.92,
    intentStrength: 0.85,
    wanderStrength: 0.24,
    maxBank: 0.68,
  },
  attentive: {
    id: 'attentive',
    label: 'Attentive',
    intentTau: 0.78,
    bankTau: 0.52,
    pitchTau: 0.62,
    intentStrength: 1.05,
    wanderStrength: 0.12,
    maxBank: 0.76,
  },
};

export const CORRIDOR_LIMITS = {
  maxLateralX: 11.5,
  minAltitudeY: 3.2,
  maxAltitudeY: 16.5,
  cruiseAltitudeY: 8.6,
  minSpeed: 8.2,
  cruiseSpeed: 12.2,
  maxSpeed: 18.4,
};

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function expAlpha(dt, tau) {
  if (tau <= 0.0001) return 1;
  return 1 - Math.exp(-dt / tau);
}

/**
 * Deterministic PRNG for reproducible forest corridors & thermal pockets.
 */
export function createMulberry32(seed) {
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
 * Build an endless-recycling corridor of winter birch & hardwood trees.
 * Trees leave a graceful meandering sunlit nave down the middle (matching the
 * cathedral-like framing of the reference image) while still offering a few
 * dramatic mid-nave sentinel trees to bank around.
 */
export function generateCorridorTrees(count = 112, corridorLength = 220, seed = 4219) {
  const rand = createMulberry32(seed);
  const trees = [];

  for (let i = 0; i < count; i++) {
    const zNorm = i / count;
    const z = -zNorm * corridorLength;
    // Layer bands designed for a dramatic cathedral birch nave looking upward into the winter sun:
    // 0 = cathedral framing trunks (left/right walls of sunlit sky nave, x = ±7.8..14.8)
    // 1 = deep forest flank (x = ±14..26)
    // 2 = distant ghostly mist silhouettes (x = ±25..46)
    // 3 = occasional outer-nave birch for graceful weaving (x = ±6.8..9.6)
    const rBand = rand();
    const side = i % 2 === 0 ? -1 : 1;
    let x;
    let scale;
    let leanX;
    let layer;

    if (rBand < 0.50) {
      layer = 0;
      const distFromCenter = 7.8 + Math.pow(rand(), 1.15) * 7.2;
      x = side * distFromCenter;
      scale = 1.12 + rand() * 0.65;
      // Gently lean inward overhead like cathedral arches framing the open sunlit sky
      leanX = -side * (0.04 + rand() * 0.08);
    } else if (rBand < 0.82) {
      layer = 1;
      const distFromCenter = 14.5 + rand() * 12.5;
      x = side * distFromCenter;
      scale = 1.1 + rand() * 0.72;
      leanX = -side * (0.02 + rand() * 0.055);
    } else if (rBand < 0.95) {
      layer = 2;
      const distFromCenter = 26.0 + rand() * 22.0;
      x = side * distFromCenter;
      scale = 1.15 + rand() * 0.78;
      leanX = (rand() - 0.5) * 0.05;
    } else {
      layer = 3;
      const distFromCenter = 6.8 + rand() * 3.0;
      x = side * distFromCenter;
      scale = 0.96 + rand() * 0.42;
      leanX = -side * (0.025 + rand() * 0.045);
    }

    // Subtle organic sine-wave meander of the central sunlit clearing
    const clearingShift = Math.sin(z * 0.028) * 2.4;
    x += clearingShift;

    const variant = Math.floor(rand() * 4);
    const rotY = rand() * Math.PI * 2;
    const leanZ = (rand() - 0.5) * 0.08;
    const trunkRadius = (0.36 + rand() * 0.24) * scale;
    const isBirch = rand() < 0.42;
    const swayPhase = rand() * Math.PI * 2;

    trees.push({
      id: i,
      x,
      z,
      scale,
      variant,
      rotY,
      leanX,
      leanZ,
      trunkRadius,
      isBirch,
      layer,
      swayPhase,
    });
  }

  return {
    trees,
    corridorLength,
  };
}

/**
 * Evaluate gentle obstacle-avoidance lateral force from nearby corridor trees
 * ahead of the eagle so the bird weaves gracefully around trunks without jolts.
 */
export function computeTreeAvoidance(eagleX, eagleZ, speed, corridor) {
  let pushX = 0;
  if (!corridor || !corridor.trees) return 0;

  const lookAhead = clamp(speed * 1.45, 11, 24);
  const trees = corridor.trees;

  for (let i = 0; i < trees.length; i++) {
    const t = trees[i];
    // Trees ahead have t.z < eagleZ (eagle flies toward -Z)
    const dz = eagleZ - t.z;
    if (dz < -1.2 || dz > lookAhead) continue;

    const clearance = t.trunkRadius + 2.65;
    const dx = eagleX - t.x;
    const absDx = Math.abs(dx);
    if (absDx >= clearance) continue;

    const lateralProximity = 1 - absDx / clearance;
    const forwardWeight = dz < 0 ? 0.5 : Math.pow(1 - dz / lookAhead, 1.35);
    const dir = dx >= 0 ? 1 : -1;
    // Slight preference to steer toward corridor center if dead-on
    const safeDir = absDx < 0.25 ? (eagleX >= 0 ? -1 : 1) : dir;
    pushX += safeDir * lateralProximity * lateralProximity * forwardWeight * 2.2;
  }

  return clamp(pushX, -1.25, 1.25);
}

/**
 * Create the Winter Eagle flight simulation controller.
 */
export function createEagleFlightController(options = {}) {
  const corridor = options.corridor ?? generateCorridorTrees(112, 220, 4219);
  let profile = GUIDANCE_PROFILES[options.profile] ?? GUIDANCE_PROFILES.balanced;

  const state = {
    // World position (eagle flies steadily into -Z along the endless birch canopy)
    x: 0,
    y: CORRIDOR_LIMITS.cruiseAltitudeY,
    z: 0,

    // Velocity & aerodynamics
    vx: 0,
    vy: 0,
    speed: CORRIDOR_LIMITS.cruiseSpeed,

    // Orientation (radians)
    yaw: 0,       // heading deviation from -Z (positive = turning left / -X)
    pitch: 0.02,  // nose up (+), nose down (-)
    roll: 0,      // bank angle (positive = right wing down / banking right)

    // User raw directional suggestion ([-1, 1]) & active flag
    rawIntentX: 0,
    rawIntentY: 0,
    rawActive: false,
    rawSource: 'idle', // 'idle' | 'pointer' | 'hands-single' | 'hands-wingspan'
    inputIdleTime: 0,

    // Delayed perception layers (creates "directional, not immediate intent")
    gazeX: 0,        // eagle looks toward intent first (~0.32s)
    gazeY: 0,
    feltIntentX: 0,  // softened aerodynamic intent (~1.35s)
    feltIntentY: 0,

    // Wingbeat & soar biomechanics
    wingState: 'soaring', // 'soaring' | 'flapping' | 'stooping' | 'thermal'
    flapEnergy: 0,        // 0 = pure glide, 1 = full majestic wingbeat envelope
    flapPhase: 0,         // radians of wingbeat cycle
    flapBeatsRemaining: 0,
    flapCooldown: 1.8,
    wingFlex: 0.35,       // aerodynamic upward bend of primary feathers (0..1)
    wingTuck: 0,          // 0 = broad soaring span, 1 = sleek high-speed dive tuck
    tailSpread: 0.45,     // 0.25 narrow dive .. 1.0 wide flare/thermal fan
    tailTwist: 0,         // rudder roll bias

    // Thermal & atmospheric state
    thermalBoost: 0,      // 0..1 active updraft swell
    thermalCooldown: 0,
    turbulence: 0,
    time: 0,
    distanceFlown: 0,

    // Events emitted on this step (consumed by audio / UI)
    phaseLabel: 'Soaring · riding mist',
    liftMeter: 0.56,
  };

  function setProfile(profileId) {
    if (GUIDANCE_PROFILES[profileId]) {
      profile = GUIDANCE_PROFILES[profileId];
    }
    return profile.id;
  }

  function setDirectionalIntent(nx, ny, active = true, source = 'pointer') {
    state.rawIntentX = clamp(Number.isFinite(nx) ? nx : 0, -1, 1);
    state.rawIntentY = clamp(Number.isFinite(ny) ? ny : 0, -1, 1);
    state.rawActive = Boolean(active);
    state.rawSource = active ? source : 'idle';
    if (active) {
      state.inputIdleTime = 0;
    }
  }

  function clearIntent() {
    state.rawActive = false;
    state.rawSource = 'idle';
  }

  /**
   * Invite a serene upward thermal spiral with 2-3 majestic slow wingbeats.
   */
  function triggerThermalLift(strength = 1.0) {
    const s = clamp(strength, 0.35, 1.35);
    state.thermalBoost = Math.max(state.thermalBoost, 0.85 * s);
    state.flapBeatsRemaining = Math.max(state.flapBeatsRemaining, s > 0.8 ? 3 : 2);
    state.flapCooldown = 0;
    return true;
  }

  /**
   * Gently invite a single deliberate wingbeat (e.g., tap or subtle hand lift).
   */
  function requestWingbeat(beats = 2) {
    if (state.flapCooldown <= 0.15 || state.flapBeatsRemaining === 0) {
      state.flapBeatsRemaining = Math.max(state.flapBeatsRemaining, clamp(Math.round(beats), 1, 4));
      state.flapCooldown = 0;
      return true;
    }
    return false;
  }

  /**
   * Smoothly recenter flight back into the sunlit corridor nave.
   */
  function recenterCorridor() {
    state.rawIntentX = 0;
    state.rawIntentY = 0.08;
    state.rawActive = false;
    state.thermalBoost = Math.max(state.thermalBoost, 0.35);
  }

  function update(dt) {
    const safeDt = clamp(Number.isFinite(dt) ? dt : 1 / 60, 0.001, 0.05);
    state.time += safeDt;
    const events = [];

    if (!state.rawActive) {
      state.inputIdleTime += safeDt;
      // Gently decay stale raw intent back toward neutral when user releases input
      const decay = expAlpha(safeDt, 1.4);
      state.rawIntentX += (0 - state.rawIntentX) * decay;
      state.rawIntentY += (0 - state.rawIntentY) * decay;
    }

    // 1. Organic autonomous thermal-meander so the eagle always feels alive
    const t = state.time;
    const wanderX =
      (Math.sin(t * 0.27) * 0.55 + Math.sin(t * 0.61 + 1.3) * 0.35 + Math.cos(t * 0.14) * 0.25) *
      profile.wanderStrength;
    const wanderY =
      (Math.sin(t * 0.21 + 0.7) * 0.32 + Math.cos(t * 0.43) * 0.18) * profile.wanderStrength;

    // Gentle sunlit-corridor centering bias when drifting near outer birch wall
    const clearingCenter = Math.sin(state.z * 0.028) * 2.4;
    const offsetFromClearing = state.x - clearingCenter;
    const wallSoftBias =
      Math.abs(offsetFromClearing) > 5.5
        ? -Math.sign(offsetFromClearing) * clamp((Math.abs(offsetFromClearing) - 5.5) / 5.5, 0, 1.1)
        : 0;

    // 2. Stage 1 Perception: Gaze turns first toward user's suggested direction (~0.32s)
    const targetGazeX = state.rawActive
      ? state.rawIntentX * 0.92 + wanderX * 0.25
      : wanderX * 0.85;
    const targetGazeY = state.rawActive
      ? state.rawIntentY * 0.85 + wanderY * 0.25
      : wanderY * 0.7;

    const gazeAlpha = expAlpha(safeDt, 0.34);
    state.gazeX += (targetGazeX - state.gazeX) * gazeAlpha;
    state.gazeY += (targetGazeY - state.gazeY) * gazeAlpha;

    // 3. Stage 2 Delayed Intent Integration (directional, NOT immediate!)
    // Notice how intent filters slowly through profile.intentTau before touching bank/pitch
    const blendedTargetX = clamp(
      state.rawIntentX * profile.intentStrength + wanderX * (state.rawActive ? 0.35 : 1.0),
      -1,
      1
    );
    const blendedTargetY = clamp(
      state.rawIntentY * profile.intentStrength + wanderY * (state.rawActive ? 0.35 : 1.0),
      -1,
      1
    );

    const intentAlpha = expAlpha(safeDt, profile.intentTau);
    state.feltIntentX += (blendedTargetX - state.feltIntentX) * intentAlpha;
    state.feltIntentY += (blendedTargetY - state.feltIntentY) * intentAlpha;

    // 4. Autonomous tree trunk avoidance (smooth self-preservation)
    const avoidX = computeTreeAvoidance(state.x, state.z, state.speed, corridor);

    // 5. Aerodynamic Bank & Pitch Targets
    // Positive rawIntentX = steer right -> bank right (positive roll) -> move +X
    const combinedSteerX = clamp(state.feltIntentX + wallSoftBias * 0.72 + avoidX * 0.78, -1.15, 1.15);
    const targetRoll = clamp(combinedSteerX * profile.maxBank, -profile.maxBank, profile.maxBank);

    // Altitude envelope soft floor/ceiling protection
    let altitudeBiasY = 0;
    if (state.y < CORRIDOR_LIMITS.minAltitudeY + 2.0) {
      altitudeBiasY = clamp((CORRIDOR_LIMITS.minAltitudeY + 2.0 - state.y) * 0.42, 0, 0.85);
    } else if (state.y > CORRIDOR_LIMITS.maxAltitudeY - 2.2) {
      altitudeBiasY = -clamp((state.y - (CORRIDOR_LIMITS.maxAltitudeY - 2.2)) * 0.38, 0, 0.8);
    } else if (!state.rawActive && state.inputIdleTime > 3.5) {
      // Gently gravitate near scenic canopy cruise height when untouched
      altitudeBiasY = clamp((CORRIDOR_LIMITS.cruiseAltitudeY - state.y) * 0.08, -0.25, 0.25);
    }

    const thermalPitchAdd = state.thermalBoost * 0.22;
    const targetPitch = clamp(
      (state.feltIntentY * 0.34) + altitudeBiasY * 0.3 + thermalPitchAdd,
      -0.36,
      0.34
    );

    // Smoothly roll and pitch with aerodynamic damping
    const bankAlpha = expAlpha(safeDt, profile.bankTau);
    const pitchAlpha = expAlpha(safeDt, profile.pitchTau);
    state.roll += (targetRoll - state.roll) * bankAlpha;
    state.pitch += (targetPitch - state.pitch) * pitchAlpha;

    // 6. Banked-Turn Aerodynamics:
    // Lift tilts with roll -> generates lateral acceleration & coordinated yaw!
    const bankTurnRate = Math.sin(state.roll) * 0.88;
    const targetYaw = clamp(-state.roll * 0.42, -0.46, 0.46);
    state.yaw += (targetYaw - state.yaw) * expAlpha(safeDt, 0.65);

    // Gravity/energy exchange: pitching down accelerates into a sleek stoop; climbing trades airspeed
    const pitchSpeedEffect = -Math.sin(state.pitch) * 7.8;
    const flapThrust = state.flapEnergy * 2.9;
    const thermalEnergy = state.thermalBoost * 1.4;
    const dragToCruise = (CORRIDOR_LIMITS.cruiseSpeed - state.speed) * 0.52;
    state.speed = clamp(
      state.speed + (pitchSpeedEffect + flapThrust + thermalEnergy + dragToCruise) * safeDt,
      CORRIDOR_LIMITS.minSpeed,
      CORRIDOR_LIMITS.maxSpeed
    );

    // Lateral velocity follows the banked lift vector with silky inertia
    const targetVx = bankTurnRate * state.speed * 0.72 + avoidX * 2.2;
    state.vx += (targetVx - state.vx) * expAlpha(safeDt, 0.58);

    // Vertical velocity from pitch + thermal updraft + active wingbeat lift
    const flapLift = state.flapEnergy * (0.95 + 0.55 * Math.max(0, Math.sin(state.flapPhase - 0.5)));
    const targetVy =
      Math.sin(state.pitch) * state.speed * 0.62 +
      state.thermalBoost * 2.4 +
      flapLift * 0.85;
    state.vy += (targetVy - state.vy) * expAlpha(safeDt, 0.55);

    // Integrate world position
    state.x = clamp(state.x + state.vx * safeDt, -CORRIDOR_LIMITS.maxLateralX, CORRIDOR_LIMITS.maxLateralX);
    state.y = clamp(state.y + state.vy * safeDt, CORRIDOR_LIMITS.minAltitudeY, CORRIDOR_LIMITS.maxAltitudeY);
    const forwardDz = state.speed * Math.cos(state.pitch) * safeDt;
    state.z -= forwardDz;
    state.distanceFlown += forwardDz;

    // Recycle trees seamlessly behind the camera far ahead into the silver mist
    if (corridor && corridor.trees) {
      const len = corridor.corridorLength;
      const recycleBehind = state.z + 24;
      for (let i = 0; i < corridor.trees.length; i++) {
        const tree = corridor.trees[i];
        if (tree.z > recycleBehind) {
          tree.z -= len;
          // Shift gently to track the continuing meandering clearing
          const oldShift = Math.sin((tree.z + len) * 0.028) * 2.4;
          const newShift = Math.sin(tree.z * 0.028) * 2.4;
          tree.x += newShift - oldShift;
        }
      }
    }

    // 7. Natural Wingbeat & Soaring State Machine
    state.thermalBoost = Math.max(0, state.thermalBoost - safeDt * 0.24);
    state.flapCooldown = Math.max(0, state.flapCooldown - safeDt);

    // Trigger natural slow majestic wingbeats when climbing steeply, slow, or periodically to maintain glide
    const needsClimbPower = state.pitch > 0.14 && state.speed < 11.4;
    const lowAirspeed = state.speed < 9.5;
    const periodicStretch = state.flapCooldown <= 0 && state.pitch > -0.06 && Math.sin(t * 0.35) > 0.92;

    if (state.flapBeatsRemaining <= 0 && state.flapCooldown <= 0) {
      if (needsClimbPower || lowAirspeed) {
        state.flapBeatsRemaining = 2;
      } else if (periodicStretch) {
        state.flapBeatsRemaining = 1;
      }
    }

    const prevSin = Math.sin(state.flapPhase);
    if (state.flapBeatsRemaining > 0) {
      // Eagles flap slowly & powerfully (~1.65 Hz = 10.4 rad/s)
      const beatOmega = 8.4 + clamp((12 - state.speed) * 0.35, 0, 1.8);
      state.flapPhase += beatOmega * safeDt;
      state.flapEnergy += (1 - state.flapEnergy) * expAlpha(safeDt, 0.22);

      const curSin = Math.sin(state.flapPhase);
      // Downstroke audio cue right as wing sweeps downward past horizontal
      if (prevSin >= 0 && curSin < 0 && state.flapEnergy > 0.35) {
        events.push('wingbeat');
      }

      if (state.flapPhase >= Math.PI * 2) {
        state.flapPhase -= Math.PI * 2;
        state.flapBeatsRemaining = Math.max(0, state.flapBeatsRemaining - 1);
        if (state.flapBeatsRemaining === 0) {
          state.flapCooldown = 3.2 + (Math.sin(t * 1.7) * 0.5 + 0.5) * 3.8;
        }
      }
    } else {
      // Smoothly return wings to poised soaring dihedral
      state.flapEnergy += (0 - state.flapEnergy) * expAlpha(safeDt, 0.45);
      // Settle flapPhase gently toward 0 so transitions never snap
      if (state.flapEnergy < 0.03) {
        state.flapPhase = 0;
      } else {
        state.flapPhase += 5.5 * safeDt;
        if (state.flapPhase >= Math.PI * 2) state.flapPhase -= Math.PI * 2;
      }
    }

    // Occasional distant eagle call on strong thermal lift
    state.thermalCooldown = Math.max(0, state.thermalCooldown - safeDt);
    if (state.thermalBoost > 0.62 && state.thermalCooldown <= 0) {
      events.push('thermal-call');
      state.thermalCooldown = 10.5;
    }

    // 8. Secondary Feather Biomechanics
    const speedNorm = clamp(
      (state.speed - CORRIDOR_LIMITS.minSpeed) / (CORRIDOR_LIMITS.maxSpeed - CORRIDOR_LIMITS.minSpeed),
      0,
      1
    );
    const bankLoad = Math.abs(state.roll) / profile.maxBank;
    // Slight organic micro-turbulence in winter canopy gusts
    state.turbulence =
      (Math.sin(t * 3.1) * 0.5 + Math.sin(t * 7.4 + 0.8) * 0.3 + Math.cos(t * 11.2) * 0.2) *
      (0.35 + speedNorm * 0.65);

    const targetTuck = clamp(
      (speedNorm - 0.52) * 1.45 + Math.max(0, -state.pitch - 0.08) * 1.6,
      0,
      0.85
    );
    state.wingTuck += (targetTuck - state.wingTuck) * expAlpha(safeDt, 0.45);

    const targetFlex = clamp(
      0.28 + bankLoad * 0.48 + state.thermalBoost * 0.32 + state.flapEnergy * 0.25 + state.turbulence * 0.06,
      0.12,
      1.0
    );
    state.wingFlex += (targetFlex - state.wingFlex) * expAlpha(safeDt, 0.25);

    const targetTailSpread = clamp(
      0.42 + bankLoad * 0.34 + state.thermalBoost * 0.38 + Math.max(0, state.pitch) * 0.45 - state.wingTuck * 0.38,
      0.2,
      1.0
    );
    state.tailSpread += (targetTailSpread - state.tailSpread) * expAlpha(safeDt, 0.35);
    state.tailTwist += (state.roll * 0.55 - state.tailTwist) * expAlpha(safeDt, 0.28);

    // 9. Human-readable calm state & lift meter for Controls drawer
    if (state.thermalBoost > 0.35) {
      state.wingState = 'thermal';
      state.phaseLabel = 'Thermal · riding silver updraft';
    } else if (state.flapEnergy > 0.35) {
      state.wingState = 'flapping';
      state.phaseLabel = 'Climbing · slow majestic beats';
    } else if (state.wingTuck > 0.38 || state.pitch < -0.14) {
      state.wingState = 'stooping';
      state.phaseLabel = 'Gliding · sleek winter stoop';
    } else if (bankLoad > 0.36) {
      state.wingState = 'soaring';
      state.phaseLabel = state.roll > 0 ? 'Banking right · carving mist' : 'Banking left · carving mist';
    } else {
      state.wingState = 'soaring';
      state.phaseLabel = 'Soaring · silent canopy drift';
    }

    state.liftMeter = clamp(
      0.22 +
        ((state.y - CORRIDOR_LIMITS.minAltitudeY) /
          (CORRIDOR_LIMITS.maxAltitudeY - CORRIDOR_LIMITS.minAltitudeY)) *
          0.48 +
        state.thermalBoost * 0.28 +
        speedNorm * 0.14,
      0.08,
      1.0
    );

    return events;
  }

  return {
    state,
    corridor,
    get profile() {
      return profile;
    },
    setProfile,
    setDirectionalIntent,
    clearIntent,
    triggerThermalLift,
    requestWingbeat,
    recenterCorridor,
    update,
  };
}
