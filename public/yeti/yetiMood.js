/**
 * Emotional, Calm, Nurturing & Attention-Seeking State Machine for Yeti / Bigfoot.
 *
 * Pure JS (no DOM/Three dependency) so every transition can be unit-tested.
 *
 * Mood phases:
 *  - 'wary'      : initial cautious curiosity (knitted brow, watchful eyes)
 *  - 'curious'   : warming up, tracking hand, hopeful gaze
 *  - 'seeking'   : ignored for a while — leans in, tilts head, begs gently for pets
 *  - 'nurturing' : calmed & deeply trusting — soft half-lidded eyes, warm purr, leans into hand
 *  - 'booped'    : brief playful surprised/sneeze reaction after a nose boop
 */

export function createYetiMoodController() {
  const state = {
    /** 0 = guarded/tense, 1 = deeply calm & serene */
    calm: 0.28,
    /** 0 = neutral, 1 = deeply bonded / nurturing */
    affection: 0.18,
    /** 0 = satisfied, 1 = eagerly wanting attention */
    attentionNeed: 0.15,
    /** Instantaneous petting warmth 0..1 */
    pettingIntensity: 0,
    /** Extra bliss boost when receiving chin/beard scritches 0..1 */
    scritchBliss: 0,
    /** Seconds since last user touch/pet */
    idleSeconds: 0,
    /** Active nose-boop reaction timer (seconds remaining) */
    boopTimer: 0,
    /** Active fur shake-off wave timer (seconds remaining) */
    shakeTimer: 0,
    /** Active attention-seeking cue timer */
    seekCueTimer: 0,
    /** Cooldown before next spontaneous attention cue */
    nextSeekCueIn: 8.5,
    /** Cooldown before next nurturing sigh/hum */
    nextNurturingCueIn: 6.0,
    /** Derived mood label */
    phase: 'wary',
  };

  function clamp01(v) {
    return Math.max(0, Math.min(1, v));
  }

  /**
   * Register a continuous petting stroke.
   * @param {number} speed Normalized pointer speed (0..3)
   * @param {'crown'|'cheek'|'chin'|'shoulder'|'brow'} zone Anatomical region being petted
   * @param {number} dt Frame delta in seconds
   */
  function registerPet(speed, zone, dt) {
    const safeDt = Math.min(0.05, Math.max(0.001, dt));
    // Gentle, unhurried strokes calm him fastest; frantic scrubbing is slightly less soothing
    const gentleness = speed < 1.8 ? 1.0 : Math.max(0.35, 1.0 - (speed - 1.8) * 0.25);
    const zoneBonus = zone === 'chin' ? 1.45 : zone === 'crown' || zone === 'cheek' ? 1.2 : 1.0;

    state.idleSeconds = 0;
    state.attentionNeed = clamp01(state.attentionNeed - safeDt * 0.55);
    state.pettingIntensity = clamp01(state.pettingIntensity + safeDt * 3.8);

    state.calm = clamp01(state.calm + safeDt * 0.16 * gentleness * zoneBonus);
    state.affection = clamp01(state.affection + safeDt * 0.12 * gentleness * zoneBonus);

    if (zone === 'chin') {
      state.scritchBliss = clamp01(state.scritchBliss + safeDt * 2.4);
    }
  }

  /** Trigger a playful nose boop reaction (surprised cross-eye + head shake + snow puff). */
  function triggerNoseBoop() {
    state.idleSeconds = 0;
    state.attentionNeed = clamp01(state.attentionNeed - 0.35);
    state.boopTimer = 1.65;
    state.shakeTimer = 1.15;
    // Playful interaction still builds affection gently
    state.affection = clamp01(state.affection + 0.08);
    state.calm = clamp01(state.calm + 0.04);
    return { event: 'boop' };
  }

  /** Trigger a manual or spontaneous fur shake-off wave. */
  function triggerShakeOff() {
    state.shakeTimer = 1.25;
    return { event: 'shake' };
  }

  /**
   * Advance mood timers by dt seconds.
   * Returns discrete events triggered this frame: Array<'seek-coo'|'seek-tilt'|'nurturing-sigh'>
   */
  function update(dt) {
    const safeDt = Math.min(0.05, Math.max(0.001, dt));
    const events = [];

    state.idleSeconds += safeDt;
    state.pettingIntensity = clamp01(state.pettingIntensity - safeDt * 1.4);
    state.scritchBliss = clamp01(state.scritchBliss - safeDt * 1.1);

    if (state.boopTimer > 0) {
      state.boopTimer = Math.max(0, state.boopTimer - safeDt);
    }
    if (state.shakeTimer > 0) {
      state.shakeTimer = Math.max(0, state.shakeTimer - safeDt);
    }
    if (state.seekCueTimer > 0) {
      state.seekCueTimer = Math.max(0, state.seekCueTimer - safeDt);
    }

    // When left alone for > 5 seconds, he starts wanting attention!
    if (state.idleSeconds > 5.0) {
      state.attentionNeed = clamp01(state.attentionNeed + safeDt * 0.055);
      // Calm gently ebbs down toward attentive baseline (0.45) if ignored for a long time
      if (state.calm > 0.45) {
        state.calm = Math.max(0.45, state.calm - safeDt * 0.012);
      }
      state.nextSeekCueIn -= safeDt;
      if (state.nextSeekCueIn <= 0 && state.boopTimer <= 0) {
        state.seekCueTimer = 2.8;
        state.nextSeekCueIn = 8.5 + Math.random() * 4.5;
        events.push(state.attentionNeed > 0.55 ? 'seek-coo' : 'seek-tilt');
      }
    } else {
      state.nextSeekCueIn = Math.max(state.nextSeekCueIn, 6.5);
    }

    // In nurturing mode while being petted or warmly calm, emit occasional contented sighs
    if (state.calm > 0.72 && state.affection > 0.55) {
      state.nextNurturingCueIn -= safeDt;
      if (state.nextNurturingCueIn <= 0) {
        state.nextNurturingCueIn = 7.0 + Math.random() * 5.0;
        events.push('nurturing-sigh');
      }
    }

    // Derive primary mood phase
    if (state.boopTimer > 0) {
      state.phase = 'booped';
    } else if (state.calm >= 0.7 && state.affection >= 0.52) {
      state.phase = 'nurturing';
    } else if (state.attentionNeed >= 0.48 && state.pettingIntensity < 0.1) {
      state.phase = 'seeking';
    } else if (state.calm >= 0.42 || state.pettingIntensity > 0.15) {
      state.phase = 'curious';
    } else {
      state.phase = 'wary';
    }

    return events;
  }

  /**
   * Compute cinema facial animation targets from current mood state.
   */
  function getExpressionTargets() {
    const boopFactor = state.boopTimer > 0 ? Math.sin((state.boopTimer / 1.65) * Math.PI) : 0;
    const seekingFactor = state.phase === 'seeking' ? Math.min(1, state.attentionNeed) : 0;
    const nurtureFactor = Math.max(0, (state.calm - 0.55) / 0.45);

    return {
      // Positive = warm loving/hopeful raised inner brow; negative = guarded knitted furrow
      browInnerLift:
        -0.55 * (1 - state.calm) +
        0.52 * seekingFactor +
        0.35 * nurtureFactor +
        0.65 * boopFactor,
      // Upper eyelid openness: 1 = wide eager, 0.35 = blissful half-lidded nurturing gaze
      eyeOpenness: clamp01(
        0.92 +
          0.14 * seekingFactor +
          0.18 * boopFactor -
          0.42 * nurtureFactor * (0.45 + 0.55 * state.pettingIntensity) -
          0.45 * state.scritchBliss
      ),
      // Pupil size: dilates warmly with affection & curiosity
      pupilDilation: clamp01(0.38 + 0.46 * state.affection + 0.18 * seekingFactor - 0.18 * boopFactor),
      // Soft contented smile curl at mouth corners
      mouthSmile: clamp01(0.08 + 0.68 * nurtureFactor + 0.35 * state.scritchBliss - 0.25 * boopFactor),
      // Head tilt angle (curious puppy tilt when seeking attention!)
      headTiltTarget:
        seekingFactor * 0.22 +
        (state.seekCueTimer > 0 ? 0.12 : 0) -
        state.scritchBliss * 0.08,
      // Forward lean toward viewer when seeking attention or leaning into nurturing pets
      leanForward: 0.14 * seekingFactor + 0.12 * state.pettingIntensity + 0.06 * nurtureFactor,
      // Cross-eyed focus factor during nose boop
      crossEye: boopFactor,
      boopFactor,
      nurtureFactor,
      seekingFactor,
    };
  }

  return {
    state,
    registerPet,
    triggerNoseBoop,
    triggerShakeOff,
    update,
    getExpressionTargets,
  };
}
