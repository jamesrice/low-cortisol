/**
 * Procedural Brass Atelier, Horological Escapement & Harmonic Computation Audio Engine
 * for the Stephenson Bot (Artificial General Engineer).
 *
 * Includes full iOS Chrome/WebKit audio unlock (navigator.audioSession + silent WAV
 * + synchronous 1-sample AudioBufferSourceNode + AudioContext resume inside user gesture).
 */

const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

function unlockIOSAudioSession(ctx) {
  try {
    if ('audioSession' in navigator && navigator.audioSession) {
      navigator.audioSession.type = 'playback';
    }
  } catch {}

  try {
    const el = new Audio(SILENT_WAV_DATA_URI);
    el.playsInline = true;
    el.setAttribute('playsinline', '');
    el.volume = 0.01;
    const p = el.play();
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch {}

  if (ctx) {
    try {
      const buf = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.start(0);
    } catch {}
    if (ctx.state !== 'running') {
      try {
        ctx.resume().catch(() => {});
      } catch {}
    }
  }
}

const EPOCH_CHORDS = {
  // Warm Baroque brass / clavichord Dorian chord (D3, A3, E4, F#4, A4)
  calculus: [146.83, 220.0, 329.63, 369.99, 440.0],
  // Crisp Phosphor Lydian fifths (C3, G3, D4, E4, B4)
  cipher: [130.81, 196.0, 293.66, 329.63, 493.88],
  // Crystalline Diamondoid pentatonic bell (E3, B3, F#4, G#4, C#5)
  diamond: [164.81, 246.94, 369.99, 415.3, 554.37],
  // Celestial Anathem / Orbital suspended open stack (A2, E3, B3, E4, G#4)
  orbital: [110.0, 164.81, 246.94, 329.63, 415.3],
};

const SCRUB_SCALE = [293.66, 329.63, 369.99, 440.0, 493.88, 587.33, 659.25, 739.99, 880.0];

export function createStephensonAudio() {
  let ctx = null;
  let master = null;
  let droneGain = null;
  let droneOscA = null;
  let droneOscB = null;
  let droneFilter = null;
  let noiseBuffer = null;
  let enabled = false;
  let lastScrubAudioMs = 0;
  let tickAccumulator = 0;
  let tickParity = 0;

  function ensureContext() {
    if (ctx && master) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC({ latencyHint: 'interactive' });

    master = ctx.createGain();
    master.gain.value = 0;

    // Gentle warm lowpass bus so everything feels soothing & low-cortisol
    const warmBus = ctx.createBiquadFilter();
    warmBus.type = 'lowpass';
    warmBus.frequency.value = 3400;
    warmBus.Q.value = 0.5;

    master.connect(warmBus);
    warmBus.connect(ctx.destination);

    // Pre-generate soft filtered noise buffer for brass mechanical clicks & iris shutters
    const sr = ctx.sampleRate;
    noiseBuffer = ctx.createBuffer(1, sr * 1.5, sr);
    const data = noiseBuffer.getChannelData(0);
    let lp = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      lp = lp * 0.86 + white * 0.14;
      data[i] = lp;
    }

    // Warm analog vacuum-tube / brass-resonator atelier hum (very subtle, meditative)
    droneFilter = ctx.createBiquadFilter();
    droneFilter.type = 'lowpass';
    droneFilter.frequency.value = 210;
    droneFilter.Q.value = 1.2;

    droneGain = ctx.createGain();
    droneGain.gain.value = 0.045;

    droneOscA = ctx.createOscillator();
    droneOscA.type = 'triangle';
    droneOscA.frequency.value = 73.42; // D2

    droneOscB = ctx.createOscillator();
    droneOscB.type = 'sine';
    droneOscB.frequency.value = 110.0; // A2 warm fifth

    const droneLfo = ctx.createOscillator();
    droneLfo.type = 'sine';
    droneLfo.frequency.value = 0.14;
    const lfoDepth = ctx.createGain();
    lfoDepth.gain.value = 26;
    droneLfo.connect(lfoDepth);
    lfoDepth.connect(droneFilter.frequency);

    droneOscA.connect(droneFilter);
    droneOscB.connect(droneFilter);
    droneFilter.connect(droneGain);
    droneGain.connect(master);

    droneOscA.start();
    droneOscB.start();
    droneLfo.start();

    return true;
  }

  function resumeIfNeeded() {
    if (!ctx) return;
    if (ctx.state !== 'running') {
      try {
        ctx.resume().catch(() => {});
      } catch {}
    }
  }

  /**
   * Toggle audio synchronously inside the user's tap gesture (mandatory for iOS).
   */
  function toggle() {
    if (!ensureContext()) return false;
    unlockIOSAudioSession(ctx);

    enabled = !enabled;
    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setTargetAtTime(enabled ? 0.58 : 0, now, enabled ? 0.08 : 0.06);

    if (enabled) {
      playIrisShutter();
    }
    return enabled;
  }

  function setMuted(mute) {
    enabled = !mute;
    if (!ctx || !master) return;
    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setTargetAtTime(enabled ? 0.58 : 0, now, 0.06);
  }

  /** Delicate brass horological escapement tick */
  function playEscapementTick(accent = 1.0) {
    if (!enabled || !ctx || !master) return;
    resumeIfNeeded();
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    const baseFreq = tickParity % 2 === 0 ? 1180 : 940;
    tickParity += 1;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.42, now + 0.022);

    const g = ctx.createGain();
    const amp = 0.026 * accent;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(amp, now + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.028);

    osc.connect(g);
    g.connect(master);
    osc.start(now);
    osc.stop(now + 0.032);
  }

  /** Soft damped detent click when simulating & pruning flawed virtual prototypes */
  function playPruneClick() {
    if (!enabled || !ctx || !master) return;
    resumeIfNeeded();
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520 + Math.random() * 140, now);
    osc.frequency.exponentialRampToValueAtTime(210, now + 0.045);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.04, now + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);

    osc.connect(g);
    g.connect(master);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  /** Tactile crystalline harmonic marimba + tiny vernier click while scrubbing specimen */
  function playScrubTick(intensity = 0.6, convergence = 0.5) {
    if (!enabled || !ctx || !master) return;
    const nowMs = performance.now();
    if (nowMs - lastScrubAudioMs < 68) return;
    lastScrubAudioMs = nowMs;
    resumeIfNeeded();

    const now = ctx.currentTime;
    const idx = Math.min(
      SCRUB_SCALE.length - 1,
      Math.max(0, Math.floor(convergence * (SCRUB_SCALE.length - 1) + (Math.random() - 0.5) * 1.6))
    );
    const freq = SCRUB_SCALE[idx];

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    const overtone = ctx.createOscillator();
    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(freq * 2.0, now);

    const g = ctx.createGain();
    const amp = Math.min(0.09, 0.025 + intensity * 0.035);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(amp, now + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

    const og = ctx.createGain();
    og.gain.value = 0.22;

    osc.connect(g);
    overtone.connect(og);
    og.connect(g);
    g.connect(master);

    osc.start(now);
    overtone.start(now);
    osc.stop(now + 0.26);
    overtone.stop(now + 0.26);
  }

  /** Lush meditative resonant chord when a discovery cycle converges into equilibrium */
  function playBreakthroughChord(epochId = 'calculus') {
    if (!enabled || !ctx || !master) return;
    resumeIfNeeded();
    const now = ctx.currentTime;
    const notes = EPOCH_CHORDS[epochId] || EPOCH_CHORDS.calculus;

    notes.forEach((freq, i) => {
      const start = now + i * 0.055;
      const osc = ctx.createOscillator();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, start);

      const g = ctx.createGain();
      const peak = i === 0 ? 0.085 : 0.055;
      g.gain.setValueAtTime(0.0001, start);
      g.gain.linearRampToValueAtTime(peak, start + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 1.85);

      osc.connect(g);
      g.connect(master);
      osc.start(start);
      osc.stop(start + 1.9);
    });
  }

  /** Mechanical brass camera-iris shutter & loupe focus snap when tapping the bot's visor */
  function playIrisShutter() {
    if (!enabled || !ctx || !master || !noiseBuffer) return;
    resumeIfNeeded();
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1600, now);
    bp.frequency.exponentialRampToValueAtTime(640, now + 0.08);
    bp.Q.value = 3.2;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.11, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);

    src.connect(bp);
    bp.connect(g);
    g.connect(master);
    src.start(now);
    src.stop(now + 0.1);

    // Subtle warm brass chime tail
    const bell = ctx.createOscillator();
    bell.type = 'sine';
    bell.frequency.setValueAtTime(659.25, now + 0.02);
    const bg = ctx.createGain();
    bg.gain.setValueAtTime(0.0001, now + 0.02);
    bg.gain.linearRampToValueAtTime(0.04, now + 0.032);
    bg.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);
    bell.connect(bg);
    bg.connect(master);
    bell.start(now + 0.02);
    bell.stop(now + 0.36);
  }

  /** Warm resonant swell when shifting across Stephenson epochs */
  function playEpochShift(epochId = 'calculus') {
    if (!enabled || !ctx || !master) return;
    resumeIfNeeded();
    const now = ctx.currentTime;
    const notes = EPOCH_CHORDS[epochId] || EPOCH_CHORDS.calculus;

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(notes[0] * 1.5, now);
    osc.frequency.exponentialRampToValueAtTime(notes[1], now + 0.35);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.075, now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);

    osc.connect(g);
    g.connect(master);
    osc.start(now);
    osc.stop(now + 0.6);
  }

  /** Continuous per-frame modulation of the warm atelier hum & horological escapement cadence */
  function updateContinuous(dt, engineState) {
    if (!enabled || !ctx || !master) return;
    const now = ctx.currentTime;

    // Modulate warm drone filter slightly with compression speed & convergence
    if (droneFilter && droneGain) {
      const targetCutoff = 185 + Math.min(260, engineState.compressionRate * 0.9) + engineState.scrubEnergy * 110;
      droneFilter.frequency.setTargetAtTime(targetCutoff, now, 0.14);
      const targetDrone = 0.042 + engineState.convergence * 0.022 + engineState.breakthroughFlash * 0.025;
      droneGain.gain.setTargetAtTime(targetDrone, now, 0.12);
    }

    // Subtle horological tick cadence (calm ~1.1Hz in meditate, ~1.8Hz in flow, ~3.2Hz in overclock)
    if (engineState.phase !== 'converged') {
      const rateHz =
        engineState.tempo === 'overclock' ? 3.0 : engineState.tempo === 'meditative' ? 1.05 : 1.75;
      tickAccumulator += dt * (rateHz + engineState.scrubEnergy * 1.8);
      if (tickAccumulator >= 1.0) {
        tickAccumulator = 0;
        playEscapementTick(0.75 + engineState.convergence * 0.35);
      }
    }
  }

  return {
    get enabled() {
      return enabled;
    },
    toggle,
    setMuted,
    playPruneClick,
    playScrubTick,
    playBreakthroughChord,
    playIrisShutter,
    playEpochShift,
    updateContinuous,
  };
}
