import type { LowCortisolSceneId } from '../components/sceneCatalog';
import type { DatabotChannelId, DatabotHardwareKey } from './databotProtocol';
import { getChannelSpec } from './databotProtocol';

export type BehaviorTargetKind = 'continuous' | 'bipolar' | 'trigger';

export interface SceneBehaviorTarget {
  id: string;
  label: string;
  description: string;
  kind: BehaviorTargetKind;
  /** Output range for continuous/bipolar values sent to the scene */
  min: number;
  max: number;
  /** Neutral default value when binding is off or at rest */
  neutral: number;
  unit?: string;
}

export interface SensorBinding {
  id: string;
  targetId: string;
  sensorId: DatabotChannelId;
  enabled: boolean;
  /** 0..1 blend weight around neutral (1 = full range) */
  influence: number;
  /** 0..1 EMA smoothing (higher = silkier, slower response) */
  smoothing: number;
  invert: boolean;
  /** Use Room Zero baseline delta instead of fixed physical range */
  useRoomZero: boolean;
}

export interface SceneDatabotProfile {
  sceneId: LowCortisolSceneId;
  presetName: string;
  presetSummary: string;
  targets: ReadonlyArray<SceneBehaviorTarget>;
  defaultBindings: ReadonlyArray<Omit<SensorBinding, 'id'>>;
}

export interface DatabotModulationPacket {
  type: 'lc:databot-mod';
  active: boolean;
  sceneId: LowCortisolSceneId;
  /** Mapped physical target values keyed by targetId */
  values: Record<string, number>;
  /** Normalized 0..1 values keyed by targetId (for subtle visual cues) */
  normalized: Record<string, number>;
  /** Discrete trigger targetIds fired on this frame */
  triggers: string[];
  /** Signed rotation direction for directional triggers (+1 CCW, -1 CW) */
  spinDir?: 1 | -1;
  /** Signed continuous spin momentum (-1..+1) while Databot keeps rotating */
  spinMomentum?: number;
  /** Live smoothed RGB color [0..1, 0..1, 0..1] when an RGB color binding is active */
  rgbColor?: [number, number, number];
  /** Chromatic tint mix strength 0..1 for live RGB color sensing */
  rgbStrength?: number;
}

export const SCENE_DATABOT_PROFILES: Record<LowCortisolSceneId, SceneDatabotProfile> = {
  moss: {
    sceneId: 'moss',
    presetName: 'Sunbeam & Breeze',
    presetSummary: 'Sound stirs pappus wind, light awakens moss glow, proximity pulls macro focus, shake pulses',
    targets: [
      { id: 'wind', label: 'Pappus Wind', description: 'Ambient spore breeze strength', kind: 'continuous', min: 0.2, max: 3.0, neutral: 1.0, unit: 'x' },
      { id: 'glow', label: 'Moss Glow', description: 'Bioluminescent activation trail', kind: 'continuous', min: 0.3, max: 2.5, neutral: 1.0, unit: 'x' },
      { id: 'focus', label: 'Macro Focus', description: 'Optical depth-of-field plane', kind: 'bipolar', min: -0.55, max: 0.55, neutral: 0.0 },
      { id: 'pulse', label: 'Awaken Pulse', description: 'Send a luminous wave through moss', kind: 'trigger', min: 0, max: 1, neutral: 0 },
    ],
    defaultBindings: [
      { targetId: 'wind', sensorId: 'sound', enabled: true, influence: 0.85, smoothing: 0.65, invert: false, useRoomZero: false },
      { targetId: 'glow', sensorId: 'light', enabled: true, influence: 0.85, smoothing: 0.72, invert: false, useRoomZero: false },
      { targetId: 'focus', sensorId: 'distance', enabled: true, influence: 0.8, smoothing: 0.75, invert: false, useRoomZero: false },
      { targetId: 'pulse', sensorId: 'shake', enabled: true, influence: 0.8, smoothing: 0.25, invert: false, useRoomZero: false },
    ],
  },

  snow: {
    sceneId: 'snow',
    presetName: 'Winter Drift',
    presetSummary: 'Tilt drives blizzard drift, light shifts frozen rays, proximity swells field, shake triggers frost gust',
    targets: [
      { id: 'drift', label: 'Blizzard Drift', description: 'Snowflake turbulence & wind speed', kind: 'continuous', min: 0.2, max: 2.6, neutral: 1.0, unit: 'x' },
      { id: 'rays', label: 'Frozen Rays', description: 'Volumetric light shaft intensity', kind: 'continuous', min: 0.2, max: 2.4, neutral: 1.0, unit: 'x' },
      { id: 'radius', label: 'Field Radius', description: 'Force-field swell around center', kind: 'continuous', min: 0.45, max: 2.2, neutral: 1.0, unit: 'x' },
      { id: 'gust', label: 'Frost Gust', description: 'Release a crisp flurry across stage', kind: 'trigger', min: 0, max: 1, neutral: 0 },
    ],
    defaultBindings: [
      { targetId: 'drift', sensorId: 'tilt', enabled: true, influence: 0.85, smoothing: 0.68, invert: false, useRoomZero: false },
      { targetId: 'rays', sensorId: 'light', enabled: true, influence: 0.85, smoothing: 0.75, invert: false, useRoomZero: false },
      { targetId: 'radius', sensorId: 'distance', enabled: true, influence: 0.8, smoothing: 0.7, invert: true, useRoomZero: false },
      { targetId: 'gust', sensorId: 'shake', enabled: true, influence: 0.8, smoothing: 0.25, invert: false, useRoomZero: false },
    ],
  },

  dog: {
    sceneId: 'dog',
    presetName: 'Warm Sunbeam',
    presetSummary: 'Closer hand increases petting pressure, light warms the sunbeam, tilt softens coat, shake shakes coat',
    targets: [
      { id: 'pressure', label: 'Touch Pressure', description: 'How deeply strokes part the coat', kind: 'continuous', min: 0.3, max: 2.2, neutral: 1.0, unit: 'x' },
      { id: 'softness', label: 'Coat Softness', description: 'Plushness and recoil of fur', kind: 'continuous', min: 0.35, max: 2.0, neutral: 1.0, unit: 'x' },
      { id: 'warmth', label: 'Sunbeam Warmth', description: 'Golden afternoon light tone', kind: 'continuous', min: 0.2, max: 2.4, neutral: 1.0, unit: 'x' },
      { id: 'shake', label: 'Coat Shake-Off', description: 'Playful full-body fur shake', kind: 'trigger', min: 0, max: 1, neutral: 0 },
    ],
    defaultBindings: [
      { targetId: 'pressure', sensorId: 'distance', enabled: true, influence: 0.8, smoothing: 0.7, invert: true, useRoomZero: false },
      { targetId: 'warmth', sensorId: 'light', enabled: true, influence: 0.85, smoothing: 0.78, invert: false, useRoomZero: false },
      { targetId: 'softness', sensorId: 'tilt', enabled: true, influence: 0.7, smoothing: 0.72, invert: false, useRoomZero: false },
      { targetId: 'shake', sensorId: 'shake', enabled: true, influence: 0.8, smoothing: 0.25, invert: false, useRoomZero: false },
    ],
  },

  film: {
    sceneId: 'film',
    presetName: 'Iridescent Pool',
    presetSummary: 'Light shifts thin-film spectrum, tilt alters viscosity, sound adds water beads, shake drops a bead',
    targets: [
      { id: 'thickness', label: 'Film Iridescence', description: 'Thin-film optical interference shift', kind: 'continuous', min: 0.45, max: 1.9, neutral: 1.0, unit: 'x' },
      { id: 'viscosity', label: 'Liquid Viscosity', description: 'Silkiness vs fluid swirl speed', kind: 'continuous', min: 0.3, max: 2.2, neutral: 1.0, unit: 'x' },
      { id: 'rain', label: 'Bead Rain', description: 'Rate of incoming water droplets', kind: 'continuous', min: 0.3, max: 2.5, neutral: 1.0, unit: 'x' },
      { id: 'drop', label: 'Drop Water Bead', description: 'Launch a fresh iridescent ripple', kind: 'trigger', min: 0, max: 1, neutral: 0 },
    ],
    defaultBindings: [
      { targetId: 'thickness', sensorId: 'light', enabled: true, influence: 0.9, smoothing: 0.75, invert: false, useRoomZero: false },
      { targetId: 'viscosity', sensorId: 'tilt', enabled: true, influence: 0.8, smoothing: 0.7, invert: false, useRoomZero: false },
      { targetId: 'rain', sensorId: 'sound', enabled: true, influence: 0.85, smoothing: 0.65, invert: false, useRoomZero: false },
      { targetId: 'drop', sensorId: 'shake', enabled: true, influence: 0.8, smoothing: 0.25, invert: false, useRoomZero: false },
    ],
  },

  arc: {
    sceneId: 'arc',
    presetName: 'Electric Theremin',
    presetSummary: 'Hand proximity bends string tension, sound charges voltage, tilt drives sparks, shake strums all',
    targets: [
      { id: 'tension', label: 'String Tension', description: 'Pitch & harmonic tautness', kind: 'continuous', min: 0.4, max: 2.0, neutral: 1.0, unit: 'x' },
      { id: 'voltage', label: 'Arc Voltage', description: 'Plasma intensity & crackle energy', kind: 'continuous', min: 0.4, max: 2.0, neutral: 1.0, unit: 'x' },
      { id: 'sparkIntensity', label: 'Spark Shower', description: 'Directional spark streak density', kind: 'continuous', min: 0.0, max: 2.0, neutral: 1.0, unit: 'x' },
      { id: 'reverb', label: 'Reverb Sustain', description: 'Electric harp tail & shimmer', kind: 'continuous', min: 0.4, max: 2.0, neutral: 1.0, unit: 'x' },
      { id: 'strum', label: 'Strum All Strings', description: 'Excite every electric string at once', kind: 'trigger', min: 0, max: 1, neutral: 0 },
    ],
    defaultBindings: [
      { targetId: 'tension', sensorId: 'distance', enabled: true, influence: 0.85, smoothing: 0.68, invert: true, useRoomZero: false },
      { targetId: 'voltage', sensorId: 'sound', enabled: true, influence: 0.85, smoothing: 0.55, invert: false, useRoomZero: false },
      { targetId: 'sparkIntensity', sensorId: 'tilt', enabled: true, influence: 0.8, smoothing: 0.65, invert: false, useRoomZero: false },
      { targetId: 'strum', sensorId: 'shake', enabled: true, influence: 0.8, smoothing: 0.22, invert: false, useRoomZero: false },
    ],
  },

  bonfire: {
    sceneId: 'bonfire',
    presetName: 'Breath & Hearth',
    presetSummary: 'Warm breath humidity stokes coals immediately, sound lifts flames, tilt bends ember drift, shake settles logs',
    targets: [
      { id: 'stoke', label: 'Breath Stoke', description: 'Oxygen surge into glowing coals', kind: 'continuous', min: 0.0, max: 1.0, neutral: 0.0 },
      { id: 'intensity', label: 'Flame Height', description: 'Overall hearth warmth & vigor', kind: 'continuous', min: 0.28, max: 1.0, neutral: 0.68 },
      { id: 'drift', label: 'Ember Drift', description: 'Night breeze carrying sparks aloft', kind: 'continuous', min: 0.1, max: 1.0, neutral: 0.52 },
      { id: 'settle', label: 'Settle Log', description: 'Shift burning logs & shower sparks', kind: 'trigger', min: 0, max: 1, neutral: 0 },
    ],
    defaultBindings: [
      { targetId: 'stoke', sensorId: 'humidity', enabled: true, influence: 0.9, smoothing: 0.55, invert: false, useRoomZero: true },
      { targetId: 'intensity', sensorId: 'sound', enabled: true, influence: 0.85, smoothing: 0.58, invert: false, useRoomZero: false },
      { targetId: 'drift', sensorId: 'tilt', enabled: true, influence: 0.8, smoothing: 0.72, invert: false, useRoomZero: false },
      { targetId: 'settle', sensorId: 'shake', enabled: true, influence: 0.8, smoothing: 0.25, invert: false, useRoomZero: false },
    ],
  },

  mirror: {
    sceneId: 'mirror',
    presetName: 'Living Condensation',
    presetSummary: 'Real breath humidity steams the mirror, light speeds evaporation, hand proximity wipes across glass',
    targets: [
      { id: 'fog', label: 'Steam Breath', description: 'Condense warm mist onto the glass', kind: 'continuous', min: 0.0, max: 1.0, neutral: 0.0 },
      { id: 'evap', label: 'Evaporation', description: 'How quickly mist clears away', kind: 'continuous', min: 0.002, max: 0.055, neutral: 0.014 },
      { id: 'wipeX', label: 'Proximity Wipe', description: 'Sweep a soft palm trail across glass', kind: 'continuous', min: 0.1, max: 0.9, neutral: 0.5 },
      { id: 'clear', label: 'Clear Glass', description: 'Wipe the entire mirror crystal clear', kind: 'trigger', min: 0, max: 1, neutral: 0 },
    ],
    defaultBindings: [
      { targetId: 'fog', sensorId: 'humidity', enabled: true, influence: 0.9, smoothing: 0.55, invert: false, useRoomZero: true },
      { targetId: 'evap', sensorId: 'light', enabled: true, influence: 0.75, smoothing: 0.78, invert: false, useRoomZero: false },
      { targetId: 'wipeX', sensorId: 'distance', enabled: false, influence: 0.8, smoothing: 0.65, invert: false, useRoomZero: false },
      { targetId: 'clear', sensorId: 'shake', enabled: true, influence: 0.8, smoothing: 0.25, invert: false, useRoomZero: false },
    ],
  },

  eagle: {
    sceneId: 'eagle',
    presetName: 'Held Wings',
    presetSummary: 'Hold the puck like a gliding bird — roll banks left/right, pitch climbs/dives, shake catches a thermal',
    targets: [
      { id: 'bank', label: 'Bank Left ↔ Right', description: 'Steer softly through the birch canopy', kind: 'bipolar', min: -1.0, max: 1.0, neutral: 0.0 },
      { id: 'climb', label: 'Climb ↔ Dive', description: 'Guide altitude on winter currents', kind: 'bipolar', min: -1.0, max: 1.0, neutral: 0.0 },
      { id: 'thermal', label: 'Thermal Lift', description: 'Catch a rising updraft & wingbeat', kind: 'trigger', min: 0, max: 1, neutral: 0 },
    ],
    defaultBindings: [
      { targetId: 'bank', sensorId: 'roll', enabled: true, influence: 0.85, smoothing: 0.7, invert: false, useRoomZero: false },
      { targetId: 'climb', sensorId: 'pitch', enabled: true, influence: 0.8, smoothing: 0.72, invert: false, useRoomZero: false },
      { targetId: 'thermal', sensorId: 'shake', enabled: true, influence: 0.8, smoothing: 0.25, invert: false, useRoomZero: false },
    ],
  },

  yeti: {
    sceneId: 'yeti',
    presetName: 'Full-Sensor Cryptid Lab',
    presetSummary: 'Hold power port toward you (X=left/right, Y=up/down). Tilt to steer, breathe CO₂ to recoil, spin to pirouette, magnet for Aurora, UVa for neon glow, RGB for fur color & pressure for hop/duck',
    targets: [
      { id: 'gazeX', label: 'Tilt Left ↔ Right (X)', description: 'Home position X-axis leans head & gaze left/right', kind: 'bipolar', min: -1.0, max: 1.0, neutral: 0.0 },
      { id: 'gazeY', label: 'Head Up ↔ Down (Y)', description: 'Home position Y-axis tilts head & gaze up/down', kind: 'bipolar', min: -1.0, max: 1.0, neutral: 0.0 },
      { id: 'recoil', label: 'Recoil Wide Eyes', description: 'Heavy CO₂ breath or loud sound startles him back', kind: 'trigger', min: 0, max: 1, neutral: 0 },
      { id: 'envLight', label: 'Day ↔ Night Sky', description: 'Ambient light brightens or darkens the environment', kind: 'continuous', min: 0.0, max: 1.0, neutral: 0.45 },
      { id: 'snowfall', label: 'Snowfall Blizzard', description: 'Humidity intensifies drifting alpine snowfall', kind: 'continuous', min: 0.0, max: 1.0, neutral: 0.2 },
      { id: 'hop', label: 'Hop Up (ΔP Drop)', description: 'Toss/lift Databot up (air pressure drops) to hop', kind: 'trigger', min: 0, max: 1, neutral: 0 },
      { id: 'duck', label: 'Duck Down (ΔP Rise)', description: 'Swoop Databot down (air pressure rises) to duck', kind: 'trigger', min: 0, max: 1, neutral: 0 },
      { id: 'sweat', label: 'Heavy Perspiration', description: 'Rising temperature warms light & makes him sweat', kind: 'continuous', min: 0.0, max: 1.0, neutral: 0.0 },
      { id: 'pirouette', label: '360° Pirouette', description: 'Rotate Databot ≥180° around Z-axis for a joyful full-body twirl', kind: 'trigger', min: 0, max: 1, neutral: 0 },
      { id: 'aurora', label: 'Aurora Borealis', description: 'Magnetic field unfurls polar northern lights', kind: 'continuous', min: 0.0, max: 1.0, neutral: 0.0 },
      { id: 'uvGlow', label: 'Neon Green UVa Glow', description: 'UVa light triggers fluorescent neon-green fur', kind: 'continuous', min: 0.0, max: 1.0, neutral: 0.0 },
      { id: 'furColor', label: 'RGB Fur Color', description: 'RGB light sensor tints his entire fur coat live', kind: 'continuous', min: 0.0, max: 1.0, neutral: 0.0 },
      { id: 'calm', label: 'Fur Petting & Calm', description: 'Hover hand over ToF distance sensor to comb & pet fur (tilt X/Y to aim)', kind: 'continuous', min: 0.0, max: 1.0, neutral: 0.0 },
      { id: 'boop', label: 'Playful Boop', description: 'Shake for a joyful nose boop & fur shake', kind: 'trigger', min: 0, max: 1, neutral: 0 },
    ],
    defaultBindings: [
      { targetId: 'gazeX', sensorId: 'roll', enabled: true, influence: 0.9, smoothing: 0.62, invert: false, useRoomZero: false },
      { targetId: 'gazeY', sensorId: 'pitch', enabled: true, influence: 0.9, smoothing: 0.62, invert: false, useRoomZero: false },
      { targetId: 'recoil', sensorId: 'co2', enabled: true, influence: 0.8, smoothing: 0.35, invert: false, useRoomZero: true },
      { targetId: 'envLight', sensorId: 'light', enabled: true, influence: 0.85, smoothing: 0.72, invert: false, useRoomZero: false },
      { targetId: 'snowfall', sensorId: 'humidity', enabled: true, influence: 0.9, smoothing: 0.65, invert: false, useRoomZero: true },
      { targetId: 'pirouette', sensorId: 'spin', enabled: true, influence: 0.95, smoothing: 0.0, invert: false, useRoomZero: false },
      { targetId: 'aurora', sensorId: 'magnet', enabled: true, influence: 0.9, smoothing: 0.65, invert: false, useRoomZero: true },
      { targetId: 'hop', sensorId: 'pressureDrop', enabled: false, influence: 0.8, smoothing: 0.2, invert: false, useRoomZero: false },
      { targetId: 'duck', sensorId: 'pressureRise', enabled: false, influence: 0.8, smoothing: 0.2, invert: false, useRoomZero: false },
      { targetId: 'sweat', sensorId: 'temp', enabled: false, influence: 0.9, smoothing: 0.7, invert: false, useRoomZero: true },
      { targetId: 'uvGlow', sensorId: 'uva', enabled: false, influence: 0.95, smoothing: 0.55, invert: false, useRoomZero: false },
      { targetId: 'furColor', sensorId: 'rgbHue', enabled: false, influence: 0.95, smoothing: 0.6, invert: false, useRoomZero: false },
      { targetId: 'calm', sensorId: 'distance', enabled: true, influence: 0.9, smoothing: 0.45, invert: true, useRoomZero: false },
      { targetId: 'boop', sensorId: 'shake', enabled: true, influence: 0.65, smoothing: 0.22, invert: false, useRoomZero: false },
    ],
  },

  rocky: {
    sceneId: 'rocky',
    presetName: 'Eridian Compass',
    presetSummary: 'Tilt steers Rocky’s curious gaze & pointing claw, proximity zooms in, shake waves "Amaze!"',
    targets: [
      { id: 'pointX', label: 'Focus Left ↔ Right', description: 'Guides Rocky’s tracking claw in 3D', kind: 'bipolar', min: -1.0, max: 1.0, neutral: 0.0 },
      { id: 'pointY', label: 'Focus Up ↔ Down', description: 'Vertical 3D tracking target', kind: 'bipolar', min: -1.0, max: 1.0, neutral: 0.0 },
      { id: 'zoom', label: 'Inspect Distance', description: 'Move closer or pull back smoothly', kind: 'continuous', min: 3.4, max: 7.4, neutral: 5.2 },
      { id: 'gesture', label: 'Wave / Celebrate', description: 'Trigger an excited Eridian gesture', kind: 'trigger', min: 0, max: 1, neutral: 0 },
    ],
    defaultBindings: [
      { targetId: 'pointX', sensorId: 'roll', enabled: true, influence: 0.85, smoothing: 0.7, invert: false, useRoomZero: false },
      { targetId: 'pointY', sensorId: 'pitch', enabled: true, influence: 0.85, smoothing: 0.7, invert: false, useRoomZero: false },
      { targetId: 'zoom', sensorId: 'distance', enabled: true, influence: 0.7, smoothing: 0.78, invert: false, useRoomZero: false },
      { targetId: 'gesture', sensorId: 'shake', enabled: true, influence: 0.8, smoothing: 0.25, invert: false, useRoomZero: false },
    ],
  },

  stephenson: {
    sceneId: 'stephenson',
    presetName: 'Kinetic Discovery',
    presetSummary: 'Spin the puck to accelerate millennia of discovery, tilt to orbit, proximity zooms, shake collapses breakthrough',
    targets: [
      { id: 'scrub', label: 'Discovery Surge', description: 'Accelerate hypothesis synthesis', kind: 'continuous', min: 0.0, max: 1.0, neutral: 0.0 },
      { id: 'orbit', label: 'Orbit Specimen', description: 'Smooth camera parallax azimuth', kind: 'bipolar', min: -1.0, max: 1.0, neutral: 0.0 },
      { id: 'zoom', label: 'Specimen Zoom', description: 'Inspect holographic core up close', kind: 'continuous', min: 3.0, max: 6.4, neutral: 4.8 },
      { id: 'breakthrough', label: 'Collapse Breakthrough', description: 'Lock in the current epoch discovery', kind: 'trigger', min: 0, max: 1, neutral: 0 },
    ],
    defaultBindings: [
      { targetId: 'scrub', sensorId: 'spin', enabled: true, influence: 0.9, smoothing: 0.58, invert: false, useRoomZero: false },
      { targetId: 'orbit', sensorId: 'roll', enabled: true, influence: 0.8, smoothing: 0.74, invert: false, useRoomZero: false },
      { targetId: 'zoom', sensorId: 'distance', enabled: true, influence: 0.7, smoothing: 0.78, invert: false, useRoomZero: false },
      { targetId: 'breakthrough', sensorId: 'shake', enabled: true, influence: 0.8, smoothing: 0.25, invert: false, useRoomZero: false },
    ],
  },

  telomere: {
    sceneId: 'telomere',
    presetName: 'Cryo-EM Probe',
    presetSummary: 'Hand proximity stretches DNA strain, light drives fluorescence halo, tilt orbits, shake extends TTAGGG',
    targets: [
      { id: 'strain', label: 'DNA Stretch', description: 'Gentle tension along the T-loop', kind: 'continuous', min: 0.0, max: 1.0, neutral: 0.0 },
      { id: 'glow', label: 'Fluorescence Halo', description: 'Caustic bioluminescence intensity', kind: 'continuous', min: 0.3, max: 2.2, neutral: 1.0 },
      { id: 'orbit', label: 'Cryo Orbit', description: 'Tilt to inspect molecular structure', kind: 'bipolar', min: -1.0, max: 1.0, neutral: 0.0 },
      { id: 'synthesize', label: 'Extend TTAGGG', description: 'Catalyze a telomerase elongation pulse', kind: 'trigger', min: 0, max: 1, neutral: 0 },
    ],
    defaultBindings: [
      { targetId: 'strain', sensorId: 'distance', enabled: true, influence: 0.85, smoothing: 0.7, invert: true, useRoomZero: false },
      { targetId: 'glow', sensorId: 'light', enabled: true, influence: 0.85, smoothing: 0.75, invert: false, useRoomZero: false },
      { targetId: 'orbit', sensorId: 'roll', enabled: true, influence: 0.8, smoothing: 0.75, invert: false, useRoomZero: false },
      { targetId: 'synthesize', sensorId: 'shake', enabled: true, influence: 0.8, smoothing: 0.25, invert: false, useRoomZero: false },
    ],
  },

  scenery: {
    sceneId: 'scenery',
    presetName: 'Idaho Field Station',
    presetSummary:
      'Sound & breath roll wind waves across Camas wheat, tilt steers gaze & wind, light shifts sun elevation, ToF parts stalks & river riffles, spin switches landscapes',
    targets: [
      { id: 'windSpeed', label: 'Prairie Wind', description: 'Wind-wave speed across wheat & pines', kind: 'continuous', min: 0.35, max: 2.4, neutral: 1.0, unit: 'x' },
      { id: 'windSteer', label: 'Wind & Gaze Left ↔ Right', description: 'Tilt X steers wind direction & horizon pan', kind: 'bipolar', min: -1.0, max: 1.0, neutral: 0.0 },
      { id: 'elevation', label: 'Horizon Pitch Up ↔ Down', description: 'Tilt Y lifts view toward Sawtooth & Soldier peaks', kind: 'bipolar', min: -1.0, max: 1.0, neutral: 0.0 },
      { id: 'sunLight', label: 'Sun Elevation', description: 'Ambient lux shifts Dawn → Golden Hour → High Sky', kind: 'continuous', min: 0.06, max: 0.90, neutral: 0.36 },
      { id: 'mist', label: 'Breath Mist & Clouds', description: 'Warm breath condenses valley mist & storm-break clouds', kind: 'continuous', min: 0.0, max: 1.0, neutral: 0.0 },
      { id: 'riverFlow', label: 'ToF Parting & Riffles', description: 'Hover hand over ToF sensor to part wheat & surge river flow', kind: 'continuous', min: 1.0, max: 2.2, neutral: 1.0, unit: 'x' },
      { id: 'aurora', label: 'Idaho Northern Lights', description: 'Magnetic field unfurls polar lights over the mountains', kind: 'continuous', min: 0.0, max: 1.0, neutral: 0.0 },
      { id: 'uvSunbeams', label: 'UV Crepuscular Rays', description: 'UVa sunlight intensifies dramatic cloud-break sunbeams', kind: 'continuous', min: 0.0, max: 1.0, neutral: 0.0 },
      { id: 'warmth', label: 'Harvest Gold Season', description: 'Temperature ripens spring wheat into August gold', kind: 'continuous', min: 0.15, max: 1.0, neutral: 0.70 },
      { id: 'skyTint', label: 'RGB Sky & Water Cast', description: 'Optical RGB sensor tints clouds & river reflections live', kind: 'continuous', min: 0.0, max: 1.0, neutral: 0.0 },
      { id: 'gust', label: 'Chinook Gust / Skip Stone', description: 'Shake to roll a wind wave or skip a flat river stone', kind: 'trigger', min: 0, max: 1, neutral: 0 },
      { id: 'biomeCycle', label: 'Switch Landscape (180°)', description: 'Spin Databot ≥180° between Camas Prairie & Sawtooth River', kind: 'trigger', min: 0, max: 1, neutral: 0 },
    ],
    defaultBindings: [
      { targetId: 'windSpeed', sensorId: 'sound', enabled: true, influence: 0.85, smoothing: 0.62, invert: false, useRoomZero: false },
      { targetId: 'windSteer', sensorId: 'roll', enabled: true, influence: 0.85, smoothing: 0.68, invert: false, useRoomZero: false },
      { targetId: 'elevation', sensorId: 'pitch', enabled: true, influence: 0.82, smoothing: 0.68, invert: false, useRoomZero: false },
      { targetId: 'sunLight', sensorId: 'light', enabled: true, influence: 0.85, smoothing: 0.76, invert: false, useRoomZero: false },
      { targetId: 'mist', sensorId: 'humidity', enabled: true, influence: 0.9, smoothing: 0.6, invert: false, useRoomZero: true },
      { targetId: 'riverFlow', sensorId: 'distance', enabled: true, influence: 0.9, smoothing: 0.52, invert: true, useRoomZero: false },
      { targetId: 'aurora', sensorId: 'magnet', enabled: true, influence: 0.9, smoothing: 0.65, invert: false, useRoomZero: true },
      { targetId: 'uvSunbeams', sensorId: 'uva', enabled: true, influence: 0.9, smoothing: 0.6, invert: false, useRoomZero: false },
      { targetId: 'warmth', sensorId: 'temp', enabled: false, influence: 0.85, smoothing: 0.75, invert: false, useRoomZero: true },
      { targetId: 'skyTint', sensorId: 'rgbHue', enabled: false, influence: 0.9, smoothing: 0.65, invert: false, useRoomZero: false },
      { targetId: 'gust', sensorId: 'shake', enabled: true, influence: 0.78, smoothing: 0.24, invert: false, useRoomZero: false },
      { targetId: 'biomeCycle', sensorId: 'spin', enabled: true, influence: 0.92, smoothing: 0.0, invert: false, useRoomZero: false },
    ],
  },
};

export interface YetiDatabotPreset {
  id: 'core' | 'action' | 'weather' | 'optics' | 'all';
  label: string;
  enabledTargets: ReadonlyArray<string>;
}

/** One-click classroom/demo presets for Cryptid so educators can focus on specific sensor groups or enable all. */
export const YETI_DATABOT_PRESETS: ReadonlyArray<YetiDatabotPreset> = [
  {
    id: 'core',
    label: 'Axes & Sky',
    enabledTargets: ['gazeX', 'gazeY', 'calm', 'recoil', 'envLight', 'snowfall', 'pirouette', 'aurora', 'boop'],
  },
  {
    id: 'action',
    label: 'Hop & Spin',
    enabledTargets: ['gazeX', 'gazeY', 'hop', 'duck', 'pirouette', 'recoil', 'boop'],
  },
  {
    id: 'weather',
    label: 'Weather & Heat',
    enabledTargets: ['envLight', 'snowfall', 'sweat', 'aurora', 'gazeX', 'gazeY'],
  },
  {
    id: 'optics',
    label: 'UV & RGB',
    enabledTargets: ['uvGlow', 'furColor', 'envLight', 'aurora', 'gazeX', 'gazeY'],
  },
  {
    id: 'all',
    label: 'All Sensors',
    enabledTargets: [
      'gazeX',
      'gazeY',
      'recoil',
      'envLight',
      'snowfall',
      'hop',
      'duck',
      'sweat',
      'pirouette',
      'aurora',
      'uvGlow',
      'furColor',
      'calm',
      'boop',
    ],
  },
];

export function applyYetiPreset(
  currentBindings: ReadonlyArray<SensorBinding>,
  presetId: YetiDatabotPreset['id']
): SensorBinding[] {
  const preset = YETI_DATABOT_PRESETS.find((p) => p.id === presetId);
  if (!preset) return [...currentBindings];
  const enabledSet = new Set(preset.enabledTargets);
  return currentBindings.map((b) => ({
    ...b,
    enabled: enabledSet.has(b.targetId),
  }));
}

export function getSceneDatabotProfile(sceneId: LowCortisolSceneId): SceneDatabotProfile {
  return SCENE_DATABOT_PROFILES[sceneId] ?? SCENE_DATABOT_PROFILES.moss;
}

export function createDefaultBindingsForScene(sceneId: LowCortisolSceneId): SensorBinding[] {
  const profile = getSceneDatabotProfile(sceneId);
  return profile.defaultBindings.map((b, idx) => ({
    ...b,
    id: `${sceneId}-${b.targetId}-${idx}`,
  }));
}

/**
 * Full set of onboard Databot V3 hardware keys used across all 12 Low Cortisol scenes.
 * Streaming all 12 from initial connect lets users switch scenes, flip presets, or toggle
 * individual sensors instantaneously in software without ever disconnecting the BLE link.
 */
export const ALL_DATABOT_HARDWARE_KEYS: ReadonlyArray<DatabotHardwareKey> = [
  'accl',
  'gyro',
  'magneto',
  'co2',
  'hum',
  'ambLight',
  'pressure',
  'Ptemp',
  'UV',
  'rgbLight',
  'Ldist',
  'noise',
];

/** Collect the exact set of Databot hardware config keys needed for the enabled bindings. */
export function collectRequiredHardwareKeys(
  bindings: ReadonlyArray<SensorBinding>
): DatabotHardwareKey[] {
  const keys = new Set<DatabotHardwareKey>();
  for (const b of bindings) {
    if (!b.enabled) continue;
    keys.add(getChannelSpec(b.sensorId).hardwareKey);
  }
  if (keys.size === 0) {
    keys.add('accl');
  }
  return Array.from(keys).sort();
}

/** Collect initial streaming superset so scene/preset/sensor toggles never drop BLE. */
export function collectStreamingHardwareKeys(
  bindings: ReadonlyArray<SensorBinding>
): DatabotHardwareKey[] {
  const keys = new Set<DatabotHardwareKey>(ALL_DATABOT_HARDWARE_KEYS);
  for (const b of bindings) {
    if (!b.enabled) continue;
    keys.add(getChannelSpec(b.sensorId).hardwareKey);
  }
  return Array.from(keys).sort();
}
