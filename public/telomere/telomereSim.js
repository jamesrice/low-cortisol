/**
 * Pure Biophysical Simulation for the Human Telomere T-Loop,
 * Shelterin Protein Complexes (TRF2, POT1-TPP1), and Telomerase RNP (hTERT/hTR).
 *
 * Zero Three.js / DOM dependencies so all geometry, elastic chromatin stretch physics,
 * docking proximity, and lighting interpolation can be deterministically unit-tested.
 */

export const REPEAT_SEQUENCE = ['T', 'T', 'A', 'G', 'G', 'G'];
export const COMPLEMENT_BASE = {
  T: 'A',
  A: 'T',
  G: 'C',
  C: 'G',
};

export const LIGHTING_MOODS = {
  drift: {
    id: 'drift',
    label: 'Drift',
    description: 'Slow shifting bioluminescent cycle',
  },
  cryo: {
    id: 'cryo',
    label: 'Cryo',
    description: 'Abyssal cryo-EM cyan & teal',
  },
  fluorescence: {
    id: 'fluorescence',
    label: 'Halo',
    description: 'Deep-field violet & emerald fluorescence',
  },
  solarium: {
    id: 'solarium',
    label: 'ATP',
    description: 'Warm bioluminescent amber & platinum',
  },
};

export const LIGHTING_PALETTES = [
  {
    name: 'cryo',
    bg: [0x04 / 255, 0x09 / 255, 0x13 / 255],
    key: [0x90 / 255, 0xe8 / 255, 0xff / 255],
    rim: [0x2d / 255, 0xd4 / 255, 0xbf / 255],
    fill: [0x3b / 255, 0x62 / 255, 0x99 / 255],
    accentHex: '#67e8f9',
  },
  {
    name: 'fluorescence',
    bg: [0x09 / 255, 0x06 / 255, 0x14 / 255],
    key: [0xd8 / 255, 0xc8 / 255, 0xff / 255],
    rim: [0x38 / 255, 0xf2 / 255, 0xc2 / 255],
    fill: [0x6e / 255, 0x45 / 255, 0xb8 / 255],
    accentHex: '#a78bfa',
  },
  {
    name: 'solarium',
    bg: [0x0c / 255, 0x09 / 255, 0x07 / 255],
    key: [0xf8 / 255, 0xcf / 255, 0x8b / 255],
    rim: [0x5e / 255, 0xd4 / 255, 0xf7 / 255],
    fill: [0x8c / 255, 0x56 / 255, 0x28 / 255],
    accentHex: '#f6c478',
  },
];

export const MOLECULAR_ELEMENT_DEFS = {
  trf2: {
    id: 'trf2',
    name: 'TRF2 Dimer',
    role: 'T-Loop Architect',
    dockSiteId: 'tloop-junction',
    homePos: [-1.92, 0.92, 0.25],
    colorHex: '#6ce5e8',
    dockMessage: 'TRF2 dimer locked — duplex T-loop arch stabilized against ATM damage response.',
    pickupMessage: 'Holding TRF2 dimer · guide to the duplex T-loop arch.',
  },
  pot1: {
    id: 'pot1',
    name: 'POT1–TPP1',
    role: '3′ Overhang Cap',
    dockSiteId: 'overhang-cap',
    homePos: [1.92, 0.82, 0.28],
    colorHex: '#f6ca7c',
    dockMessage: 'POT1–TPP1 docked — 3′ G-overhang capped & TEL-patch beacon active.',
    pickupMessage: 'Holding POT1–TPP1 · place along the exposed 3′ G-overhang.',
  },
  telomerase: {
    id: 'telomerase',
    name: 'Telomerase RNP',
    role: 'hTERT + hTR Elongase',
    dockSiteId: 'terminus-catalytic',
    homePos: [0.22, -1.28, 0.55],
    colorHex: '#b996ff',
    dockMessage: 'Telomerase engaged — synthesizing fresh 5′-TTAGGG-3′ telomeric repeats.',
    pickupMessage: 'Holding Telomerase RNP · dock at the 3′ terminus to extend TTAGGG.',
  },
};

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function lerp3(a, b, t) {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

/**
 * Computes smoothly interpolated dramatic ambient lighting colors for the given mood & time.
 */
export function sampleAmbientLighting(moodId, elapsed) {
  if (moodId === 'cryo') return { ...LIGHTING_PALETTES[0] };
  if (moodId === 'fluorescence') return { ...LIGHTING_PALETTES[1] };
  if (moodId === 'solarium') return { ...LIGHTING_PALETTES[2] };

  // Dreamy 48-second continuous drift across all 3 cryo/fluorescence/solarium palettes
  const cycle = ((elapsed / 16) % LIGHTING_PALETTES.length + LIGHTING_PALETTES.length) % LIGHTING_PALETTES.length;
  const idxA = Math.floor(cycle);
  const idxB = (idxA + 1) % LIGHTING_PALETTES.length;
  const frac = cycle - idxA;
  // Smoothstep easing so each mood lingers serenely before drifting onward
  const smooth = frac * frac * (3 - 2 * frac);

  const a = LIGHTING_PALETTES[idxA];
  const b = LIGHTING_PALETTES[idxB];

  return {
    name: 'drift',
    bg: lerp3(a.bg, b.bg, smooth),
    key: lerp3(a.key, b.key, smooth),
    rim: lerp3(a.rim, b.rim, smooth),
    fill: lerp3(a.fill, b.fill, smooth),
    accentHex: smooth < 0.5 ? a.accentHex : b.accentHex,
  };
}

/**
 * Evaluates a point on the 3D human telomere T-loop lariat centerline for parameter u in [0, 1].
 *
 * - u in [0.00 .. 0.30]: Upstream double-stranded telomeric stem entering from bottom-left
 * - u in [0.30 .. 0.84]: Sweeping protective T-loop arch curving through upper 3D space
 * - u in [0.84 .. 1.00]: Single-stranded 3′ G-rich overhang tucking into the D-loop junction
 *
 * Elastic stretching (`stretchOffset`, `stretchFocusU`, `stretchStrain`) smoothly pulls and
 * uncoils the lariat around the user's traction point while keeping the upstream chromosome root anchored.
 */
export function evaluateTelomerePoint(u, state, elapsed = 0) {
  const t = clamp(u, 0, 1);

  // Base graceful 3D lariat curve (chromatin stem + protective T-loop + D-loop invasion tail)
  let x = 0;
  let y = 0;
  let z = 0;

  if (t < 0.28) {
    // Entering double-stranded chromosome stem from lower-left toward the D-loop junction
    const s = t / 0.28;
    x = lerp(-2.35, -0.52, s);
    y = lerp(-1.18, -0.18, s) + Math.sin(s * Math.PI) * 0.14;
    z = lerp(-0.48, 0.08, s);
  } else {
    // Sweeping T-loop arch -> curves up-right, arches overhead, loops back into the D-loop invasion zone
    const loopFrac = (t - 0.28) / 0.72; // 0..1 around the lariat
    const ang = -Math.PI * 0.82 + loopFrac * Math.PI * 1.98;
    const radX = 1.18 + Math.sin(loopFrac * Math.PI) * 0.18;
    const radY = 0.96 + Math.cos(loopFrac * Math.PI * 2) * 0.06;

    // Slight spiral offset in Z so the 3′ overhang visibly tucks alongside the duplex junction (D-loop!)
    const spiralTighten = loopFrac > 0.78 ? (loopFrac - 0.78) / 0.22 : 0;
    const effRadX = radX * (1 - spiralTighten * 0.28);
    const effRadY = radY * (1 - spiralTighten * 0.24);

    x = 0.34 + Math.cos(ang) * effRadX;
    y = 0.26 + Math.sin(ang) * effRadY;
    z = Math.sin(loopFrac * Math.PI * 2) * 0.44 + spiralTighten * 0.22;

    // Subtle biological elongation along the 3′ tail as Telomerase synthesizes new TTAGGG repeats
    if (loopFrac > 0.72 && state.repeatsSynthesized > 0) {
      const ext = Math.min(0.45, state.repeatsSynthesized * 0.055) * ((loopFrac - 0.72) / 0.28);
      x += Math.cos(ang + 0.5) * ext;
      y += Math.sin(ang + 0.5) * ext * 0.65;
      z += ext * 0.45;
    }
  }

  // Gentle organic Brownian breathing in the nuclear fluid
  const rootAnchor = Math.min(1, t / 0.22); // root stem stays gently anchored
  const breath = rootAnchor * 0.045;
  x += Math.sin(elapsed * 0.75 + t * 5.2) * breath;
  y += Math.cos(elapsed * 0.62 + t * 4.4) * breath;
  z += Math.sin(elapsed * 0.54 + t * 3.8) * breath * 0.85;

  // Apply real-time elastic chromatin stretching (Gaussian falloff from user grab point + D-loop uncoiling)
  const stretch = state.stretchOffset;
  if (stretch && (Math.abs(stretch[0]) > 1e-4 || Math.abs(stretch[1]) > 1e-4 || Math.abs(stretch[2]) > 1e-4)) {
    const du = t - state.stretchFocusU;
    const bell = Math.exp(-(du * du) / 0.085) * rootAnchor;
    x += stretch[0] * bell;
    y += stretch[1] * bell;
    z += stretch[2] * bell;

    // Stretching opens the 3′ overhang slightly outward from the D-loop (exposing the Telomerase site!)
    if (t > 0.78) {
      const tailFactor = (t - 0.78) / 0.22;
      const openLift = state.stretchStrain * 0.42 * tailFactor;
      x += openLift * 0.45;
      y -= openLift * 0.52;
      z += openLift * 0.68;
    }
  }

  return [x, y, z];
}

/**
 * Computes current 3D docking target positions directly anchored to live points on the telomere!
 */
export function computeDockSitePositions(state, elapsed = 0) {
  // Spaced cleanly around the lariat so all 3 docked cryo-EM complexes read without overlap!
  const duplexArchPt = evaluateTelomerePoint(0.56, state, elapsed);
  const overhangPt = evaluateTelomerePoint(0.86, state, elapsed);
  const terminusPt = evaluateTelomerePoint(0.98, state, elapsed);

  return {
    'tloop-junction': [duplexArchPt[0] + 0.08, duplexArchPt[1] + 0.08, duplexArchPt[2] + 0.24],
    'overhang-cap': [overhangPt[0] - 0.14, overhangPt[1] + 0.16, overhangPt[2] + 0.24],
    'terminus-catalytic': [terminusPt[0] - 0.06, terminusPt[1] - 0.18, terminusPt[2] + 0.3],
  };
}

/**
 * Creates the pure interactive telomere biophysical simulation controller.
 */
export function createTelomereSim() {
  /** @type {Record<string, { id: string; name: string; role: string; dockSiteId: string; pos: number[]; vel: number[]; homePos: number[]; docked: boolean; grabbed: boolean; dockPulse: number; proximity: number }>} */
  const elements = {};
  for (const [id, def] of Object.entries(MOLECULAR_ELEMENT_DEFS)) {
    elements[id] = {
      id,
      name: def.name,
      role: def.role,
      dockSiteId: def.dockSiteId,
      pos: [...def.homePos],
      vel: [0, 0, 0],
      homePos: [...def.homePos],
      docked: false,
      grabbed: false,
      dockPulse: 0,
      proximity: 0, // 0..1 proximity to its valid biological docking site while carried
    };
  }

  const state = {
    lightingMood: 'drift',
    // Elastic DNA stretch state
    stretching: false,
    stretchFocusU: 0.68,
    stretchTarget: [0, 0, 0],
    stretchOffset: [0, 0, 0],
    stretchVel: [0, 0, 0],
    stretchStrain: 0, // 0..1 normalized elastic tension
    // Carried protein complex id (null if none)
    carriedElementId: null,
    // Biological metrics
    repeatsSynthesized: 0,
    catalyticWave: 0, // 0..1 bioluminescent synthesis wave along the 3′ tail
    catalyticTimer: 0,
    shelterinIntegrity: 0.28, // baseline naked T-loop; rises to 1.0 when TRF2 + POT1 docked
    dLoopAperture: 0.18, // 0..1 openness of the D-loop invasion zone
    elements,
  };

  function setLightingMood(moodId) {
    if (!LIGHTING_MOODS[moodId]) return false;
    state.lightingMood = moodId;
    return true;
  }

  function beginStretch(focusU = 0.68) {
    state.stretching = true;
    state.stretchFocusU = clamp(focusU, 0.24, 0.96);
  }

  function updateStretch(dx, dy, dz = 0) {
    if (!state.stretching) return;
    // Clamp max elastic traction so the DNA feels supple and strong without breaking
    const maxPull = 1.25;
    const len = Math.hypot(dx, dy, dz);
    const scale = len > maxPull ? maxPull / len : 1;
    state.stretchTarget[0] = dx * scale;
    state.stretchTarget[1] = dy * scale;
    state.stretchTarget[2] = dz * scale;
  }

  function endStretch() {
    state.stretching = false;
    state.stretchTarget[0] = 0;
    state.stretchTarget[1] = 0;
    state.stretchTarget[2] = 0;
  }

  function grabElement(id) {
    const el = state.elements[id];
    if (!el) return null;
    // Release any previously carried element first
    if (state.carriedElementId && state.carriedElementId !== id) {
      releaseElement(state.carriedElementId);
    }
    const wasDocked = el.docked;
    el.docked = false;
    el.grabbed = true;
    state.carriedElementId = id;
    return {
      element: el,
      wasDocked,
      message: MOLECULAR_ELEMENT_DEFS[id].pickupMessage,
    };
  }

  function moveElement(id, x, y, z, elapsed = 0) {
    const el = state.elements[id];
    if (!el || !el.grabbed) return { proximity: 0, nearDock: false };

    el.pos[0] = clamp(x, -3.2, 3.2);
    el.pos[1] = clamp(y, -2.2, 2.2);
    el.pos[2] = clamp(z, -1.6, 1.8);

    const sites = computeDockSitePositions(state, elapsed);
    const target = sites[el.dockSiteId];
    const dist = Math.hypot(el.pos[0] - target[0], el.pos[1] - target[1], el.pos[2] - target[2]);
    // Guidance proximity field starts responding within 2.4 units, peaks within 0.58 units
    const proximity = clamp(1 - (dist - 0.35) / 2.05, 0, 1);
    el.proximity = proximity;

    return {
      dist,
      proximity,
      nearDock: dist < 0.72,
      target,
    };
  }

  function releaseElement(id, elapsed = 0) {
    const el = state.elements[id];
    if (!el) return { dockedNow: false, repeatsAdded: 0, message: null };

    el.grabbed = false;
    if (state.carriedElementId === id) state.carriedElementId = null;

    const sites = computeDockSitePositions(state, elapsed);
    const target = sites[el.dockSiteId];
    const dist = Math.hypot(el.pos[0] - target[0], el.pos[1] - target[1], el.pos[2] - target[2]);

    // Generous magnetic capture radius so both touch & mid-air webcam placement feel silky and rewarding!
    if (dist < 0.88) {
      el.docked = true;
      el.dockPulse = 1.0;
      el.proximity = 1.0;
      el.pos[0] = target[0];
      el.pos[1] = target[1];
      el.pos[2] = target[2];

      let repeatsAdded = 0;
      if (id === 'telomerase') {
        repeatsAdded = state.elements.pot1.docked ? 2 : 1; // POT1-TPP1 TEL-patch boosts processivity!
        state.repeatsSynthesized += repeatsAdded;
        state.catalyticWave = 1.0;
        state.catalyticTimer = 0;
      }

      const def = MOLECULAR_ELEMENT_DEFS[id];
      const bonusNote =
        id === 'telomerase' && state.elements.pot1.docked
          ? ` (+${repeatsAdded} TTAGGG repeats · boosted by TPP1 TEL-patch)`
          : id === 'telomerase'
            ? ` (+${repeatsAdded} TTAGGG repeat synthesized)`
            : '';

      return {
        dockedNow: true,
        repeatsAdded,
        message: `${def.dockMessage}${bonusNote}`,
      };
    }

    el.proximity = 0;
    return { dockedNow: false, repeatsAdded: 0, message: null };
  }

  /** Programmatic helper for Controls buttons: gently dock all Shelterin + Telomerase or trigger a synthesis pulse. */
  function dockElementDirectly(id, elapsed = 0) {
    const el = state.elements[id];
    if (!el) return { dockedNow: false, repeatsAdded: 0, message: null };
    const sites = computeDockSitePositions(state, elapsed);
    const target = sites[el.dockSiteId];
    el.grabbed = false;
    if (state.carriedElementId === id) state.carriedElementId = null;
    el.pos[0] = target[0];
    el.pos[1] = target[1];
    el.pos[2] = target[2];
    return releaseElement(id, elapsed);
  }

  function triggerCatalyticPulse() {
    const boost = state.elements.pot1.docked ? 2 : 1;
    state.repeatsSynthesized += boost;
    state.catalyticWave = 1.0;
    state.elements.telomerase.dockPulse = 1.0;
    return {
      repeatsAdded: boost,
      totalRepeats: state.repeatsSynthesized,
      message: `Telomerase catalytic pulse — +${boost} TTAGGG repeat${boost > 1 ? 's' : ''} added (${state.repeatsSynthesized} total).`,
    };
  }

  function resetComplexes() {
    state.carriedElementId = null;
    for (const el of Object.values(state.elements)) {
      el.docked = false;
      el.grabbed = false;
      el.proximity = 0;
      el.dockPulse = 0;
      el.pos[0] = el.homePos[0];
      el.pos[1] = el.homePos[1];
      el.pos[2] = el.homePos[2];
    }
    endStretch();
  }

  /**
   * Advances damped elastic chromatin physics, protein floating/docking tracking,
   * Shelterin integrity, and autonomous catalytic pulses.
   */
  function step(dt, elapsed = 0) {
    const safeDt = clamp(dt, 0.001, 0.05);
    const events = {
      autoSynthesis: false,
      stretchSpeed: 0,
      guidanceProximity: 0,
    };

    // 1. Damped harmonic spring-mass integration for elastic DNA stretching
    const stiffness = state.stretching ? 26.0 : 14.5;
    const damping = state.stretching ? 7.8 : 5.2;
    let speedSq = 0;
    for (let i = 0; i < 3; i++) {
      const force = (state.stretchTarget[i] - state.stretchOffset[i]) * stiffness - state.stretchVel[i] * damping;
      state.stretchVel[i] += force * safeDt;
      state.stretchOffset[i] += state.stretchVel[i] * safeDt;
      speedSq += state.stretchVel[i] * state.stretchVel[i];
    }
    events.stretchSpeed = Math.sqrt(speedSq);
    const stretchMag = Math.hypot(state.stretchOffset[0], state.stretchOffset[1], state.stretchOffset[2]);
    state.stretchStrain = clamp(stretchMag / 1.15, 0, 1);

    // D-loop aperture opens under elastic traction or when Telomerase is actively elongating
    const targetAperture = clamp(
      0.16 + state.stretchStrain * 0.72 + (state.elements.telomerase.docked ? 0.24 : 0) - (state.elements.trf2.docked ? 0.08 : 0),
      0.08,
      1.0
    );
    state.dLoopAperture += (targetAperture - state.dLoopAperture) * Math.min(1, safeDt * 4.5);

    // 2. Decay catalytic fluorescence wave
    state.catalyticWave = Math.max(0, state.catalyticWave - safeDt * 0.55);

    // 3. Update molecular protein elements (smooth docked tracking vs dreamy Brownian float)
    const sites = computeDockSitePositions(state, elapsed);
    let idx = 0;
    for (const el of Object.values(state.elements)) {
      el.dockPulse = Math.max(0, el.dockPulse - safeDt * 1.1);

      if (el.docked) {
        const target = sites[el.dockSiteId];
        const k = Math.min(1, safeDt * 10);
        el.pos[0] += (target[0] - el.pos[0]) * k;
        el.pos[1] += (target[1] - el.pos[1]) * k;
        el.pos[2] += (target[2] - el.pos[2]) * k;
      } else if (!el.grabbed) {
        // Serene Brownian orbit around home station in the nucleoplasm
        const hx = el.homePos[0] + Math.sin(elapsed * 0.45 + idx * 2.1) * 0.16;
        const hy = el.homePos[1] + Math.cos(elapsed * 0.38 + idx * 1.7) * 0.14;
        const hz = el.homePos[2] + Math.sin(elapsed * 0.32 + idx * 2.5) * 0.12;
        const k = Math.min(1, safeDt * 1.9);
        el.pos[0] += (hx - el.pos[0]) * k;
        el.pos[1] += (hy - el.pos[1]) * k;
        el.pos[2] += (hz - el.pos[2]) * k;
        el.proximity = Math.max(0, el.proximity - safeDt * 2.5);
      } else {
        // Carried element updates live guidance proximity!
        const target = sites[el.dockSiteId];
        const dist = Math.hypot(el.pos[0] - target[0], el.pos[1] - target[1], el.pos[2] - target[2]);
        el.proximity = clamp(1 - (dist - 0.35) / 2.05, 0, 1);
        events.guidanceProximity = Math.max(events.guidanceProximity, el.proximity);
      }
      idx += 1;
    }

    // 4. Shelterin protection integrity score (TRF2 + POT1 form the complete cap!)
    let targetIntegrity = 0.25;
    if (state.elements.trf2.docked) targetIntegrity += 0.37;
    if (state.elements.pot1.docked) targetIntegrity += 0.38;
    state.shelterinIntegrity += (targetIntegrity - state.shelterinIntegrity) * Math.min(1, safeDt * 3.5);

    // 5. Periodic serene catalytic synthesis pulse when Telomerase remains docked
    if (state.elements.telomerase.docked) {
      state.catalyticTimer += safeDt;
      const interval = state.elements.pot1.docked ? 6.5 : 9.5;
      if (state.catalyticTimer >= interval) {
        state.catalyticTimer = 0;
        state.repeatsSynthesized += 1;
        state.catalyticWave = 0.85;
        state.elements.telomerase.dockPulse = 0.8;
        events.autoSynthesis = true;
      }
    } else {
      state.catalyticTimer = 0;
    }

    return events;
  }

  return {
    state,
    setLightingMood,
    beginStretch,
    updateStretch,
    endStretch,
    grabElement,
    moveElement,
    releaseElement,
    dockElementDirectly,
    triggerCatalyticPulse,
    resetComplexes,
    step,
  };
}
