import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createYetiMoodController } from '../public/yeti/yetiMood.js';

describe('Yeti emotional, calming & attention-seeking state machine', () => {
  it('starts wary and transitions to calm & nurturing with gentle petting', () => {
    const mood = createYetiMoodController();
    assert.equal(mood.state.phase, 'wary');

    // Pet gently on chin/crown for ~5 seconds
    for (let i = 0; i < 300; i++) {
      mood.registerPet(0.6, i % 2 === 0 ? 'chin' : 'crown', 1 / 60);
      mood.update(1 / 60);
    }

    assert.equal(mood.state.phase, 'nurturing');
    assert.ok(mood.state.calm >= 0.7, `Expected calm >= 0.7, got ${mood.state.calm}`);
    assert.ok(mood.state.affection >= 0.52, `Expected affection >= 0.52, got ${mood.state.affection}`);

    const expr = mood.getExpressionTargets();
    assert.ok(expr.mouthSmile > 0.5, 'Nurturing Yeti should have a warm smile');
    assert.ok(expr.pupilDilation > 0.6, 'Nurturing Yeti should have warmly dilated pupils');
  });

  it('looks straight at user with an "ummmm" purr at 15s and unleashes a big growl & howl at 30s', () => {
    const mood = createYetiMoodController();
    const seenAt16: string[] = [];

    // Advance 16 seconds untouched (960 frames @ 60fps)
    for (let i = 0; i < 960; i++) {
      seenAt16.push(...mood.update(1 / 60));
    }

    assert.ok(seenAt16.includes('seek-ummm'), `Expected seek-ummm event by 15s, got ${JSON.stringify(seenAt16)}`);
    assert.equal(mood.state.phase, 'seeking');
    const expr16 = mood.getExpressionTargets();
    assert.equal(expr16.stareAtUser, true, 'Yeti should look straight at the user after 15s untouched');
    assert.ok(expr16.headTiltTarget > 0.1, 'Attention-seeking Yeti should tilt head curiously');

    // Advance another 15 seconds untouched (total ~31s) -> big growl & howl!
    const seenAt31: string[] = [];
    for (let i = 0; i < 900; i++) {
      seenAt31.push(...mood.update(1 / 60));
    }
    assert.ok(seenAt31.includes('growl-howl'), `Expected growl-howl event at 30s, got ${JSON.stringify(seenAt31)}`);
    assert.equal(mood.state.phase, 'howling');
    const expr31 = mood.getExpressionTargets();
    assert.ok(expr31.mouthOpen > 0.3, `Expected wide open mouth during howl, got ${expr31.mouthOpen}`);
  });

  it('triggers playful booped reaction with cross-eye focus and shake on nose boop', () => {
    const mood = createYetiMoodController();
    mood.triggerNoseBoop();
    for (let i = 0; i < 15; i++) mood.update(1 / 60);
    assert.equal(mood.state.phase, 'booped');
    const expr = mood.getExpressionTargets();
    assert.ok(expr.crossEye > 0.35, `Nose boop should trigger cute cross-eyed focus, got ${expr.crossEye}`);
    assert.ok(mood.state.shakeTimer > 0, 'Nose boop should trigger fur shake-off');
  });

  it('triggers wide-eyed startled recoil pulling back on CO2 or sound blast', () => {
    const mood = createYetiMoodController();
    mood.triggerRecoil();
    for (let i = 0; i < 12; i++) mood.update(1 / 60);
    assert.equal(mood.state.phase, 'recoiling');
    const expr = mood.getExpressionTargets();
    assert.ok(expr.eyeOpenness >= 0.95, `Recoil should snap eyes wide open, got ${expr.eyeOpenness}`);
    assert.ok(expr.leanForward < -0.1, `Recoil should pull head backward, got ${expr.leanForward}`);
    assert.ok(expr.mouthOpen > 0.15, `Recoil should open mouth in startled gasp, got ${expr.mouthOpen}`);
  });
});
