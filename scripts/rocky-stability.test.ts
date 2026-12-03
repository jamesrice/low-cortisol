import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DIGIT_SPECS,
  LIMB_COUNT,
  MIN_GROUNDED,
  MAX_LIFTED,
  createStabilityController,
} from '../public/rocky/stability.js';
import {
  R_BODY,
  R_LOWER,
  closestPointOnSegment,
  measureLimbPairClearance,
  resolveLimbCollisions,
} from '../public/rocky/limbCollision.js';

function assertInvariant(ctrl: ReturnType<typeof createStabilityController>, context: string) {
  const grounded = ctrl.getGroundedCount();
  const lifted = ctrl.getLiftedCount();
  assert.equal(grounded + lifted, LIMB_COUNT, `${context}: grounded + lifted must equal 5`);
  assert.ok(
    grounded >= MIN_GROUNDED,
    `${context}: grounded (${grounded}) dropped below MIN_GROUNDED (${MIN_GROUNDED})`
  );
  assert.ok(
    lifted <= MAX_LIFTED,
    `${context}: lifted (${lifted}) exceeded MAX_LIFTED (${MAX_LIFTED})`
  );
}

describe('Rocky 5-digit stability controller', () => {
  it('starts with all 5 digits grounded', () => {
    const ctrl = createStabilityController();
    assert.equal(ctrl.getGroundedCount(), 5);
    assert.equal(ctrl.getLiftedCount(), 0);
    assert.deepEqual(ctrl.getActiveGestures(), []);
  });

  it('allows up to 3 digits gesturing simultaneously while keeping 2 grounded', () => {
    const ctrl = createStabilityController();
    assert.equal(ctrl.toggleDigit(0).action, 'activated');
    assert.equal(ctrl.toggleDigit(1).action, 'activated');
    assert.equal(ctrl.toggleDigit(2).action, 'activated');
    assertInvariant(ctrl, 'after activating 3 digits');
    assert.equal(ctrl.getGroundedCount(), 2);

    for (let i = 0; i < 60; i++) {
      ctrl.update(1 / 60);
      assertInvariant(ctrl, `frame ${i}`);
    }
    assert.deepEqual(ctrl.getActiveGestures(), [0, 1, 2]);
  });

  it('plants the oldest raised digit BEFORE lifting a 4th digit so >= 2 stay grounded every frame', () => {
    const ctrl = createStabilityController();
    ctrl.toggleDigit(0);
    ctrl.toggleDigit(1);
    ctrl.toggleDigit(2);
    for (let i = 0; i < 30; i++) ctrl.update(1 / 60);

    // Activate 4th digit: digit 0 (oldest) must start planting, digit 3 must be queued
    const res = ctrl.toggleDigit(3);
    assert.equal(res.action, 'queued');
    assert.equal(res.evictedId, 0);
    assert.equal(ctrl.limbs[0].state, 'planting');
    assert.equal(ctrl.limbs[3].state, 'grounded');
    assertInvariant(ctrl, 'immediately after 4th click');

    // Step frame-by-frame until digit 0 lands and digit 3 lifts
    let digit3Activated = false;
    for (let i = 0; i < 60; i++) {
      const ev = ctrl.update(1 / 60);
      assertInvariant(ctrl, `eviction frame ${i}`);
      if (ev.activated.includes(3)) {
        digit3Activated = true;
        // At the moment digit 3 activates, digit 0 must already be completely grounded
        assert.equal(ctrl.limbs[0].state, 'grounded');
        assert.equal(ctrl.limbs[0].lift, 0);
      }
    }

    assert.ok(digit3Activated, 'digit 3 should activate once digit 0 touches down');
    assert.deepEqual(ctrl.getActiveGestures(), [1, 2, 3]);
  });

  it('refuses resituate steps whenever lifting would drop grounded count below 2', () => {
    const ctrl = createStabilityController();
    ctrl.toggleDigit(0);
    ctrl.toggleDigit(1);
    // 2 gesturing -> 1 step is allowed (total 3 lifted, 2 grounded)
    assert.equal(ctrl.requestStep(3), true);
    assertInvariant(ctrl, '2 gestures + 1 step');
    // A second simultaneous step must be refused
    assert.equal(ctrl.requestStep(4), false);
    assertInvariant(ctrl, 'refused 2nd step');

    for (let i = 0; i < 40; i++) {
      ctrl.update(1 / 60);
      assertInvariant(ctrl, `step frame ${i}`);
    }
    assert.equal(ctrl.limbs[3].state, 'grounded');
  });

  it('maintains >= 2 grounded under rapid chaotic clicking across all 5 digits', () => {
    const ctrl = createStabilityController();
    const clicks = [0, 1, 2, 3, 4, 2, 0, 4, 1, 3, 0, 2, 4];
    for (const id of clicks) {
      ctrl.toggleDigit(id);
      assertInvariant(ctrl, `after chaotic click ${id}`);
      for (let f = 0; f < 5; f++) {
        ctrl.update(1 / 60);
        assertInvariant(ctrl, `after chaotic click ${id} frame ${f}`);
      }
    }
    ctrl.lowerAll();
    for (let f = 0; f < 60; f++) {
      ctrl.update(1 / 60);
      assertInvariant(ctrl, `lowerAll frame ${f}`);
    }
    assert.equal(ctrl.getGroundedCount(), 5);
  });
});

describe('Rocky 3D limb-to-limb and carapace collision physics', () => {
  const L1 = 0.86;
  const L2 = 0.96;
  const bodyCenter = { x: 0, y: 1.12, z: 0 };

  function makeBaseLimbs() {
    return DIGIT_SPECS.map((spec) => {
      const rx = Math.sin(spec.angle);
      const rz = Math.cos(spec.angle);
      return {
        id: spec.id,
        shoulder: { x: rx * 0.54, y: 1.22, z: rz * 0.54 },
        target: { x: rx * 1.56, y: 0, z: rz * 1.56 },
        pole: { x: rx * 0.65, y: 1.0, z: rz * 0.65 },
        radialDir: { x: rx, y: 0, z: rz },
        locked: true,
      };
    });
  }

  it('physically separates two raised digits even when Point aims directly through Wave', () => {
    const limbs = makeBaseLimbs();
    // Raise Digit 0 (Wave) high front-right
    limbs[0].locked = false;
    limbs[0].target = { x: 0.9, y: 2.35, z: 1.1 };
    // Aim Digit 1 (Point) straight into Digit 0's elbow/forearm space
    limbs[1].locked = false;
    limbs[1].target = { x: 0.85, y: 1.75, z: 1.05 };

    const resolved = resolveLimbCollisions(limbs, bodyCenter, L1, L2, 10);
    const clearance = measureLimbPairClearance(
      { shoulder: limbs[0].shoulder, elbow: resolved[0].elbow, target: resolved[0].target },
      { shoulder: limbs[1].shoulder, elbow: resolved[1].elbow, target: resolved[1].target }
    );
    assert.ok(
      clearance >= -0.005,
      `Expected non-penetrating clearance between Wave and Point, got ${clearance.toFixed(4)}`
    );
  });

  it('keeps grounded legs locked while deflecting a lifted digit away from them', () => {
    const limbs = makeBaseLimbs();
    const groundedBefore = { ...limbs[0].target };
    // Aim lifted Digit 1 directly into grounded Digit 0's leg
    limbs[1].locked = false;
    limbs[1].target = { x: limbs[0].target.x * 0.85, y: 0.45, z: limbs[0].target.z * 0.85 };

    const resolved = resolveLimbCollisions(limbs, bodyCenter, L1, L2, 10);
    // Grounded leg 0 must not slide
    assert.deepEqual(resolved[0].target, groundedBefore);

    const clearance = measureLimbPairClearance(
      { shoulder: limbs[0].shoulder, elbow: resolved[0].elbow, target: resolved[0].target },
      { shoulder: limbs[1].shoulder, elbow: resolved[1].elbow, target: resolved[1].target }
    );
    assert.ok(
      clearance >= -0.005,
      `Expected lifted digit to clear grounded leg, got ${clearance.toFixed(4)}`
    );
  });

  it('prevents a lifted digit from clipping through Rocky’s central carapace', () => {
    const limbs = makeBaseLimbs();
    limbs[1].locked = false;
    // Aim directly into the center of the carapace
    limbs[1].target = { x: 0.05, y: 1.12, z: -0.1 };

    const resolved = resolveLimbCollisions(limbs, bodyCenter, L1, L2, 10);
    const cp = closestPointOnSegment(resolved[1].elbow, resolved[1].target, bodyCenter);
    assert.ok(
      cp.dist >= R_BODY + R_LOWER - 0.01,
      `Expected forearm to stay outside carapace (${(R_BODY + R_LOWER).toFixed(3)}), got ${cp.dist.toFixed(4)}`
    );
  });
});
