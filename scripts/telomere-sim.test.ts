import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDockSitePositions,
  createTelomereSim,
  evaluateTelomerePoint,
  REPEAT_SEQUENCE,
  sampleAmbientLighting,
} from '../public/telomere/telomereSim.js';

describe('Telomere biophysical T-loop, elastic stretching & protein docking simulation', () => {
  it('encodes authentic human 5′-TTAGGG-3′ telomeric repeats and finite 3D T-loop lariat geometry', () => {
    assert.equal(REPEAT_SEQUENCE.join(''), 'TTAGGG');

    const sim = createTelomereSim();
    for (let i = 0; i <= 50; i++) {
      const u = i / 50;
      const pt = evaluateTelomerePoint(u, sim.state, 1.5);
      assert.equal(pt.length, 3);
      for (const coord of pt) {
        assert.ok(Number.isFinite(coord), `Non-finite telomere coordinate at u=${u}`);
        assert.ok(Math.abs(coord) < 5, `Out-of-bounds telomere coordinate at u=${u}`);
      }
    }
  });

  it('elastically stretches the T-loop under traction, opens the D-loop aperture, and recoils smoothly', () => {
    const sim = createTelomereSim();
    const restPt = evaluateTelomerePoint(0.68, sim.state, 0);

    sim.beginStretch(0.68);
    sim.updateStretch(0.95, 0.45, 0.25);
    for (let i = 0; i < 60; i++) sim.step(1 / 60, i / 60);

    const stretchedPt = evaluateTelomerePoint(0.68, sim.state, 1);
    const displacement = Math.hypot(
      stretchedPt[0] - restPt[0],
      stretchedPt[1] - restPt[1],
      stretchedPt[2] - restPt[2]
    );
    assert.ok(displacement > 0.55, `Expected visible elastic displacement, got ${displacement}`);
    assert.ok(sim.state.stretchStrain > 0.6, `Expected elevated stretch strain, got ${sim.state.stretchStrain}`);
    assert.ok(sim.state.dLoopAperture > 0.5, 'Stretching should open the D-loop overhang aperture');

    // Release and verify damped elastic return to equilibrium
    sim.endStretch();
    for (let i = 0; i < 180; i++) sim.step(1 / 60, 1 + i / 60);
    assert.ok(sim.state.stretchStrain < 0.08, `Expected smooth recoil near zero, got ${sim.state.stretchStrain}`);
  });

  it('supports picking up, carrying with rising guidance proximity, and docking TRF2, POT1-TPP1 & Telomerase', () => {
    const sim = createTelomereSim();
    const sites = computeDockSitePositions(sim.state, 0);

    // 1. Carry TRF2 near its T-loop junction docking site
    const grabbed = sim.grabElement('trf2');
    assert.ok(grabbed && grabbed.element.grabbed);
    const farMove = sim.moveElement('trf2', -2.4, 1.4, 0.3, 0);
    const targetTrf2 = sites['tloop-junction'];
    const nearMove = sim.moveElement('trf2', targetTrf2[0] + 0.12, targetTrf2[1], targetTrf2[2], 0);
    assert.ok(nearMove.proximity > farMove.proximity, 'Guidance proximity must increase closer to target dock site');
    assert.equal(nearMove.nearDock, true);

    const dockTrf2 = sim.releaseElement('trf2', 0);
    assert.equal(dockTrf2.dockedNow, true);
    assert.equal(sim.state.elements.trf2.docked, true);

    // 2. Dock POT1-TPP1 to shield the 3′ overhang and activate the TEL-patch boost
    const dockPot1 = sim.dockElementDirectly('pot1', 0);
    assert.equal(dockPot1.dockedNow, true);
    for (let i = 0; i < 90; i++) sim.step(1 / 60, i / 60);
    assert.ok(sim.state.shelterinIntegrity > 0.92, 'TRF2 + POT1-TPP1 should bring Shelterin integrity near 100%');

    // 3. Dock Telomerase RNP -> boosted +2 TTAGGG synthesis when POT1-TPP1 is present!
    const dockTelo = sim.dockElementDirectly('telomerase', 1.5);
    assert.equal(dockTelo.dockedNow, true);
    assert.equal(dockTelo.repeatsAdded, 2, 'POT1-TPP1 TEL-patch should boost Telomerase processivity');
    assert.equal(sim.state.repeatsSynthesized, 2);
    assert.ok(sim.state.catalyticWave > 0.8);
  });

  it('smoothly drifts dramatic ambient lighting across cryo, fluorescence, and solarium palettes', () => {
    const t0 = sampleAmbientLighting('drift', 0);
    const t16 = sampleAmbientLighting('drift', 16);
    const t32 = sampleAmbientLighting('drift', 32);

    assert.notDeepEqual(t0.key, t16.key, 'Drift lighting should transition between palettes over time');
    assert.notDeepEqual(t16.key, t32.key);

    for (const s of [t0, t16, t32]) {
      for (const ch of [...s.bg, ...s.key, ...s.rim, ...s.fill]) {
        assert.ok(ch >= 0 && ch <= 1, `Color channel out of [0,1]: ${ch}`);
      }
    }
  });
});
