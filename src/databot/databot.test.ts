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
  collectRequiredHardwareKeys,
  createDefaultBindingsForScene,
  getSceneDatabotProfile,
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

test('DatabotSampleNormalizer auto-scales V2 (m/s^2) and V3 (g) accelerations identically', () => {
  const v3Norm = new DatabotSampleNormalizer();
  const v3Flat = v3Norm.normalize(parseDatabotLine('m0.1;a0;s0;f1.0;')!, 0.1);
  assert.ok(v3Flat.channels.tilt !== undefined && v3Flat.channels.tilt < 0.5);
  assert.ok(v3Flat.channels.shake !== undefined && v3Flat.channels.shake < 0.05);

  const v3Tilt45 = v3Norm.normalize(parseDatabotLine('m0.2;a0.707;s0;f0.707;')!, 0.2);
  assert.ok(Math.abs((v3Tilt45.channels.tilt ?? 0) - 45) < 1);
  assert.ok(Math.abs((v3Tilt45.channels.roll ?? 0) - 45) < 1);

  const v2Norm = new DatabotSampleNormalizer();
  const v2Flat = v2Norm.normalize(parseDatabotLine('m0.1;a0;s0;f9.81;')!, 0.1);
  assert.ok(v2Flat.channels.tilt !== undefined && v2Flat.channels.tilt < 0.5);
  assert.ok(v2Flat.channels.shake !== undefined && v2Flat.channels.shake < 0.05);

  const v2Shake = v2Norm.normalize(parseDatabotLine('m0.2;a19.61;s0;f0;')!, 0.2);
  assert.ok((v2Shake.channels.shake ?? 0) > 0.9);
});

test('DatabotSampleNormalizer ignores unplugged temp probe (-127) and clamps tiny negative lux', () => {
  const norm = new DatabotSampleNormalizer();
  const sample = norm.normalize(parseDatabotLine('m1.0;t-127.0;l-0.4;d320;')!, 1.0);
  assert.equal(sample.channels.temp, undefined);
  assert.equal(sample.channels.light, 0);
  assert.equal(sample.channels.distance, 32);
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

  // Initial room reading: CO2 at 600 ppm (auto-captured as Room Zero)
  const calm = mapper.evaluate(
    'bonfire',
    bindings,
    { timestampSec: 1, raw: {}, batteryPercent: 90, channels: { co2: 600, sound: 30, tilt: 0, shake: 0.05 } },
    1
  );
  assert.equal(calm.packet.values.stoke, 0);
  assert.deepEqual(calm.packet.triggers, []);

  // Exhale spikes CO2 +450 ppm above room baseline -> stoke rises strongly!
  const exhale = mapper.evaluate(
    'bonfire',
    bindings,
    { timestampSec: 1.5, raw: {}, batteryPercent: 90, channels: { co2: 1050, sound: 90, tilt: 45, shake: 1.4 } },
    1.5
  );
  assert.ok(exhale.packet.values.stoke > 0.2);
  assert.deepEqual(exhale.packet.triggers, ['settle']);

  // Immediate repeat shake within cooldown should NOT double-trigger
  const repeat = mapper.evaluate(
    'bonfire',
    bindings,
    { timestampSec: 1.7, raw: {}, batteryPercent: 90, channels: { co2: 1050, sound: 90, tilt: 45, shake: 1.5 } },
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

  const invClose = normalizeChannelValue('distance', 5, { useRoomZero: false, roomZero: undefined, invert: true });
  assert.equal(invClose, 1);
});

test('all 12 Low Cortisol scenes define complete, valid Databot profiles and hardware keys', () => {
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
  }
});
