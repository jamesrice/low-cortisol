/**
 * 5-Digit Stability Controller for Rocky (Project Hail Mary).
 *
 * Enforces the physical invariant that at least MIN_GROUNDED (2) of the 5 limbs
 * are ALWAYS planted on the ground at every instant — never allowing more than
 * MAX_LIFTED (3) limbs off the ground simultaneously (whether gesturing or stepping).
 */

export const LIMB_COUNT = 5;
export const MIN_GROUNDED = 2;
export const MAX_LIFTED = LIMB_COUNT - MIN_GROUNDED; // 3

export const DIGIT_SPECS = [
  {
    id: 0,
    name: 'Wave',
    label: '1 · Wave',
    eridianPhrase: 'Amaze! Hello!',
    angle: (36 * Math.PI) / 180,
    chordHz: [261.63, 329.63, 392.0, 523.25], // C major bright greeting
    duration: 4.8,
  },
  {
    id: 1,
    name: 'Point',
    label: '2 · Point',
    eridianPhrase: 'Look there!',
    angle: (-36 * Math.PI) / 180,
    chordHz: [293.66, 369.99, 440.0, 587.33], // D major inquisitive
    duration: 6.0,
  },
  {
    id: 2,
    name: 'Celebrate',
    label: '3 · Celebrate',
    eridianPhrase: 'Fist my bump!',
    angle: (-108 * Math.PI) / 180,
    chordHz: [329.63, 415.3, 493.88, 659.25], // E major joyful
    duration: 4.6,
  },
  {
    id: 3,
    name: 'Knock',
    label: '4 · Knock',
    eridianPhrase: 'Question?',
    angle: Math.PI,
    chordHz: [220.0, 261.63, 329.63, 440.0], // A minor curious
    duration: 4.4,
  },
  {
    id: 4,
    name: 'Beckon',
    label: '5 · Beckon',
    eridianPhrase: 'Come closer!',
    angle: (108 * Math.PI) / 180,
    chordHz: [246.94, 293.66, 369.99, 493.88], // B minor warm
    duration: 5.0,
  },
];

/**
 * Create a new stability state machine tracking all 5 limbs.
 * Limb states:
 *  - 'grounded'  : firmly planted on y = 0
 *  - 'gesturing' : raised and performing its assigned interactive function
 *  - 'stepping'  : lifted in a short arc to resituate on the ground
 *  - 'planting'  : lowering back to y = 0 (still counts as lifted until lift === 0!)
 */
export function createStabilityController() {
  const limbs = DIGIT_SPECS.map((spec) => ({
    id: spec.id,
    state: 'grounded',
    /** 0 = planted on ground, 1 = fully raised */
    lift: 0,
    /** Time remaining in current gesture (seconds) */
    gestureTimer: 0,
    /** Elapsed time inside current gesture (seconds) */
    gestureElapsed: 0,
    /** Monotonic order token so we know which gesturing limb is oldest */
    activatedAt: 0,
    /** Step progress 0..1 when state === 'stepping' */
    stepProgress: 0,
  }));

  let activationCounter = 0;
  /** Limb waiting for a planting limb to touch down before it can lift */
  let queuedLimbId = null;

  function getLiftedCount() {
    let count = 0;
    for (const l of limbs) {
      if (l.state !== 'grounded' || l.lift > 0.001) {
        count += 1;
      }
    }
    return count;
  }

  function getGroundedCount() {
    return LIMB_COUNT - getLiftedCount();
  }

  function getActiveGestures() {
    return limbs.filter((l) => l.state === 'gesturing').map((l) => l.id);
  }

  function findOldestEvictableLimb(excludeId) {
    let best = null;
    for (const l of limbs) {
      if (l.id === excludeId) continue;
      if (l.state === 'gesturing') {
        if (!best || l.activatedAt < best.activatedAt) {
          best = l;
        }
      }
    }
    return best;
  }

  function beginGesture(limb) {
    activationCounter += 1;
    limb.state = 'gesturing';
    limb.gestureElapsed = 0;
    limb.gestureTimer = DIGIT_SPECS[limb.id].duration;
    limb.activatedAt = activationCounter;
  }

  /**
   * User clicks/activates a digit (0..4).
   * - If already gesturing, lowers it back to the ground.
   * - If grounded and < 2 limbs are lifted, lifts it immediately.
   * - If grounded and 2 limbs are already lifted, plants the oldest gesturing limb
   *   first and queues this digit to lift the instant 3 legs are firmly grounded.
   */
  function toggleDigit(id) {
    if (id < 0 || id >= LIMB_COUNT) return { action: 'invalid', id };
    const limb = limbs[id];

    if (limb.state === 'gesturing') {
      limb.state = 'planting';
      limb.gestureTimer = 0;
      if (queuedLimbId === id) queuedLimbId = null;
      return { action: 'lowered', id };
    }

    if (limb.state === 'stepping') {
      // Wait for step to finish, then lift into gesture
      queuedLimbId = id;
      return { action: 'queued', id };
    }

    if (limb.state === 'planting') {
      // Already in the air; if we still have room within MAX_LIFTED, re-raise immediately
      if (getLiftedCount() <= MAX_LIFTED) {
        beginGesture(limb);
        return { action: 'activated', id };
      }
    }

    // Limb is grounded: check strict stability rule (must always keep >= 3 grounded)
    if (getLiftedCount() < MAX_LIFTED) {
      beginGesture(limb);
      return { action: 'activated', id };
    }

    // Already at MAX_LIFTED (2 off ground): plant oldest gesturing limb first, queue new digit
    const evict = findOldestEvictableLimb(id);
    if (evict) {
      evict.state = 'planting';
      evict.gestureTimer = 0;
    }
    queuedLimbId = id;
    return { action: 'queued', id, evictedId: evict ? evict.id : null };
  }

  /**
   * Request a single grounded limb to take a resituating step.
   * Strictly refused if lifting it would drop grounded legs below MIN_GROUNDED (3).
   */
  function requestStep(id) {
    if (id < 0 || id >= LIMB_COUNT) return false;
    const limb = limbs[id];
    if (limb.state !== 'grounded' || limb.lift > 0.001) return false;
    if (getLiftedCount() >= MAX_LIFTED) return false;
    if (queuedLimbId !== null) return false;
    limb.state = 'stepping';
    limb.stepProgress = 0;
    return true;
  }

  /** Lower all active gestures cleanly back to ground. */
  function lowerAll() {
    queuedLimbId = null;
    for (const l of limbs) {
      if (l.state === 'gesturing') {
        l.state = 'planting';
        l.gestureTimer = 0;
      }
    }
  }

  /**
   * Advance all limb lift/step/gesture timers by dt seconds.
   * Returns events: { landed: number[], activated: number[], stepped: number[] }
   */
  function update(dt) {
    const safeDt = Math.min(0.05, Math.max(0.001, dt));
    const landed = [];
    const activated = [];

    for (const l of limbs) {
      if (l.state === 'gesturing') {
        l.lift = Math.min(1, l.lift + safeDt * 4.2);
        l.gestureElapsed += safeDt;
        l.gestureTimer -= safeDt;
        if (l.gestureTimer <= 0) {
          l.state = 'planting';
          l.gestureTimer = 0;
        }
      } else if (l.state === 'planting') {
        l.lift = Math.max(0, l.lift - safeDt * 4.8);
        if (l.lift <= 0.001) {
          l.lift = 0;
          l.state = 'grounded';
          landed.push(l.id);
        }
      } else if (l.state === 'stepping') {
        l.stepProgress = Math.min(1, l.stepProgress + safeDt / 0.36);
        l.lift = Math.sin(l.stepProgress * Math.PI);
        if (l.stepProgress >= 1) {
          l.stepProgress = 0;
          l.lift = 0;
          l.state = 'grounded';
          landed.push(l.id);
        }
      } else {
        l.lift = 0;
      }
    }

    // Drain queued digit ONLY once at least 3 limbs are firmly grounded (liftedCount < MAX_LIFTED)
    if (queuedLimbId !== null && getLiftedCount() < MAX_LIFTED) {
      const target = limbs[queuedLimbId];
      if (target && target.state === 'grounded') {
        queuedLimbId = null;
        beginGesture(target);
        activated.push(target.id);
      }
    }

    return { landed, activated };
  }

  return {
    limbs,
    getLiftedCount,
    getGroundedCount,
    getActiveGestures,
    getQueuedLimbId: () => queuedLimbId,
    toggleDigit,
    requestStep,
    lowerAll,
    update,
  };
}
