import type { LowCortisolSceneId } from '../components/sceneCatalog';
import {
  getChannelSpec,
  type DatabotChannelId,
  type DatabotSample,
} from './databotProtocol';
import {
  getSceneDatabotProfile,
  type DatabotModulationPacket,
  type SensorBinding,
} from './sceneBindings';

export interface BindingRuntimeTelemetry {
  bindingId: string;
  sensorId: DatabotChannelId;
  targetId: string;
  rawValue: number | null;
  normalized: number;
  mappedValue: number;
  triggered: boolean;
}

export interface MapperEvaluationResult {
  packet: DatabotModulationPacket;
  telemetry: Record<string, BindingRuntimeTelemetry>;
}

const TRIGGER_THRESHOLD = 0.68;
const TRIGGER_COOLDOWN_SEC = 1.15;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Normalize a raw channel reading into `[0, 1]` using either absolute range
 * or delta around the user's captured Room Zero baseline.
 */
export function normalizeChannelValue(
  channelId: DatabotChannelId,
  rawValue: number,
  options: {
    useRoomZero: boolean;
    roomZero: number | undefined;
    invert: boolean;
  }
): number {
  const spec = getChannelSpec(channelId);
  let norm: number;

  if (options.useRoomZero && options.roomZero !== undefined && Number.isFinite(options.roomZero)) {
    const delta = rawValue - options.roomZero;
    if (spec.bipolar) {
      // Centered at 0.5 with +/- roomZeroSpan
      norm = 0.5 + delta / Math.max(1e-4, spec.roomZeroSpan * 2);
    } else {
      // Positive rise above room baseline (ideal for CO2 breath, humidity, sound, altitude lift)
      norm = delta / Math.max(1e-4, spec.roomZeroSpan);
    }
  } else {
    const [min, max] = spec.defaultRange;
    if (spec.logarithmic) {
      const safeMin = Math.log10(Math.max(1, min));
      const safeMax = Math.log10(Math.max(min + 1, max));
      const safeVal = Math.log10(Math.max(1, rawValue));
      norm = (safeVal - safeMin) / Math.max(1e-4, safeMax - safeMin);
    } else {
      norm = (rawValue - min) / Math.max(1e-4, max - min);
    }
  }

  norm = clamp01(norm);
  return options.invert ? 1 - norm : norm;
}

/**
 * Stateful signal conditioner that smooths raw Databot channels with calm EMA
 * filtering, applies Room Zero baselines, and detects debounced discrete triggers.
 */
export class DatabotSensorMapper {
  private smoothed = new Map<string, number>();
  private lastTriggerSec = new Map<string, number>();
  private wasAboveTrigger = new Map<string, boolean>();
  private roomZeros: Partial<Record<DatabotChannelId, number>> = {};
  private latestChannels: Partial<Record<DatabotChannelId, number>> = {};
  private smoothRgb: [number, number, number] | null = null;
  private smoothRgbStrength = 0;

  reset(): void {
    this.smoothed.clear();
    this.lastTriggerSec.clear();
    this.wasAboveTrigger.clear();
    this.latestChannels = {};
    this.smoothRgb = null;
    this.smoothRgbStrength = 0;
  }

  captureRoomZero(): Partial<Record<DatabotChannelId, number>> {
    this.roomZeros = { ...this.latestChannels };
    return { ...this.roomZeros };
  }

  setRoomZero(channelId: DatabotChannelId, value: number): void {
    if (Number.isFinite(value)) {
      this.roomZeros[channelId] = value;
    }
  }

  getRoomZeros(): Partial<Record<DatabotChannelId, number>> {
    return { ...this.roomZeros };
  }

  clearRoomZeros(): void {
    this.roomZeros = {};
  }

  evaluate(
    sceneId: LowCortisolSceneId,
    bindings: ReadonlyArray<SensorBinding>,
    sample: DatabotSample,
    nowSec: number
  ): MapperEvaluationResult {
    // Merge fresh channel readings into latest cache so partial packets don't drop untouched channels
    for (const [key, val] of Object.entries(sample.channels)) {
      if (typeof val === 'number' && Number.isFinite(val)) {
        const ch = key as DatabotChannelId;
        this.latestChannels[ch] = val;
        // Lazily initialize room zero on first usable sample (skip CO2 cold-start 400ppm placeholder)
        if (this.roomZeros[ch] === undefined) {
          if (ch !== 'co2' || val > 405) {
            this.roomZeros[ch] = val;
          }
        } else if (
          (ch === 'humidity' || ch === 'co2' || ch === 'voc') &&
          val < (this.roomZeros[ch] as number)
        ) {
          // Gently track downward if room air settles calmer than initial reading
          this.roomZeros[ch] = (this.roomZeros[ch] as number) * 0.96 + val * 0.04;
        }
      }
    }

    // Smooth live RGB color vector whenever present on the sample
    if (sample.rgbColor) {
      const [r, g, b] = sample.rgbColor;
      const strength = sample.rgbStrength ?? 0;
      if (!this.smoothRgb) {
        this.smoothRgb = [r, g, b];
        this.smoothRgbStrength = strength;
      } else {
        this.smoothRgb[0] += (r - this.smoothRgb[0]) * 0.24;
        this.smoothRgb[1] += (g - this.smoothRgb[1]) * 0.24;
        this.smoothRgb[2] += (b - this.smoothRgb[2]) * 0.24;
        this.smoothRgbStrength += (strength - this.smoothRgbStrength) * 0.22;
      }
    }

    const profile = getSceneDatabotProfile(sceneId);
    const targetById = new Map(profile.targets.map((t) => [t.id, t]));

    const values: Record<string, number> = {};
    const normalized: Record<string, number> = {};
    const triggers: string[] = [];
    const telemetry: Record<string, BindingRuntimeTelemetry> = {};
    let includeRgb = false;
    let rgbInfluence = 1;

    for (const binding of bindings) {
      const target = targetById.get(binding.targetId);
      if (!target) continue;

      const rawValue = this.latestChannels[binding.sensorId] ?? null;

      if (!binding.enabled || rawValue === null) {
        telemetry[binding.id] = {
          bindingId: binding.id,
          sensorId: binding.sensorId,
          targetId: binding.targetId,
          rawValue,
          normalized: target.kind === 'bipolar' ? 0.5 : 0,
          mappedValue: target.neutral,
          triggered: false,
        };
        continue;
      }

      const rawNorm = normalizeChannelValue(binding.sensorId, rawValue, {
        useRoomZero: binding.useRoomZero,
        roomZero: this.roomZeros[binding.sensorId],
        invert: binding.invert,
      });

      // Exponential smoothing: higher `smoothing` (0..1) => calmer response
      const prev = this.smoothed.get(binding.id);
      const alpha = Math.max(0.06, Math.min(1, 1 - binding.smoothing * 0.88));
      const smoothNorm = prev === undefined ? rawNorm : prev + (rawNorm - prev) * alpha;
      this.smoothed.set(binding.id, smoothNorm);

      let mappedValue = target.neutral;
      let triggered = false;

      if (target.kind === 'trigger') {
        // Sensitivity controlled by influence (higher influence => easier trigger threshold)
        const threshold = Math.max(0.28, TRIGGER_THRESHOLD - (binding.influence - 0.5) * 0.4);
        const isAbove = smoothNorm >= threshold;
        const wasAbove = this.wasAboveTrigger.get(binding.id) ?? false;
        const lastSec = this.lastTriggerSec.get(binding.id) ?? -999;

        if (isAbove && !wasAbove && nowSec - lastSec >= TRIGGER_COOLDOWN_SEC) {
          triggered = true;
          triggers.push(target.id);
          this.lastTriggerSec.set(binding.id, nowSec);
        }
        this.wasAboveTrigger.set(binding.id, isAbove);
        mappedValue = triggered ? 1 : 0;
      } else if (target.kind === 'bipolar') {
        // Center 0.5 -> neutral, scaled smoothly by influence
        const centered = (smoothNorm - 0.5) * 2; // -1..+1
        const halfSpan = (target.max - target.min) * 0.5;
        mappedValue = target.neutral + centered * halfSpan * binding.influence;
        mappedValue = Math.max(target.min, Math.min(target.max, mappedValue));
        values[target.id] = mappedValue;
        normalized[target.id] = smoothNorm;
      } else {
        // Continuous: blend between target.neutral and full mapped range by `influence`
        const fullMapped = target.min + smoothNorm * (target.max - target.min);
        mappedValue = target.neutral + (fullMapped - target.neutral) * binding.influence;
        mappedValue = Math.max(target.min, Math.min(target.max, mappedValue));
        values[target.id] = mappedValue;
        normalized[target.id] = smoothNorm;
      }

      if (binding.sensorId === 'rgbHue') {
        includeRgb = true;
        rgbInfluence = binding.influence;
      }

      telemetry[binding.id] = {
        bindingId: binding.id,
        sensorId: binding.sensorId,
        targetId: binding.targetId,
        rawValue,
        normalized: smoothNorm,
        mappedValue,
        triggered,
      };
    }

    return {
      packet: {
        type: 'lc:databot-mod',
        active: true,
        sceneId,
        values,
        normalized,
        triggers,
        ...(includeRgb && this.smoothRgb
          ? {
              rgbColor: [this.smoothRgb[0], this.smoothRgb[1], this.smoothRgb[2]] as [number, number, number],
              rgbStrength: Math.min(1, this.smoothRgbStrength * rgbInfluence),
            }
          : {}),
      },
      telemetry,
    };
  }
}
