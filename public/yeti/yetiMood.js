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
    /** Active startled recoil (wide-eyed pullback from heavy CO2 breath or loud sound) */
    recoilTimer: 0,
    /** Active big growl & howl reaction timer (seconds remaining) */
    howlTimer: 0,
    /** Active fur shake-off wave timer (seconds remaining) */
    shakeTimer: 0,
    /** Active 15s direct-at-user attention stare timer */
    stareTimer: 0,
    /** Whether the 15s "ummmm" cue has fired during the current idle stretch */
    fired15sCue: false,
    /** Next idle threshold (seconds) to trigger a big growl & howl (30s, then 60s, ...) */
    nextHowlAt: 30.0,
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
    state.fired15sCue = false;
    state.nextHowlAt = 30.0;
    state.stareTimer = 0;
    state.howlTimer = Math.min(state.howlTimer, 0.25); // petting quickly soothes a howl!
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
    state.fired15sCue = false;
    state.nextHowlAt = 30.0;
    state.stareTimer = 0;
    state.attentionNeed = clamp01(state.attentionNeed - 0.35);
    state.boopTimer = 1.65;
    state.shakeTimer = 1.15;
    // Playful interaction still builds affection gently
    state.affection = clamp01(state.affection + 0.08);
    state.calm = clamp01(state.calm + 0.04);
    return { event: 'boop' };
  }

  /** Trigger a startled wide-eyed recoil (CO2 blast, loud sound, sudden surprise). */
  function triggerRecoil() {
    state.idleSeconds = 0;
    state.fired15sCue = false;
    state.stareTimer = 0;
    state.recoilTimer = 1.85;
    state.shakeTimer = Math.max(state.shakeTimer, 0.45);
    return { event: 'recoil' };
  }

  /** Trigger a big growl & mountain howl manually or after 30s untouched. */
  function triggerGrowlHowl() {
    state.howlTimer = 3.2;
    state.shakeTimer = 1.6;
    state.stareTimer = 0;
    return { event: 'howl' };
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
    if (state.recoilTimer > 0) {
      state.recoilTimer = Math.max(0, state.recoilTimer - safeDt);
    }
    if (state.howlTimer > 0) {
      state.howlTimer = Math.max(0, state.howlTimer - safeDt);
    }
    if (state.shakeTimer > 0) {
      state.shakeTimer = Math.max(0, state.shakeTimer - safeDt);
    }
    if (state.stareTimer > 0) {
      state.stareTimer = Math.max(0, state.stareTimer - safeDt);
    }

    // Idle escalation:
    //  - > 5s  : attentionNeed rises gently
    //  - 15s   : looks straight at the user with a little "ummmm" purr
    //  - 30s   : big growl & mountain howl! (repeats every 30s if still untouched)
    if (state.idleSeconds > 5.0) {
      state.attentionNeed = clamp01(state.attentionNeed + safeDt * 0.055);
      if (state.calm > 0.42) {
        state.calm = Math.max(0.42, state.calm - safeDt * 0.014);
      }

      if (!state.fired15sCue && state.idleSeconds >= 15.0 && state.boopTimer <= 0 && state.howlTimer <= 0) {
        state.fired15sCue = true;
        state.stareTimer = 6.0;
        events.push('seek-ummm');
      }

      if (state.idleSeconds >= state.nextHowlAt && state.boopTimer <= 0 && state.howlTimer <= 0) {
        state.nextHowlAt += 30.0;
        state.howlTimer = 3.2;
        state.shakeTimer = 1.6;
        state.stareTimer = 0;
        events.push('growl-howl');
      }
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
    if (state.howlTimer > 0) {
      state.phase = 'howling';
    } else if (state.recoilTimer > 0) {
      state.phase = 'recoiling';
    } else if (state.boopTimer > 0) {
      state.phase = 'booped';
    } else if (state.calm >= 0.7 && state.affection >= 0.52) {
      state.phase = 'nurturing';
    } else if ((state.attentionNeed >= 0.48 || state.stareTimer > 0) && state.pettingIntensity < 0.1) {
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
    // Sharp immediate startled recoil snap that gently eases back
    const recoilProgress = state.recoilTimer > 0 ? 1 - state.recoilTimer / 1.85 : 0;
    const recoilFactor =
      state.recoilTimer > 0
        ? Math.sin(Math.pow(Math.min(1, Math.max(0, recoilProgress)), 0.55) * Math.PI)
        : 0;
    const howlProgress = state.howlTimer > 0 ? 1 - state.howlTimer / 3.2 : 0;
    // Growl builds (0..0.25), full mountain howl peaks (0.25..0.75), settles (0.75..1.0)
    const howlFactor =
      state.howlTimer > 0 ? Math.sin(Math.min(1, Math.max(0, howlProgress)) * Math.PI) : 0;
    const stareAtUser = state.stareTimer > 0 || (state.idleSeconds >= 15.0 && state.howlTimer <= 0);
    const seekingFactor = state.phase === 'seeking' ? Math.min(1, Math.max(state.attentionNeed, stareAtUser ? 0.85 : 0)) : 0;
    const nurtureFactor = Math.max(0, (state.calm - 0.55) / 0.45);

    return {
      // Positive = warm loving/hopeful raised inner brow; negative = guarded knitted furrow / fierce howl
      browInnerLift:
        -0.55 * (1 - state.calm) +
        0.58 * seekingFactor +
        0.35 * nurtureFactor +
        0.65 * boopFactor +
        0.92 * recoilFactor -
        0.95 * howlFactor,
      // Upper eyelid openness: 1 = wide eager/shocked, 0.35 = blissful half-lidded, squints fiercely during howl
      eyeOpenness: clamp01(
        Math.max(
          0.92 +
            0.16 * seekingFactor +
            0.18 * boopFactor -
            0.42 * nurtureFactor * (0.45 + 0.55 * state.pettingIntensity) -
            0.45 * state.scritchBliss -
            0.35 * howlFactor,
          recoilFactor > 0.08 ? 0.96 + recoilFactor * 0.24 : 0
        )
      ),
      // Pupil size: dilates warmly with affection, contracts sharply in wide-eyed startled recoil
      pupilDilation: clamp01(
        0.38 +
          0.46 * state.affection +
          0.22 * seekingFactor -
          0.18 * boopFactor -
          0.34 * recoilFactor -
          0.32 * howlFactor
      ),
      // Soft contented smile curl at mouth corners
      mouthSmile: clamp01(
        0.08 + 0.68 * nurtureFactor + 0.35 * state.scritchBliss - 0.25 * boopFactor - 0.42 * recoilFactor - 0.5 * howlFactor
      ),
      // Wide open jaw during big growl & howl, or surprised little "O" gasp during recoil
      mouthOpen: clamp01(Math.max(howlFactor * 1.15, recoilFactor * 0.44)),
      // Head tilt angle (curious puppy tilt when looking straight at user for attention!)
      headTiltTarget:
        seekingFactor * 0.20 +
        (state.stareTimer > 0 ? 0.08 : 0) -
        state.scritchBliss * 0.08 -
        howlFactor * 0.05,
      // Forward lean toward viewer when seeking attention; physically pulls BACK during startled recoil!
      leanForward:
        0.16 * seekingFactor +
        0.12 * state.pettingIntensity +
        0.06 * nurtureFactor -
        0.42 * recoilFactor -
        0.08 * howlFactor,
      // Force direct eye contact straight at the user after 15s of no touching!
      stareAtUser,
      howlFactor,
      recoilFactor,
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
    triggerRecoil,
    triggerGrowlHowl,
    triggerShakeOff,
    update,
    getExpressionTargets,
  };
}
