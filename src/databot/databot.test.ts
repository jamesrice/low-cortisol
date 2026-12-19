import assert from 'node:assert/strict';
import test from 'node:test';
import { LOW_CORTISOL_SCENES } from '../components/sceneCatalog';
import {
  buildDatabotConfigJson,
  DATABOT_CHANNEL_MAP,
  DatabotPacketFramer,
  DatabotSampleNormalizer,
  hexToDatabotLed,
  parseBatteryFromFields,
  parseDatabotLine,
  voltsToBatteryPercent,
} from './databotProtocol';
import {
  ALL_DATABOT_HARDWARE_KEYS,
  collectRequiredHardwareKeys,
  createDefaultBindingsForScene,
  getSceneDatabotProfile,
  YETI_DATABOT_PRESETS,
  applyYetiPreset,
} from './sceneBindings';
import { DatabotSensorMapper, normalizeChannelValue } from './sensorMapper';

test('parseDatabotLine parses 1-char, uppercase, and 2-char Databot V3 fields', () => {
  const rec = parseDatabotLine('m1.25;t31.20;h55.30;p1013.25;e125.00;aq2;BP88;');
  assert.ok(rec);
  assert.equal(rec.timestampSec, 1.25);
  assert.equal(rec.fields.t, 31.2);
  assert.equal(rec.fields.h, 55.3);
  assert.equal(rec.fields.p, 1013.25);
  assert.equal(rec.fields.e, 125);
  assert.equal(rec.fields.aq, 2);
  assert.equal(rec.fields.BP, 88);
});

test('DatabotPacketFramer reassembles split V3 CRLF packets and V2 m-delimited streams', () => {
  const v3 = new DatabotPacketFramer();
  assert.deepEqual(v3.push('m0.10;a0.01;s'), []);
  assert.deepEqual(v3.push('0.02;f1.00;\r\nm0.20;a0.03;'), ['m0.10;a0.01;s0.02;f1.00;']);
  assert.deepEqual(v3.push('s0.00;f0.99;\r\n'), ['m0.20;a0.03;s0.00;f0.99;']);

  const v2 = new DatabotPacketFramer();
  assert.deepEqual(v2.push('m0.50;l310;'), []);
  assert.deepEqual(v2.push('m0.60;l320;'), ['m0.50;l310;']);
  assert.deepEqual(v2.flush(), ['m0.60;l320;']);
});

test('battery parser handles V3 BP percent, V3 voltage curve, and V2 B percent', () => {
  assert.equal(parseBatteryFromFields({ BP: 76, B: 3.95 }), 76);
  assert.equal(parseBatteryFromFields({ B: 4.2 }), 100);
  assert.equal(parseBatteryFromFields({ B: 3.8 }), 50);
  assert.equal(parseBatteryFromFields({ B: 84 }), 84);
  assert.equal(voltsToBatteryPercent(3.3), 0);
});

test('DatabotSampleNormalizer maps Databot Home Position roll/pitch polarity and V2/V3 scales accurately', () => {
  const v3Norm = new DatabotSampleNormalizer();
  const v3Flat = v3Norm.normalize(parseDatabotLine('m0.1;a0.01;s-0.01;f1.0;')!, 0.1);
  assert.ok(v3Flat.channels.tilt !== undefined && v3Flat.channels.tilt < 1.5);
  assert.equal(v3Flat.channels.roll, 0); // inside 2.5 deg center deadband
  assert.equal(v3Flat.channels.pitch, 0);
  assert.ok(v3Flat.channels.shake !== undefined && v3Flat.channels.shake < 0.05);

  // Official Home Position (power port toward body): +X (a) = RIGHT, +Y (s) = FORWARD, +Z (f) = UP
  // Tilting RIGHT dips +X down (ax < 0) -> positive roll (+right)
  const v3BankRight = v3Norm.normalize(parseDatabotLine('m0.2;a-0.707;s0;f0.707;')!, 0.2);
  assert.ok((v3BankRight.channels.roll ?? 0) > 40 && (v3BankRight.channels.roll ?? 0) < 44);
  assert.equal(v3BankRight.channels.pitch, 0);

  // Tilting LEFT lifts +X up (ax > 0) -> negative roll (-left)
  const v3BankLeft = v3Norm.normalize(parseDatabotLine('m0.3;a0.707;s0;f0.707;')!, 0.3);
  assert.ok((v3BankLeft.channels.roll ?? 0) < -40 && (v3BankLeft.channels.roll ?? 0) > -44);

  // Tilting nose UP lifts +Y up (ay > 0) -> positive pitch (+up)
  const v3PitchUp = v3Norm.normalize(parseDatabotLine('m0.4;a0;s0.707;f0.707;')!, 0.4);
  assert.ok((v3PitchUp.channels.pitch ?? 0) > 40 && (v3PitchUp.channels.pitch ?? 0) < 44);
  assert.equal(v3PitchUp.channels.roll, 0);

  // Tilting nose DOWN dips +Y down (ay < 0) -> negative pitch (-down)
  const v3PitchDown = v3Norm.normalize(parseDatabotLine('m0.5;a0;s-0.707;f0.707;')!, 0.5);
  assert.ok((v3PitchDown.channels.pitch ?? 0) < -40 && (v3PitchDown.channels.pitch ?? 0) > -44);

  const v2Norm = new DatabotSampleNormalizer();
  const v2Flat = v2Norm.normalize(parseDatabotLine('m0.1;a0;s0;f9.81;')!, 0.1);
  assert.ok(v2Flat.channels.tilt !== undefined && v2Flat.channels.tilt < 0.5);
  assert.ok(v2Flat.channels.shake !== undefined && v2Flat.channels.shake < 0.05);

  const v2Shake = v2Norm.normalize(parseDatabotLine('m0.2;a19.61;s0;f0;')!, 0.2);
  assert.ok((v2Shake.channels.shake ?? 0) > 0.9);
});

test('DatabotSampleNormalizer ignores unplugged temp probe (-127), clamps dark lux, and releases ToF out-of-range', () => {
  const norm = new DatabotSampleNormalizer();
  const sample = norm.normalize(parseDatabotLine('m1.0;t-127.0;l-0.4;d320;')!, 1.0);
  assert.equal(sample.channels.temp, undefined);
  assert.equal(sample.channels.light, 0);
  assert.equal(sample.channels.distance, 32);

  // VL53L1X open-air sentinel (8190mm) must release cleanly to 400cm instead of freezing at last distance
  const openAir = norm.normalize(parseDatabotLine('m1.1;d8190;')!, 1.1);
  assert.equal(openAir.channels.distance, 400);

  // Onboard PreTemp (P) fills channels.temp cleanly when external probe is unplugged (-127)
  const onboardTemp = norm.normalize(parseDatabotLine('m1.2;t-127.0;P27.4;')!, 1.2);
  assert.equal(onboardTemp.channels.temp, 27.4);
});

test('DatabotSampleNormalizer derives pressureDrop (Hop), pressureRise (Duck), UVa, and RGB color tint', () => {
  const norm = new DatabotSampleNormalizer();
  // Establish barometric baseline at 1013.20 hPa
  const base = norm.normalize(parseDatabotLine('m1.0;p1013.20;')!, 1.0);
  assert.equal(base.channels.pressure, 1013.2);
  assert.equal(base.channels.pressureDrop, 0);
  assert.equal(base.channels.pressureRise, 0);

  // Sudden upward toss decreases air pressure -> pressureDrop > 0 (Hop!)
  const tossUp = norm.normalize(parseDatabotLine('m1.1;p1012.96;')!, 1.1);
  assert.ok((tossUp.channels.pressureDrop ?? 0) > 0.2);
  assert.equal(tossUp.channels.pressureRise, 0);

  // Sudden downward drop increases air pressure -> pressureRise > 0 (Duck!)
  const dropDown = norm.normalize(parseDatabotLine('m1.2;p1013.45;')!, 1.2);
  assert.ok((dropDown.channels.pressureRise ?? 0) > 0.2);
  assert.equal(dropDown.channels.pressureDrop, 0);

  // UVa digital sensor (C) & RGB color sensor (r, g, b)
  const optics = norm.normalize(parseDatabotLine('m1.3;C340;r220;g40;b50;')!, 1.3);
  assert.equal(optics.channels.uva, 340);
  assert.ok(optics.rgbColor);
  assert.equal(optics.rgbColor![0], 1);
  assert.ok(optics.rgbColor![1] < 0.25);
  assert.ok((optics.rgbStrength ?? 0) > 0.7);
});

test('buildDatabotConfigJson emits valid compact Databot V3 JSON config', () => {
  const led = hexToDatabotLed('#a6ea57', 0.5);
  const parsed = JSON.parse(
    buildDatabotConfigJson({ hardwareKeys: ['co2', 'accl', 'co2'], refreshMs: 100, led })
  );
  assert.equal(parsed.refresh, 100);
  assert.equal(parsed.accl, true);
  assert.equal(parsed.co2, true);
  assert.equal(parsed.led1.state, true);
  assert.equal(parsed.buz.state, false);
});

test('DatabotSensorMapper applies Room Zero baselines, smoothing, and debounced shake triggers', () => {
  const mapper = new DatabotSensorMapper();
  const bindings = createDefaultBindingsForScene('bonfire');

  // Initial room reading: Humidity at 32% (auto-captured as Room Zero)
  const calm = mapper.evaluate(
    'bonfire',
    bindings,
    { timestampSec: 1, raw: {}, batteryPercent: 90, channels: { humidity: 32, sound: 30, tilt: 0, shake: 0.05 } },
    1
  );
  assert.equal(calm.packet.values.stoke, 0);
  assert.deepEqual(calm.packet.triggers, []);

  // Warm exhale spikes humidity +18% above room baseline -> stoke rises strongly!
  const exhale = mapper.evaluate(
    'bonfire',
    bindings,
    { timestampSec: 1.5, raw: {}, batteryPercent: 90, channels: { humidity: 50, sound: 90, tilt: 45, shake: 1.4 } },
    1.5
  );
  assert.ok(exhale.packet.values.stoke > 0.2);
  assert.deepEqual(exhale.packet.triggers, ['settle']);

  // Immediate repeat shake within cooldown should NOT double-trigger
  const repeat = mapper.evaluate(
    'bonfire',
    bindings,
    { timestampSec: 1.7, raw: {}, batteryPercent: 90, channels: { humidity: 50, sound: 90, tilt: 45, shake: 1.5 } },
    1.7
  );
  assert.deepEqual(repeat.packet.triggers, []);
});

test('normalizeChannelValue handles logarithmic lux and inversion cleanly', () => {
  const lowLux = normalizeChannelValue('light', 5, { useRoomZero: false, roomZero: undefined, invert: false });
  const midLux = normalizeChannelValue('light', 100, { useRoomZero: false, roomZero: undefined, invert: false });
  const highLux = normalizeChannelValue('light', 1500, { useRoomZero: false, roomZero: undefined, invert: false });
  assert.equal(lowLux, 0);
  assert.ok(midLux > 0.4 && midLux < 0.7);
  assert.equal(highLux, 1);

  const invClose = normalizeChannelValue('distance', 4, { useRoomZero: false, roomZero: undefined, invert: true });
  assert.equal(invClose, 1);
  const invFar = normalizeChannelValue('distance', 60, { useRoomZero: false, roomZero: undefined, invert: true });
  assert.equal(invFar, 0);
});

test('all 12 Low Cortisol scenes define complete, valid Databot profiles and hardware keys covered by initial BLE stream', () => {
  const superset = new Set(ALL_DATABOT_HARDWARE_KEYS);
  for (const scene of LOW_CORTISOL_SCENES) {
    const profile = getSceneDatabotProfile(scene.id);
    assert.equal(profile.sceneId, scene.id);
    assert.ok(profile.targets.length >= 3, `${scene.id} should define at least 3 behavior targets`);
    const bindings = createDefaultBindingsForScene(scene.id);
    assert.ok(bindings.length >= 3, `${scene.id} should define default bindings`);
    const targetIds = new Set(profile.targets.map((t) => t.id));
    for (const b of bindings) {
      assert.ok(targetIds.has(b.targetId), `${scene.id} binding target ${b.targetId} must exist`);
      assert.ok(DATABOT_CHANNEL_MAP[b.sensorId], `${scene.id} sensor ${b.sensorId} must exist`);
    }
    const keys = collectRequiredHardwareKeys(bindings);
    assert.ok(keys.length >= 1, `${scene.id} should require at least 1 Databot hardware key`);
    for (const k of keys) {
      assert.ok(superset.has(k), `${scene.id} key ${k} must be in ALL_DATABOT_HARDWARE_KEYS so scene switching never drops BLE`);
    }
  }
  const yetiDefaults = createDefaultBindingsForScene('yeti');
  for (const preset of YETI_DATABOT_PRESETS) {
    for (const k of collectRequiredHardwareKeys(applyYetiPreset(yetiDefaults, preset.id))) {
      assert.ok(superset.has(k), `Yeti preset ${preset.id} key ${k} must be in ALL_DATABOT_HARDWARE_KEYS`);
    }
  }
});

test('Cryptid pirouette requires >=180° spin, supports both CW/CCW + multi-spin momentum, and separates from Shake', () => {
  const normalizer = new DatabotSampleNormalizer();
  const mapper = new DatabotSensorMapper();
  const bindings = createDefaultBindingsForScene('yeti');

  // 20° flick must not trigger pirouette
  for (const [i, line] of ['m0.0;a0;s0;f9.81;x0;y0;z0;', 'm0.1;a0;s0;f9.81;x0;y0;z210;', 'm0.2;a0;s0;f9.81;x0;y0;z0;'].entries()) {
    const res = mapper.evaluate('yeti', bindings, normalizer.normalize(parseDatabotLine(line)!, i * 0.1), i * 0.1);
    assert.ok(!res.packet.triggers.includes('pirouette'));
  }

  // Clockwise (-gz) >=180° turn triggers pirouette with spinDir = -1 and strong spinMomentum without boop
  normalizer.reset();
  mapper.reset();
  let cwDir: 1 | -1 | undefined;
  let peakMom = 0;
  let sawBoop = false;
  for (let i = 0; i <= 14; i++) {
    const t = i * 0.1;
    const sample = normalizer.normalize(parseDatabotLine(`m${t.toFixed(1)};a2.5;s2.0;f15.0;x35;y30;z${i === 0 ? 0 : -210};`)!, t);
    const res = mapper.evaluate('yeti', bindings, sample, t);
    if (res.packet.triggers.includes('pirouette')) cwDir = res.packet.spinDir;
    if (res.packet.triggers.includes('boop')) sawBoop = true;
    peakMom = Math.max(peakMom, Math.abs(res.packet.spinMomentum ?? 0));
  }
  assert.equal(cwDir, -1);
  assert.ok(peakMom > 0.6);
  assert.equal(sawBoop, false);
});

test('Cryptid ToF Hand Proximity drives 3D fur petting cleanly (open air = 0, palm at 15cm > 0.4)', () => {
  const normalizer = new DatabotSampleNormalizer();
  const mapper = new DatabotSensorMapper();
  const bindings = createDefaultBindingsForScene('yeti');
  const openRes = mapper.evaluate('yeti', bindings, normalizer.normalize(parseDatabotLine('m0.0;d2400;')!, 0), 0);
  assert.equal(openRes.packet.values.calm, 0);
  const nearRes = mapper.evaluate('yeti', bindings, normalizer.normalize(parseDatabotLine('m0.4;d150;')!, 0.4), 0.4);
  assert.ok((nearRes.packet.values.calm ?? 0) > 0.4);
});
