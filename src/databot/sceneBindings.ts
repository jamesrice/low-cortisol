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
    presetName: 'Gentle Presence',
    presetSummary: 'Bringing your hand close nurtures & calms the Cryptid, tilt guides gaze, shake gives a playful boop',
    targets: [
      { id: 'calm', label: 'Nurture Calm', description: 'Gentle proximity warms & soothes mood', kind: 'continuous', min: 0.0, max: 1.0, neutral: 0.0 },
      { id: 'gazeX', label: 'Gaze Left ↔ Right', description: 'Follows your motion with curiosity', kind: 'bipolar', min: -1.0, max: 1.0, neutral: 0.0 },
      { id: 'gazeY', label: 'Gaze Up ↔ Down', description: 'Vertical eye & head tracking', kind: 'bipolar', min: -1.0, max: 1.0, neutral: 0.0 },
      { id: 'boop', label: 'Playful Boop', description: 'Trigger a joyful nose boop & fur shake', kind: 'trigger', min: 0, max: 1, neutral: 0 },
    ],
    defaultBindings: [
      { targetId: 'calm', sensorId: 'distance', enabled: true, influence: 0.85, smoothing: 0.78, invert: true, useRoomZero: false },
      { targetId: 'gazeX', sensorId: 'roll', enabled: true, influence: 0.85, smoothing: 0.7, invert: false, useRoomZero: false },
      { targetId: 'gazeY', sensorId: 'pitch', enabled: true, influence: 0.8, smoothing: 0.7, invert: false, useRoomZero: false },
      { targetId: 'boop', sensorId: 'shake', enabled: true, influence: 0.8, smoothing: 0.25, invert: false, useRoomZero: false },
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
};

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
