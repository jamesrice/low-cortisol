/**
 * Pure Databot V2/V3 BLE protocol definitions, JSON config builder,
 * dual-firmware packet parser, and derived virtual sensor computation.
 *
 * Verified against the official Databot V3 BLE Communication API Spec
 * and live Web Bluetooth deployments (Databot Sensor Tour & VST Explore).
 */

export const DATABOT_SERVICE_UUID = '0000ffe0-0000-1000-8000-00805f9b34fb';
export const DATABOT_TX_UUID = '0000ffe1-0000-1000-8000-00805f9b34fb';
export const DATABOT_RX_UUID = '0000ffe2-0000-1000-8000-00805f9b34fb';

export interface DatabotLedConfig {
  state: boolean;
  R: number;
  Y: number;
  B: number;
}

export const DATABOT_BLUE_LED: DatabotLedConfig = {
  state: true,
  R: 26,
  Y: 117,
  B: 118,
};

export type DatabotHardwareKey =
  | 'accl'
  | 'Laccl'
  | 'gyro'
  | 'magneto'
  | 'Ldist'
  | 'ambLight'
  | 'rgbLight'
  | 'UV'
  | 'noise'
  | 'hum'
  | 'co2'
  | 'voc'
  | 'aqi'
  | 'pressure'
  | 'Ptemp'
  | 'alti'
  | 'Etemp1'
  | 'sysCheck';

export type DatabotSensorFamily = 'motion' | 'proximity' | 'light' | 'air';

export type DatabotChannelId =
  | 'tilt'
  | 'pitch'
  | 'roll'
  | 'shake'
  | 'spin'
  | 'magnet'
  | 'heading'
  | 'distance'
  | 'sound'
  | 'light'
  | 'uva'
  | 'rgbHue'
  | 'co2'
  | 'humidity'
  | 'voc'
  | 'pressure'
  | 'pressureDrop'
  | 'pressureRise'
  | 'altitude'
  | 'temp';

export interface DatabotChannelSpec {
  id: DatabotChannelId;
  label: string;
  shortLabel: string;
  family: DatabotSensorFamily;
  hardwareKey: DatabotHardwareKey;
  unit: string;
  decimals: number;
  /** Default physical range [min, max] when in absolute mode */
  defaultRange: [number, number];
  /** Default delta span around room zero when in room-zero mode */
  roomZeroSpan: number;
  /** True for bipolar channels (-1..+1 centered at 0.5, like pitch/roll) */
  bipolar?: boolean;
  /** Use logarithmic scaling (ideal for lux spanning 0..10,000+) */
  logarithmic?: boolean;
  /** Short physical hint shown in UI */
  hint: string;
}

export const DATABOT_FAMILY_LABELS: Record<DatabotSensorFamily, string> = {
  motion: 'Motion & Orientation',
  proximity: 'Proximity & Sound',
  light: 'Light & Optics',
  air: 'Air, Breath & Warmth',
};

export const DATABOT_CHANNELS: ReadonlyArray<DatabotChannelSpec> = [
  {
    id: 'tilt',
    label: 'Tilt Angle',
    shortLabel: 'Tilt',
    family: 'motion',
    hardwareKey: 'accl',
    unit: '°',
    decimals: 0,
    defaultRange: [0, 90],
    roomZeroSpan: 55,
    hint: 'Tip the puck from flat (0°) to upright (90°)',
  },
  {
    id: 'roll',
    label: 'Roll X (Left ↔ Right)',
    shortLabel: 'Roll X',
    family: 'motion',
    hardwareKey: 'accl',
    unit: '°',
    decimals: 0,
    defaultRange: [-45, 45],
    roomZeroSpan: 40,
    bipolar: true,
    hint: 'Home Position (power port toward you): tilt left or right along X-axis',
  },
  {
    id: 'pitch',
    label: 'Pitch Y (Up ↔ Down)',
    shortLabel: 'Pitch Y',
    family: 'motion',
    hardwareKey: 'accl',
    unit: '°',
    decimals: 0,
    defaultRange: [-45, 45],
    roomZeroSpan: 40,
    bipolar: true,
    hint: 'Home Position (power port toward you): tilt front edge up or down along Y-axis',
  },
  {
    id: 'shake',
    label: 'Motion / Shake',
    shortLabel: 'Shake',
    family: 'motion',
    hardwareKey: 'accl',
    unit: 'g',
    decimals: 2,
    defaultRange: [0.05, 1.35],
    roomZeroSpan: 1.0,
    hint: 'Flick, tap, or shake the puck for bursts',
  },
  {
    id: 'spin',
    label: 'Spin Rotation (Gyro)',
    shortLabel: 'Spin',
    family: 'motion',
    hardwareKey: 'gyro',
    unit: '°',
    decimals: 0,
    defaultRange: [0, 360],
    roomZeroSpan: 360,
    hint: 'Rotate Databot flat at least 180° continuously to trigger a pirouette',
  },
  {
    id: 'magnet',
    label: 'Magnetic Field',
    shortLabel: 'Magnet',
    family: 'motion',
    hardwareKey: 'magneto',
    unit: 'µT',
    decimals: 0,
    defaultRange: [25, 220],
    roomZeroSpan: 120,
    hint: 'Bring a magnet, phone, or speaker nearby',
  },
  {
    id: 'heading',
    label: 'Compass Heading',
    shortLabel: 'Compass',
    family: 'motion',
    hardwareKey: 'magneto',
    unit: '°',
    decimals: 0,
    defaultRange: [0, 360],
    roomZeroSpan: 180,
    hint: 'Rotate smoothly across 360°',
  },
  {
    id: 'distance',
    label: 'Hand Proximity (ToF)',
    shortLabel: 'Distance',
    family: 'proximity',
    hardwareKey: 'Ldist',
    unit: 'cm',
    decimals: 1,
    defaultRange: [4, 55],
    roomZeroSpan: 35,
    hint: 'Hover your palm within 55 cm over the ToF sensor to pet & comb fur',
  },
  {
    id: 'sound',
    label: 'Sound Level',
    shortLabel: 'Sound',
    family: 'proximity',
    hardwareKey: 'noise',
    unit: '',
    decimals: 0,
    defaultRange: [15, 160],
    roomZeroSpan: 95,
    hint: 'Hum, clap, speak, or play room music',
  },
  {
    id: 'light',
    label: 'Ambient Light',
    shortLabel: 'Light',
    family: 'light',
    hardwareKey: 'ambLight',
    unit: 'lux',
    decimals: 0,
    defaultRange: [5, 1500],
    roomZeroSpan: 600,
    logarithmic: true,
    hint: 'Shade with your hand or move near a lamp/window',
  },
  {
    id: 'uva',
    label: 'UVa Light',
    shortLabel: 'UVa',
    family: 'light',
    hardwareKey: 'UV',
    unit: 'µW/cm²',
    decimals: 0,
    defaultRange: [12, 550],
    roomZeroSpan: 220,
    hint: 'Shine a UV flashlight or sunlight on the UV sensor window',
  },
  {
    id: 'rgbHue',
    label: 'RGB Color Sensor',
    shortLabel: 'RGB',
    family: 'light',
    hardwareKey: 'rgbLight',
    unit: '°',
    decimals: 0,
    defaultRange: [0, 360],
    roomZeroSpan: 180,
    hint: 'Hold a colorful object or screen close to the optical window',
  },
  {
    id: 'co2',
    label: 'Breath CO₂',
    shortLabel: 'CO₂',
    family: 'air',
    hardwareKey: 'co2',
    unit: 'ppm',
    decimals: 0,
    defaultRange: [400, 1800],
    roomZeroSpan: 550,
    hint: 'Exhale gently toward the puck from 15–20 cm away',
  },
  {
    id: 'humidity',
    label: 'Breath Humidity',
    shortLabel: 'Humidity',
    family: 'air',
    hardwareKey: 'hum',
    unit: '%',
    decimals: 1,
    defaultRange: [20, 80],
    roomZeroSpan: 18,
    hint: 'Warm breath raises relative humidity smoothly',
  },
  {
    id: 'voc',
    label: 'Air VOC',
    shortLabel: 'VOC',
    family: 'air',
    hardwareKey: 'voc',
    unit: 'ppb',
    decimals: 0,
    defaultRange: [0, 450],
    roomZeroSpan: 220,
    hint: 'Responds to breath and ambient air chemistry',
  },
  {
    id: 'pressure',
    label: 'Air Pressure',
    shortLabel: 'Pressure',
    family: 'air',
    hardwareKey: 'pressure',
    unit: 'hPa',
    decimals: 2,
    defaultRange: [980, 1030],
    roomZeroSpan: 0.25,
    bipolar: true,
    hint: 'Barometric pressure (decreases when lifted up, increases downward)',
  },
  {
    id: 'pressureDrop',
    label: 'Pressure Drop (Up / Toss)',
    shortLabel: 'ΔP Up',
    family: 'air',
    hardwareKey: 'pressure',
    unit: 'hPa',
    decimals: 2,
    defaultRange: [0.02, 0.22],
    roomZeroSpan: 0.16,
    hint: 'Toss or lift Databot upward for a sudden air-pressure decrease',
  },
  {
    id: 'pressureRise',
    label: 'Pressure Rise (Down)',
    shortLabel: 'ΔP Down',
    family: 'air',
    hardwareKey: 'pressure',
    unit: 'hPa',
    decimals: 2,
    defaultRange: [0.02, 0.22],
    roomZeroSpan: 0.16,
    hint: 'Drop or swoop Databot downward for a sudden air-pressure increase',
  },
  {
    id: 'altitude',
    label: 'Barometric Lift',
    shortLabel: 'Altitude',
    family: 'air',
    hardwareKey: 'alti',
    unit: 'm',
    decimals: 1,
    defaultRange: [-2, 2],
    roomZeroSpan: 2.0,
    hint: 'Lift the puck up and down (use Room Zero first)',
  },
  {
    id: 'temp',
    label: 'Temperature',
    shortLabel: 'Temp',
    family: 'air',
    hardwareKey: 'Ptemp',
    unit: '°C',
    decimals: 1,
    defaultRange: [20, 34],
    roomZeroSpan: 4.5,
    hint: 'Warm Databot in your hands, near a lamp, or with Temp Probe 1',
  },
];

export const DATABOT_CHANNEL_MAP: Record<DatabotChannelId, DatabotChannelSpec> = Object.fromEntries(
  DATABOT_CHANNELS.map((c) => [c.id, c])
) as Record<DatabotChannelId, DatabotChannelSpec>;

export function getChannelSpec(id: DatabotChannelId): DatabotChannelSpec {
  return DATABOT_CHANNEL_MAP[id] ?? DATABOT_CHANNELS[0];
}

export interface RawDatabotRecord {
  timestampSec?: number;
  fields: Record<string, number>;
}

export interface DatabotSample {
  timestampSec: number;
  raw: Record<string, number>;
  channels: Partial<Record<DatabotChannelId, number>>;
  /** Direction of integrated Z-axis gyro rotation (+1 = counter-clockwise, -1 = clockwise) */
  spinDir?: 1 | -1;
  /** Signed live Z-axis spin angular velocity (°/s) for continuous multi-spin pirouette */
  spinActiveRate?: number;
  /** Live normalized RGB color [0..1, 0..1, 0..1] when RGB light sensor is active */
  rgbColor?: [number, number, number];
  /** Chromatic vividness 0..1 of the current RGB reading (0 in darkness/pure white) */
  rgbStrength?: number;
  batteryPercent: number | null;
}

const VOLT_TABLE: ReadonlyArray<readonly [number, number]> = [
  [4.2, 100],
  [4.1, 90],
  [4.0, 80],
  [3.92, 70],
  [3.85, 60],
  [3.8, 50],
  [3.75, 40],
  [3.7, 30],
  [3.65, 20],
  [3.55, 10],
  [3.45, 5],
  [3.3, 0],
];

export function voltsToBatteryPercent(volts: number): number {
  if (!Number.isFinite(volts)) return 0;
  if (volts >= VOLT_TABLE[0][0]) return 100;
  for (let i = 1; i < VOLT_TABLE.length; i++) {
    const [v1, p1] = VOLT_TABLE[i - 1];
    const [v2, p2] = VOLT_TABLE[i];
    if (volts >= v2) {
      return Math.round(p2 + ((volts - v2) / (v1 - v2)) * (p1 - p2));
    }
  }
  return 0;
}

/**
 * Parse battery percentage from either Databot V3 (`BP` percent or `B` volts 3.3–4.2V)
 * or Databot V2 (`B` percent 0–100).
 */
export function parseBatteryFromFields(fields: Record<string, number>): number | null {
  if (typeof fields.BP === 'number' && Number.isFinite(fields.BP)) {
    return Math.max(0, Math.min(100, Math.round(fields.BP)));
  }
  if (typeof fields.B === 'number' && Number.isFinite(fields.B)) {
    const b = fields.B;
    if (b > 0 && b <= 5.2) return voltsToBatteryPercent(b);
    if (b >= 0 && b <= 100) return Math.round(b);
  }
  return null;
}

/**
 * Parse one semicolon-delimited Databot record line into raw numeric fields.
 * Supports 1-char (`a-z`, `A-Z`) and 2-char (`tt`, `dd`, `aq`, `ir`, `ua`, `BP`) IDs.
 */
export function parseDatabotLine(line: string): RawDatabotRecord | null {
  const trimmed = line.trim();
  if (!trimmed) return null;
  const fields: Record<string, number> = {};
  let timestampSec: number | undefined;

  const parts = trimmed.split(';');
  for (const part of parts) {
    const token = part.trim();
    if (!token) continue;
    const match = token.match(/^([A-Za-z]{1,2})(-?\d+(?:\.\d+)?)$/);
    if (!match) continue;
    const key = match[1];
    const val = Number.parseFloat(match[2]);
    if (!Number.isFinite(val)) continue;
    if (key === 'm') {
      timestampSec = val;
    } else {
      fields[key] = val;
    }
  }

  if (timestampSec === undefined && Object.keys(fields).length === 0) {
    return null;
  }
  return { timestampSec, fields };
}

/**
 * Stateful BLE notification stream framer.
 * Handles both V3 `\r\n`-delimited packets and V2 `m<time>;`-framed records
 * split arbitrarily across BLE GATT notifications.
 */
export class DatabotPacketFramer {
  private buf = '';
  private lineMode = false;

  push(chunk: string): string[] {
    if (!chunk) return [];
    if (chunk.includes('\n')) this.lineMode = true;

    const lines: string[] = [];
    if (this.lineMode) {
      this.buf += chunk;
      const parts = this.buf.split(/\r?\n/);
      this.buf = parts.pop() ?? '';
      for (const p of parts) {
        if (p.trim()) lines.push(p.trim());
      }
    } else {
      // Split whenever a new timestamp field `m<num>;` arrives mid-chunk
      this.buf += chunk;
      const parts = this.buf.split(/(?=m-?\d+(?:\.\d+)?;)/);
      if (parts.length > 1) {
        this.buf = parts.pop() ?? '';
        for (const p of parts) {
          if (p.trim()) lines.push(p.trim());
        }
      }
    }

    if (this.buf.length > 1200) {
      this.buf = '';
    }
    return lines;
  }

  /** Flush any buffered partial record after an idle timeout (25ms) */
  flush(): string[] {
    const t = this.buf.trim();
    this.buf = '';
    return t ? [t] : [];
  }

  reset(): void {
    this.buf = '';
    this.lineMode = false;
  }
}

const GRAVITY_MS2 = 9.80665;
const RAD_TO_DEG = 180 / Math.PI;

/**
 * Tracks Databot 2.0 (`m/s²`, ~9.8 at rest) vs Databot 3.0 (`g`, ~1.0 at rest)
 * acceleration scaling and derives all expressive virtual channels cleanly.
 */
export class DatabotSampleNormalizer {
  /** Multiplier to convert raw acceleration into `g` (1.0 for V3, 1/9.80665 for V2) */
  private accelToG: number | null = null;
  /** Slow adaptive barometric baseline (hPa) for sudden upward/downward pressure deltas */
  private pressureBaseline: number | null = null;
  /** Signed cumulative Z-axis yaw rotation (°) integrated from gyroscope angular velocity */
  private accumulatedSpinDeg = 0;
  /** Timestamp (s) of previous gyro sample for accurate dt integration */
  private lastGyroTimeSec: number | null = null;

  reset(): void {
    this.accelToG = null;
    this.pressureBaseline = null;
    this.accumulatedSpinDeg = 0;
    this.lastGyroTimeSec = null;
  }

  normalize(record: RawDatabotRecord, fallbackTimeSec: number): DatabotSample {
    const f = record.fields;
    const channels: Partial<Record<DatabotChannelId, number>> = {};
    let spinDir: 1 | -1 | undefined;
    let spinActiveRate: number | undefined;
    let rgbColor: [number, number, number] | undefined;
    let rgbStrength: number | undefined;

    // 1. Accelerometer -> auto-scale V2 (m/s^2) vs V3 (g), then derive tilt, roll, pitch, shake
    const hasAccVec =
      typeof f.a === 'number' && typeof f.s === 'number' && typeof f.f === 'number';
    const rawMag =
      typeof f.A === 'number'
        ? f.A
        : hasAccVec
          ? Math.hypot(f.a, f.s, f.f)
          : null;

    if (rawMag !== null && Number.isFinite(rawMag) && rawMag > 0.3 && this.accelToG === null) {
      this.accelToG = rawMag > 3.5 ? 1 / GRAVITY_MS2 : 1;
    }
    const scaleG = this.accelToG ?? 1;

    let rawShakeG: number | null = null;
    if (hasAccVec) {
      const ax = f.a * scaleG;
      const ay = f.s * scaleG;
      const az = f.f * scaleG;
      const magG = Math.hypot(ax, ay, az);
      const tiltDeg = Math.atan2(Math.hypot(ax, ay), az) * RAD_TO_DEG;
      // Official Databot Home Position (case X/Y markings, USB power port pointing back toward body):
      // +X (Ax = a) points RIGHT, +Y (Ay = s) points FORWARD away from body, +Z (Az = f) points UP.
      // MEMS accelerometers report proper acceleration (+1g along upward normal vector):
      // - Tilting RIGHT dips +X downward (ax < 0), so roll uses -ax (+ = right, - = left).
      // - Tilting UP lifts +Y upward (ay > 0), so pitch uses +ay (+ = up, - = down).
      const rawRollDeg = Math.atan2(-ax, Math.hypot(ay, az)) * RAD_TO_DEG;
      const rawPitchDeg = Math.atan2(ay, Math.hypot(ax, az)) * RAD_TO_DEG;
      const applyDeadband = (deg: number, band = 2.5) =>
        Math.abs(deg) <= band ? 0 : Math.sign(deg) * (Math.abs(deg) - band);
      channels.tilt = Math.max(0, Math.min(180, tiltDeg));
      channels.roll = Math.max(-90, Math.min(90, applyDeadband(rawRollDeg)));
      channels.pitch = Math.max(-90, Math.min(90, applyDeadband(rawPitchDeg)));
      rawShakeG = Math.abs(magG - 1);
      channels.shake = rawShakeG;
    } else if (typeof f.A === 'number') {
      rawShakeG = Math.abs(f.A * scaleG - 1);
      channels.shake = rawShakeG;
    }

    // 2. Gyroscope -> signed Z-axis cumulative rotation (°) requiring sustained >=180° turn
    //    Uses monotonic wall-clock fallbackTimeSec for accurate dt across varying BLE intervals.
    //    Signed integration naturally cancels back-and-forth shaking to ~0° and rejects X/Y tilting.
    if (typeof f.x === 'number' || typeof f.y === 'number' || typeof f.z === 'number') {
      const gx = f.x ?? 0;
      const gy = f.y ?? 0;
      const gz = f.z ?? 0;
      const nowTime = Number.isFinite(fallbackTimeSec) ? fallbackTimeSec : (record.timestampSec ?? 0);
      const rawDt = this.lastGyroTimeSec === null ? 0.1 : nowTime - this.lastGyroTimeSec;
      const dt = rawDt > 0.004 && rawDt <= 1.0 ? rawDt : 0.1;
      this.lastGyroTimeSec = nowTime;

      const absZ = Math.abs(gz);
      const xyRate = Math.hypot(gx, gy);
      const isZDominantSpin = absZ >= 10 && absZ >= xyRate * 0.45;

      if (isZDominantSpin) {
        // Integrate full signed Z-axis degrees; reversing direction subtracts instead of falsely adding
        this.accumulatedSpinDeg = Math.max(
          -720,
          Math.min(720, this.accumulatedSpinDeg + gz * dt)
        );
        spinActiveRate = gz;
      } else {
        // Decay cleanly back to 0° when paused, tilting on X/Y, or shaking
        const decayTau =
          rawShakeG !== null && rawShakeG > 0.65 && Math.abs(this.accumulatedSpinDeg) < 95
            ? 0.16
            : 0.85;
        this.accumulatedSpinDeg *= Math.exp(-dt / decayTau);
        if (Math.abs(this.accumulatedSpinDeg) < 1) {
          this.accumulatedSpinDeg = 0;
        }
        spinActiveRate = 0;
      }

      const spinDeg = Math.abs(this.accumulatedSpinDeg);
      channels.spin = Math.min(360, spinDeg);
      spinDir = this.accumulatedSpinDeg < 0 ? -1 : 1;

      // Prevent smooth Z-axis spinning (centripetal/wrist motion) from competing with Motion/Shake
      if (
        rawShakeG !== null &&
        ((isZDominantSpin && absZ >= 35 && spinDeg >= 25) || spinDeg >= 55)
      ) {
        channels.shake = rawShakeG > 1.55 ? rawShakeG * 0.35 : 0;
      }
    }

    // 3. Magnetometer -> total |B| (µT) and compass heading (0..360°)
    if (typeof f.i === 'number' && typeof f.j === 'number' && typeof f.k === 'number') {
      channels.magnet = Math.hypot(f.i, f.j, f.k);
      if (typeof f.H === 'number') {
        channels.heading = ((f.H % 360) + 360) % 360;
      } else {
        const deg = Math.atan2(f.j, f.i) * RAD_TO_DEG;
        channels.heading = ((deg % 360) + 360) % 360;
      }
    } else if (typeof f.H === 'number') {
      channels.heading = ((f.H % 360) + 360) % 360;
    }

    // 4. ToF Distance (sent in mm -> converted to cm; VL53L1X >4000mm / 8190 means open air -> release cleanly to 400cm)
    if (typeof f.d === 'number' && f.d >= 0) {
      channels.distance = f.d > 4000 ? 400 : f.d / 10;
    } else if (typeof f.dd === 'number' && f.dd >= 0) {
      channels.distance = f.dd > 4000 ? 400 : f.dd / 10;
    }

    // 5. Sound Level
    if (typeof f.n === 'number' && f.n >= 0) {
      channels.sound = f.n;
    }

    // 6. Ambient Light, UVa, and RGB Color Light
    if (typeof f.l === 'number' && f.l > -2) {
      channels.light = Math.max(0, f.l);
    }
    // UVa: V3 Digital UVA `C` (µW/cm²), Analog UVA `ua` (mW/cm² -> µW/cm²), or UV Index `u`
    if (typeof f.C === 'number' && Number.isFinite(f.C)) {
      channels.uva = Math.max(0, f.C);
    } else if (typeof f.ua === 'number' && Number.isFinite(f.ua)) {
      channels.uva = Math.max(0, f.ua * 1000);
    } else if (typeof f.u === 'number' && Number.isFinite(f.u)) {
      channels.uva = Math.max(0, f.u * 220);
    }
    // RGB Color sensor (`r`, `g`, `b` raw counts)
    if (
      typeof f.r === 'number' &&
      typeof f.g === 'number' &&
      typeof f.b === 'number' &&
      f.r >= 0 &&
      f.g >= 0 &&
      f.b >= 0
    ) {
      const rRaw = Math.max(0, f.r);
      const gRaw = Math.max(0, f.g);
      const bRaw = Math.max(0, f.b);
      const sum = rRaw + gRaw + bRaw;
      if (sum > 6) {
        const maxC = Math.max(rRaw, gRaw, bRaw, 1e-4);
        const minC = Math.min(rRaw, gRaw, bRaw);
        const rn = rRaw / maxC;
        const gn = gRaw / maxC;
        const bn = bRaw / maxC;
        const sat = (maxC - minC) / maxC;
        let hue = 0;
        if (maxC - minC > 1e-4) {
          const d = maxC - minC;
          if (maxC === rRaw) hue = ((gRaw - bRaw) / d + (gRaw < bRaw ? 6 : 0)) * 60;
          else if (maxC === gRaw) hue = ((bRaw - rRaw) / d + 2) * 60;
          else hue = ((rRaw - gRaw) / d + 4) * 60;
        }
        channels.rgbHue = ((hue % 360) + 360) % 360;
        rgbColor = [rn, gn, bn];
        rgbStrength = Math.min(1, sat * 1.35 * Math.min(1, sum / 35));
      } else {
        channels.rgbHue = 0;
        rgbColor = [0.5, 0.5, 0.5];
        rgbStrength = 0;
      }
    }

    // 7. Air, Breath, Barometric Pressure & Warmth
    if (typeof f.c === 'number' && f.c > 0) {
      channels.co2 = f.c;
    }
    if (typeof f.h === 'number' && f.h >= 0 && f.h <= 100) {
      channels.humidity = f.h;
    }
    if (typeof f.v === 'number' && f.v >= 0) {
      channels.voc = f.v;
    }
    if (typeof f.p === 'number' && f.p > 300 && f.p < 1200) {
      channels.pressure = f.p;
      if (this.pressureBaseline === null) {
        this.pressureBaseline = f.p;
      }
      // Decrease in pressure => upward toss/lift (Hop); Increase => downward motion (Duck)
      const deltaP = f.p - this.pressureBaseline;
      channels.pressureDrop = Math.max(0, -deltaP);
      channels.pressureRise = Math.max(0, deltaP);
      // Slowly track ambient pressure drift (~2.5s time constant at 10Hz) so sudden tosses/drops pop cleanly
      this.pressureBaseline += (f.p - this.pressureBaseline) * 0.04;
    }
    if (typeof f.e === 'number' && Number.isFinite(f.e)) {
      channels.altitude = f.e;
    }
    // Prefer external temp probe `t` when plugged in (unplugged = -127), else fall back cleanly to onboard sensors (`P`, `q`, `o`)
    if (typeof f.t === 'number' && f.t > -90 && f.t < 130) {
      channels.temp = f.t;
    } else if (typeof f.P === 'number' && f.P > -50 && f.P < 100) {
      channels.temp = f.P;
    } else if (typeof f.q === 'number' && f.q > -50 && f.q < 100) {
      channels.temp = f.q;
    } else if (typeof f.o === 'number' && f.o > -50 && f.o < 100) {
      channels.temp = f.o;
    }

    return {
      timestampSec: record.timestampSec ?? fallbackTimeSec,
      raw: f,
      channels,
      spinDir,
      spinActiveRate,
      rgbColor,
      rgbStrength,
      batteryPercent: parseBatteryFromFields(f),
    };
  }
}

export interface DatabotConfigOptions {
  hardwareKeys: Iterable<DatabotHardwareKey>;
  refreshMs?: number;
  led?: DatabotLedConfig;
}

/**
 * Build the compact Databot V3 JSON configuration payload for the RX characteristic.
 * Only includes enabled hardware keys to keep BLE writes fast and battery-friendly.
 */
export function buildDatabotConfigJson(options: DatabotConfigOptions): string {
  const payload: Record<string, unknown> = {
    refresh: Math.max(50, Math.min(1000, Math.round(options.refreshMs ?? 100))),
    decimal: 2,
    timeFactor: 1000,
    timeDec: 2,
  };

  const uniqueKeys = Array.from(new Set(options.hardwareKeys)).sort();
  if (uniqueKeys.length === 0) {
    payload.accl = true;
  } else {
    for (const key of uniqueKeys) {
      payload[key] = true;
    }
  }

  payload.led1 = options.led ?? DATABOT_BLUE_LED;
  payload.buz = { state: false, f: 0, d: 0 };

  return JSON.stringify(payload);
}

/** Convert a CSS hex color (`#a6ea57`) to Databot's `{ state, R, Y, B }` LED object. */
export function hexToDatabotLed(hex: string, brightness = 0.45): DatabotLedConfig {
  const cleaned = hex.replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return DATABOT_BLUE_LED;
  }
  const scale = Math.max(0.1, Math.min(1, brightness));
  const r = Math.round(Number.parseInt(cleaned.slice(0, 2), 16) * scale);
  const g = Math.round(Number.parseInt(cleaned.slice(2, 4), 16) * scale);
  const b = Math.round(Number.parseInt(cleaned.slice(4, 6), 16) * scale);
  return { state: true, R: r, Y: g, B: b };
}
