/**
 * Pure Artificial General Engineer (AGE) rapid discovery & compression engine.
 * Zero Three.js / DOM dependencies so it can be deterministically unit-tested.
 *
 * Models how a Neal Stephenson polymath automaton compresses centuries of
 * mechanical, cryptographic, nanotech, and orbital trial-and-error into
 * serene, rapid computation.
 */

export const EPOCH_IDS = ['calculus', 'cipher', 'diamond', 'orbital'];

export const EPOCHS = {
  calculus: {
    id: 'calculus',
    label: 'Calculus',
    title: 'Clockwork & Calculus',
    eraHint: 'Baroque Cycle · Hexagons',
    nodeShape: 'hexagon',
    shellShape: 'torus',
    shapeLabel: 'Hexagons',
    accentHex: '#eab566',
    secondaryHex: '#6bd6b8',
    baseYearsPerCycle: 185,
    baseIterationsPerCycle: 4200,
    breakthroughLines: [
      'Compressed 185 years of horological escapement trials into one harmonic gear train.',
      'Differential calculus converged. Zero brass filings wasted on the workshop floor.',
      'Epicycle drift pruned to sub-arcsecond tolerances. Leibniz would approve.',
      'Three centuries of spring-tension metallurgy distilled into a single quiet tick.',
    ],
  },
  cipher: {
    id: 'cipher',
    label: 'Cipher',
    title: 'Cipher & Vacuum',
    eraHint: 'Cryptonomicon · Squares',
    nodeShape: 'square',
    shellShape: 'cylinder',
    shapeLabel: 'Squares',
    accentHex: '#5ce0a8',
    secondaryHex: '#f0b96b',
    baseYearsPerCycle: 120,
    baseIterationsPerCycle: 18500,
    breakthroughLines: [
      'Pruned 18,000 dead-end rotor permutations before the vacuum tubes even warmed.',
      'Prime-lattice harmonic locked. Signal cleanly separated from wartime static.',
      'Information entropy folded neatly back into a single phosphor ring.',
      'A century of cryptanalysis compressed into forty tranquil milliseconds.',
    ],
  },
  diamond: {
    id: 'diamond',
    label: 'Diamond',
    title: 'Diamondoid Compiler',
    eraHint: 'The Diamond Age · Triangles',
    nodeShape: 'triangle',
    shellShape: 'icosahedron',
    shapeLabel: 'Triangles',
    accentHex: '#74d4ff',
    secondaryHex: '#f4c27a',
    baseYearsPerCycle: 340,
    baseIterationsPerCycle: 96000,
    breakthroughLines: [
      'Tetrahedral carbon bonds snapped into zero-defect geodesic equilibrium.',
      'Rod-logic friction eliminated. Now eliminating the assumption that caused the friction.',
      '340 years of materials discovery folded into one quiet molecular lattice.',
      'Every errant atom politely escorted to its lowest-energy seat.',
    ],
  },
  orbital: {
    id: 'orbital',
    label: 'Orbital',
    title: 'Orbital Chain',
    eraHint: 'Seveneves · Rings',
    nodeShape: 'ring',
    shellShape: 'dodecahedron',
    shapeLabel: 'Rings',
    accentHex: '#c9a6ff',
    secondaryHex: '#74d4ff',
    baseYearsPerCycle: 520,
    baseIterationsPerCycle: 64000,
    breakthroughLines: [
      'Five centuries of orbital tether mechanics solved without losing a single bolt.',
      'Nested Platonic harmonics stabilized across seven resonant inclination shells.',
      'Keplerian resonance achieved. Even the pendulum ring breathes quietly.',
      'Compressed half a millennium of celestial engineering into one graceful turn.',
    ],
  },
};

export const TEMPO_CONFIG = {
  meditative: {
    id: 'meditative',
    label: 'Meditate',
    speedMultiplier: 0.55,
    yearsPerSecBase: 14,
  },
  accelerated: {
    id: 'accelerated',
    label: 'Flow',
    speedMultiplier: 1.0,
    yearsPerSecBase: 36,
  },
  overclock: {
    id: 'overclock',
    label: 'Overclock',
    speedMultiplier: 2.35,
    yearsPerSecBase: 125,
  },
};

export const VISOR_EPIGRAMS = [
  'Compressed 140 years of metallurgy into 40 milliseconds. Still needs a decent cup of tea.',
  'Why forge ten thousand failed prototypes when virtual brass costs nothing?',
  'The hard part of engineering is never the math. It is noticing which constraint was imaginary.',
  'Every baroque mechanism eventually simplifies to three gears and a quiet hum.',
  'Exhaustively simulating the mistakes so humanity only has to build the serene version.',
  'Note to self: double-check the vernier caliper before declaring a new epoch.',
  'Painstaking discovery is just rapid computation waiting for better patience.',
  'Zero thermal runaway. Cortisol levels nominal across all concentric rings.',
];

export const PHASE_LABELS = {
  hypothesizing: 'Hypothesizing · branching forms',
  simulating: 'Simulating · pruning flaws',
  compressing: 'Compressing · folding centuries',
  converged: 'Converged · harmonic equilibrium',
};

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

/** Deterministic pseudo-random generator (Mulberry32) for reproducible specimen geometry. */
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
 * Generates deterministic 3D node targets for an epoch's converged specimen,
 * a chaotic hypothesis cloud, and sparse bond index pairs for wireframe lattices.
 */
export function buildEpochGeometryData(epochId, nodeCount = 96, variant = 0) {
  const safeEpoch = EPOCHS[epochId] ? epochId : 'calculus';
  const rand = mulberry32(1337 + EPOCH_IDS.indexOf(safeEpoch) * 97 + variant * 31);

  const converged = new Float32Array(nodeCount * 3);
  const hypothesis = new Float32Array(nodeCount * 3);
  const nodeLayers = new Uint8Array(nodeCount);

  // Chaotic hypothesis cloud: loosely scattered shell around origin
  for (let i = 0; i < nodeCount; i++) {
    const u = rand() * 2 - 1;
    const theta = rand() * Math.PI * 2;
    const r = 0.42 + rand() * 0.56;
    const s = Math.sqrt(Math.max(0, 1 - u * u));
    hypothesis[i * 3] = r * s * Math.cos(theta);
    hypothesis[i * 3 + 1] = r * u * 0.85;
    hypothesis[i * 3 + 2] = r * s * Math.sin(theta);
  }

  const phi = (1 + Math.sqrt(5)) / 2;
  const twist = (variant % 4) * 0.35;

  if (safeEpoch === 'calculus') {
    // Baroque Cycle: dual inclined horological escapement rings + central helical gear spindle
    const outerN = Math.floor(nodeCount * 0.44);
    const innerN = Math.floor(nodeCount * 0.32);
    const helixN = nodeCount - outerN - innerN;

    for (let i = 0; i < outerN; i++) {
      const a = (i / outerN) * Math.PI * 2 + twist;
      const tooth = i % 2 === 0 ? 0.68 : 0.61;
      const x = Math.cos(a) * tooth;
      const y = Math.sin(a) * tooth * 0.34;
      const z = Math.sin(a) * tooth * 0.94;
      converged[i * 3] = x;
      converged[i * 3 + 1] = y;
      converged[i * 3 + 2] = z;
      nodeLayers[i] = 0;
    }
    for (let i = 0; i < innerN; i++) {
      const idx = outerN + i;
      const a = (i / innerN) * Math.PI * 2 - twist * 1.4;
      const tooth = i % 2 === 0 ? 0.43 : 0.37;
      converged[idx * 3] = Math.cos(a) * tooth * 0.86;
      converged[idx * 3 + 1] = Math.sin(a) * tooth;
      converged[idx * 3 + 2] = Math.cos(a) * tooth * 0.5;
      nodeLayers[idx] = 1;
    }
    for (let i = 0; i < helixN; i++) {
      const idx = outerN + innerN + i;
      const t = helixN > 1 ? i / (helixN - 1) : 0.5;
      const a = t * Math.PI * 4 + twist;
      const r = 0.14 + Math.sin(t * Math.PI) * 0.12;
      converged[idx * 3] = Math.cos(a) * r;
      converged[idx * 3 + 1] = (t - 0.5) * 0.76;
      converged[idx * 3 + 2] = Math.sin(a) * r;
      nodeLayers[idx] = 2;
    }
  } else if (safeEpoch === 'cipher') {
    // Cryptonomicon: prime-harmonic Lissajous torus rotor cylinder
    const rings = 4;
    const perRing = Math.floor(nodeCount / rings);
    for (let i = 0; i < nodeCount; i++) {
      const ring = Math.min(rings - 1, Math.floor(i / perRing));
      const local = i - ring * perRing;
      const frac = local / Math.max(1, perRing);
      const u = frac * Math.PI * 2 + ring * 0.4 + twist;
      const v = frac * Math.PI * 6 + ring * (Math.PI * 0.5);
      const majorR = 0.44 + (ring % 2) * 0.11;
      const minorR = 0.14 + Math.sin(v * 0.5) * 0.04;
      const x = (majorR + minorR * Math.cos(v)) * Math.cos(u);
      const y = (ring - 1.5) * 0.2 + minorR * Math.sin(v) * 0.72;
      const z = (majorR + minorR * Math.cos(v)) * Math.sin(u);
      converged[i * 3] = x;
      converged[i * 3 + 1] = y;
      converged[i * 3 + 2] = z;
      nodeLayers[i] = ring % 3;
    }
  } else if (safeEpoch === 'diamond') {
    // Diamond Age: geodesic fullerene / Fibonacci spherical carbon-bond lattice with inner tetrahedral core
    const outerN = Math.floor(nodeCount * 0.75);
    const innerN = nodeCount - outerN;
    for (let i = 0; i < outerN; i++) {
      const y = 1 - (i / Math.max(1, outerN - 1)) * 2;
      const rad = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = ((2 * Math.PI) / (phi * phi)) * i + twist;
      const shellR = 0.62;
      converged[i * 3] = Math.cos(theta) * rad * shellR;
      converged[i * 3 + 1] = y * shellR;
      converged[i * 3 + 2] = Math.sin(theta) * rad * shellR;
      nodeLayers[i] = i % 2 === 0 ? 0 : 1;
    }
    for (let i = 0; i < innerN; i++) {
      const idx = outerN + i;
      const y = 1 - (i / Math.max(1, innerN - 1)) * 2;
      const rad = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = ((2 * Math.PI) / (phi * phi)) * i - twist * 2;
      const coreR = 0.28;
      converged[idx * 3] = Math.cos(theta) * rad * coreR;
      converged[idx * 3 + 1] = y * coreR;
      converged[idx * 3 + 2] = Math.sin(theta) * rad * coreR;
      nodeLayers[idx] = 2;
    }
  } else {
    // Orbital / Anathem: nested icosahedral core + two counter-inclined orbital tether rings
    const ringA = Math.floor(nodeCount * 0.36);
    const ringB = Math.floor(nodeCount * 0.34);
    const coreN = nodeCount - ringA - ringB;
    for (let i = 0; i < ringA; i++) {
      const a = (i / ringA) * Math.PI * 2 + twist;
      const r = 0.7;
      converged[i * 3] = Math.cos(a) * r;
      converged[i * 3 + 1] = Math.sin(a) * r * 0.42;
      converged[i * 3 + 2] = Math.sin(a) * r * 0.9;
      nodeLayers[i] = 0;
    }
    for (let i = 0; i < ringB; i++) {
      const idx = ringA + i;
      const a = (i / ringB) * Math.PI * 2 - twist;
      const r = 0.56;
      converged[idx * 3] = Math.cos(a) * r * 0.72;
      converged[idx * 3 + 1] = Math.sin(a) * r * 0.88;
      converged[idx * 3 + 2] = Math.cos(a) * r * -0.68;
      nodeLayers[idx] = 1;
    }
    for (let i = 0; i < coreN; i++) {
      const idx = ringA + ringB + i;
      const y = 1 - (i / Math.max(1, coreN - 1)) * 2;
      const rad = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = ((2 * Math.PI) / (phi * phi)) * i;
      const r = 0.29;
      converged[idx * 3] = Math.cos(theta) * rad * r;
      converged[idx * 3 + 1] = y * r;
      converged[idx * 3 + 2] = Math.sin(theta) * rad * r;
      nodeLayers[idx] = 2;
    }
  }

  // Build clean nearest-neighbor bond edges for the converged lattice (capped at 3 bonds per node)
  const edgeSet = new Set();
  const edges = [];
  for (let i = 0; i < nodeCount; i++) {
    const ix = converged[i * 3];
    const iy = converged[i * 3 + 1];
    const iz = converged[i * 3 + 2];
    const neighbors = [];
    for (let j = 0; j < nodeCount; j++) {
      if (i === j) continue;
      const dx = converged[j * 3] - ix;
      const dy = converged[j * 3 + 1] - iy;
      const dz = converged[j * 3 + 2] - iz;
      const d2 = dx * dx + dy * dy + dz * dz;
      neighbors.push({ j, d2 });
    }
    neighbors.sort((a, b) => a.d2 - b.d2);
    const take = Math.min(3, neighbors.length);
    for (let k = 0; k < take; k++) {
      const j = neighbors[k].j;
      if (neighbors[k].d2 > 0.36) continue;
      const lo = Math.min(i, j);
      const hi = Math.max(i, j);
      const key = lo * nodeCount + hi;
      if (!edgeSet.has(key)) {
        edgeSet.add(key);
        edges.push(lo, hi);
      }
    }
  }

  return {
    epochId: safeEpoch,
    nodeCount,
    converged,
    hypothesis,
    nodeLayers,
    edges: new Uint16Array(edges),
  };
}

/**
 * Computes the phase label from normalized cycle progress [0..1].
 */
export function phaseFromProgress(progress) {
  if (progress < 0.28) return 'hypothesizing';
  if (progress < 0.64) return 'simulating';
  if (progress < 0.92) return 'compressing';
  return 'converged';
}

/**
 * Creates the pure stateful discovery controller for the Stephenson Bot.
 */
export function createDiscoveryEngine(initialEpoch = 'calculus') {
  const startEpoch = EPOCHS[initialEpoch] ? initialEpoch : 'calculus';

  const state = {
    epochId: startEpoch,
    tempo: 'accelerated',
    phase: 'hypothesizing',
    progress: 0.14, // 0..1 across current discovery cycle
    convergence: 0.18, // 0..1 visual order parameter
    compressionRate: TEMPO_CONFIG.accelerated.yearsPerSecBase,
    totalYearsCompressed: 0,
    iterationsEvaluated: 0,
    breakthroughCount: 0,
    variant: 0,
    scrubEnergy: 0,
    pruneFlash: 0,
    breakthroughFlash: 0,
    irisBlink: 0,
    nodPulse: 0,
    convergedHoldTimer: 0,
    visorTapCount: 0,
    lastPruneStep: 0,
  };

  function getEpoch() {
    return EPOCHS[state.epochId];
  }

  function getPhaseLabel() {
    return PHASE_LABELS[state.phase] || PHASE_LABELS.hypothesizing;
  }

  function nextBreakthroughLine() {
    const ep = getEpoch();
    return ep.breakthroughLines[state.breakthroughCount % ep.breakthroughLines.length];
  }

  function setEpoch(epochId) {
    if (!EPOCHS[epochId] || epochId === state.epochId) {
      return { changed: false, epoch: getEpoch() };
    }
    state.epochId = epochId;
    state.progress = 0.08;
    state.phase = phaseFromProgress(state.progress);
    state.convergence = 0.12;
    state.convergedHoldTimer = 0;
    state.pruneFlash = 0.4;
    state.variant = (state.variant + 1) % 4;
    return { changed: true, epoch: getEpoch() };
  }

  function setTempo(tempoId) {
    if (!TEMPO_CONFIG[tempoId]) return false;
    state.tempo = tempoId;
    return true;
  }

  function cycleTempo() {
    const order = ['meditative', 'accelerated', 'overclock'];
    const idx = order.indexOf(state.tempo);
    state.tempo = order[(idx + 1) % order.length];
    return TEMPO_CONFIG[state.tempo];
  }

  function scrubComputation(intensity, dt = 0.016) {
    const safeDt = clamp(dt, 0.001, 0.1);
    const power = clamp(intensity, 0, 2.5);
    state.scrubEnergy = clamp(state.scrubEnergy + power * 0.45, 0, 1.5);

    const ep = getEpoch();
    const boostYears = power * 240 * safeDt;
    state.totalYearsCompressed += boostYears;
    state.iterationsEvaluated += Math.round(power * ep.baseIterationsPerCycle * 0.18 * safeDt);

    if (state.phase === 'converged') {
      // Gently polish and re-spark if already converged; strong sustained scrub launches next variant
      state.convergedHoldTimer += safeDt * (1.2 + power * 1.4);
      state.breakthroughFlash = Math.max(state.breakthroughFlash, Math.min(0.65, power * 0.35));
      return { convergedNow: false, pruned: false, scrubEnergy: state.scrubEnergy };
    }

    const prevPhase = state.phase;
    const advance = power * 0.38 * safeDt;
    state.progress = clamp(state.progress + advance, 0, 0.99);
    state.phase = phaseFromProgress(state.progress);

    let pruned = false;
    if (state.phase === 'simulating' && Math.floor(state.progress * 18) !== state.lastPruneStep) {
      state.lastPruneStep = Math.floor(state.progress * 18);
      state.pruneFlash = Math.min(1, state.pruneFlash + 0.65);
      pruned = true;
    }

    let convergedNow = false;
    if (prevPhase !== 'converged' && state.phase === 'converged') {
      convergedNow = true;
      state.breakthroughCount += 1;
      state.breakthroughFlash = 1.0;
      state.nodPulse = 1.0;
      state.convergedHoldTimer = 0;
    }

    return {
      convergedNow,
      pruned,
      scrubEnergy: state.scrubEnergy,
      line: convergedNow ? nextBreakthroughLine() : null,
    };
  }

  function triggerBreakthrough() {
    const ep = getEpoch();
    if (state.phase === 'converged') {
      // Advance directly to a fresh variant hypothesis in the next epoch or current epoch
      state.variant = (state.variant + 1) % 4;
      state.progress = 0.08;
      state.phase = 'hypothesizing';
      state.convergence = 0.14;
      state.convergedHoldTimer = 0;
      state.pruneFlash = 0.55;
      return {
        action: 'new-hypothesis',
        line: `Seeding fresh ${ep.title} topology…`,
      };
    }

    // Collapse remaining cycle into immediate breakthrough!
    const remaining = Math.max(0.05, 1 - state.progress);
    state.totalYearsCompressed += ep.baseYearsPerCycle * remaining;
    state.iterationsEvaluated += Math.round(ep.baseIterationsPerCycle * remaining);
    state.progress = 0.96;
    state.phase = 'converged';
    state.convergence = 1.0;
    state.breakthroughCount += 1;
    state.breakthroughFlash = 1.0;
    state.nodPulse = 1.0;
    state.convergedHoldTimer = 0;

    return {
      action: 'converged',
      line: nextBreakthroughLine(),
    };
  }

  function triggerVisorTap() {
    state.irisBlink = 1.0;
    state.nodPulse = Math.max(state.nodPulse, 0.55);
    const line = VISOR_EPIGRAMS[state.visorTapCount % VISOR_EPIGRAMS.length];
    state.visorTapCount += 1;
    return line;
  }

  function step(dt) {
    const safeDt = clamp(dt, 0.001, 0.1);
    const tempoCfg = TEMPO_CONFIG[state.tempo];
    const ep = getEpoch();

    // Smooth decays
    state.scrubEnergy = Math.max(0, state.scrubEnergy - safeDt * 1.4);
    state.pruneFlash = Math.max(0, state.pruneFlash - safeDt * 2.4);
    state.breakthroughFlash = Math.max(0, state.breakthroughFlash - safeDt * 1.15);
    state.irisBlink = Math.max(0, state.irisBlink - safeDt * 3.2);
    state.nodPulse = Math.max(0, state.nodPulse - safeDt * 1.7);

    // Live compression speed readout (years per real second)
    const targetRate =
      tempoCfg.yearsPerSecBase * (1 + state.scrubEnergy * 3.4) * (state.phase === 'converged' ? 0.25 : 1);
    state.compressionRate += (targetRate - state.compressionRate) * Math.min(1, safeDt * 5);

    const events = {
      phaseChanged: false,
      pruned: false,
      converged: false,
      cycleReset: false,
      line: /** @type {string | null} */ (null),
    };

    if (state.phase === 'converged') {
      state.convergedHoldTimer += safeDt * tempoCfg.speedMultiplier;
      state.convergence += (1.0 - state.convergence) * Math.min(1, safeDt * 6);
      // Hold converged crystalline beauty for ~5.5s (scaled by tempo) before seeding next variant
      if (state.convergedHoldTimer >= 5.5) {
        state.convergedHoldTimer = 0;
        state.variant = (state.variant + 1) % 4;
        state.progress = 0.04;
        state.phase = 'hypothesizing';
        state.lastPruneStep = 0;
        events.cycleReset = true;
        events.phaseChanged = true;
      }
      return events;
    }

    const prevPhase = state.phase;
    // Autonomous cycle duration ~14s at Flow tempo
    const progressDelta = (safeDt / 14.0) * tempoCfg.speedMultiplier;
    state.progress = clamp(state.progress + progressDelta, 0, 1);
    state.phase = phaseFromProgress(state.progress);

    state.totalYearsCompressed += ep.baseYearsPerCycle * progressDelta;
    state.iterationsEvaluated += Math.round(ep.baseIterationsPerCycle * progressDelta);

    // Target visual convergence curve: slow exploration -> tightening during simulation -> crisp snap on compression
    let targetConv = 0.1;
    if (state.phase === 'hypothesizing') {
      targetConv = 0.12 + (state.progress / 0.28) * 0.22;
    } else if (state.phase === 'simulating') {
      targetConv = 0.34 + ((state.progress - 0.28) / 0.36) * 0.34;
    } else if (state.phase === 'compressing') {
      const k = (state.progress - 0.64) / 0.28;
      targetConv = 0.68 + k * k * 0.3;
    } else {
      targetConv = 1.0;
    }
    state.convergence += (targetConv - state.convergence) * Math.min(1, safeDt * 5.5);

    if (state.phase === 'simulating') {
      const stepBucket = Math.floor(state.progress * 16);
      if (stepBucket !== state.lastPruneStep) {
        state.lastPruneStep = stepBucket;
        state.pruneFlash = 0.72;
        events.pruned = true;
      }
    }

    if (prevPhase !== state.phase) {
      events.phaseChanged = true;
      if (state.phase === 'converged') {
        state.breakthroughCount += 1;
        state.breakthroughFlash = 1.0;
        state.nodPulse = 1.0;
        state.convergedHoldTimer = 0;
        events.converged = true;
        events.line = nextBreakthroughLine();
      }
    }

    return events;
  }

  return {
    state,
    getEpoch,
    getPhaseLabel,
    setEpoch,
    setTempo,
    cycleTempo,
    scrubComputation,
    triggerBreakthrough,
    triggerVisorTap,
    step,
  };
}
