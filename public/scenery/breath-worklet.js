/**
 * 48 kHz AudioWorklet Breath & Prairie Wind Turbulence Analyzer for Scenery.
 */
class SceneryBreathProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.lpLow = 0;
    this.lpMid = 0;
    this.frameCounter = 0;
    this.sumSq = 0;
    this.peak = 0;
    this.lowSq = 0;
    this.midSq = 0;
    this.highSq = 0;
    this.samples = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0]) return true;
    const ch = input[0];
    const len = ch.length;

    const aLow = 0.045;
    const aMid = 0.28;

    for (let i = 0; i < len; i++) {
      const s = ch[i];
      const absS = Math.abs(s);
      if (absS > this.peak) this.peak = absS;
      this.sumSq += s * s;

      this.lpLow += aLow * (s - this.lpLow);
      this.lpMid += aMid * (s - this.lpMid);

      const low = this.lpLow;
      const mid = this.lpMid - this.lpLow;
      const high = s - this.lpMid;

      this.lowSq += low * low;
      this.midSq += mid * mid;
      this.highSq += high * high;
    }

    this.samples += len;
    this.frameCounter++;

    if (this.frameCounter >= 6 && this.samples > 0) {
      const rms = Math.sqrt(this.sumSq / this.samples);
      const crest = rms > 1e-5 ? this.peak / rms : 3.0;
      this.port.postMessage({
        rms,
        crest,
        lowBand: Math.sqrt(this.lowSq / this.samples),
        midBand: Math.sqrt(this.midSq / this.samples),
        highBand: Math.sqrt(this.highSq / this.samples),
      });
      this.frameCounter = 0;
      this.sumSq = 0;
      this.peak = 0;
      this.lowSq = 0;
      this.midSq = 0;
      this.highSq = 0;
      this.samples = 0;
    }

    return true;
  }
}

registerProcessor('scenery-breath-processor', SceneryBreathProcessor);
