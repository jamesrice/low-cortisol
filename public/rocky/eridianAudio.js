/**
 * Gentle procedural Web Audio Eridian chord & stone-step synthesizer for Rocky.
 * Rocky communicates in musical chords — warm marimba/bell-like harmonics with
 * soft stone footstep taps. Muted until explicitly toggled on by the user.
 *
 * Includes iOS WebKit / Chrome-on-iOS audio session unlock so sound plays
 * reliably inside iframes and even when the iPhone hardware mute switch is on.
 */

const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

function unlockIOSAudioSession(ctx) {
  // 1. iOS 17+ WebKit AudioSession API (bypasses hardware silent switch)
  try {
    if ('audioSession' in navigator && navigator.audioSession) {
      navigator.audioSession.type = 'playback';
    }
  } catch {}

  // 2. Synchronous HTML5 <audio> silent WAV play (activates playback session in Chrome on iOS / WKWebView)
  try {
    const el = new Audio(SILENT_WAV_DATA_URI);
    el.playsInline = true;
    el.setAttribute('playsinline', '');
    el.volume = 0.01;
    const p = el.play();
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch {}

  // 3. Synchronous 1-sample silent buffer + resume() inside the user gesture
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

export function createEridianAudio() {
  let ctx = null;
  let master = null;
  let enabled = false;

  function ensureContext() {
    if (ctx && master) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC({ latencyHint: 'interactive' });
    master = ctx.createGain();
    master.gain.value = 0;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 3400;
    filter.Q.value = 0.7;

    master.connect(filter);
    filter.connect(ctx.destination);
    return true;
  }

  async function toggle() {
    enabled = !enabled;
    if (enabled) {
      if (!ensureContext()) {
        enabled = false;
        return false;
      }
      // Must unlock synchronously inside the tap gesture before any await
      unlockIOSAudioSession(ctx);
      if (ctx.state !== 'running') {
        try {
          await ctx.resume();
        } catch {}
      }
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setTargetAtTime(0.55, now, 0.04);
    } else if (ctx && master) {
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setTargetAtTime(0, now, 0.05);
    }
    return enabled;
  }

  /** Play a warm musical Eridian chord (staggered slightly like plucked stone/marimba chimes). */
  function playChord(frequencies, intensity = 0.85) {
    if (!enabled || !ctx || !master) return;
    if (ctx.state !== 'running') {
      try {
        ctx.resume().catch(() => {});
      } catch {}
    }
    const now = ctx.currentTime;
    frequencies.forEach((hz, idx) => {
      const start = now + idx * 0.032;
      const osc = ctx.createOscillator();
      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(hz, start);
      osc.frequency.exponentialRampToValueAtTime(hz * 1.004, start + 0.08);

      const gain = ctx.createGain();
      const peak = (0.14 / Math.sqrt(frequencies.length)) * intensity;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(peak, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0005, start + 0.58 + idx * 0.06);

      osc.connect(gain);
      gain.connect(master);
      osc.start(start);
      osc.stop(start + 0.75);
    });
  }

  /** Soft stone knock/footstep thud when Rocky plants a limb or knocks. */
  function playStoneTap(pitchHz = 145, volume = 0.35) {
    if (!enabled || !ctx || !master) return;
    if (ctx.state !== 'running') {
      try {
        ctx.resume().catch(() => {});
      } catch {}
    }
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(pitchHz, now);
    osc.frequency.exponentialRampToValueAtTime(pitchHz * 0.52, now + 0.075);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.16 * volume, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.1);

    osc.connect(gain);
    gain.connect(master);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  return {
    get enabled() {
      return enabled;
    },
    toggle,
    playChord,
    playStoneTap,
  };
}
