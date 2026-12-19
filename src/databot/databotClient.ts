import {
  buildDatabotConfigJson,
  DATABOT_BLUE_LED,
  DATABOT_RX_UUID,
  DATABOT_SERVICE_UUID,
  DATABOT_TX_UUID,
  DatabotPacketFramer,
  DatabotSampleNormalizer,
  parseDatabotLine,
  type DatabotChannelId,
  type DatabotHardwareKey,
  type DatabotLedConfig,
  type DatabotSample,
} from './databotProtocol';

// Minimal Web Bluetooth typings so TypeScript compiles cleanly without extra @types packages
interface WebBluetoothCharacteristic extends EventTarget {
  value?: DataView;
  properties: {
    write?: boolean;
    writeWithoutResponse?: boolean;
  };
  startNotifications(): Promise<WebBluetoothCharacteristic>;
  writeValueWithResponse?(value: BufferSource): Promise<void>;
  writeValueWithoutResponse?(value: BufferSource): Promise<void>;
  writeValue?(value: BufferSource): Promise<void>;
}

interface WebBluetoothService {
  getCharacteristic(uuid: string): Promise<WebBluetoothCharacteristic>;
}

interface WebBluetoothGATTServer {
  connected: boolean;
  connect(): Promise<WebBluetoothGATTServer>;
  disconnect(): void;
  getPrimaryService(uuid: string): Promise<WebBluetoothService>;
}

interface WebBluetoothDevice extends EventTarget {
  name?: string;
  gatt?: WebBluetoothGATTServer;
}

interface WebBluetoothNavigator {
  bluetooth?: {
    requestDevice(options: Record<string, unknown>): Promise<WebBluetoothDevice>;
  };
}

export type DatabotConnectionMode = 'off' | 'bluetooth' | 'simulator';

export type DatabotConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'reconfiguring'
  | 'connected'
  | 'error';

export interface DatabotClientState {
  mode: DatabotConnectionMode;
  status: DatabotConnectionStatus;
  deviceName: string | null;
  batteryPercent: number | null;
  activeHardwareKeys: DatabotHardwareKey[];
  errorMessage: string | null;
  webBluetoothSupported: boolean;
  packetsReceived: number;
}

export interface DatabotClientCallbacks {
  onStateChange: (state: DatabotClientState) => void;
  onSample: (sample: DatabotSample) => void;
}

const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

export function isWebBluetoothSupported(): boolean {
  if (typeof navigator === 'undefined') return false;
  return Boolean((navigator as unknown as WebBluetoothNavigator).bluetooth);
}

/**
 * Persistent host-level Databot V2/V3 BLE client + interactive Virtual Simulator.
 * Lives in the parent React shell so switching across all 12 scenes never drops BLE.
 */
export class DatabotClient {
  private callbacks: DatabotClientCallbacks;
  private device: WebBluetoothDevice | null = null;
  private rxChar: WebBluetoothCharacteristic | null = null;
  private txChar: WebBluetoothCharacteristic | null = null;
  private framer = new DatabotPacketFramer();
  private normalizer = new DatabotSampleNormalizer();
  private decoder = new TextDecoder();
  private encoder = new TextEncoder();

  private flushTimer: number | null = null;
  private simTimer: number | null = null;
  private simTimeSec = 0;
  private simOverrides: Partial<Record<DatabotChannelId, number>> = {};
  private simShakeImpulse = 0;
  private simBreathImpulse = 0;
  private simHopImpulse = 0;
  private simDuckImpulse = 0;
  private simSpinImpulse = 0;
  private simSpinDir: 1 | -1 = 1;
  private simAuroraImpulse = 0;
  private simUvaImpulse = 0;
  private simHeatImpulse = 0;
  private simPetImpulse = 0;
  private simRgbColor: [number, number, number] | null = null;
  private simRgbImpulse = 0;

  private busy = false;
  private intentionalDisconnect = false;
  private pendingConfig: { keys: DatabotHardwareKey[]; led: DatabotLedConfig } | null = null;
  private activeConfigSignature = '';
  private currentLed: DatabotLedConfig = DATABOT_BLUE_LED;

  private state: DatabotClientState = {
    mode: 'off',
    status: 'disconnected',
    deviceName: null,
    batteryPercent: null,
    activeHardwareKeys: [],
    errorMessage: null,
    webBluetoothSupported: isWebBluetoothSupported(),
    packetsReceived: 0,
  };

  private readonly boundOnNotify = (ev: Event) => {
    const target = ev.target as WebBluetoothCharacteristic | null;
    if (!target?.value) return;
    this.handleIncomingDataView(target.value);
  };

  private readonly boundOnDisconnected = () => {
    this.rxChar = null;
    this.txChar = null;
    if (this.busy) return; // Expected during disconnect->reconnect sensor reconfiguration
    if (this.state.mode !== 'bluetooth') return;

    this.updateState({
      mode: this.intentionalDisconnect ? 'off' : 'bluetooth',
      status: 'disconnected',
      errorMessage: this.intentionalDisconnect
        ? null
        : 'Connection paused — click Reconnect when ready',
    });
    this.intentionalDisconnect = false;
  };

  constructor(callbacks: DatabotClientCallbacks) {
    this.callbacks = callbacks;
  }

  getState(): DatabotClientState {
    return { ...this.state };
  }

  private updateState(patch: Partial<DatabotClientState>): void {
    this.state = { ...this.state, ...patch };
    this.callbacks.onStateChange({ ...this.state });
  }

  private handleIncomingDataView(view: DataView): void {
    const chunk = this.decoder.decode(view);
    const lines = this.framer.push(chunk);
    for (const line of lines) {
      this.processLine(line);
    }

    if (this.flushTimer !== null) {
      window.clearTimeout(this.flushTimer);
    }
    this.flushTimer = window.setTimeout(() => {
      this.flushTimer = null;
      const tail = this.framer.flush();
      for (const line of tail) {
        this.processLine(line);
      }
    }, 25);
  }

  private processLine(line: string): void {
    const record = parseDatabotLine(line);
    if (!record) return;
    const sample = this.normalizer.normalize(record, performance.now() / 1000);
    const nextCount = this.state.packetsReceived + 1;

    if (
      sample.batteryPercent !== null &&
      sample.batteryPercent !== this.state.batteryPercent
    ) {
      this.updateState({
        batteryPercent: sample.batteryPercent,
        packetsReceived: nextCount,
      });
    } else if (nextCount === 1 || nextCount % 20 === 0) {
      this.updateState({ packetsReceived: nextCount });
    } else {
      this.state.packetsReceived = nextCount;
    }

    this.callbacks.onSample(sample);
  }

  private async writeRx(text: string): Promise<void> {
    if (!this.rxChar) throw new Error('Databot write channel unavailable');
    const bytes = this.encoder.encode(text);
    if (this.rxChar.properties?.write && this.rxChar.writeValueWithResponse) {
      await this.rxChar.writeValueWithResponse(bytes);
    } else if (this.rxChar.writeValueWithoutResponse) {
      await this.rxChar.writeValueWithoutResponse(bytes);
    } else if (this.rxChar.writeValue) {
      await this.rxChar.writeValue(bytes);
    } else {
      throw new Error('Browser BLE characteristic write unsupported');
    }
  }

  private makeSignature(keys: ReadonlyArray<DatabotHardwareKey>, led: DatabotLedConfig): string {
    const sorted = Array.from(new Set(keys)).sort().join(',');
    return `${sorted}|${led.state ? `${led.R},${led.Y},${led.B}` : 'off'}`;
  }

  /**
   * Pair and stream from a physical Databot V2/V3 over Web Bluetooth.
   */
  async connectBluetooth(
    hardwareKeys: DatabotHardwareKey[],
    options?: { showAllDevices?: boolean; led?: DatabotLedConfig }
  ): Promise<boolean> {
    const bt = (navigator as unknown as WebBluetoothNavigator).bluetooth;
    if (!bt) {
      this.updateState({
        status: 'error',
        errorMessage:
          'Web Bluetooth requires Chrome or Edge on desktop/Android. Try Virtual Databot mode instead.',
      });
      return false;
    }

    this.stopSimulator();
    this.currentLed = options?.led ?? DATABOT_BLUE_LED;

    try {
      this.updateState({
        mode: 'bluetooth',
        status: 'connecting',
        errorMessage: null,
      });

      const requestOptions = options?.showAllDevices
        ? { acceptAllDevices: true, optionalServices: [DATABOT_SERVICE_UUID] }
        : {
            filters: [{ services: [DATABOT_SERVICE_UUID] }, { namePrefix: 'DB_' }],
            optionalServices: [DATABOT_SERVICE_UUID],
          };

      const device = await bt.requestDevice(requestOptions);
      if (this.device && this.device !== device) {
        this.device.removeEventListener('gattserverdisconnected', this.boundOnDisconnected);
      }
      this.device = device;
      this.device.addEventListener('gattserverdisconnected', this.boundOnDisconnected);
      this.normalizer.reset();
      this.framer.reset();

      this.updateState({
        deviceName: device.name || 'Databot',
      });

      return await this.startHardwareStream(hardwareKeys, this.currentLed, false);
    } catch (err) {
      const error = err as Error;
      if (error?.name === 'NotFoundError') {
        // User cancelled the browser Bluetooth chooser cleanly
        this.updateState({
          mode: 'off',
          status: 'disconnected',
          errorMessage: null,
        });
        return false;
      }
      this.updateState({
        mode: 'off',
        status: 'error',
        errorMessage: error?.message || 'Unable to connect to Databot',
      });
      return false;
    }
  }

  /**
   * Reconnect an already-selected physical Databot device without showing the chooser again.
   * If the OS/browser invalidated the cached GATT handle after a drop, falls back cleanly
   * to a fresh Web Bluetooth device scan so the user never has to reload the page.
   */
  async reconnectBluetooth(
    hardwareKeys: DatabotHardwareKey[],
    led?: DatabotLedConfig
  ): Promise<boolean> {
    if (!this.device) {
      return this.connectBluetooth(hardwareKeys, { led });
    }
    this.stopSimulator();
    const reconnected = await this.startHardwareStream(
      hardwareKeys,
      led ?? this.currentLed,
      false,
      1
    );
    if (reconnected) return true;

    // Cached peripheral handle went stale — clear and fall back to fresh BLE chooser
    if (this.device) {
      this.device.removeEventListener('gattserverdisconnected', this.boundOnDisconnected);
      this.device = null;
    }
    return this.connectBluetooth(hardwareKeys, { led: led ?? this.currentLed });
  }

  /**
   * Update active hardware sensors when the user changes bindings or presets.
   * No-ops instantaneously (zero BLE disconnect!) whenever all requested keys
   * are already included in the active hardware stream.
   */
  async reconfigureSensors(
    hardwareKeys: DatabotHardwareKey[],
    led?: DatabotLedConfig
  ): Promise<void> {
    const nextLed = led ?? this.currentLed;
    this.currentLed = nextLed;

    if (this.state.mode === 'simulator') {
      this.updateState({ activeHardwareKeys: Array.from(new Set(hardwareKeys)).sort() });
      return;
    }

    if (this.state.mode !== 'bluetooth' || !this.device) return;
    if (this.state.status !== 'connected') return;

    // Never drop an active BLE link if every requested hardware key is already streaming!
    const activeSet = new Set(this.state.activeHardwareKeys);
    const allCovered = hardwareKeys.every((k) => activeSet.has(k));
    if (allCovered) {
      return;
    }

    const mergedKeys = Array.from(new Set([...this.state.activeHardwareKeys, ...hardwareKeys])).sort();
    const nextSig = this.makeSignature(mergedKeys, nextLed);
    if (nextSig === this.activeConfigSignature) {
      return;
    }

    if (this.busy) {
      this.pendingConfig = { keys: mergedKeys, led: nextLed };
      return;
    }

    await this.startHardwareStream(mergedKeys, nextLed, true);
  }

  private async startHardwareStream(
    hardwareKeys: DatabotHardwareKey[],
    led: DatabotLedConfig,
    isReconfigure: boolean,
    maxAttempts = 4
  ): Promise<boolean> {
    if (!this.device?.gatt) return false;

    this.busy = true;
    this.framer.reset();
    if (this.flushTimer !== null) {
      window.clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }

    this.updateState({
      mode: 'bluetooth',
      status: isReconfigure ? 'reconfiguring' : 'connecting',
      errorMessage: null,
    });

    try {
      // Databot V2/V3 requires a clean disconnect before applying a new JSON sensor config
      if (this.device.gatt.connected) {
        this.device.gatt.disconnect();
        await sleep(1100);
      }

      let svc: WebBluetoothService | null = null;
      let lastErr: unknown = null;
      for (let attempt = 0; attempt < maxAttempts && !svc; attempt++) {
        try {
          const server = await this.device.gatt.connect();
          await sleep(550);
          svc = await server.getPrimaryService(DATABOT_SERVICE_UUID);
        } catch (err) {
          lastErr = err;
          await sleep(1000);
        }
      }

      if (!svc) {
        throw lastErr instanceof Error
          ? lastErr
          : new Error('Databot service (0000ffe0) did not respond');
      }

      const rx = await svc.getCharacteristic(DATABOT_RX_UUID);
      const tx = await svc.getCharacteristic(DATABOT_TX_UUID);

      if (this.txChar) {
        this.txChar.removeEventListener('characteristicvaluechanged', this.boundOnNotify);
      }
      tx.addEventListener('characteristicvaluechanged', this.boundOnNotify);
      await tx.startNotifications();

      this.rxChar = rx;
      this.txChar = tx;

      const sortedKeys = Array.from(new Set(hardwareKeys)).sort();
      const cfgJson = buildDatabotConfigJson({
        hardwareKeys: sortedKeys,
        refreshMs: 100,
        led,
      });

      await this.writeRx(cfgJson);
      // Production-verified 2000ms settle window before Databot accepts '1.0' start command
      await sleep(2000);
      await this.writeRx('1.0');

      this.activeConfigSignature = this.makeSignature(sortedKeys, led);
      this.updateState({
        mode: 'bluetooth',
        status: 'connected',
        activeHardwareKeys: sortedKeys,
        errorMessage: null,
      });

      return true;
    } catch (err) {
      const error = err as Error;
      this.updateState({
        status: 'error',
        errorMessage: error?.message || 'Failed to start Databot stream',
      });
      return false;
    } finally {
      this.busy = false;
      if (this.pendingConfig) {
        const queued = this.pendingConfig;
        this.pendingConfig = null;
        void this.startHardwareStream(queued.keys, queued.led, true);
      }
    }
  }

  /**
   * Launch Virtual Databot Simulator mode (gentle living organic waves + interactive overrides).
   * Runs through the exact same normalization & mapping pipeline as real BLE hardware.
   */
  startSimulator(hardwareKeys: DatabotHardwareKey[]): void {
    this.disconnectBluetoothOnly();
    this.stopSimulator();
    this.simTimeSec = 0;
    this.simOverrides = {};
    this.simShakeImpulse = 0;
    this.simBreathImpulse = 0;
    this.simHopImpulse = 0;
    this.simDuckImpulse = 0;
    this.simSpinImpulse = 0;
    this.simAuroraImpulse = 0;
    this.simUvaImpulse = 0;
    this.simHeatImpulse = 0;
    this.simPetImpulse = 0;
    this.simRgbColor = null;
    this.simRgbImpulse = 0;

    this.updateState({
      mode: 'simulator',
      status: 'connected',
      deviceName: 'Virtual Databot',
      batteryPercent: 94,
      activeHardwareKeys: Array.from(new Set(hardwareKeys)).sort(),
      errorMessage: null,
      packetsReceived: 0,
    });

    const stepMs = 50;
    this.simTimer = window.setInterval(() => {
      this.simTimeSec += stepMs / 1000;
      const t = this.simTimeSec;

      this.simShakeImpulse = Math.max(0, this.simShakeImpulse - 0.08);
      this.simBreathImpulse = Math.max(0, this.simBreathImpulse - 0.025);
      this.simHopImpulse = Math.max(0, this.simHopImpulse - 0.09);
      this.simDuckImpulse = Math.max(0, this.simDuckImpulse - 0.09);
      this.simSpinImpulse = Math.max(0, this.simSpinImpulse - 0.07);
      this.simAuroraImpulse = Math.max(0, this.simAuroraImpulse - 0.009);
      this.simUvaImpulse = Math.max(0, this.simUvaImpulse - 0.01);
      this.simHeatImpulse = Math.max(0, this.simHeatImpulse - 0.008);
      this.simPetImpulse = Math.max(0, this.simPetImpulse - 0.018);
      this.simRgbImpulse = Math.max(0, this.simRgbImpulse - 0.008);

      const rollDeg = this.simOverrides.roll ?? Math.sin(t * 0.65) * 32;
      const pitchDeg = this.simOverrides.pitch ?? Math.cos(t * 0.52) * 24;
      const tiltDeg =
        this.simOverrides.tilt ??
        Math.min(90, Math.hypot(rollDeg, pitchDeg) * 1.05 + 8);
      const shakeG =
        this.simOverrides.shake ??
        Math.max(0.02, this.simShakeImpulse + Math.abs(Math.sin(t * 1.9)) * 0.08);
      const spinDeg =
        this.simOverrides.spin ??
        Math.min(360, Math.max(0, this.simSpinImpulse * 310 + Math.abs(Math.sin(t * 0.55)) * 28));
      const magnetUt =
        this.simOverrides.magnet ??
        48 + this.simAuroraImpulse * 165 + Math.max(0, Math.sin(t * 0.32) - 0.35) * 85;
      const headingDeg = this.simOverrides.heading ?? ((t * 28) % 360);
      const distanceCm =
        this.simOverrides.distance ??
        (this.simPetImpulse > 0.02
          ? Math.max(6, 54 - this.simPetImpulse * 44 + Math.sin(t * 5.2) * 3.5)
          : 72 + Math.sin(t * 0.72) * 8);
      const soundLvl = this.simOverrides.sound ?? 55 + Math.sin(t * 1.45) * 38 + Math.sin(t * 3.1) * 14;
      const lightLux =
        this.simOverrides.light ??
        Math.max(5, 340 + Math.sin(t * 0.42) * 310 + Math.cos(t * 0.9) * 120);
      const uvaUw =
        this.simOverrides.uva ??
        Math.max(0, this.simUvaImpulse * 540 + Math.max(0, Math.sin(t * 0.25) - 0.72) * 320);
      const co2Ppm =
        this.simOverrides.co2 ??
        520 + this.simBreathImpulse * 780 + Math.max(0, Math.sin(t * 0.48)) * 180;
      const humPct =
        this.simOverrides.humidity ??
        36 + this.simBreathImpulse * 28 + Math.max(0, Math.sin(t * 0.38)) * 14;
      const vocPpb = this.simOverrides.voc ?? 45 + this.simBreathImpulse * 180 + Math.max(0, Math.sin(t * 0.35)) * 90;
      const pressureDropHpa = this.simOverrides.pressureDrop ?? this.simHopImpulse * 0.24;
      const pressureRiseHpa = this.simOverrides.pressureRise ?? this.simDuckImpulse * 0.24;
      const pressureHpa = this.simOverrides.pressure ?? 1013.25 - pressureDropHpa + pressureRiseHpa;
      const altM = this.simOverrides.altitude ?? 120 + (pressureDropHpa - pressureRiseHpa) * 8.4 + Math.sin(t * 0.55) * 0.6;
      const tempC = this.simOverrides.temp ?? 23.0 + this.simHeatImpulse * 7.5 + this.simBreathImpulse * 2.5 + Math.sin(t * 0.22) * 0.8;

      // Cycle gentle rainbow RGB swatch in simulator when RGB impulse active
      const rgbHueDeg = this.simOverrides.rgbHue ?? ((t * 42) % 360);
      const rgbColor: [number, number, number] = this.simRgbColor ?? [
        0.5 + 0.5 * Math.cos((rgbHueDeg * Math.PI) / 180),
        0.5 + 0.5 * Math.cos(((rgbHueDeg - 120) * Math.PI) / 180),
        0.5 + 0.5 * Math.cos(((rgbHueDeg - 240) * Math.PI) / 180),
      ];
      const rgbStrength = this.simRgbImpulse > 0.05 ? Math.min(1, this.simRgbImpulse * 1.15) : 0.72;

      const sample: DatabotSample = {
        timestampSec: t,
        raw: {},
        batteryPercent: 94,
        spinDir: this.simSpinDir,
        spinActiveRate: this.simSpinImpulse > 0.2 ? this.simSpinDir * this.simSpinImpulse * 260 : 0,
        rgbColor,
        rgbStrength,
        channels: {
          tilt: tiltDeg,
          roll: rollDeg,
          pitch: pitchDeg,
          shake: shakeG,
          spin: spinDeg,
          magnet: magnetUt,
          heading: headingDeg,
          distance: distanceCm,
          sound: Math.max(0, soundLvl),
          light: lightLux,
          uva: uvaUw,
          rgbHue: rgbHueDeg,
          co2: co2Ppm,
          humidity: Math.min(100, humPct),
          voc: vocPpb,
          pressure: pressureHpa,
          pressureDrop: pressureDropHpa,
          pressureRise: pressureRiseHpa,
          altitude: altM,
          temp: tempC,
        },
      };

      this.state.packetsReceived += 1;
      this.callbacks.onSample(sample);
    }, stepMs);
  }

  /** Override a single virtual sensor channel from the Simulator test sliders (pass undefined to return to wave) */
  setSimulatorOverride(channelId: DatabotChannelId, value: number | undefined): void {
    if (value === undefined) {
      delete this.simOverrides[channelId];
    } else {
      this.simOverrides[channelId] = value;
    }
  }

  /** Inject a momentary virtual shake impulse (to test shake triggers in Simulator mode) */
  pulseSimulatorShake(): void {
    this.simShakeImpulse = 1.65;
  }

  /** Inject a warm virtual exhale puff (spikes CO2, humidity, VOC, temp smoothly) */
  pulseSimulatorBreath(): void {
    this.simBreathImpulse = 1.0;
  }

  /** Trigger specific physical sensor impulses in Virtual Databot Simulator mode */
  pulseSimulatorAction(
    action: 'hop' | 'duck' | 'spin' | 'recoil' | 'aurora' | 'uva' | 'rgb' | 'heat' | 'pet'
  ): void {
    if (action === 'hop') {
      this.simHopImpulse = 1.0;
    } else if (action === 'duck') {
      this.simDuckImpulse = 1.0;
    } else if (action === 'spin') {
      this.simSpinDir = this.simSpinDir === 1 ? -1 : 1;
      this.simSpinImpulse = 1.0;
    } else if (action === 'recoil') {
      this.simBreathImpulse = 1.2;
    } else if (action === 'aurora') {
      this.simAuroraImpulse = 1.0;
    } else if (action === 'uva') {
      this.simUvaImpulse = 1.0;
    } else if (action === 'heat') {
      this.simHeatImpulse = 1.0;
    } else if (action === 'pet') {
      this.simPetImpulse = 1.0;
    } else if (action === 'rgb') {
      const swatches: Array<[number, number, number]> = [
        [1.0, 0.22, 0.34], // Berry Red
        [0.18, 0.62, 1.0], // Cobalt Blue
        [0.98, 0.78, 0.14], // Sun Gold
        [0.76, 0.32, 1.0], // Vivid Violet
        [0.12, 0.92, 0.72], // Glacier Teal
      ];
      this.simRgbColor = swatches[Math.floor(Math.random() * swatches.length)];
      this.simRgbImpulse = 1.0;
    }
  }

  private stopSimulator(): void {
    if (this.simTimer !== null) {
      window.clearInterval(this.simTimer);
      this.simTimer = null;
    }
  }

  private disconnectBluetoothOnly(): void {
    this.pendingConfig = null;
    this.activeConfigSignature = '';
    if (this.flushTimer !== null) {
      window.clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    if (this.txChar) {
      this.txChar.removeEventListener('characteristicvaluechanged', this.boundOnNotify);
      this.txChar = null;
    }
    this.rxChar = null;
    if (this.device?.gatt?.connected) {
      this.intentionalDisconnect = true;
      try {
        this.device.gatt.disconnect();
      } catch {
        // Ignore browser teardown errors
      }
    }
  }

  disconnect(): void {
    this.stopSimulator();
    this.disconnectBluetoothOnly();
    this.updateState({
      mode: 'off',
      status: 'disconnected',
      deviceName: null,
      batteryPercent: null,
      activeHardwareKeys: [],
      errorMessage: null,
    });
  }

  dispose(): void {
    this.disconnect();
    if (this.device) {
      this.device.removeEventListener('gattserverdisconnected', this.boundOnDisconnected);
      this.device = null;
    }
  }
}
