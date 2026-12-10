/**
 * Universal host-level Voice & Breath microphone input controller.
 *
 * Lives in the parent React shell so one persistent microphone stream smoothly
 * drives all 12 Low Cortisol scenes across scene switches with zero re-prompting.
 */

export interface VoiceFrame {
  active: boolean;
  /** Overall normalized loudness 0..1 */
  level: number;
  /** Broadband breath/exhale energy 0..1 */
  breath: number;
  /** Spectral centroid 0..1 (low "whooo" -> high "shhhh") */
  pitch: number;
  /** Momentary rising-edge puff/clap/speak burst */
  puff: boolean;
}

export interface VoiceInputState {
  active: boolean;
  loading: boolean;
  error: string | null;
}

export interface VoiceInputController {
  readonly active: boolean;
  start: () => Promise<boolean>;
  stop: () => void;
  setSensitivity: (value: number) => void;
  dispose: () => void;
}

export function createVoiceInput(callbacks: {
  onStateChange: (state: VoiceInputState) => void;
  onFrame: (frame: VoiceFrame) => void;
}): VoiceInputController {
  let ctx: AudioContext | null = null;
  let stream: MediaStream | null = null;
  let source: MediaStreamAudioSourceNode | null = null;
  let analyser: AnalyserNode | null = null;
  let rafId = 0;
  let active = false;
  let sensitivity = 0.65;

  let smoothLevel = 0;
  let smoothBreath = 0;
  let smoothPitch = 0.5;
  let prevPuffHigh = false;
  let lastPuffMs = 0;
  let lastEmitMs = 0;

  let timeBuf: Float32Array<ArrayBuffer> | null = null;
  let freqBuf: Uint8Array<ArrayBuffer> | null = null;

  const emitState = (state: VoiceInputState) => {
    callbacks.onStateChange(state);
  };

  const loop = (nowMs: number) => {
    if (!active || !analyser || !timeBuf || !freqBuf) return;
    rafId = window.requestAnimationFrame(loop);

    // Emit at ~30Hz for crisp response without flooding postMessage
    if (nowMs - lastEmitMs < 33) return;
    lastEmitMs = nowMs;

    analyser.getFloatTimeDomainData(timeBuf);
    analyser.getByteFrequencyData(freqBuf);

    // 1. RMS loudness & zero-crossing rate (high ZCR distinguishes breathy air from pure low hum)
    let sumSq = 0;
    let zeroCrossings = 0;
    for (let i = 0; i < timeBuf.length; i++) {
      const s = timeBuf[i];
      sumSq += s * s;
      if (i > 0 && ((s >= 0 && timeBuf[i - 1] < 0) || (s < 0 && timeBuf[i - 1] >= 0))) {
        zeroCrossings += 1;
      }
    }
    const rms = Math.sqrt(sumSq / timeBuf.length);
    const zcr = zeroCrossings / timeBuf.length;

    // 2. Spectral centroid & broadband high-mid energy
    let weightedSum = 0;
    let magSum = 0;
    let midHighSum = 0;
    const len = freqBuf.length;
    for (let i = 1; i < len; i++) {
      const mag = freqBuf[i] / 255;
      magSum += mag;
      weightedSum += mag * (i / len);
      if (i >= Math.floor(len * 0.08) && i <= Math.floor(len * 0.65)) {
        midHighSum += mag;
      }
    }
    const centroid = magSum > 0.01 ? weightedSum / magSum : 0.5;
    const broadband = midHighSum / Math.max(1, Math.floor(len * 0.57));

    // Sensitivity scales gain smoothly (0.2 -> 1.0 maps ~3x to ~16x gain)
    const gain = 3.2 + sensitivity * 13.5;
    const rawLevel = Math.max(0, Math.min(1, (rms - 0.008) * gain));

    // Breath favors broadband air + higher ZCR, while still responding gently to soft hums
    const airFactor = Math.max(0.35, Math.min(1.25, zcr * 4.5 + broadband * 1.4));
    const rawBreath = Math.max(0, Math.min(1, rawLevel * airFactor));

    smoothLevel += (rawLevel - smoothLevel) * 0.28;
    smoothBreath += (rawBreath - smoothBreath) * 0.24;
    smoothPitch += (centroid - smoothPitch) * 0.18;

    // Rising-edge puff / sharp clap detection with 950ms cooldown
    const puffThreshold = Math.max(0.32, 0.72 - sensitivity * 0.34);
    const isHigh = rawLevel >= puffThreshold;
    let puff = false;
    if (isHigh && !prevPuffHigh && nowMs - lastPuffMs >= 950) {
      puff = true;
      lastPuffMs = nowMs;
    }
    prevPuffHigh = isHigh;

    callbacks.onFrame({
      active: true,
      level: smoothLevel,
      breath: smoothBreath,
      pitch: smoothPitch,
      puff,
    });
  };

  const stopInternal = (silent = false) => {
    active = false;
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (source) {
      try {
        source.disconnect();
      } catch {
        // ignore
      }
      source = null;
    }
    if (analyser) {
      try {
        analyser.disconnect();
      } catch {
        // ignore
      }
      analyser = null;
    }
    if (stream) {
      for (const track of stream.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
      stream = null;
    }
    if (ctx) {
      void ctx.close().catch(() => {});
      ctx = null;
    }
    smoothLevel = 0;
    smoothBreath = 0;
    prevPuffHigh = false;

    if (!silent) {
      callbacks.onFrame({ active: false, level: 0, breath: 0, pitch: 0.5, puff: false });
      emitState({ active: false, loading: false, error: null });
    }
  };

  return {
    get active() {
      return active;
    },
    setSensitivity(value: number) {
      sensitivity = Math.max(0.15, Math.min(1, value));
    },
    async start(): Promise<boolean> {
      if (active) return true;
      if (!navigator.mediaDevices?.getUserMedia) {
        emitState({
          active: false,
          loading: false,
          error: 'Microphone access is unavailable in this browser.',
        });
        return false;
      }

      emitState({ active: false, loading: true, error: null });
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: false,
            autoGainControl: false,
          },
        });
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        ctx = new AudioCtx();
        if (ctx.state === 'suspended') {
          await ctx.resume();
        }
        source = ctx.createMediaStreamSource(stream);
        analyser = ctx.createAnalyser();
        analyser.fftSize = 1024;
        analyser.smoothingTimeConstant = 0.65;
        source.connect(analyser);

        timeBuf = new Float32Array(new ArrayBuffer(analyser.fftSize * 4));
        freqBuf = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
        active = true;
        lastEmitMs = 0;

        emitState({ active: true, loading: false, error: null });
        rafId = window.requestAnimationFrame(loop);
        return true;
      } catch (err) {
        stopInternal(true);
        const errorObj = err as Error;
        const msg =
          errorObj?.name === 'NotAllowedError' || errorObj?.name === 'PermissionDeniedError'
            ? 'Microphone permission was declined. Allow mic access in browser settings to enable Voice.'
            : errorObj?.name === 'NotFoundError'
              ? 'No microphone detected on this device.'
              : errorObj?.message || 'Unable to start Voice input.';
        emitState({ active: false, loading: false, error: msg });
        return false;
      }
    },
    stop() {
      stopInternal(false);
    },
    dispose() {
      stopInternal(true);
    },
  };
}
