import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BUILTIN_SCENERY_PRESETS,
  cloneSceneryConfigMap,
  FACTORY_SCENERY_CONFIG,
  LOCKED_SCENERY_CONFIG,
  parseImportedPresetJson,
  sanitizeSingleLandscapeConfig,
  SCENERY_PARAMETER_GROUPS,
  serializeLockedConfigBlock,
} from '../public/scenery/sceneryConfig.js';
import {
  createSceneryState,
  depositWakePoint,
  evaluateBreathWind,
  generateSawtoothBoulders,
  getRiverChannel,
  sampleTerrainHeight,
  sampleTerrainNormal,
  SCENERY_SETTINGS,
  SETTING_IDS,
  stepSceneryState,
  triggerChinookGust,
  triggerStoneSkip,
} from '../public/scenery/sceneryLogic.js';

test('SCENERY_SETTINGS defines Camas Prairie, Sawtooth River, and Camas Spring landscapes with zero lakes in Camas County', () => {
  assert.deepEqual(SETTING_IDS, ['camas', 'sawtooth', 'serenity']);
  assert.equal(SCENERY_SETTINGS.camas.label, 'Camas Prairie');
  assert.equal(SCENERY_SETTINGS.camas.hasRiver, false);
  assert.equal(SCENERY_SETTINGS.camas.hasOcean, false);
  assert.equal(SCENERY_SETTINGS.sawtooth.label, 'Sawtooth River');
  assert.equal(SCENERY_SETTINGS.sawtooth.hasRiver, true);
  assert.equal(SCENERY_SETTINGS.sawtooth.hasPines, true);
  assert.equal(SCENERY_SETTINGS.serenity.label, 'Camas Spring');
  assert.equal(SCENERY_SETTINGS.serenity.hasRiver, false);
  assert.equal(SCENERY_SETTINGS.serenity.hasOcean, false);
});

test('sampleTerrainHeight carves Sawtooth river channel below waterLevel and raises pine banks above', () => {
  const waterY = SCENERY_SETTINGS.sawtooth.waterLevel;
  for (const z of [-20, -8, 0, 5]) {
    const { centerX, halfWidth } = getRiverChannel(z);
    const bedY = sampleTerrainHeight('sawtooth', centerX, z);
    const leftBankY = sampleTerrainHeight('sawtooth', centerX - halfWidth * 2.1, z);
    const rightBankY = sampleTerrainHeight('sawtooth', centerX + halfWidth * 2.1, z);
    assert.ok(bedY < waterY - 0.25, `riverbed at z=${z} (${bedY}) should be submerged below ${waterY}`);
    assert.ok(leftBankY > waterY + 0.35, `left bank at z=${z} (${leftBankY}) should rise above water`);
    assert.ok(rightBankY > waterY + 0.35, `right bank at z=${z} (${rightBankY}) should rise above water`);
  }

  const n = sampleTerrainNormal('camas', 2.0, -5.0);
  assert.ok(Math.abs(Math.hypot(n.x, n.y, n.z) - 1) < 1e-6);
  assert.ok(n.y > 0.7);
});

test('generateSawtoothBoulders seats granite boulders deterministically with valid water flags', () => {
  const b1 = generateSawtoothBoulders(12, 42);
  const b2 = generateSawtoothBoulders(12, 42);
  assert.equal(b1.length, 12);
  assert.deepEqual(b1, b2);
  assert.ok(b1.some((b) => b.inWater), 'should include submerged/mid-stream riffle boulders');
  assert.ok(b1.some((b) => !b.inWater), 'should include riverbank granite boulders');
});

test('evaluateBreathWind distinguishes steady breath blowing from ambient noise floor', () => {
  assert.equal(evaluateBreathWind({ rms: 0.011, noiseFloor: 0.01, lowBand: 0.01, midBand: 0.01, highBand: 0.01, crest: 3 }), 0);
  const blow = evaluateBreathWind({
    rms: 0.085,
    noiseFloor: 0.01,
    lowBand: 0.05,
    midBand: 0.02,
    highBand: 0.04,
    crest: 2.1,
  });
  assert.ok(blow > 0.65, `expected strong breath wind response, got ${blow}`);
});

test('stepSceneryState propagates Chinook gust wavefront, wake trails, stone skips, and Databot sensors', () => {
  const state = createSceneryState({ setting: 'sawtooth', seed: 123 });
  const gustEv = triggerChinookGust(state, 1.0, 'databot');
  assert.equal(gustEv[0].type, 'gust');
  assert.ok(state.gustWaveZ > 10);

  // Advance with Databot modulation + hand interactor over river
  const { centerX } = getRiverChannel(-2.0);
  for (let i = 0; i < 10; i++) {
    stepSceneryState(state, 0.05, {
      breath: 0.6,
      voiceLevel: 0.4,
      databot: {
        windSpeed: 1.8,
        windSteer: 0.5,
        elevation: 0.3,
        sunLight: 0.75,
        mist: 0.6,
        riverFlow: 1.7,
        warmth: 0.85,
        uvSunbeams: 0.8,
        aurora: 0.7,
        skyTint: 0.6,
        rgbColor: [1.0, 0.6, 0.3],
        rgbStrength: 0.9,
      },
      interactors: [{ active: true, x: centerX, z: -2.0, vx: 2.5, vz: -1.5, radius: 2.2, strength: 0.9 }],
    });
  }

  assert.ok(state.gustWaveZ < 5, 'gust wavefront should travel toward horizon');
  assert.ok(state.effectiveWind > 1.0, 'wind should swell from breath + Databot');
  assert.ok(state.aurora > 0.3, 'magnetometer aurora should ramp smoothly');
  assert.ok(state.skyTintStrength > 0.2, 'RGB sky tint should blend smoothly');
  assert.ok(state.wakePoints.some((w) => w.strength > 0.2), 'wake trail should record active strokes');

  // Trigger multi-hop stone skip across Sawtooth River
  const skipEvents = triggerStoneSkip(state, centerX, 2.0, 0.05, -1.0);
  assert.equal(skipEvents[0].type, 'stone-skip');
  assert.equal(state.pendingStoneHops.length, 3);

  let hopCount = 1;
  for (let i = 0; i < 25; i++) {
    const res = stepSceneryState(state, 0.05, {});
    hopCount += res.events.filter((e) => e.type === 'stone-skip').length;
  }
  assert.equal(hopCount, 4, 'all 4 stone-skip hops should fire and spawn water ripples');
  assert.ok(state.ripples.filter((r) => r.strength > 0).length >= 3);

  depositWakePoint(state, 1.5, -3.0, 1.0, -2.0, 2.4, 0.9);
  assert.ok(state.wakePoints.some((w) => Math.abs(w.x - 1.5) < 1.5));
});

test('sceneryConfig exposes 8 functional modules, validates/clamps JSON presets, and serializes locked config cleanly', () => {
  const groupIds = SCENERY_PARAMETER_GROUPS.map((g) => g.id);
  assert.deepEqual(groupIds, [
    'lighting',
    'weather',
    'flora',
    'terrain',
    'water',
    'physics',
    'camera',
    'post',
  ]);

  let totalControls = 0;
  for (const grp of SCENERY_PARAMETER_GROUPS) {
    for (const ctrl of grp.controls) {
      totalControls++;
      for (const id of ['camas', 'sawtooth', 'serenity'] as const) {
        assert.ok(
          ctrl.key in FACTORY_SCENERY_CONFIG[id],
          `missing default for ${ctrl.key} in ${id}`
        );
        assert.ok(
          ctrl.key in LOCKED_SCENERY_CONFIG[id],
          `missing locked value for ${ctrl.key} in ${id}`
        );
      }
    }
  }
  assert.ok(totalControls >= 65, `expected >= 65 real-time visual controls, got ${totalControls}`);
  assert.ok(BUILTIN_SCENERY_PRESETS.length >= 5);

  // Sanitization clamps out-of-bounds numbers and ignores invalid hex strings
  const sanitized = sanitizeSingleLandscapeConfig('camas', {
    sunElevation: 99,
    windSpeed: -5,
    wheatEarColor: 'not-a-color',
    skyZenithColor: '#112233',
    floraVisible: 0,
  });
  assert.equal(sanitized.sunElevation, 0.96);
  assert.equal(sanitized.windSpeed, 0.05);
  assert.equal(sanitized.wheatEarColor, FACTORY_SCENERY_CONFIG.camas.wheatEarColor);
  assert.equal(sanitized.skyZenithColor, '#112233');
  assert.equal(sanitized.floraVisible, false);

  // Import JSON supports both single-landscape patch and multi-landscape exported envelope
  const baseMap = cloneSceneryConfigMap();
  const importedSingle = parseImportedPresetJson(
    JSON.stringify({ name: 'Test Sunset', sunElevation: 0.14, godRayStrength: 0.9 }),
    'sawtooth',
    baseMap
  );
  assert.equal(importedSingle.mode, 'single');
  assert.equal(importedSingle.configMap.sawtooth.sunElevation, 0.14);
  assert.equal(importedSingle.configMap.sawtooth.godRayStrength, 0.9);
  assert.equal(importedSingle.configMap.camas.sunElevation, baseMap.camas.sunElevation);

  const serialized = serializeLockedConfigBlock(importedSingle.configMap);
  assert.ok(serialized.startsWith('// @scenery-locked-start'));
  assert.ok(serialized.endsWith('// @scenery-locked-end'));
  assert.ok(serialized.includes('export const LOCKED_SCENERY_CONFIG ='));

  // Verify live physics tuning immediately drives state without reloading
  const st = createSceneryState({ setting: 'camas' });
  for (let i = 0; i < 8; i++) {
    stepSceneryState(st, 0.05, {
      tuning: { ...FACTORY_SCENERY_CONFIG.camas, windSpeed: 1.9, sunElevation: 0.82 },
    });
  }
  assert.ok(st.effectiveWind > 1.3);
  assert.ok(st.sunElevation > 0.6);
});
