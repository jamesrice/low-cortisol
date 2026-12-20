/**
 * Procedural Spatial Idaho Soundscape Synthesizer for Scenery:
 *   - Camas Prairie: Stereo bearded-wheat wind waves, grain stalk brushing & Western Meadowlark flute song
 *   - Sawtooth River: Multi-band freestone river rumble/babble, Ponderosa pine sigh, bubble & stone-skip plinks
 *   - Coastal Bluff: Misty headland grass gusts, rhythmic ocean swell & soothing open-fifth ambient air
 *
 * Includes mandatory synchronous iOS Chrome/WebKit audio unlock (SCENE_GUIDE.md).
 */

import { clamp, lerp } from './sceneryLogic.js';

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

export function createSceneryAudio() {
  let ctx = null;
  let master = null;
  let enabled = false;
  let activeSetting = 'camas';

  let pinkBuffer = null;

  // Continuous beds
  let wheatWindFilterL = null;
  let wheatWindFilterR = null;
  let wheatWindGain = null;

  let brushFilter = null;
  let brushGain = null;

  let riverDeepGain = null;
  let riverBabbleFilter = null;
  let riverBabbleGain = null;
  let pineSighFilter = null;
  let pineSighGain = null;

  let oceanSurfFilter = null;
  let oceanSurfGain = null;

  let padGain = null;
  let nextBubbleAt = 0;

  function ensureContext() {
    if (ctx && master) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;

    ctx = new AC({ latencyHint: 'interactive' });
    master = ctx.createGain();
    master.gain.value = 0;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -16;
    compressor.ratio.value = 3.2;
    master.connect(compressor);
    compressor.connect(ctx.destination);

    // 4-second seamless pink-brown noise buffer
    const sr = ctx.sampleRate;
    const len = sr * 4;
    pinkBuffer = ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const data = pinkBuffer.getChannelData(ch);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.9975 * b0 + white * 0.028;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.95 * b2 + white * 0.048;
        const fade = Math.min(1, i / 2048, (len - i) / 2048);
        data[i] = (b0 + b1 + b2 + white * 0.018) * 0.65 * fade + (1 - fade) * data[i % 2048 || 0];
      }
    }

    function createLoopSource() {
      const src = ctx.createBufferSource();
      src.buffer = pinkBuffer;
      src.loop = true;
      src.start(0);
      return src;
    }

    // 1. Stereo Prairie Wheat / Coastal Grass Wind Bed
    wheatWindGain = ctx.createGain();
    wheatWindGain.gain.value = 0.06;
    wheatWindGain.connect(master);

    const panL = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
    const panR = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
    if ('pan' in panL) panL.pan.value = -0.62;
    if ('pan' in panR) panR.pan.value = 0.62;

    wheatWindFilterL = ctx.createBiquadFilter();
    wheatWindFilterL.type = 'bandpass';
    wheatWindFilterL.frequency.value = 620;
    wheatWindFilterL.Q.value = 0.85;

    wheatWindFilterR = ctx.createBiquadFilter();
    wheatWindFilterR.type = 'bandpass';
    wheatWindFilterR.frequency.value = 780;
    wheatWindFilterR.Q.value = 0.9;

    createLoopSource().connect(wheatWindFilterL);
    createLoopSource().connect(wheatWindFilterR);
    wheatWindFilterL.connect(panL);
    wheatWindFilterR.connect(panR);
    panL.connect(wheatWindGain);
    panR.connect(wheatWindGain);

    // 2. Interactive Wheat/Grass Brushing Rustle (when hand or cursor strokes through stalks)
    brushFilter = ctx.createBiquadFilter();
    brushFilter.type = 'bandpass';
    brushFilter.frequency.value = 2100;
    brushFilter.Q.value = 1.35;
    brushGain = ctx.createGain();
    brushGain.gain.value = 0;
    createLoopSource().connect(brushFilter);
    brushFilter.connect(brushGain);
    brushGain.connect(master);

    // 3. Sawtooth Freestone River Bed (Deep Boulder Rumble + Riffle Babble + Ponderosa Pine Sigh)
    const riverDeepFilter = ctx.createBiquadFilter();
    riverDeepFilter.type = 'lowpass';
    riverDeepFilter.frequency.value = 165;
    riverDeepGain = ctx.createGain();
    riverDeepGain.gain.value = 0;
    createLoopSource().connect(riverDeepFilter);
    riverDeepFilter.connect(riverDeepGain);
    riverDeepGain.connect(master);

    riverBabbleFilter = ctx.createBiquadFilter();
    riverBabbleFilter.type = 'bandpass';
    riverBabbleFilter.frequency.value = 680;
    riverBabbleFilter.Q.value = 0.72;
    riverBabbleGain = ctx.createGain();
    riverBabbleGain.gain.value = 0;
    createLoopSource().connect(riverBabbleFilter);
    riverBabbleFilter.connect(riverBabbleGain);
    riverBabbleGain.connect(master);

    pineSighFilter = ctx.createBiquadFilter();
    pineSighFilter.type = 'bandpass';
    pineSighFilter.frequency.value = 1480;
    pineSighFilter.Q.value = 1.65;
    pineSighGain = ctx.createGain();
    pineSighGain.gain.value = 0;
    createLoopSource().connect(pineSighFilter);
    pineSighFilter.connect(pineSighGain);
    pineSighGain.connect(master);

    // 4. Coastal Bluff Distant Ocean Surf Wash
    oceanSurfFilter = ctx.createBiquadFilter();
    oceanSurfFilter.type = 'lowpass';
    oceanSurfFilter.frequency.value = 320;
    oceanSurfGain = ctx.createGain();
    oceanSurfGain.gain.value = 0;
    createLoopSource().connect(oceanSurfFilter);
    oceanSurfFilter.connect(oceanSurfGain);
    oceanSurfGain.connect(master);

    // 5. Whisper-soft Open-Fifth Low-Cortisol Warmth Pad (D2 73.42Hz + A2 110Hz)
    padGain = ctx.createGain();
    padGain.gain.value = 0.016;
    const padLp = ctx.createBiquadFilter();
    padLp.type = 'lowpass';
    padLp.frequency.value = 280;
    for (const freq of [73.42, 110.0, 146.83]) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.value = freq > 120 ? 0.18 : 0.36;
      osc.connect(g);
      g.connect(padLp);
      osc.start(0);
    }
    padLp.connect(padGain);
    padGain.connect(master);

    return true;
  }

  function toggle() {
    enabled = !enabled;
    if (enabled) {
      if (!ensureContext()) {
        enabled = false;
        return false;
      }
      unlockIOSAudioSession(ctx);
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(master.gain.value, now);
      master.gain.linearRampToValueAtTime(0.82, now + 0.45);
    } else if (ctx && master) {
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(master.gain.value, now);
      master.gain.linearRampToValueAtTime(0.0, now + 0.25);
    }
    return enabled;
  }

  function stop() {
    if (!enabled) return;
    enabled = false;
    if (ctx && master) {
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(0, now);
    }
  }

  function setSetting(settingId) {
    activeSetting = settingId;
  }

  // Minnaert resonant water-bubble / skipped-stone plink
  function playWaterPlink(pitchBase = 580, volume = 0.11, pan = 0) {
    if (!enabled || !ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    // Classic upward bubble pitch chirp as air cavity detaches underwater!
    osc.frequency.setValueAtTime(pitchBase * 0.78, now);
    osc.frequency.exponentialRampToValueAtTime(pitchBase * 1.38, now + 0.085);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);

    if (ctx.createStereoPanner) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = clamp(pan, -0.9, 0.9);
      osc.connect(gain);
      gain.connect(panner);
      panner.connect(master);
    } else {
      osc.connect(gain);
      gain.connect(master);
    }
    osc.start(now);
    osc.stop(now + 0.18);
  }

  // Authentic Western Meadowlark (Idaho state bird!) distant flute-like descending phrase
  function playIdahoBirdSong(settingId, pan = 0, intensity = 0.5) {
    if (!enabled || !ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    // Lydian/major pentatonic pure flute notes
    const notes =
      settingId === 'sawtooth'
        ? [1760, 1567.98, 1318.51, 1567.98] // Mountain White-crowned Sparrow clear whistle
        : [1479.98, 1318.51, 1108.73, 987.77, 1174.66]; // Western Meadowlark liquid prairie song

    const outNode = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
    if ('pan' in outNode) outNode.pan.value = clamp(pan, -0.85, 0.85);
    outNode.connect(master);

    notes.forEach((freq, idx) => {
      const t0 = now + idx * 0.145;
      const dur = idx === notes.length - 1 ? 0.28 : 0.13;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq * 1.02, t0);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.985, t0 + dur);

      const peak = 0.022 * intensity;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(peak, t0 + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      osc.connect(g);
      g.connect(outNode);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    });
  }

  function triggerEvent(ev) {
    if (!enabled || !ctx || !ev) return;
    if (ctx.state !== 'running') {
      try {
        ctx.resume().catch(() => {});
      } catch {}
    }

    if (ev.type === 'stone-skip') {
      const hop = ev.hop || 0;
      const freq = 480 + hop * 145 + Math.random() * 60;
      const vol = clamp((0.14 - hop * 0.024) * (ev.intensity || 1), 0.03, 0.16);
      const pan = clamp((ev.x || 0) * 0.12, -0.8, 0.8);
      playWaterPlink(freq, vol, pan);
    } else if (ev.type === 'gust' && pinkBuffer) {
      // Sweeping stereo Chinook wind gust swell
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = pinkBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 0.95;
      bp.frequency.setValueAtTime(340, now);
      bp.frequency.exponentialRampToValueAtTime(980, now + 0.85);
      bp.frequency.exponentialRampToValueAtTime(380, now + 2.4);

      const g = ctx.createGain();
      const peak = 0.11 * clamp(ev.intensity || 0.8, 0.3, 1.3);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(peak, now + 0.55);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 2.6);

      src.connect(bp);
      bp.connect(g);
      g.connect(master);
      src.start(now);
      src.stop(now + 2.7);
    } else if (ev.type === 'bird-call') {
      playIdahoBirdSong(ev.setting || activeSetting, ev.pan || 0, ev.intensity || 0.5);
    }
  }

  function update(state) {
    if (!enabled || !ctx || !master) return;
    if (ctx.state !== 'running') return;

    const now = ctx.currentTime;
    const t = state.time;
    const wind = clamp(state.effectiveWind, 0.05, 2.2);
    const isCamas = state.setting === 'camas';
    const isSawtooth = state.setting === 'sawtooth';
    const isSerenity = state.setting === 'serenity';

    // Traveling stereo wind-gust formant modulation
    const gustL = 0.5 + 0.5 * Math.sin(state.windPhase * 1.35);
    const gustR = 0.5 + 0.5 * Math.sin(state.windPhase * 1.35 - 1.15);
    const wheatTarget = isCamas
      ? 0.045 + wind * 0.085
      : isSerenity
        ? 0.04 + wind * 0.075
        : 0.015 + wind * 0.025;

    wheatWindFilterL.frequency.setTargetAtTime(480 + gustL * 460 * wind, now, 0.08);
    wheatWindFilterR.frequency.setTargetAtTime(560 + gustR * 520 * wind, now, 0.08);
    wheatWindGain.gain.setTargetAtTime(wheatTarget, now, 0.12);

    // Tactile grain/grass brushing whisper
    const brushVol = clamp(state.brushIntensity, 0, 1) * 0.095;
    brushFilter.frequency.setTargetAtTime(1750 + state.brushIntensity * 900, now, 0.05);
    brushGain.gain.setTargetAtTime(brushVol, now, 0.06);

    // Sawtooth freestone river + Ponderosa pine needles
    const flow = clamp(state.riverFlow, 0.3, 2.4);
    const babbleLfo = 0.85 + 0.15 * Math.sin(t * 2.7 + Math.sin(t * 1.1));
    riverDeepGain.gain.setTargetAtTime(isSawtooth ? 0.085 * flow : 0.0, now, 0.18);
    riverBabbleFilter.frequency.setTargetAtTime((580 + flow * 190) * babbleLfo, now, 0.09);
    riverBabbleGain.gain.setTargetAtTime(
      isSawtooth ? (0.072 + state.waterTouchIntensity * 0.055) * Math.min(1.5, flow) : 0.0,
      now,
      0.14
    );
    pineSighFilter.frequency.setTargetAtTime(1250 + wind * 480, now, 0.12);
    pineSighGain.gain.setTargetAtTime(isSawtooth ? 0.022 + wind * 0.048 : 0.0, now, 0.16);

    // Spontaneous river riffle bubble plinks in Sawtooth River
    if (isSawtooth && t >= nextBubbleAt) {
      nextBubbleAt = t + lerp(0.45, 1.8, Math.random()) / Math.max(0.6, flow);
      if (Math.random() < 0.65) {
        playWaterPlink(460 + Math.random() * 520, 0.022 + Math.random() * 0.028, (Math.random() - 0.5) * 1.2);
      }
    }

    // Coastal Bluff ocean swell envelope (~9s period surf wash)
    const swellWave = 0.5 + 0.5 * Math.sin(t * 0.68);
    oceanSurfFilter.frequency.setTargetAtTime(210 + swellWave * 280 + wind * 90, now, 0.14);
    oceanSurfGain.gain.setTargetAtTime(
      isSerenity ? 0.048 + swellWave * 0.052 + state.waterTouchIntensity * 0.04 : 0.0,
      now,
      0.18
    );
  }

  return {
    toggle,
    stop,
    setSetting,
    triggerEvent,
    update,
    get enabled() {
      return enabled;
    },
  };
}
