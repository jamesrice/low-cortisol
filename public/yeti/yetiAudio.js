/**
 * Procedural Nurturing Voice, Chest Purr & Alpine Wind Audio Engine for Yeti / Bigfoot.
 *
 * Includes full iOS Chrome/WebKit audio unlock (navigator.audioSession + silent WAV
 * + synchronous AudioContext resume inside user gesture).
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

export function createYetiAudio() {
  let ctx = null;
  let master = null;
  let purrOscA = null;
  let purrOscB = null;
  let purrLfo = null;
  let purrGain = null;
  let windGain = null;
  let noiseBuffer = null;
  let enabled = false;

  function ensureContext() {
    if (ctx && master) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC({ latencyHint: 'interactive' });

    master = ctx.createGain();
    master.gain.value = 0;

    const warmBus = ctx.createBiquadFilter();
    warmBus.type = 'lowpass';
    warmBus.frequency.value = 1800;
    warmBus.Q.value = 0.6;

    master.connect(warmBus);
    warmBus.connect(ctx.destination);

    // Pre-generate 2s pink-ish noise buffer for breath, snow wind & nose-boop huff
    const sr = ctx.sampleRate;
    noiseBuffer = ctx.createBuffer(1, sr * 2, sr);
    const data = noiseBuffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.02) * 0.7;
    }

    // Subtle alpine breeze / forest air bed
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = noiseBuffer;
    windSrc.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 260;
    windFilter.Q.value = 1.4;
    windGain = ctx.createGain();
    windGain.gain.value = 0.045;
    windSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(master);
    windSrc.start();

    // Continuous deep warm chest purr / nurturing resonant hum (modulated by calm & petting)
    const purrFilter = ctx.createBiquadFilter();
    purrFilter.type = 'lowpass';
    purrFilter.frequency.value = 210;
    purrFilter.Q.value = 1.8;

    purrGain = ctx.createGain();
    purrGain.gain.value = 0.001;

    purrOscA = ctx.createOscillator();
    purrOscA.type = 'sawtooth';
    purrOscA.frequency.value = 58; // deep comforting bass resonance

    purrOscB = ctx.createOscillator();
    purrOscB.type = 'triangle';
    purrOscB.frequency.value = 87; // warm resonant fifth (58 * 1.5)

    // Gentle purr flutter LFO (~16Hz chest purr vibration)
    purrLfo = ctx.createOscillator();
    purrLfo.type = 'sine';
    purrLfo.frequency.value = 15.5;
    const lfoDepth = ctx.createGain();
    lfoDepth.gain.value = 28;
    purrLfo.connect(lfoDepth);
    lfoDepth.connect(purrFilter.frequency);

    const mixA = ctx.createGain();
    mixA.gain.value = 0.55;
    const mixB = ctx.createGain();
    mixB.gain.value = 0.45;

    purrOscA.connect(mixA);
    purrOscB.connect(mixB);
    mixA.connect(purrFilter);
    mixB.connect(purrFilter);
    purrFilter.connect(purrGain);
    purrGain.connect(master);

    purrOscA.start();
    purrOscB.start();
    purrLfo.start();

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
      master.gain.setTargetAtTime(0.68, now, 0.08);
    } else if (ctx && master) {
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setTargetAtTime(0, now, 0.08);
    }
    return enabled;
  }

  /** Continuously modulate the warm chest purr based on calm, affection & petting warmth. */
  function updateContinuous(calm, pettingIntensity, scritchBliss, breathPhase) {
    if (!enabled || !ctx || !purrGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const breathWave = 0.72 + 0.28 * Math.sin(breathPhase);
    // Purr grows rich and nurturing as calm rises and while being petted/scritched
    const targetPurr =
      (0.015 + Math.pow(calm, 1.4) * 0.14 + pettingIntensity * 0.12 + scritchBliss * 0.11) *
      breathWave;
    purrGain.gain.setTargetAtTime(targetPurr, now, 0.12);

    // Pitch gently warms upward by a few Hz as he relaxes into nurturing mode
    const baseHz = 54 + calm * 12 + scritchBliss * 6;
    purrOscA.frequency.setTargetAtTime(baseHz, now, 0.25);
    purrOscB.frequency.setTargetAtTime(baseHz * 1.5, now, 0.25);
  }

  /** Soft melodic questioning "hmm-oo?" coo when he wants attention. */
  function playAttentionCoo() {
    if (!enabled || !ctx || !master) return;
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(118, now);
    osc.frequency.exponentialRampToValueAtTime(152, now + 0.28);
    osc.frequency.exponentialRampToValueAtTime(174, now + 0.52);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(340, now);
    filter.frequency.linearRampToValueAtTime(480, now + 0.45);
    filter.Q.value = 2.4;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.24, now + 0.12);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.68);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    osc.start(now);
    osc.stop(now + 0.72);
  }

  /** Deep warm nurturing exhaled sigh + gentle lullaby hum when deeply calmed. */
  function playNurturingSigh() {
    if (!enabled || !ctx || !master || !noiseBuffer) return;
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    const now = ctx.currentTime;

    // Warm falling melodic hum ("mmmmm-ahhh")
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(132, now);
    osc.frequency.exponentialRampToValueAtTime(98, now + 1.15);

    const humGain = ctx.createGain();
    humGain.gain.setValueAtTime(0.0001, now);
    humGain.gain.linearRampToValueAtTime(0.18, now + 0.25);
    humGain.gain.exponentialRampToValueAtTime(0.0005, now + 1.3);

    osc.connect(humGain);
    humGain.connect(master);
    osc.start(now);
    osc.stop(now + 1.35);

    // Soft breathy exhale
    const breath = ctx.createBufferSource();
    breath.buffer = noiseBuffer;
    const bf = ctx.createBiquadFilter();
    bf.type = 'bandpass';
    bf.frequency.setValueAtTime(420, now);
    bf.frequency.exponentialRampToValueAtTime(220, now + 1.2);
    bf.Q.value = 1.6;
    const bg = ctx.createGain();
    bg.gain.setValueAtTime(0.0001, now);
    bg.gain.linearRampToValueAtTime(0.14, now + 0.22);
    bg.gain.exponentialRampToValueAtTime(0.0005, now + 1.25);

    breath.connect(bf);
    bf.connect(bg);
    bg.connect(master);
    breath.start(now);
    breath.stop(now + 1.3);
  }

  /** Playful surprised nose-boop huff/sneeze puff! */
  function playNoseBoopHuff() {
    if (!enabled || !ctx || !master || !noiseBuffer) return;
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    const now = ctx.currentTime;

    // Quick surprised chirp
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(235, now + 0.08);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.22);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.0001, now);
    og.gain.linearRampToValueAtTime(0.2, now + 0.02);
    og.gain.exponentialRampToValueAtTime(0.0005, now + 0.25);
    osc.connect(og);
    og.connect(master);
    osc.start(now);
    osc.stop(now + 0.28);

    // Puff of snowy breath
    const puff = ctx.createBufferSource();
    puff.buffer = noiseBuffer;
    const pf = ctx.createBiquadFilter();
    pf.type = 'bandpass';
    pf.frequency.setValueAtTime(950, now + 0.06);
    pf.frequency.exponentialRampToValueAtTime(360, now + 0.36);
    pf.Q.value = 1.1;
    const pg = ctx.createGain();
    pg.gain.setValueAtTime(0.0001, now + 0.05);
    pg.gain.linearRampToValueAtTime(0.28, now + 0.09);
    pg.gain.exponentialRampToValueAtTime(0.0005, now + 0.4);
    puff.connect(pf);
    pf.connect(pg);
    pg.connect(master);
    puff.start(now + 0.05);
    puff.stop(now + 0.45);
  }

  /** Sweet little "ummmm?" purr-hum after 15s of no touching when looking straight at user. */
  function playAttentionUmmm() {
    if (!enabled || !ctx || !master) return;
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    const now = ctx.currentTime;

    // Warm nasal "ummmm?" fundamental + harmonic
    const osc1 = ctx.createOscillator();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(102, now);
    osc1.frequency.exponentialRampToValueAtTime(126, now + 0.35);
    osc1.frequency.exponentialRampToValueAtTime(144, now + 0.78);
    osc1.frequency.exponentialRampToValueAtTime(132, now + 1.05);

    const osc2 = ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(204, now);
    osc2.frequency.exponentialRampToValueAtTime(252, now + 0.35);
    osc2.frequency.exponentialRampToValueAtTime(288, now + 0.78);

    // Gentle purr flutter AM on the "ummmm"
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 18;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.06;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(290, now);
    filter.frequency.linearRampToValueAtTime(420, now + 0.75);
    filter.Q.value = 2.2;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.28, now + 0.16);
    gain.gain.setValueAtTime(0.24, now + 0.72);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + 1.18);

    lfo.connect(lfoGain);
    lfoGain.connect(gain.gain);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(master);

    osc1.start(now);
    osc2.start(now);
    lfo.start(now);
    osc1.stop(now + 1.22);
    osc2.stop(now + 1.22);
    lfo.stop(now + 1.22);
  }

  /** Big dramatic deep chest growl rising into a resonant mountain howl after 30s untouched! */
  function playGrowlHowl() {
    if (!enabled || !ctx || !master || !noiseBuffer) return;
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    const now = ctx.currentTime;

    // 1. Deep sub-bass guttural growl (0.0s -> 1.15s)
    const growlOsc = ctx.createOscillator();
    growlOsc.type = 'sawtooth';
    growlOsc.frequency.setValueAtTime(62, now);
    growlOsc.frequency.linearRampToValueAtTime(52, now + 0.55);
    growlOsc.frequency.exponentialRampToValueAtTime(98, now + 1.15);

    const growlSub = ctx.createOscillator();
    growlSub.type = 'triangle';
    growlSub.frequency.setValueAtTime(34, now);
    growlSub.frequency.linearRampToValueAtTime(48, now + 1.1);

    const growlLfo = ctx.createOscillator();
    growlLfo.type = 'sine';
    growlLfo.frequency.value = 26;
    const growlMod = ctx.createGain();
    growlMod.gain.value = 18;
    growlLfo.connect(growlMod);
    growlMod.connect(growlOsc.frequency);

    const growlFilter = ctx.createBiquadFilter();
    growlFilter.type = 'lowpass';
    growlFilter.frequency.setValueAtTime(220, now);
    growlFilter.frequency.linearRampToValueAtTime(420, now + 0.9);
    growlFilter.Q.value = 2.6;

    const growlGain = ctx.createGain();
    growlGain.gain.setValueAtTime(0.0001, now);
    growlGain.gain.linearRampToValueAtTime(0.46, now + 0.18);
    growlGain.gain.setValueAtTime(0.42, now + 0.85);
    growlGain.gain.exponentialRampToValueAtTime(0.0005, now + 1.45);

    growlOsc.connect(growlFilter);
    growlSub.connect(growlFilter);
    growlFilter.connect(growlGain);
    growlGain.connect(master);

    growlOsc.start(now);
    growlSub.start(now);
    growlLfo.start(now);
    growlOsc.stop(now + 1.5);
    growlSub.stop(now + 1.5);
    growlLfo.stop(now + 1.5);

    // 2. Soaring resonant mountain howl (0.75s -> 3.1s)
    const hStart = now + 0.72;
    const howlMain = ctx.createOscillator();
    howlMain.type = 'sawtooth';
    howlMain.frequency.setValueAtTime(118, hStart);
    howlMain.frequency.exponentialRampToValueAtTime(285, hStart + 0.65);
    howlMain.frequency.exponentialRampToValueAtTime(262, hStart + 1.35);
    howlMain.frequency.exponentialRampToValueAtTime(128, hStart + 2.35);

    const howlHarm = ctx.createOscillator();
    howlHarm.type = 'triangle';
    howlHarm.frequency.setValueAtTime(177, hStart);
    howlHarm.frequency.exponentialRampToValueAtTime(426, hStart + 0.65);
    howlHarm.frequency.exponentialRampToValueAtTime(192, hStart + 2.35);

    // Formant vocal filter ("ooooh-AAAAH-ooooh")
    const vocalFilter = ctx.createBiquadFilter();
    vocalFilter.type = 'bandpass';
    vocalFilter.frequency.setValueAtTime(420, hStart);
    vocalFilter.frequency.exponentialRampToValueAtTime(860, hStart + 0.7);
    vocalFilter.frequency.exponentialRampToValueAtTime(340, hStart + 2.35);
    vocalFilter.Q.value = 3.2;

    const howlGain = ctx.createGain();
    howlGain.gain.setValueAtTime(0.0001, hStart);
    howlGain.gain.linearRampToValueAtTime(0.52, hStart + 0.42);
    howlGain.gain.setValueAtTime(0.46, hStart + 1.35);
    howlGain.gain.exponentialRampToValueAtTime(0.0005, hStart + 2.45);

    howlMain.connect(vocalFilter);
    howlHarm.connect(vocalFilter);
    vocalFilter.connect(howlGain);
    howlGain.connect(master);

    // Alpine canyon echo tap
    const delay = ctx.createDelay(0.6);
    delay.delayTime.value = 0.28;
    const echoGain = ctx.createGain();
    echoGain.gain.value = 0.28;
    howlGain.connect(delay);
    delay.connect(echoGain);
    echoGain.connect(master);

    howlMain.start(hStart);
    howlHarm.start(hStart);
    howlMain.stop(hStart + 2.55);
    howlHarm.stop(hStart + 2.55);

    // 3. Roaring breath noise layer
    const roarNoise = ctx.createBufferSource();
    roarNoise.buffer = noiseBuffer;
    const rf = ctx.createBiquadFilter();
    rf.type = 'bandpass';
    rf.frequency.setValueAtTime(320, now);
    rf.frequency.exponentialRampToValueAtTime(780, hStart + 0.65);
    rf.frequency.exponentialRampToValueAtTime(240, hStart + 2.2);
    rf.Q.value = 1.4;
    const rg = ctx.createGain();
    rg.gain.setValueAtTime(0.0001, now);
    rg.gain.linearRampToValueAtTime(0.28, hStart + 0.35);
    rg.gain.exponentialRampToValueAtTime(0.0005, hStart + 2.25);

    roarNoise.connect(rf);
    rf.connect(rg);
    rg.connect(master);
    roarNoise.start(now);
    roarNoise.stop(hStart + 2.35);
  }

  /** Startled wide-eyed inhaled gasp when CO2 blast or loud sound triggers recoil! */
  function playRecoilGasp() {
    if (!enabled || !ctx || !master || !noiseBuffer) return;
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(310, now + 0.14);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.28);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.0001, now);
    og.gain.linearRampToValueAtTime(0.22, now + 0.035);
    og.gain.exponentialRampToValueAtTime(0.0005, now + 0.32);
    osc.connect(og);
    og.connect(master);
    osc.start(now);
    osc.stop(now + 0.35);

    // Quick surprised inward breath whoosh
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(620, now);
    f.frequency.exponentialRampToValueAtTime(1380, now + 0.18);
    f.Q.value = 2.0;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.0001, now);
    ng.gain.linearRampToValueAtTime(0.22, now + 0.05);
    ng.gain.exponentialRampToValueAtTime(0.0005, now + 0.26);
    src.connect(f);
    f.connect(ng);
    ng.connect(master);
    src.start(now);
    src.stop(now + 0.3);
  }

  /** Joyful buoyant springy hop sound on barometric pressure drop (upward toss)! */
  function playHopBoing() {
    if (!enabled || !ctx || !master) return;
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(295, now + 0.18);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.34);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.26, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 0.38);
    osc.connect(g);
    g.connect(master);
    osc.start(now);
    osc.stop(now + 0.42);
  }

  /** Playful low ducking whoosh on barometric pressure increase (downward drop)! */
  function playDuckCrouch() {
    if (!enabled || !ctx || !master) return;
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(84, now + 0.26);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.22, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 0.32);
    osc.connect(g);
    g.connect(master);
    osc.start(now);
    osc.stop(now + 0.35);
  }

  /** Whimsical rising alpine chime swirl during a 360° gyro pirouette! */
  function playPirouetteChime() {
    if (!enabled || !ctx || !master) return;
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    const now = ctx.currentTime;
    const notes = [392.0, 493.88, 587.33, 783.99];
    notes.forEach((hz, idx) => {
      const t0 = now + idx * 0.095;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(hz, t0);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.11, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0004, t0 + 0.55);
      osc.connect(g);
      g.connect(master);
      osc.start(t0);
      osc.stop(t0 + 0.6);
    });
  }

  return {
    get enabled() {
      return enabled;
    },
    toggle,
    updateContinuous,
    playAttentionCoo,
    playAttentionUmmm,
    playGrowlHowl,
    playNurturingSigh,
    playNoseBoopHuff,
    playRecoilGasp,
    playHopBoing,
    playDuckCrouch,
    playPirouetteChime,
  };
}
