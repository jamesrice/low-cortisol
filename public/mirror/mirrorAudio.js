/**
 * Tactile procedural Web Audio soundscape for Fogged Mirror.
 * Includes mandatory iOS Chrome / Safari WebKit audio unlock (SCENE_GUIDE.md).
 * Off by default so it never interferes with a live Google Meet call unless toggled on.
 */

const SILENT_WAV =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

export function createMirrorAudio() {
  let ctx = null;
  let masterGain = null;
  let noiseBuffer = null;
  let wipeFilter = null;
  let wipeGain = null;
  let breathFilter = null;
  let breathGain = null;
  let enabled = false;
  let silentAudioEl = null;

  function unlockIOSAudioSync() {
    try {
      if ('audioSession' in navigator && navigator.audioSession) {
        navigator.audioSession.type = 'playback';
      }
    } catch {}
    try {
      if (!silentAudioEl) {
        silentAudioEl = new Audio(SILENT_WAV);
        silentAudioEl.playsInline = true;
      }
      silentAudioEl.currentTime = 0;
      void silentAudioEl.play().catch(() => {});
    } catch {}
  }

  function ensureGraph() {
    if (ctx) return ctx;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    ctx = new AudioCtx();

    masterGain = ctx.createGain();
    masterGain.gain.value = 0.0001;
    masterGain.connect(ctx.destination);

    // 2-second pink-ish noise buffer for glass wipe friction & warm breath mist
    const length = ctx.sampleRate * 2;
    noiseBuffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.14) * 0.45;
    }

    // Continuous wipe friction loop (band-passed damp glass squeak/swish)
    const wipeSrc = ctx.createBufferSource();
    wipeSrc.buffer = noiseBuffer;
    wipeSrc.loop = true;
    wipeFilter = ctx.createBiquadFilter();
    wipeFilter.type = 'bandpass';
    wipeFilter.frequency.value = 1350;
    wipeFilter.Q.value = 2.6;
    wipeGain = ctx.createGain();
    wipeGain.gain.value = 0.0001;
    wipeSrc.connect(wipeFilter);
    wipeFilter.connect(wipeGain);
    wipeGain.connect(masterGain);
    wipeSrc.start();

    // Continuous breath steam hiss loop
    const breathSrc = ctx.createBufferSource();
    breathSrc.buffer = noiseBuffer;
    breathSrc.loop = true;
    breathFilter = ctx.createBiquadFilter();
    breathFilter.type = 'bandpass';
    breathFilter.frequency.value = 720;
    breathFilter.Q.value = 1.1;
    breathGain = ctx.createGain();
    breathGain.gain.value = 0.0001;
    breathSrc.connect(breathFilter);
    breathFilter.connect(breathGain);
    breathGain.connect(masterGain);
    breathSrc.start();

    return ctx;
  }

  function triggerSilentSampleSync() {
    if (!ctx) return;
    try {
      const buf = ctx.createBuffer(1, 1, ctx.sampleRate);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.start(0);
      if (ctx.state !== 'running') {
        void ctx.resume();
      }
    } catch {}
  }

  function toggle() {
    unlockIOSAudioSync();
    ensureGraph();
    if (!ctx) return false;
    triggerSilentSampleSync();

    enabled = !enabled;
    const now = ctx.currentTime;
    if (enabled) {
      if (ctx.state !== 'running') {
        void ctx.resume();
      }
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setTargetAtTime(0.32, now, 0.06);
    } else {
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setTargetAtTime(0.0001, now, 0.05);
    }
    return enabled;
  }

  function disable() {
    enabled = false;
    if (ctx && masterGain) {
      const now = ctx.currentTime;
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setTargetAtTime(0.0001, now, 0.03);
    }
  }

  function updateContinuous({ wipeSpeed = 0, wipeOnFog = 0, breathIntensity = 0 } = {}) {
    if (!enabled || !ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    const clampedWipe = Math.min(1, Math.max(0, wipeSpeed * 0.75)) * Math.min(1, wipeOnFog + 0.25);
    wipeGain.gain.setTargetAtTime(clampedWipe > 0.03 ? clampedWipe * 0.22 : 0.0001, now, 0.045);
    wipeFilter.frequency.setTargetAtTime(980 + clampedWipe * 1450, now, 0.05);

    const clampedBreath = Math.min(1, Math.max(0, breathIntensity));
    breathGain.gain.setTargetAtTime(clampedBreath > 0.05 ? clampedBreath * 0.16 : 0.0001, now, 0.08);
    breathFilter.frequency.setTargetAtTime(520 + clampedBreath * 680, now, 0.08);
  }

  function playNeonChime() {
    if (!enabled || !ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 E5 G5 C6 glassy shimmer
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const start = now + idx * 0.055;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.08 / (idx * 0.35 + 1), start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.58);
      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(start);
      osc.stop(start + 0.62);
    });
  }

  return {
    toggle,
    disable,
    updateContinuous,
    playNeonChime,
    get enabled() {
      return enabled;
    },
  };
}
