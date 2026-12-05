/**
 * Procedural Spatial Winter Canopy Wind, Feathered Wingbeats & Boreal Resonance
 * for Winter Eagle.
 *
 * Includes full iOS Chrome/WebKit audio unlock (navigator.audioSession + silent WAV
 * + 1-sample silent buffer + synchronous AudioContext resume inside user gesture).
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

export function createEagleAudio() {
  let ctx = null;
  let master = null;
  let noiseBuffer = null;
  let lowWindFilter = null;
  let lowWindGain = null;
  let airRushFilter = null;
  let airRushGain = null;
  let windPanner = null;
  let padGain = null;
  let padOscA = null;
  let padOscB = null;
  let padOscC = null;
  let enabled = false;

  function ensureContext() {
    if (ctx && master) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC({ latencyHint: 'interactive' });

    master = ctx.createGain();
    master.gain.value = 0;

    const silkyBus = ctx.createBiquadFilter();
    silkyBus.type = 'lowpass';
    silkyBus.frequency.value = 2600;
    silkyBus.Q.value = 0.55;

    master.connect(silkyBus);
    silkyBus.connect(ctx.destination);

    // 3s velvet pink noise buffer for birch wind, airspeed rush, and feathered wingbeats
    const sr = ctx.sampleRate;
    noiseBuffer = ctx.createBuffer(1, sr * 3, sr);
    const data = noiseBuffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      b3 = 0.85 * b3 + white * 0.06;
      data[i] = (b0 + b1 + b2 + b3 * 0.45 + white * 0.015) * 0.65;
    }

    // 1. Deep winter canopy breeze (warm low-mid forest soughing)
    const lowSrc = ctx.createBufferSource();
    lowSrc.buffer = noiseBuffer;
    lowSrc.loop = true;

    lowWindFilter = ctx.createBiquadFilter();
    lowWindFilter.type = 'bandpass';
    lowWindFilter.frequency.value = 210;
    lowWindFilter.Q.value = 1.25;

    lowWindGain = ctx.createGain();
    lowWindGain.gain.value = 0.14;

    lowSrc.connect(lowWindFilter);
    lowWindFilter.connect(lowWindGain);
    lowWindGain.connect(master);
    lowSrc.start();

    // 2. Silvery airspeed slipstream (tracks flight speed & banking stereo pan)
    const airSrc = ctx.createBufferSource();
    airSrc.buffer = noiseBuffer;
    airSrc.loop = true;
    airSrc.loopStart = 0.7;

    airRushFilter = ctx.createBiquadFilter();
    airRushFilter.type = 'bandpass';
    airRushFilter.frequency.value = 520;
    airRushFilter.Q.value = 1.65;

    airRushGain = ctx.createGain();
    airRushGain.gain.value = 0.07;

    airSrc.connect(airRushFilter);
    airRushFilter.connect(airRushGain);

    if (typeof ctx.createStereoPanner === 'function') {
      windPanner = ctx.createStereoPanner();
      windPanner.pan.value = 0;
      airRushGain.connect(windPanner);
      windPanner.connect(master);
    } else {
      airRushGain.connect(master);
    }
    airSrc.start();

    // 3. Ethereal low-cortisol boreal fifth harmonic drone (barely-there winter stillness)
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = 460;
    padFilter.Q.value = 0.8;

    padGain = ctx.createGain();
    padGain.gain.value = 0.032;

    // D2 (73.42 Hz) + A2 (110.0 Hz) + E3 (164.81 Hz) — open crystalline winter fifths
    padOscA = ctx.createOscillator();
    padOscA.type = 'sine';
    padOscA.frequency.value = 73.42;

    padOscB = ctx.createOscillator();
    padOscB.type = 'triangle';
    padOscB.frequency.value = 110.0;

    padOscC = ctx.createOscillator();
    padOscC.type = 'sine';
    padOscC.frequency.value = 164.81;

    const gA = ctx.createGain();
    gA.gain.value = 0.45;
    const gB = ctx.createGain();
    gB.gain.value = 0.3;
    const gC = ctx.createGain();
    gC.gain.value = 0.2;

    padOscA.connect(gA);
    padOscB.connect(gB);
    padOscC.connect(gC);
    gA.connect(padFilter);
    gB.connect(padFilter);
    gC.connect(padFilter);
    padFilter.connect(padGain);
    padGain.connect(master);

    padOscA.start();
    padOscB.start();
    padOscC.start();

    return true;
  }

  async function toggle() {
    enabled = !enabled;
    if (enabled) {
      if (!ensureContext()) {
        enabled = false;
        return false;
      }
      unlockIOSAudioSession(ctx);
      if (ctx.state !== 'running') {
        try {
          await ctx.resume();
        } catch {}
      }
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setTargetAtTime(0.72, now, 0.14);
    } else if (ctx && master) {
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setTargetAtTime(0, now, 0.12);
    }
    return enabled;
  }

  function mute() {
    enabled = false;
    if (ctx && master) {
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setTargetAtTime(0, now, 0.08);
    }
  }

  /**
   * Modulate wind slipstream, stereo pan, and boreal resonance continuously with flight state.
   */
  function updateContinuous(flightState) {
    if (!enabled || !ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const speedNorm = Math.max(0, Math.min(1, (flightState.speed - 8.2) / 10.2));
    const bankMag = Math.min(1, Math.abs(flightState.roll) / 0.72);

    // Slipstream brightens and swells smoothly in a stoop or carve
    const airFreq = 340 + speedNorm * 640 + bankMag * 180;
    const airAmp = 0.045 + speedNorm * 0.14 + bankMag * 0.045;
    airRushFilter.frequency.setTargetAtTime(airFreq, now, 0.16);
    airRushGain.gain.setTargetAtTime(airAmp, now, 0.16);

    // Canopy low breeze deepens slightly near lower branches and swells on thermal lift
    const lowFreq = 165 + flightState.thermalBoost * 110 + speedNorm * 75;
    const lowAmp = 0.11 + flightState.thermalBoost * 0.08 + speedNorm * 0.05;
    lowWindFilter.frequency.setTargetAtTime(lowFreq, now, 0.22);
    lowWindGain.gain.setTargetAtTime(lowAmp, now, 0.22);

    if (windPanner) {
      windPanner.pan.setTargetAtTime(Math.max(-0.55, Math.min(0.55, flightState.roll * 0.75)), now, 0.18);
    }

    // Boreal harmonic swells softly on high thermals
    const padTarget = 0.024 + flightState.thermalBoost * 0.036 + (1 - speedNorm) * 0.012;
    padGain.gain.setTargetAtTime(padTarget, now, 0.35);
  }

  /**
   * Deep, velvety feathered wingbeat air displacement ("whoomph-shhh").
   */
  function playWingbeat(strength = 1.0) {
    if (!enabled || !ctx || !master || !noiseBuffer) return;
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    const now = ctx.currentTime;
    const s = Math.max(0.4, Math.min(1.3, strength));

    // Low feathered pressure pulse
    const whoosh = ctx.createBufferSource();
    whoosh.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(145, now);
    filter.frequency.exponentialRampToValueAtTime(340, now + 0.14);
    filter.frequency.exponentialRampToValueAtTime(110, now + 0.42);
    filter.Q.value = 1.1;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.36 * s, now + 0.09);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.46);

    whoosh.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    whoosh.start(now);
    whoosh.stop(now + 0.48);

    // Subtle soft chest air thump
    const thump = ctx.createOscillator();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(72, now);
    thump.frequency.exponentialRampToValueAtTime(38, now + 0.24);
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(0.0001, now);
    tg.gain.linearRampToValueAtTime(0.11 * s, now + 0.05);
    tg.gain.exponentialRampToValueAtTime(0.0005, now + 0.28);
    thump.connect(tg);
    tg.connect(master);
    thump.start(now);
    thump.stop(now + 0.3);
  }

  /**
   * Distant, misty valley eagle cry echoing softly across the winter canopy on thermal lift.
   */
  function playDistantThermalCall() {
    if (!enabled || !ctx || !master) return;
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1680, now);
    osc.frequency.exponentialRampToValueAtTime(1980, now + 0.14);
    osc.frequency.exponentialRampToValueAtTime(1320, now + 0.82);

    // Subtle organic vibrato
    const vib = ctx.createOscillator();
    vib.type = 'sine';
    vib.frequency.value = 14;
    const vibDepth = ctx.createGain();
    vibDepth.gain.value = 22;
    vib.connect(vibDepth);
    vibDepth.connect(osc.frequency);

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1650, now);
    bp.Q.value = 3.6;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.065, now + 0.09);
    env.gain.setValueAtTime(0.05, now + 0.45);
    env.gain.exponentialRampToValueAtTime(0.0004, now + 0.92);

    // Soft valley reverb echo
    const delayA = ctx.createDelay(0.8);
    delayA.delayTime.value = 0.34;
    const echoGainA = ctx.createGain();
    echoGainA.gain.value = 0.38;

    const delayB = ctx.createDelay(1.0);
    delayB.delayTime.value = 0.68;
    const echoGainB = ctx.createGain();
    echoGainB.gain.value = 0.18;

    osc.connect(bp);
    bp.connect(env);
    env.connect(master);
    env.connect(delayA);
    delayA.connect(echoGainA);
    echoGainA.connect(master);
    env.connect(delayB);
    delayB.connect(echoGainB);
    echoGainB.connect(master);

    osc.start(now);
    vib.start(now);
    osc.stop(now + 0.96);
    vib.stop(now + 0.96);
  }

  return {
    get enabled() {
      return enabled;
    },
    toggle,
    mute,
    updateContinuous,
    playWingbeat,
    playDistantThermalCall,
  };
}
