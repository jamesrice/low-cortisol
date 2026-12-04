import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildEpochGeometryData,
  createDiscoveryEngine,
  EPOCH_IDS,
  EPOCHS,
  VISOR_EPIGRAMS,
} from '../public/stephenson/discoveryEngine.js';

describe('Stephenson Bot Artificial General Engineer discovery engine', () => {
  it('progresses smoothly through hypothesis -> simulation -> compression -> converged breakthrough', () => {
    const engine = createDiscoveryEngine('calculus');
    assert.equal(engine.state.epochId, 'calculus');
    assert.equal(engine.state.phase, 'hypothesizing');

    const seenPhases = new Set([engine.state.phase]);
    let convergedEvent = false;
    let pruneCount = 0;

    // Simulate 16 seconds at 60fps in Flow tempo (~14s cycle)
    for (let i = 0; i < 960; i++) {
      const ev = engine.step(1 / 60);
      seenPhases.add(engine.state.phase);
      if (ev.pruned) pruneCount += 1;
      if (ev.converged) {
        convergedEvent = true;
        assert.ok(typeof ev.line === 'string' && ev.line.length > 10);
      }
    }

    assert.ok(seenPhases.has('hypothesizing'));
    assert.ok(seenPhases.has('simulating'));
    assert.ok(seenPhases.has('compressing'));
    assert.ok(seenPhases.has('converged'));
    assert.equal(convergedEvent, true, 'Engine should reach convergence within a 16s window');
    assert.ok(pruneCount >= 3, `Expected multiple simulation prune events, got ${pruneCount}`);
    assert.ok(engine.state.totalYearsCompressed > 100, 'Should accumulate compressed years of discovery');
    assert.ok(engine.state.breakthroughCount >= 1);
  });

  it('accelerates discovery years and converges rapidly when user scrubs the specimen', () => {
    const engine = createDiscoveryEngine('diamond');
    const initialYears = engine.state.totalYearsCompressed;
    let convergedDuringScrub = false;

    for (let i = 0; i < 160; i++) {
      const res = engine.scrubComputation(1.2, 1 / 60);
      engine.step(1 / 60);
      if (res.convergedNow) convergedDuringScrub = true;
    }

    assert.equal(convergedDuringScrub, true, 'Sustained scrubbing should converge a discovery cycle rapidly');
    assert.ok(
      engine.state.totalYearsCompressed - initialYears > 400,
      'Scrubbing should rapidly compress simulated engineering years'
    );
  });

  it('supports instant breakthrough collapse, epoch switching, tempo cycling, and non-repeating visor epigrams', () => {
    const engine = createDiscoveryEngine('calculus');
    const collapse = engine.triggerBreakthrough();
    assert.equal(collapse.action, 'converged');
    assert.equal(engine.state.phase, 'converged');

    // Triggering breakthrough while already converged seeds a fresh hypothesis topology
    const reseed = engine.triggerBreakthrough();
    assert.equal(reseed.action, 'new-hypothesis');
    assert.equal(engine.state.phase, 'hypothesizing');

    const shifted = engine.setEpoch('orbital');
    assert.equal(shifted.changed, true);
    assert.equal(engine.state.epochId, 'orbital');

    const t1 = engine.cycleTempo();
    const t2 = engine.cycleTempo();
    assert.notEqual(t1.id, t2.id);

    const epigrams = new Set();
    for (let i = 0; i < VISOR_EPIGRAMS.length; i++) {
      epigrams.add(engine.triggerVisorTap());
    }
    assert.equal(epigrams.size, VISOR_EPIGRAMS.length, 'Visor taps should cycle through all unique epigrams');
  });

  it('generates finite, well-bounded deterministic 3D lattice geometry for every epoch', () => {
    for (const epochId of EPOCH_IDS) {
      const data = buildEpochGeometryData(epochId, 96, 0);
      assert.equal(data.nodeCount, 96);
      assert.equal(data.converged.length, 96 * 3);
      assert.equal(data.hypothesis.length, 96 * 3);
      assert.ok(data.edges.length >= 60, `Expected rich bond lattice for ${epochId}, got ${data.edges.length}`);

      for (let i = 0; i < data.converged.length; i++) {
        assert.ok(Number.isFinite(data.converged[i]), `Non-finite converged coordinate in ${epochId}`);
        assert.ok(Math.abs(data.converged[i]) <= 1.25, `Converged coordinate out of bounds in ${epochId}`);
        assert.ok(Number.isFinite(data.hypothesis[i]), `Non-finite hypothesis coordinate in ${epochId}`);
      }
    }
  });

  it('assigns a distinct nodeShape and shellShape to every discovery epoch', () => {
    const entries = Object.values(EPOCHS);
    const nodeShapes = new Set(entries.map((e) => e.nodeShape));
    const shellShapes = new Set(entries.map((e) => e.shellShape));
    assert.equal(nodeShapes.size, EPOCH_IDS.length, 'Every epoch must have a unique node shape');
    assert.equal(shellShapes.size, EPOCH_IDS.length, 'Every epoch must have a unique outer shell shape');
  });
});
