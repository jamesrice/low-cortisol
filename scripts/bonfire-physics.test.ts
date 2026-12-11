import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BONFIRE_SETTINGS,
  createBonfireState,
  createPrng,
  evaluateBreathStoke,
  SETTING_IDS,
  stepBonfireState,
  triggerLogSettle,
} from '../public/bonfire/bonfireLogic.js';

test('BONFIRE_SETTINGS exposes forest, beach, alpine, and rain environments', () => {
  assert.deepEqual([...SETTING_IDS], ['forest', 'beach', 'alpine', 'rain']);
  for (const id of SETTING_IDS) {
    const s = BONFIRE_SETTINGS[id as keyof typeof BONFIRE_SETTINGS];
    assert.equal(s.id, id);
    assert.ok(s.label.length > 0);
    assert.ok(s.phrase.length > 0);
    assert.ok(s.fogDensity > 0 && s.fogDensity < 0.2);
  }
});

test('blowing stokes oxygen, coal heat, flame height, and blue pyrolysis flare, then decays smoothly', () => {
  const state = createBonfireState({ rng: createPrng(42), setting: 'forest' });
  const initialHeat = state.coalHeat;
  const initialHeight = state.flameHeight;

  // Steady gentle exhale for 1.2s
  for (let i = 0; i < 72; i++) {
    stepBonfireState(state, 1 / 60, { stoke: 0.85 });
  }
  assert.ok(state.oxygen > 0.75, `expected high oxygen, got ${state.oxygen}`);
  assert.ok(state.coalHeat > initialHeat + 0.25, `expected coal heat surge, got ${state.coalHeat}`);
  assert.ok(state.flameHeight > initialHeight + 0.15, `expected taller flame, got ${state.flameHeight}`);
  assert.ok(state.blueFlare > 0.2, `expected blue pyrolysis flare, got ${state.blueFlare}`);

  const peakCoalHeat = state.coalHeat;
  // Let embers breathe down for 4s without blowing
  for (let i = 0; i < 240; i++) {
    stepBonfireState(state, 1 / 60, { stoke: 0 });
  }
  assert.ok(state.oxygen < 0.05, `expected oxygen to settle, got ${state.oxygen}`);
  assert.ok(state.coalHeat < peakCoalHeat - 0.15, 'expected coal heat to cool gradually');
  assert.ok(state.coalHeat >= 0.3, 'coal bed should stay warm, never extinguish completely');
});

test('evaluateBreathStoke triggers on steady broadband breath and rejects quiet noise or spiky speech', () => {
  const quiet = evaluateBreathStoke({
    rms: 0.014,
    lowRms: 0.008,
    midRms: 0.005,
    highRms: 0.005,
    crest: 2.0,
    noiseFloor: 0.012,
  });
  assert.equal(quiet, 0);

  const steadyBreath = evaluateBreathStoke({
    rms: 0.14,
    lowRms: 0.08,
    midRms: 0.025,
    highRms: 0.065,
    crest: 2.6,
    noiseFloor: 0.012,
  });
  assert.ok(steadyBreath > 0.55, `expected strong breath stoke, got ${steadyBreath}`);

  const plosiveSpeech = evaluateBreathStoke({
    rms: 0.11,
    lowRms: 0.015,
    midRms: 0.09,
    highRms: 0.01,
    crest: 7.8,
    noiseFloor: 0.012,
  });
  assert.ok(plosiveSpeech < steadyBreath * 0.35, `expected speech rejection, got ${plosiveSpeech} vs ${steadyBreath}`);
});

test('touch swirl field tracks motion velocity smoothly and decays on release', () => {
  const state = createBonfireState({ rng: createPrng(99) });
  for (let i = 0; i < 15; i++) {
    stepBonfireState(state, 1 / 60, {
      swirlActive: true,
      swirlX: -0.6 + i * 0.09,
      swirlY: 0.8,
      swirlZ: 0.1,
    });
  }
  assert.ok(state.swirlActive > 0.85);
  assert.ok(state.swirlSpeed > 0.8, `expected measurable swirl speed, got ${state.swirlSpeed}`);

  for (let i = 0; i < 90; i++) {
    stepBonfireState(state, 1 / 60, { swirlActive: false });
  }
  assert.ok(state.swirlActive < 0.05);
  assert.ok(state.swirlSpeed < 0.05);
});

test('triggerLogSettle emits synchronized settle and pop spark events', () => {
  const state = createBonfireState({ rng: createPrng(7) });
  const events = triggerLogSettle(state, 0.2, -0.1);
  assert.equal(events.length, 2);
  assert.equal(events[0].type, 'settle');
  assert.equal(events[1].type, 'pop');
  assert.ok(events[0].sparkCount >= 16);
  assert.ok(state.logSettlePulse === 1.0);
});

test('simulation stays finite and emits natural ticks and pops over time', () => {
  const state = createBonfireState({ rng: createPrng(12345), setting: 'beach' });
  let ticks = 0;
  let pops = 0;
  for (let i = 0; i < 600; i++) {
    const { events } = stepBonfireState(state, 1 / 60, {
      parallaxX: Math.sin(i * 0.03) * 0.5,
      parallaxY: Math.cos(i * 0.02) * 0.4,
    });
    for (const ev of events) {
      if (ev.type === 'tick') ticks++;
      if (ev.type === 'pop') pops++;
    }
    assert.ok(Number.isFinite(state.flameHeight));
    assert.ok(Number.isFinite(state.flicker));
    assert.ok(Number.isFinite(state.lightOffsetX));
  }
  assert.ok(ticks > 20, `expected frequent micro-ticks, got ${ticks}`);
  assert.ok(pops >= 3, `expected resin pops, got ${pops}`);
});

test('fresh breath onset triggers 4D pyrolysis flare and builds living hearth tendingEnergy', () => {
  const state = createBonfireState({ rng: createPrng(314) });
  assert.equal(state.tendingEnergy, 0);

  // One idle frame, then fresh stoke onset
  stepBonfireState(state, 1 / 60, { stoke: 0 });
  const { events } = stepBonfireState(state, 1 / 60, { stoke: 0.82 });
  const hasPyrolysis = events.some((ev: { type: string }) => ev.type === 'pyrolysis');
  assert.ok(hasPyrolysis, 'expected synchronized pyrolysis event on fresh stoke onset');
  assert.ok(state.blueFlare >= 0.9, `expected blue pyrolysis spike, got ${state.blueFlare}`);

  // Tending memory grows when settling logs or stoking steadily
  triggerLogSettle(state, 0, 0);
  assert.ok(state.tendingEnergy >= 0.14, `expected tendingEnergy to grow, got ${state.tendingEnergy}`);
});
