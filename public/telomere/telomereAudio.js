/**
 * Serene Cryo-Biophysics Soundscape & Spatial Guidance Audio Engine for Telomere.
 *
 * Features:
 * - Full synchronous iOS Chrome/WebKit audio unlock inside the tap gesture
 * - Deeply calming cellular glass-harmonic drone & subtle fluid shimmer
 * - Continuous elastic DNA stretch resonance (pitch & overtones follow strain)
 * - Intuitive acoustic guidance beacon that tunes into pure consonance as you carry
 *   a protein complex toward its valid biological docking site
 * - Lush crystalline docking & TTAGGG catalytic synthesis chords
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

const ELEMENT_PICKUP_FREQ = {
  trf2: 392.0,       // G4 — cryo teal
  pot1: 440.0,       // A4 — warm gold
  telomerase: 493.88, // B4 — luminous violet
};

const DOCK_CHORDS = {
  trf2: [146.83, 220.0, 293.66, 392.0, 587.33],       // Dsus4 luminous teal stability
  pot1: [146.83, 220.0, 293.66, 369.99, 440.0, 554.37], // Dmaj9 warm golden cap
  telomerase: [146.83, 220.0, 329.63, 369.99, 493.88, 659.25], // Dmaj13 catalytic synthesis bloom
};

export function createTelomereAudio() {
  let ctx = null;
  let master = null;
  let fluidFilter = null;
  let padFilter = null;
  let stretchOscA = null;
  let stretchOscB = null;
  let stretchGain = null;
  let guideOscRoot = null;
  let guideOscFifth = null;
  let guideGain = null;
  let delayNode = null;
  let delayFeedback = null;
  let enabled = false;
  let guidePulsePhase = 0;

  function ensureContext() {
    if (ctx && master) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC({ latencyHint: 'interactive' });

    master = ctx.createGain();
    master.gain.value = 0;

    // Silky dreamy stereo-feeling feedback delay send for spacious microscopic ambience
    delayNode = ctx.createDelay(1.2);
    delayNode.delayTime.value = 0.42;
    delayFeedback = ctx.createGain();
    delayFeedback.gain.value = 0.34;
    const delayFilter = ctx.createBiquadFilter();
    delayFilter.type = 'lowpass';
    delayFilter.frequency.value = 1850;

    delayNode.connect(delayFilter);
    delayFilter.connect(delayFeedback);
    delayFeedback.connect(delayNode);
    delayFilter.connect(master);

    const warmBus = ctx.createBiquadFilter();
    warmBus.type = 'lowpass';
    warmBus.frequency.value = 3600;
    warmBus.Q.value = 0.45;
    master.connect(warmBus);
    warmBus.connect(ctx.destination);

    // 1. Serene ambient cellular glass pad (D2, A2, E3, F#3)
    padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = 420;
    padFilter.Q.value = 0.9;

    const padGain = ctx.createGain();
    padGain.gain.value = 0.09;
    padFilter.connect(padGain);
    padGain.connect(master);

    const padFreqs = [73.42, 110.0, 164.81, 185.0];
    padFreqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx < 2 ? 'sine' : 'triangle';
      osc.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = idx < 2 ? 0.36 : 0.16;

      // Very slow organic breathing LFO per partial
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 0.06 + idx * 0.023;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = g.gain.value * 0.35;
      lfo.connect(lfoGain);
      lfoGain.connect(g.gain);

      osc.connect(g);
      g.connect(padFilter);
      osc.start();
      lfo.start();
    });

    // 2. Subtle microscopic nucleoplasm liquid shimmer
    const sr = ctx.sampleRate;
    const noiseBuf = ctx.createBuffer(1, sr * 2.5, sr);
    const data = noiseBuf.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    for (let i = 0; i < data.length; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.992 * b0 + w * 0.024;
      b1 = 0.96 * b1 + w * 0.035;
      data[i] = (b0 + b1) * 0.65;
    }
    const fluidSrc = ctx.createBufferSource();
    fluidSrc.buffer = noiseBuf;
    fluidSrc.loop = true;

    fluidFilter = ctx.createBiquadFilter();
    fluidFilter.type = 'bandpass';
    fluidFilter.frequency.value = 340;
    fluidFilter.Q.value = 1.6;
    const fluidGain = ctx.createGain();
    fluidGain.gain.value = 0.032;

    fluidSrc.connect(fluidFilter);
    fluidFilter.connect(fluidGain);
    fluidGain.connect(master);
    fluidSrc.start();

    // 3. Continuous elastic chromatin stretch resonance (bowed glass harmonic)
    const stretchFilter = ctx.createBiquadFilter();
    stretchFilter.type = 'lowpass';
    stretchFilter.frequency.value = 1100;
    stretchGain = ctx.createGain();
    stretchGain.gain.value = 0.0001;

    stretchOscA = ctx.createOscillator();
    stretchOscA.type = 'sine';
    stretchOscA.frequency.value = 220;

    stretchOscB = ctx.createOscillator();
    stretchOscB.type = 'triangle';
    stretchOscB.frequency.value = 330;

    stretchOscA.connect(stretchFilter);
    stretchOscB.connect(stretchFilter);
    stretchFilter.connect(stretchGain);
    stretchGain.connect(master);
    stretchGain.connect(delayNode);

    stretchOscA.start();
    stretchOscB.start();

    // 4. Continuous spatial docking guidance beacon (tunes into warm consonant fifth as you approach target)
    guideGain = ctx.createGain();
    guideGain.gain.value = 0.0001;

    guideOscRoot = ctx.createOscillator();
    guideOscRoot.type = 'sine';
    guideOscRoot.frequency.value = 293.66; // D4

    guideOscFifth = ctx.createOscillator();
    guideOscFifth.type = 'sine';
    guideOscFifth.frequency.value = 415.0; // glides smoothly to pure 440Hz A4 fifth at docking site!

    guideOscRoot.connect(guideGain);
    guideOscFifth.connect(guideGain);
    guideGain.connect(master);
    guideGain.connect(delayNode);

    guideOscRoot.start();
    guideOscFifth.start();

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

  /** Toggle audio synchronously inside user's tap gesture (iOS mandatory). */
  function toggle() {
    if (!ensureContext()) return false;
    unlockIOSAudioSession(ctx);

    enabled = !enabled;
    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setTargetAtTime(enabled ? 0.62 : 0, now, enabled ? 0.14 : 0.08);
    if (enabled) {
      playPickupChime('trf2');
    }
    return enabled;
  }

  function setMuted(mute) {
    enabled = !mute;
    if (!ctx || !master) return;
    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setTargetAtTime(enabled ? 0.62 : 0, now, 0.08);
  }

  function playPickupChime(elementId = 'trf2') {
    if (!enabled || !ctx || !master) return;
    resumeIfNeeded();
    const now = ctx.currentTime;
    const base = ELEMENT_PICKUP_FREQ[elementId] || 440;

    [base, base * 1.5].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq * 0.96, now + i * 0.045);
      osc.frequency.exponentialRampToValueAtTime(freq, now + i * 0.045 + 0.09);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now + i * 0.045);
      g.gain.linearRampToValueAtTime(i === 0 ? 0.075 : 0.045, now + i * 0.045 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.045 + 0.65);

      osc.connect(g);
      g.connect(master);
      g.connect(delayNode);
      osc.start(now + i * 0.045);
      osc.stop(now + i * 0.045 + 0.7);
    });
  }

  function playReleaseTone() {
    if (!enabled || !ctx || !master) return;
    resumeIfNeeded();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(369.99, now);
    osc.frequency.exponentialRampToValueAtTime(293.66, now + 0.28);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.045, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);

    osc.connect(g);
    g.connect(master);
    osc.start(now);
    osc.stop(now + 0.4);
  }

  function playDockResonance(elementId = 'trf2') {
    if (!enabled || !ctx || !master) return;
    resumeIfNeeded();
    const now = ctx.currentTime;
    const chord = DOCK_CHORDS[elementId] || DOCK_CHORDS.trf2;

    chord.forEach((freq, i) => {
      const t0 = now + i * 0.075;
      const osc = ctx.createOscillator();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t0);

      const g = ctx.createGain();
      const peak = i === 0 ? 0.11 : 0.062;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(peak, t0 + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 2.4);

      osc.connect(g);
      g.connect(master);
      g.connect(delayNode);
      osc.start(t0);
      osc.stop(t0 + 2.5);
    });
  }

  function playCatalyticShimmer() {
    if (!enabled || !ctx || !master) return;
    resumeIfNeeded();
    const now = ctx.currentTime;
    // Gentle 6-note T-T-A-G-G-G biological motif arpeggio!
    const motif = [440.0, 440.0, 493.88, 587.33, 659.25, 739.99];
    motif.forEach((freq, i) => {
      const t0 = now + i * 0.095;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t0);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.048, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.15);

      osc.connect(g);
      g.connect(master);
      g.connect(delayNode);
      osc.start(t0);
      osc.stop(t0 + 1.2);
    });
  }

  /** Continuous real-time audio modulation for stretch tension, docking guidance, and ambient lighting drift. */
  function updateContinuous(dt, simState, elapsed) {
    if (!enabled || !ctx || !master) return;
    const now = ctx.currentTime;

    // 1. Ambient pad & liquid shimmer gently breathe with lighting & Shelterin integrity
    if (padFilter && fluidFilter) {
      const moodLift = Math.sin(elapsed * 0.18) * 90 + simState.shelterinIntegrity * 160;
      padFilter.frequency.setTargetAtTime(360 + moodLift + simState.catalyticWave * 280, now, 0.2);
      fluidFilter.frequency.setTargetAtTime(280 + simState.stretchStrain * 420 + Math.sin(elapsed * 0.3) * 60, now, 0.16);
    }

    // 2. Elastic chromatin stretch resonance (bowed glass harmonic glide)
    if (stretchGain && stretchOscA && stretchOscB) {
      const strain = simState.stretchStrain;
      const targetVol = strain > 0.03 ? Math.min(0.095, strain * 0.09) : 0.0001;
      stretchGain.gain.setTargetAtTime(targetVol, now, 0.07);
      const basePitch = 196.0 + strain * 134.0; // glides serenely from G3 -> E4
      stretchOscA.frequency.setTargetAtTime(basePitch, now, 0.06);
      stretchOscB.frequency.setTargetAtTime(basePitch * 1.498, now, 0.06);
    }

    // 3. Spatial docking guidance beacon (soft warm harmonic pulse as carried element nears target!)
    if (guideGain && guideOscRoot && guideOscFifth) {
      const carried = simState.carriedElementId ? simState.elements[simState.carriedElementId] : null;
      if (carried && carried.proximity > 0.05) {
        const p = carried.proximity;
        guidePulsePhase += dt * (2.2 + p * 5.2);
        const pulse = 0.65 + 0.35 * Math.sin(guidePulsePhase);
        const vol = (0.012 + p * 0.058) * pulse;
        guideGain.gain.setTargetAtTime(vol, now, 0.06);
        // Glides smoothly from subtle suspended interval (404Hz) into pure consonant fifth (440Hz) right on target!
        guideOscRoot.frequency.setTargetAtTime(293.66, now, 0.08);
        guideOscFifth.frequency.setTargetAtTime(404.0 + p * 36.0, now, 0.06);
      } else {
        guideGain.gain.setTargetAtTime(0.0001, now, 0.1);
      }
    }
  }

  return {
    get enabled() {
      return enabled;
    },
    toggle,
    setMuted,
    playPickupChime,
    playReleaseTone,
    playDockResonance,
    playCatalyticShimmer,
    updateContinuous,
  };
}
