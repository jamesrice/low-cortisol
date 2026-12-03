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

  it('seeks attention when left idle and emits attention cues', () => {
    const mood = createYetiMoodController();
    const seenEvents: string[] = [];

    for (let i = 0; i < 900; i++) {
      const evs = mood.update(1 / 60);
      seenEvents.push(...evs);
    }

    assert.equal(mood.state.phase, 'seeking');
    assert.ok(mood.state.attentionNeed >= 0.48, 'Attention need should rise when idle');
    assert.ok(
      seenEvents.some((e) => e === 'seek-coo' || e === 'seek-tilt'),
      `Expected attention-seeking cue event, got ${JSON.stringify(seenEvents)}`
    );
    const expr = mood.getExpressionTargets();
    assert.ok(expr.headTiltTarget > 0.1, 'Attention-seeking Yeti should tilt head curiously');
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
});
