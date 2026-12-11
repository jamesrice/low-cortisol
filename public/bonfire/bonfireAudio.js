/**
 * Spectacular Procedural Fire & Multi-Environment Web Audio Soundscape for Bonfire.
 *
 * Synthesizes 5 physical fire layers + 4 switchable environmental soundscapes in real time
 * with zero external audio files:
 *   1. Deep thermal hearth rumble + oxygen-surge breath whoosh
 *   2. Delicate sap & resin high-frequency simmer
 *   3. Spatial stereo micro-ticks, resonant wood-cavity resin pops & organic log settles
 *   4. Interactive aerodynamic air-swirl whisper when stirring sparks
 *   5. Crossfaded environments: Pine Forest breeze, Moonlit Beach surf swell, Alpine air, Rain patter
 *
 * Includes full mandatory iOS Chrome/WebKit audio unlock (SCENE_GUIDE.md).
 */

import { clamp } from './bonfireLogic.js';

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

function makeStereoPanner(ctx, pan) {
  if (typeof ctx.createStereoPanner === 'function') {
    const p = ctx.createStereoPanner();
    p.pan.value = clamp(pan, -0.85, 0.85);
    return p;
  }
  const g = ctx.createGain();
  g.gain.value = 1;
  return g;
}

export function createBonfireAudio() {
  let ctx = null;
  let master = null;
  let enabled = false;
  let currentSetting = 'forest';

  // Pre-generated noise buffers
  let brownBuffer = null;
  let pinkBuffer = null;
  let crackBuffer = null;

  // Continuous fire bus nodes
  let roarFilter = null;
  let roarGain = null;
  let whooshFilter = null;
  let whooshGain = null;
  let sizzleGain = null;
  let swirlFilter = null;
  let swirlGain = null;

  // Environment crossfade gains & dynamic modulators
  let forestGain = null;
  let forestFilterA = null;
  let forestFilterB = null;
  let beachGain = null;
  let beachSurfFilter = null;
  let beachSurfGain = null;
  let beachFoamGain = null;
  let alpineGain = null;
  let alpineFilter = null;
  let rainGain = null;
  let nextRainDropAt = 0;

  function buildNoiseBuffers(ac) {
    const sr = ac.sampleRate;

    // 4s Stereo Brown-Pink warm rumble buffer
    brownBuffer = ac.createBuffer(2, sr * 4, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = brownBuffer.getChannelData(ch);
      let last = 0;
      for (let i = 0; i < d.length; i++) {
        const w = Math.random() * 2 - 1;
        last = (last + 0.028 * w) / 1.028;
        d[i] = clamp(last * 3.4, -1, 1);
      }
    }

    // 4s Stereo Pink noise buffer (Voss-McCartney 3-pole approximation)
    pinkBuffer = ac.createBuffer(2, sr * 4, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = pinkBuffer.getChannelData(ch);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      for (let i = 0; i < d.length; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.99765 * b0 + w * 0.099046;
        b1 = 0.963 * b1 + w * 0.2965164;
        b2 = 0.57 * b2 + w * 1.0526913;
        b3 = 0.1848 * w;
        d[i] = clamp((b0 + b1 + b2 + b3) * 0.18, -1, 1);
      }
    }

    // 0.25s crisp white impulse buffer for crackles, snaps & droplets
    crackBuffer = ac.createBuffer(1, Math.floor(sr * 0.25), sr);
    const cd = crackBuffer.getChannelData(0);
    for (let i = 0; i < cd.length; i++) {
      cd[i] = Math.random() * 2 - 1;
    }
  }

  function ensureContext() {
    if (ctx && master) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;

    ctx = new AC({ latencyHint: 'interactive' });
    buildNoiseBuffers(ctx);

    master = ctx.createGain();
    master.gain.value = 0;

    // Gentle analog warmth & limiter stage so loud pops never clip harshly
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -10;
    comp.knee.value = 18;
    comp.ratio.value = 4;
    comp.attack.value = 0.004;
    comp.release.value = 0.16;

    const warmth = ctx.createBiquadFilter();
    warmth.type = 'lowshelf';
    warmth.frequency.value = 180;
    warmth.gain.value = 3.2;

    master.connect(warmth);
    warmth.connect(comp);
    comp.connect(ctx.destination);

    // --- Layer 1: Deep Thermal Hearth Roar ---
    const roarSrc = ctx.createBufferSource();
    roarSrc.buffer = brownBuffer;
    roarSrc.loop = true;
    roarFilter = ctx.createBiquadFilter();
    roarFilter.type = 'lowpass';
    roarFilter.frequency.value = 135;
    roarFilter.Q.value = 0.85;
    roarGain = ctx.createGain();
    roarGain.gain.value = 0.34;
    roarSrc.connect(roarFilter);
    roarFilter.connect(roarGain);
    roarGain.connect(master);
    roarSrc.start();

    // --- Layer 1B: Oxygen Breath-Stoke Flame Whoosh ---
    const whooshSrc = ctx.createBufferSource();
    whooshSrc.buffer = pinkBuffer;
    whooshSrc.loop = true;
    whooshFilter = ctx.createBiquadFilter();
    whooshFilter.type = 'bandpass';
    whooshFilter.frequency.value = 320;
    whooshFilter.Q.value = 1.1;
    whooshGain = ctx.createGain();
    whooshGain.gain.value = 0.015;
    whooshSrc.connect(whooshFilter);
    whooshFilter.connect(whooshGain);
    whooshGain.connect(master);
    whooshSrc.start();

    // --- Layer 2: Continuous Fine Sap & Resin Sizzle ---
    const sizzleSrc = ctx.createBufferSource();
    sizzleSrc.buffer = pinkBuffer;
    sizzleSrc.loop = true;
    const sizzleFilter = ctx.createBiquadFilter();
    sizzleFilter.type = 'bandpass';
    sizzleFilter.frequency.value = 5200;
    sizzleFilter.Q.value = 0.9;
    sizzleGain = ctx.createGain();
    sizzleGain.gain.value = 0.018;
    sizzleSrc.connect(sizzleFilter);
    sizzleFilter.connect(sizzleGain);
    sizzleGain.connect(master);
    sizzleSrc.start();

    // --- Layer 4: Interactive Hand / Cursor Aerodynamic Swirl Whisper ---
    const swirlSrc = ctx.createBufferSource();
    swirlSrc.buffer = pinkBuffer;
    swirlSrc.loop = true;
    swirlFilter = ctx.createBiquadFilter();
    swirlFilter.type = 'bandpass';
    swirlFilter.frequency.value = 640;
    swirlFilter.Q.value = 2.1;
    swirlGain = ctx.createGain();
    swirlGain.gain.value = 0.0001;
    swirlSrc.connect(swirlFilter);
    swirlFilter.connect(swirlGain);
    swirlGain.connect(master);
    swirlSrc.start();

    // --- Layer 5A: Pine Forest Nocturnal Breeze ---
    forestGain = ctx.createGain();
    forestGain.gain.value = currentSetting === 'forest' ? 1 : 0.0001;
    forestGain.connect(master);

    const fSrcA = ctx.createBufferSource();
    fSrcA.buffer = pinkBuffer;
    fSrcA.loop = true;
    forestFilterA = ctx.createBiquadFilter();
    forestFilterA.type = 'bandpass';
    forestFilterA.frequency.value = 360;
    forestFilterA.Q.value = 2.4;
    const fGainA = ctx.createGain();
    fGainA.gain.value = 0.085;
    fSrcA.connect(forestFilterA);
    forestFilterA.connect(fGainA);
    fGainA.connect(forestGain);
    fSrcA.start();

    const fSrcB = ctx.createBufferSource();
    fSrcB.buffer = pinkBuffer;
    fSrcB.loop = true;
    forestFilterB = ctx.createBiquadFilter();
    forestFilterB.type = 'bandpass';
    forestFilterB.frequency.value = 820;
    forestFilterB.Q.value = 3.2;
    const fGainB = ctx.createGain();
    fGainB.gain.value = 0.032;
    fSrcB.connect(forestFilterB);
    forestFilterB.connect(fGainB);
    fGainB.connect(forestGain);
    fSrcB.start(0, 1.3);

    // --- Layer 5B: Moonlit Beach Rolling Ocean Surf ---
    beachGain = ctx.createGain();
    beachGain.gain.value = currentSetting === 'beach' ? 1 : 0.0001;
    beachGain.connect(master);

    const surfSrc = ctx.createBufferSource();
    surfSrc.buffer = brownBuffer;
    surfSrc.loop = true;
    beachSurfFilter = ctx.createBiquadFilter();
    beachSurfFilter.type = 'lowpass';
    beachSurfFilter.frequency.value = 260;
    beachSurfFilter.Q.value = 0.7;
    beachSurfGain = ctx.createGain();
    beachSurfGain.gain.value = 0.16;
    surfSrc.connect(beachSurfFilter);
    beachSurfFilter.connect(beachSurfGain);
    beachSurfGain.connect(beachGain);
    surfSrc.start(0, 0.7);

    const foamSrc = ctx.createBufferSource();
    foamSrc.buffer = pinkBuffer;
    foamSrc.loop = true;
    const foamFilter = ctx.createBiquadFilter();
    foamFilter.type = 'bandpass';
    foamFilter.frequency.value = 1850;
    foamFilter.Q.value = 0.75;
    beachFoamGain = ctx.createGain();
    beachFoamGain.gain.value = 0.025;
    foamSrc.connect(foamFilter);
    foamFilter.connect(beachFoamGain);
    beachFoamGain.connect(beachGain);
    foamSrc.start(0, 2.1);

    // --- Layer 5C: Alpine Ridge Velvety Night Air ---
    alpineGain = ctx.createGain();
    alpineGain.gain.value = currentSetting === 'alpine' ? 1 : 0.0001;
    alpineGain.connect(master);

    const alpSrc = ctx.createBufferSource();
    alpSrc.buffer = pinkBuffer;
    alpSrc.loop = true;
    alpineFilter = ctx.createBiquadFilter();
    alpineFilter.type = 'bandpass';
    alpineFilter.frequency.value = 480;
    alpineFilter.Q.value = 3.0;
    const alpInner = ctx.createGain();
    alpInner.gain.value = 0.095;
    alpSrc.connect(alpineFilter);
    alpineFilter.connect(alpInner);
    alpInner.connect(alpineGain);
    alpSrc.start(0, 0.4);

    // --- Layer 5D: Rain Shelter Twilight Patter ---
    rainGain = ctx.createGain();
    rainGain.gain.value = currentSetting === 'rain' ? 1 : 0.0001;
    rainGain.connect(master);

    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = pinkBuffer;
    rainSrc.loop = true;
    const rainHp = ctx.createBiquadFilter();
    rainHp.type = 'highpass';
    rainHp.frequency.value = 950;
    const rainLp = ctx.createBiquadFilter();
    rainLp.type = 'lowpass';
    rainLp.frequency.value = 4600;
    const rainBed = ctx.createGain();
    rainBed.gain.value = 0.135;
    rainSrc.connect(rainHp);
    rainHp.connect(rainLp);
    rainLp.connect(rainBed);
    rainBed.connect(rainGain);
    rainSrc.start(0, 1.8);

    return true;
  }

  function setSetting(settingId) {
    currentSetting = settingId || 'forest';
    if (!ctx || !forestGain) return;
    const now = ctx.currentTime;
    const tc = 0.45;
    forestGain.gain.setTargetAtTime(currentSetting === 'forest' ? 1 : 0.0001, now, tc);
    beachGain.gain.setTargetAtTime(currentSetting === 'beach' ? 1 : 0.0001, now, tc);
    alpineGain.gain.setTargetAtTime(currentSetting === 'alpine' ? 1 : 0.0001, now, tc);
    rainGain.gain.setTargetAtTime(currentSetting === 'rain' ? 1 : 0.0001, now, tc);
  }

  function playCrackleTick(intensity, pan, delaySec = 0) {
    if (!ctx || !master || !crackBuffer) return;
    const t0 = ctx.currentTime + delaySec;
    const src = ctx.createBufferSource();
    src.buffer = crackBuffer;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2400 + Math.random() * 4400;
    bp.Q.value = 1.6 + Math.random() * 2.2;

    const g = ctx.createGain();
    const peak = (0.045 + intensity * 0.13) * (0.7 + Math.random() * 0.6);
    const dur = 0.005 + Math.random() * 0.011;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + 0.0012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    const panner = makeStereoPanner(ctx, pan);
    src.connect(bp);
    bp.connect(g);
    g.connect(panner);
    panner.connect(master);

    src.start(t0, Math.random() * 0.18, dur + 0.01);
  }

  function playResinPop(intensity, pan) {
    if (!ctx || !master || !crackBuffer) return;
    const t0 = ctx.currentTime;
    const panner = makeStereoPanner(ctx, pan);
    panner.connect(master);

    // 1. Crisp wood-fiber snap transient
    const snap = ctx.createBufferSource();
    snap.buffer = crackBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1750 + Math.random() * 2400;
    bp.Q.value = 1.3;
    const sg = ctx.createGain();
    const sPeak = 0.12 + intensity * 0.22;
    sg.gain.setValueAtTime(0.0001, t0);
    sg.gain.exponentialRampToValueAtTime(sPeak, t0 + 0.0015);
    sg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.024);
    snap.connect(bp);
    bp.connect(sg);
    sg.connect(panner);
    snap.start(t0, Math.random() * 0.15, 0.035);

    // 2. Resonant hollow wood-chamber pop ping (signature real campfire sound!)
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    const startFreq = 680 + Math.random() * 640;
    osc.frequency.setValueAtTime(startFreq, t0);
    osc.frequency.exponentialRampToValueAtTime(startFreq * 0.34, t0 + 0.026);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.0001, t0);
    og.gain.exponentialRampToValueAtTime(0.075 + intensity * 0.11, t0 + 0.002);
    og.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.032);
    osc.connect(og);
    og.connect(panner);
    osc.start(t0);
    osc.stop(t0 + 0.036);

    // 3. Tiny trailing spark flutter ticks
    playCrackleTick(intensity * 0.55, pan + (Math.random() - 0.5) * 0.25, 0.018 + Math.random() * 0.025);
  }

  function playLogSettle(intensity, pan) {
    if (!ctx || !master || !crackBuffer) return;
    const t0 = ctx.currentTime;
    const panner = makeStereoPanner(ctx, pan);
    panner.connect(master);

    // Deep resonant charred-wood thump
    const thump = ctx.createOscillator();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(128 + Math.random() * 34, t0);
    thump.frequency.exponentialRampToValueAtTime(48, t0 + 0.14);
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(0.0001, t0);
    tg.gain.exponentialRampToValueAtTime(0.16 + intensity * 0.14, t0 + 0.008);
    tg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.17);
    thump.connect(tg);
    tg.connect(panner);
    thump.start(t0);
    thump.stop(t0 + 0.19);

    // Staggered dry bark fracture & tumbling ember cascade
    playResinPop(intensity * 0.85, pan);
    playCrackleTick(intensity * 0.75, pan - 0.12, 0.045);
    playCrackleTick(intensity * 0.65, pan + 0.18, 0.088);
    playCrackleTick(intensity * 0.5, pan + 0.05, 0.135);
    playCrackleTick(intensity * 0.4, pan - 0.22, 0.19);
  }

  function playRainDroplet() {
    if (!ctx || !rainGain) return;
    const t0 = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    const base = 1100 + Math.random() * 1700;
    osc.frequency.setValueAtTime(base, t0);
    osc.frequency.exponentialRampToValueAtTime(base * 1.48, t0 + 0.022);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.012 + Math.random() * 0.016, t0 + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.032);
    const panner = makeStereoPanner(ctx, (Math.random() - 0.5) * 1.5);
    osc.connect(g);
    g.connect(panner);
    panner.connect(rainGain);
    osc.start(t0);
    osc.stop(t0 + 0.038);
  }

  function playPyrolysisFlare(intensity, pan) {
    if (!ctx || !pinkBuffer || !master) return;
    const t0 = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = pinkBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(240, t0);
    bp.frequency.exponentialRampToValueAtTime(780 + intensity * 380, t0 + 0.14);
    bp.frequency.exponentialRampToValueAtTime(280, t0 + 0.42);
    bp.Q.value = 1.65;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(0.095 + intensity * 0.085, t0 + 0.055);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.44);

    const panner = makeStereoPanner(ctx, pan);
    src.connect(bp);
    bp.connect(g);
    g.connect(panner);
    panner.connect(master);
    src.start(t0, Math.random() * 2.5, 0.46);
    playCrackleTick(intensity * 0.82, pan * 0.5, 0.035);
  }

  function triggerEvent(ev) {
    if (!enabled || !ctx || ctx.state !== 'running') return;
    const pan = clamp((ev.x || 0) * 1.4, -0.82, 0.82);
    if (ev.type === 'tick') {
      playCrackleTick(ev.intensity, pan);
    } else if (ev.type === 'pop') {
      playResinPop(ev.intensity, pan);
    } else if (ev.type === 'settle') {
      playLogSettle(ev.intensity, pan);
    } else if (ev.type === 'pyrolysis') {
      playPyrolysisFlare(ev.intensity, pan);
    }
  }

  function update(state) {
    if (!enabled || !ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const t = state.time;

    // 1. Dynamic thermal roar & oxygen stoke flare (enriched gently by living hearth tending memory)
    const tending = state.tendingEnergy || 0;
    const roarFreq = 95 + state.baseIntensity * 65 + state.oxygen * 145 + tending * 22 + state.flicker * 24;
    const roarVol = 0.24 + state.baseIntensity * 0.18 + state.oxygen * 0.26 + tending * 0.055;
    roarFilter.frequency.setTargetAtTime(roarFreq, now, 0.08);
    roarGain.gain.setTargetAtTime(roarVol, now, 0.08);

    // 2. Audible soft whoosh when blowing on coals or during strong gusts
    const gustMag = Math.hypot(state.draftX, state.draftZ);
    const whooshVol = 0.008 + state.oxygen * 0.145 + gustMag * 0.025;
    whooshFilter.frequency.setTargetAtTime(260 + state.oxygen * 340, now, 0.07);
    whooshGain.gain.setTargetAtTime(whooshVol, now, 0.07);

    // 3. Delicate continuous sap sizzle scales with coal heat + hearth memory
    sizzleGain.gain.setTargetAtTime(0.012 + state.coalHeat * 0.014 + tending * 0.006, now, 0.15);

    // 4. Interactive touch/hand aerodynamic spark rustle
    const swirlEnergy = state.swirlActive * clamp(state.swirlSpeed * 0.35, 0, 1);
    swirlFilter.frequency.setTargetAtTime(480 + swirlEnergy * 720, now, 0.06);
    swirlGain.gain.setTargetAtTime(0.0001 + swirlEnergy * 0.055, now, 0.06);

    // 5. Environment-specific slow organic modulations
    if (currentSetting === 'forest') {
      forestFilterA.frequency.setTargetAtTime(320 + Math.sin(t * 0.23) * 95 + gustMag * 120, now, 0.25);
      forestFilterB.frequency.setTargetAtTime(760 + Math.cos(t * 0.17 + 1.4) * 190, now, 0.25);
    } else if (currentSetting === 'beach') {
      // Synchronized with visual ~8-second rolling surf wave (sin(t * 0.78))
      const swell = 0.5 + 0.5 * Math.sin(t * 0.78);
      const foam = Math.pow(0.5 + 0.5 * Math.sin(t * 0.78 - 0.85), 2.2);
      beachSurfFilter.frequency.setTargetAtTime(140 + swell * 260, now, 0.18);
      beachSurfGain.gain.setTargetAtTime(0.095 + swell * 0.16, now, 0.18);
      beachFoamGain.gain.setTargetAtTime(0.008 + foam * 0.062, now, 0.15);
    } else if (currentSetting === 'alpine') {
      alpineFilter.frequency.setTargetAtTime(420 + Math.sin(t * 0.19) * 160 + gustMag * 180, now, 0.28);
    } else if (currentSetting === 'rain') {
      if (now >= nextRainDropAt) {
        nextRainDropAt = now + 0.06 + Math.random() * 0.22;
        playRainDroplet();
      }
    }
  }

  function setEnabled(next) {
    const want = Boolean(next);
    if (want) {
      if (!ensureContext()) return false;
      // Synchronous iOS Chrome/WebKit unlock inside user tap gesture!
      unlockIOSAudioSession(ctx);
      enabled = true;
      setSetting(currentSetting);
      master.gain.setTargetAtTime(0.86, ctx.currentTime, 0.25);
      return true;
    } else {
      enabled = false;
      if (ctx && master) {
        master.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.14);
      }
      return false;
    }
  }

  function toggle() {
    return setEnabled(!enabled);
  }

  function stop() {
    setEnabled(false);
  }

  return {
    toggle,
    setEnabled,
    stop,
    setSetting,
    triggerEvent,
    update,
    get enabled() {
      return enabled;
    },
  };
}
