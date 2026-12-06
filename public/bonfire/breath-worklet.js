// 48 kHz real-time AudioWorklet breath analyzer for Bonfire stoking.
// Measures RMS, 3-band spectral energy (<350Hz, 350-2400Hz, >2400Hz), and peak-to-RMS crest
// so a gentle steady exhale stokes the glowing coals while normal speech is ignored.

const TWO_PI = Math.PI * 2;

class BonfireBreathProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.sr = sampleRate || 48000;
    this.lp350 = 0;
    this.lp2400 = 0;
    this.accCount = 0;
    this.sumSq = 0;
    this.peak = 0;
    this.sumLow = 0;
    this.sumMid = 0;
    this.sumHigh = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0) return true;

    const ch0 = input[0];
    const ch1 = input.length > 1 ? input[1] : null;
    const N = ch0.length;
    const invSr = 1 / this.sr;
    const aLow = 1 - Math.exp(-TWO_PI * 350 * invSr);
    const aMid = 1 - Math.exp(-TWO_PI * 2400 * invSr);

    for (let i = 0; i < N; i++) {
      const s = ch1 && ch1.length === N ? 0.5 * (ch0[i] + ch1[i]) : ch0[i];
      const absS = s < 0 ? -s : s;
      if (absS > this.peak) this.peak = absS;
      this.sumSq += s * s;

      this.lp350 += (s - this.lp350) * aLow;
      this.lp2400 += (s - this.lp2400) * aMid;

      const low = this.lp350;
      const mid = this.lp2400 - this.lp350;
      const high = s - this.lp2400;

      this.sumLow += low * low;
      this.sumMid += mid * mid;
      this.sumHigh += high * high;
      this.accCount++;
    }

    if (this.accCount >= 1024) {
      const inv = 1 / this.accCount;
      const rms = Math.sqrt(this.sumSq * inv);
      const lowRms = Math.sqrt(this.sumLow * inv);
      const midRms = Math.sqrt(this.sumMid * inv);
      const highRms = Math.sqrt(this.sumHigh * inv);
      const crest = rms > 1e-5 ? this.peak / rms : 1.0;

      this.port.postMessage({ rms, lowRms, midRms, highRms, crest });

      this.accCount = 0;
      this.sumSq = 0;
      this.peak = 0;
      this.sumLow = 0;
      this.sumMid = 0;
      this.sumHigh = 0;
    }

    return true;
  }
}

registerProcessor('bonfire-breath-processor', BonfireBreathProcessor);
