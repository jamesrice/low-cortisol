/**
 * Centralized Visual, Material, Lighting, Weather, Water, Physics, Camera & Post-Processing
 * Configuration for Scenery (`camas`, `sawtooth`, `serenity`).
 *
 * Production reads `LOCKED_SCENERY_CONFIG` directly with zero debug-UI overhead.
 * In development (or with `?debug=1`), `sceneryDebugPanel.js` mutates a live clone at 60fps,
 * compares Before/After states, imports/exports JSON presets, and can lock tuned values
 * directly back into `LOCKED_SCENERY_CONFIG` in this file.
 */

export const SCENERY_PARAMETER_GROUPS = Object.freeze([
  Object.freeze({
    id: 'lighting',
    label: 'Lighting & Sky',
    controls: Object.freeze([
      { key: 'sunElevation', label: 'Sun Elevation', type: 'range', min: 0.03, max: 0.96, step: 0.01 },
      { key: 'sunAzimuth', label: 'Sun Azimuth (rad)', type: 'range', min: -1.55, max: 1.55, step: 0.02 },
      { key: 'sunIntensity', label: 'Sun Intensity', type: 'range', min: 0.15, max: 2.6, step: 0.02 },
      { key: 'sunColorLow', label: 'Golden Hour Tint', type: 'color' },
      { key: 'sunColorHigh', label: 'Midday Sun Tint', type: 'color' },
      { key: 'skyZenithColor', label: 'Sky Zenith Color', type: 'color' },
      { key: 'skyHazeColor', label: 'Horizon Haze Color', type: 'color' },
      { key: 'ambientIntensity', label: 'Sky Ambient Fill', type: 'range', min: 0.15, max: 2.4, step: 0.02 },
      { key: 'starVisibility', label: 'Twilight Stars', type: 'range', min: 0.0, max: 2.5, step: 0.05 },
      { key: 'auroraIntensity', label: 'Northern Lights', type: 'range', min: 0.0, max: 1.4, step: 0.02 },
    ]),
  }),
  Object.freeze({
    id: 'weather',
    label: 'Weather, Clouds & Mist',
    controls: Object.freeze([
      { key: 'cloudCover', label: 'Cloud Cover', type: 'range', min: 0.0, max: 0.98, step: 0.01 },
      { key: 'cloudBreakSize', label: 'Sun-Break Clearing', type: 'range', min: 0.0, max: 0.75, step: 0.01 },
      { key: 'cloudDarkness', label: 'Storm Cloud Base', type: 'range', min: 0.1, max: 2.2, step: 0.02 },
      { key: 'cloudShadowStrength', label: 'Cloud Shadow Contrast', type: 'range', min: 0.0, max: 1.0, step: 0.02 },
      { key: 'cloudDriftSpeed', label: 'Cloud Drift Speed', type: 'range', min: 0.0, max: 3.0, step: 0.05 },
      { key: 'mistDensity', label: 'Atmospheric Mist', type: 'range', min: 0.0, max: 0.95, step: 0.01 },
      { key: 'fogStartDist', label: 'Clear Foreground (m)', type: 'range', min: 0.0, max: 45.0, step: 0.5 },
      { key: 'ribbonOpacity', label: 'Wind-Mist Ribbons', type: 'range', min: 0.0, max: 0.35, step: 0.01 },
      { key: 'moteIntensity', label: 'Pollen & Chaff Motes', type: 'range', min: 0.0, max: 2.2, step: 0.05 },
    ]),
  }),
  Object.freeze({
    id: 'flora',
    label: 'Wheat & Prairie Flora',
    controls: Object.freeze([
      { key: 'floraVisible', label: 'Show Wheat / Grass', type: 'boolean' },
      { key: 'bladeDensityFrac', label: 'Stalk Density', type: 'range', min: 0.08, max: 1.0, step: 0.02 },
      { key: 'bladeHeightScale', label: 'Stalk Height Scale', type: 'range', min: 0.4, max: 2.0, step: 0.02 },
      { key: 'bladeWidthScale', label: 'Stalk Width Scale', type: 'range', min: 0.4, max: 2.2, step: 0.02 },
      { key: 'seasonWarmth', label: 'Harvest Gold Ripeness', type: 'range', min: 0.0, max: 1.0, step: 0.01 },
      { key: 'wheatStemColor', label: 'Wheat Culm Color', type: 'color' },
      { key: 'wheatEarColor', label: 'Wheat Grain Head', type: 'color' },
      { key: 'grassRootColor', label: 'Meadow Root Color', type: 'color' },
      { key: 'grassTipColor', label: 'Meadow Tip Color', type: 'color' },
      { key: 'rootAOStrength', label: 'Root Ambient Occlusion', type: 'range', min: 0.0, max: 1.0, step: 0.02 },
      { key: 'subsurfaceScatter', label: 'Backlit Translucency', type: 'range', min: 0.0, max: 2.2, step: 0.02 },
      { key: 'windSheenIntensity', label: 'Velvet Wave Sheen', type: 'range', min: 0.0, max: 1.0, step: 0.02 },
    ]),
  }),
  Object.freeze({
    id: 'terrain',
    label: 'Conifers, Granite & Peaks',
    controls: Object.freeze([
      { key: 'pinesVisible', label: 'Show Conifer Forest', type: 'boolean' },
      { key: 'pineFoliageTint', label: 'Conifer Needle Tint', type: 'color' },
      { key: 'pineCoreShadow', label: 'Crown Core Shadow', type: 'range', min: 0.0, max: 1.0, step: 0.02 },
      { key: 'pineBackscatter', label: 'Needle Rim Scatter', type: 'range', min: 0.0, max: 2.4, step: 0.05 },
      { key: 'bouldersVisible', label: 'Show Granite Boulders', type: 'boolean' },
      { key: 'graniteWarmColor', label: 'Feldspar Granite Tint', type: 'color' },
      { key: 'graniteCoolColor', label: 'Quartz / Slate Tint', type: 'color' },
      { key: 'lichenAmount', label: 'Alpine Lichen & Moss', type: 'range', min: 0.0, max: 1.2, step: 0.02 },
      { key: 'rockWetGloss', label: 'Waterline Wet Gloss', type: 'range', min: 0.0, max: 1.5, step: 0.02 },
      { key: 'mountainSnowLine', label: 'Peak Snow Elevation', type: 'range', min: 4.0, max: 24.0, step: 0.25 },
    ]),
  }),
  Object.freeze({
    id: 'water',
    label: 'River & Ocean Optics',
    controls: Object.freeze([
      { key: 'waterVisible', label: 'Show Water Surface', type: 'boolean' },
      { key: 'waterLevelOffset', label: 'Water Stage Offset (m)', type: 'range', min: -0.55, max: 0.55, step: 0.01 },
      { key: 'riverFlowSpeed', label: 'Current Velocity', type: 'range', min: 0.1, max: 2.8, step: 0.05 },
      { key: 'waveChop', label: 'Wave & Riffle Chop', type: 'range', min: 0.1, max: 2.5, step: 0.05 },
      { key: 'waterClarity', label: 'Refraction Clarity', type: 'range', min: 0.2, max: 2.5, step: 0.05 },
      { key: 'deepWaterColor', label: 'Deep Pool / Sea Color', type: 'color' },
      { key: 'causticsIntensity', label: 'Underwater Caustics', type: 'range', min: 0.0, max: 2.0, step: 0.05 },
      { key: 'foamIntensity', label: 'Boulder Wake Foam', type: 'range', min: 0.0, max: 2.2, step: 0.05 },
      { key: 'fresnelStrength', label: 'Sky & Tree Reflection', type: 'range', min: 0.1, max: 1.4, step: 0.02 },
      { key: 'sunGlitterIntensity', label: 'Solar Water Glitter', type: 'range', min: 0.0, max: 3.5, step: 0.05 },
    ]),
  }),
  Object.freeze({
    id: 'physics',
    label: 'Wind & Interactive Physics',
    controls: Object.freeze([
      { key: 'windSpeed', label: 'Base Wind Speed', type: 'range', min: 0.05, max: 2.2, step: 0.02 },
      { key: 'windDirectionDeg', label: 'Wind Direction (°)', type: 'range', min: -180, max: 180, step: 1 },
      { key: 'windWaveScale', label: 'Gust Wavelength', type: 'range', min: 0.35, max: 2.4, step: 0.05 },
      { key: 'bladeStiffness', label: 'Stalk Stiffness', type: 'range', min: 0.4, max: 2.0, step: 0.02 },
      { key: 'flutterAmount', label: 'Tip Turbulence Flutter', type: 'range', min: 0.0, max: 2.5, step: 0.05 },
      { key: 'wakeRadiusScale', label: 'Hand / Cursor Radius', type: 'range', min: 0.4, max: 2.5, step: 0.05 },
      { key: 'wakeForce', label: 'Stalk Parting Force', type: 'range', min: 0.0, max: 2.5, step: 0.05 },
      { key: 'wakeDecayRate', label: 'Spring-Back Speed', type: 'range', min: 0.25, max: 3.5, step: 0.05 },
      { key: 'rippleStrength', label: 'Water Ripple Strength', type: 'range', min: 0.0, max: 2.5, step: 0.05 },
    ]),
  }),
  Object.freeze({
    id: 'camera',
    label: 'Camera & Framing',
    controls: Object.freeze([
      { key: 'fov', label: 'Field of View (°)', type: 'range', min: 26, max: 72, step: 0.5 },
      { key: 'camHeightOffset', label: 'Camera Elevation (m)', type: 'range', min: -1.0, max: 4.0, step: 0.05 },
      { key: 'camDistanceScale', label: 'Camera Distance', type: 'range', min: 0.55, max: 1.65, step: 0.02 },
      { key: 'lookPitchOffset', label: 'Horizon Pitch Offset', type: 'range', min: -0.35, max: 0.55, step: 0.01 },
      { key: 'parallaxStrength', label: 'Parallax Sensitivity', type: 'range', min: 0.0, max: 2.2, step: 0.05 },
      { key: 'orbitDamping', label: 'Orbit Smoothness', type: 'range', min: 1.2, max: 14.0, step: 0.2 },
    ]),
  }),
  Object.freeze({
    id: 'post',
    label: 'Post-Processing & Grading',
    controls: Object.freeze([
      { key: 'exposure', label: 'HDR Exposure', type: 'range', min: 0.45, max: 2.0, step: 0.02 },
      { key: 'contrast', label: 'Filmic Toe Contrast', type: 'range', min: 0.0, max: 0.65, step: 0.02 },
      { key: 'godRayStrength', label: 'Crepuscular Sunbeams', type: 'range', min: 0.0, max: 1.5, step: 0.02 },
      { key: 'bloomStrength', label: 'Halation Bloom', type: 'range', min: 0.0, max: 0.75, step: 0.02 },
      { key: 'bloomThreshold', label: 'Bloom Threshold', type: 'range', min: 0.5, max: 2.4, step: 0.05 },
      { key: 'vignetteStrength', label: 'Lens Vignette', type: 'range', min: 0.0, max: 0.65, step: 0.02 },
      { key: 'filmGrain', label: 'Organic Film Grain', type: 'range', min: 0.0, max: 4.0, step: 0.1 },
    ]),
  }),
]);

export const FACTORY_SCENERY_CONFIG = Object.freeze({
  camas: Object.freeze({
    sunElevation: 0.28,
    sunAzimuth: -0.18,
    sunIntensity: 1.0,
    sunColorLow: '#ff9650',
    sunColorHigh: '#fff2db',
    skyZenithColor: '#172947',
    skyHazeColor: '#5c6975',
    ambientIntensity: 1.0,
    starVisibility: 1.0,
    auroraIntensity: 0.0,

    cloudCover: 0.62,
    cloudBreakSize: 0.36,
    cloudDarkness: 1.0,
    cloudShadowStrength: 0.66,
    cloudDriftSpeed: 1.0,
    mistDensity: 0.12,
    fogStartDist: 10.0,
    ribbonOpacity: 0.11,
    moteIntensity: 1.0,

    floraVisible: true,
    bladeDensityFrac: 1.0,
    bladeHeightScale: 1.0,
    bladeWidthScale: 1.0,
    seasonWarmth: 0.76,
    wheatStemColor: '#80591f',
    wheatEarColor: '#c28c33',
    grassRootColor: '#0a1708',
    grassTipColor: '#758c3d',
    rootAOStrength: 0.88,
    subsurfaceScatter: 1.0,
    windSheenIntensity: 0.22,

    pinesVisible: false,
    pineFoliageTint: '#ffffff',
    pineCoreShadow: 0.76,
    pineBackscatter: 0.95,
    bouldersVisible: false,
    graniteWarmColor: '#80695e',
    graniteCoolColor: '#6b6e73',
    lichenAmount: 0.65,
    rockWetGloss: 0.85,
    mountainSnowLine: 17.5,

    waterVisible: false,
    waterLevelOffset: 0.0,
    riverFlowSpeed: 1.0,
    waveChop: 1.0,
    waterClarity: 1.0,
    deepWaterColor: '#040e12',
    causticsIntensity: 0.65,
    foamIntensity: 1.0,
    fresnelStrength: 1.0,
    sunGlitterIntensity: 1.0,

    windSpeed: 0.66,
    windDirectionDeg: 18,
    windWaveScale: 1.0,
    bladeStiffness: 1.0,
    flutterAmount: 1.0,
    wakeRadiusScale: 1.0,
    wakeForce: 1.0,
    wakeDecayRate: 1.15,
    rippleStrength: 1.0,

    fov: 44,
    camHeightOffset: 0.0,
    camDistanceScale: 1.0,
    lookPitchOffset: 0.12,
    parallaxStrength: 1.0,
    orbitDamping: 5.2,

    exposure: 1.02,
    contrast: 0.16,
    godRayStrength: 0.42,
    bloomStrength: 0.18,
    bloomThreshold: 1.05,
    vignetteStrength: 0.28,
    filmGrain: 1.2,
  }),

  sawtooth: Object.freeze({
    sunElevation: 0.36,
    sunAzimuth: 0.15,
    sunIntensity: 1.0,
    sunColorLow: '#ff9650',
    sunColorHigh: '#fff2db',
    skyZenithColor: '#172947',
    skyHazeColor: '#5c6975',
    ambientIntensity: 1.0,
    starVisibility: 1.0,
    auroraIntensity: 0.0,

    cloudCover: 0.48,
    cloudBreakSize: 0.36,
    cloudDarkness: 1.0,
    cloudShadowStrength: 0.62,
    cloudDriftSpeed: 1.0,
    mistDensity: 0.14,
    fogStartDist: 10.0,
    ribbonOpacity: 0.09,
    moteIntensity: 0.85,

    floraVisible: true,
    bladeDensityFrac: 1.0,
    bladeHeightScale: 1.0,
    bladeWidthScale: 1.0,
    seasonWarmth: 0.54,
    wheatStemColor: '#80591f',
    wheatEarColor: '#c28c33',
    grassRootColor: '#12260d',
    grassTipColor: '#8a7030',
    rootAOStrength: 0.88,
    subsurfaceScatter: 0.9,
    windSheenIntensity: 0.18,

    pinesVisible: true,
    pineFoliageTint: '#ffffff',
    pineCoreShadow: 0.76,
    pineBackscatter: 0.95,
    bouldersVisible: true,
    graniteWarmColor: '#80695e',
    graniteCoolColor: '#6b6e73',
    lichenAmount: 0.65,
    rockWetGloss: 0.85,
    mountainSnowLine: 10.5,

    waterVisible: true,
    waterLevelOffset: 0.0,
    riverFlowSpeed: 1.0,
    waveChop: 1.0,
    waterClarity: 1.0,
    deepWaterColor: '#040e11',
    causticsIntensity: 0.65,
    foamIntensity: 1.0,
    fresnelStrength: 1.0,
    sunGlitterIntensity: 1.0,

    windSpeed: 0.44,
    windDirectionDeg: 18,
    windWaveScale: 1.0,
    bladeStiffness: 1.0,
    flutterAmount: 1.0,
    wakeRadiusScale: 1.0,
    wakeForce: 1.0,
    wakeDecayRate: 1.15,
    rippleStrength: 1.0,

    fov: 44,
    camHeightOffset: 0.0,
    camDistanceScale: 1.0,
    lookPitchOffset: 0.12,
    parallaxStrength: 1.0,
    orbitDamping: 5.2,

    exposure: 1.02,
    contrast: 0.16,
    godRayStrength: 0.42,
    bloomStrength: 0.18,
    bloomThreshold: 1.05,
    vignetteStrength: 0.28,
    filmGrain: 1.2,
  }),

  serenity: Object.freeze({
    sunElevation: 0.20,
    sunAzimuth: 0.22,
    sunIntensity: 1.0,
    sunColorLow: '#ff9650',
    sunColorHigh: '#fff2db',
    skyZenithColor: '#141e2e',
    skyHazeColor: '#4a5766',
    ambientIntensity: 1.0,
    starVisibility: 1.0,
    auroraIntensity: 0.0,

    cloudCover: 0.78,
    cloudBreakSize: 0.36,
    cloudDarkness: 1.08,
    cloudShadowStrength: 0.70,
    cloudDriftSpeed: 1.0,
    mistDensity: 0.26,
    fogStartDist: 10.0,
    ribbonOpacity: 0.13,
    moteIntensity: 1.05,

    floraVisible: true,
    bladeDensityFrac: 1.0,
    bladeHeightScale: 1.0,
    bladeWidthScale: 1.0,
    seasonWarmth: 0.34,
    wheatStemColor: '#80591f',
    wheatEarColor: '#c28c33',
    grassRootColor: '#0a1708',
    grassTipColor: '#758c3d',
    rootAOStrength: 0.88,
    subsurfaceScatter: 1.0,
    windSheenIntensity: 0.24,

    pinesVisible: false,
    pineFoliageTint: '#ffffff',
    pineCoreShadow: 0.76,
    pineBackscatter: 0.95,
    bouldersVisible: false,
    graniteWarmColor: '#80695e',
    graniteCoolColor: '#6b6e73',
    lichenAmount: 0.65,
    rockWetGloss: 0.85,
    mountainSnowLine: 14.0,

    waterVisible: true,
    waterLevelOffset: 0.0,
    riverFlowSpeed: 1.0,
    waveChop: 1.0,
    waterClarity: 1.0,
    deepWaterColor: '#050d14',
    causticsIntensity: 0.0,
    foamIntensity: 1.0,
    fresnelStrength: 1.0,
    sunGlitterIntensity: 1.15,

    windSpeed: 0.76,
    windDirectionDeg: 18,
    windWaveScale: 1.0,
    bladeStiffness: 1.0,
    flutterAmount: 1.0,
    wakeRadiusScale: 1.0,
    wakeForce: 1.0,
    wakeDecayRate: 1.15,
    rippleStrength: 1.0,

    fov: 44,
    camHeightOffset: 0.0,
    camDistanceScale: 1.0,
    lookPitchOffset: 0.12,
    parallaxStrength: 1.0,
    orbitDamping: 5.2,

    exposure: 1.02,
    contrast: 0.16,
    godRayStrength: 0.44,
    bloomStrength: 0.20,
    bloomThreshold: 1.05,
    vignetteStrength: 0.28,
    filmGrain: 1.2,
  }),
});

// ============================================================================
// LOCKED PROJECT CONFIGURATION (Auto-updated by "Lock to Project Config")
// Production uses LOCKED_SCENERY_CONFIG directly with zero debug UI overhead.
// ============================================================================
// @scenery-locked-start
export const LOCKED_SCENERY_CONFIG = {
  camas: { ...FACTORY_SCENERY_CONFIG.camas },
  sawtooth: { ...FACTORY_SCENERY_CONFIG.sawtooth },
  serenity: { ...FACTORY_SCENERY_CONFIG.serenity },
};
// @scenery-locked-end

/**
 * Curated artistic look presets available out-of-the-box in the tuner dropdown.
 */
export const BUILTIN_SCENERY_PRESETS = Object.freeze([
  Object.freeze({
    id: 'locked-project',
    name: 'Project Default (Locked)',
    patches: {},
  }),
  Object.freeze({
    id: 'golden-harvest-gale',
    name: 'August Harvest Gale',
    patches: {
      sunElevation: 0.18,
      sunIntensity: 1.28,
      seasonWarmth: 0.95,
      windSpeed: 1.18,
      windSheenIntensity: 0.36,
      cloudCover: 0.54,
      godRayStrength: 0.68,
      exposure: 1.08,
    },
  }),
  Object.freeze({
    id: 'sawtooth-alpenglow',
    name: 'Sawtooth Alpenglow Dusk',
    patches: {
      sunElevation: 0.09,
      sunColorLow: '#ff6e42',
      skyZenithColor: '#121836',
      skyHazeColor: '#694b5e',
      cloudCover: 0.44,
      mistDensity: 0.22,
      godRayStrength: 0.58,
      fresnelStrength: 1.18,
      exposure: 1.10,
    },
  }),
  Object.freeze({
    id: 'storm-break-cinema',
    name: 'Moody Storm Break',
    patches: {
      sunElevation: 0.21,
      cloudCover: 0.86,
      cloudDarkness: 1.38,
      cloudBreakSize: 0.44,
      cloudShadowStrength: 0.85,
      mistDensity: 0.30,
      ribbonOpacity: 0.20,
      windSpeed: 0.98,
      contrast: 0.26,
      godRayStrength: 0.64,
    },
  }),
  Object.freeze({
    id: 'high-mountain-noon',
    name: 'Crisp High-Altitude Noon',
    patches: {
      sunElevation: 0.74,
      sunIntensity: 1.12,
      cloudCover: 0.24,
      mistDensity: 0.05,
      waterClarity: 1.45,
      causticsIntensity: 1.15,
      exposure: 0.98,
      contrast: 0.14,
    },
  }),
  Object.freeze({
    id: 'aurora-starlight',
    name: 'Idaho Starry Aurora Night',
    patches: {
      sunElevation: 0.04,
      sunIntensity: 0.32,
      skyZenithColor: '#050a18',
      skyHazeColor: '#101d2e',
      ambientIntensity: 0.55,
      starVisibility: 2.0,
      auroraIntensity: 0.92,
      cloudCover: 0.22,
      exposure: 1.18,
    },
  }),
]);

const CONTROL_MAP = new Map();
for (const grp of SCENERY_PARAMETER_GROUPS) {
  for (const ctrl of grp.controls) {
    CONTROL_MAP.set(ctrl.key, ctrl);
  }
}

export function getControlSpec(key) {
  return CONTROL_MAP.get(key) || null;
}

export function sanitizeSingleLandscapeConfig(settingId, candidate = {}, fallbackSource = LOCKED_SCENERY_CONFIG) {
  const base = fallbackSource[settingId] || FACTORY_SCENERY_CONFIG[settingId] || FACTORY_SCENERY_CONFIG.camas;
  const out = { ...base };
  if (!candidate || typeof candidate !== 'object') return out;

  for (const [key, spec] of CONTROL_MAP.entries()) {
    if (!(key in candidate)) continue;
    const val = candidate[key];
    if (spec.type === 'boolean') {
      out[key] = Boolean(val);
    } else if (spec.type === 'color') {
      if (typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim())) {
        out[key] = val.trim().toLowerCase();
      }
    } else if (spec.type === 'range') {
      const num = Number(val);
      if (Number.isFinite(num)) {
        out[key] = Math.max(spec.min, Math.min(spec.max, num));
      }
    }
  }
  return out;
}

export function cloneSceneryConfigMap(source = LOCKED_SCENERY_CONFIG) {
  return {
    camas: sanitizeSingleLandscapeConfig('camas', source.camas, FACTORY_SCENERY_CONFIG),
    sawtooth: sanitizeSingleLandscapeConfig('sawtooth', source.sawtooth, FACTORY_SCENERY_CONFIG),
    serenity: sanitizeSingleLandscapeConfig('serenity', source.serenity, FACTORY_SCENERY_CONFIG),
  };
}

/**
 * Parse and validate an imported JSON preset (supports either a single-landscape patch
 * or a multi-landscape `{ camas, sawtooth, serenity }` bundle).
 */
export function parseImportedPresetJson(jsonText, activeSetting = 'camas', currentMap = LOCKED_SCENERY_CONFIG) {
  const parsed = typeof jsonText === 'string' ? JSON.parse(jsonText) : jsonText;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Preset JSON must be an object');
  }

  // Unwrap `{ config: ... }` or `{ params: ... }` envelope if exported with metadata
  const payload =
    parsed.landscapes && typeof parsed.landscapes === 'object'
      ? parsed.landscapes
      : parsed.params && typeof parsed.params === 'object'
        ? parsed.params
        : parsed;

  const nextMap = cloneSceneryConfigMap(currentMap);
  if (payload.camas || payload.sawtooth || payload.serenity) {
    for (const id of ['camas', 'sawtooth', 'serenity']) {
      if (payload[id] && typeof payload[id] === 'object') {
        nextMap[id] = sanitizeSingleLandscapeConfig(id, { ...nextMap[id], ...payload[id] }, FACTORY_SCENERY_CONFIG);
      }
    }
    return { mode: 'multi', name: parsed.name || 'Imported Preset', configMap: nextMap };
  }

  nextMap[activeSetting] = sanitizeSingleLandscapeConfig(
    activeSetting,
    { ...nextMap[activeSetting], ...payload },
    FACTORY_SCENERY_CONFIG
  );
  return { mode: 'single', name: parsed.name || 'Imported Preset', configMap: nextMap };
}

/**
 * Format the `@scenery-locked-start ... @scenery-locked-end` block for writing into `sceneryConfig.js`.
 */
export function serializeLockedConfigBlock(configMap) {
  const clean = cloneSceneryConfigMap(configMap);
  const body = JSON.stringify(clean, null, 2);
  return `// @scenery-locked-start\nexport const LOCKED_SCENERY_CONFIG = ${body};\n// @scenery-locked-end`;
}
