import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeTreeAvoidance,
  createEagleFlightController,
  generateCorridorTrees,
} from '../public/eagle/eagleFlight.js';

describe('Winter Eagle directional-intent flight engine', () => {
  it('acknowledges user intent with gaze first, then banks gradually rather than snapping', () => {
    const flight = createEagleFlightController({ profile: 'balanced' });
    flight.setDirectionalIntent(1.0, 0.25, true, 'pointer');

    // After 0.25s (15 frames): gaze has clearly turned toward intent, while lateral position barely moved
    for (let i = 0; i < 15; i++) {
      flight.update(1 / 60);
    }
    const earlyGaze = flight.state.gazeX;
    const earlyRoll = flight.state.roll;
    const earlyX = flight.state.x;

    assert.ok(earlyGaze > 0.35, `Expected gaze to lead toward intent quickly, got ${earlyGaze}`);
    assert.ok(earlyRoll < 0.2, `Expected roll to build gradually (not snap), got ${earlyRoll}`);
    assert.ok(Math.abs(earlyX) < 0.35, `Expected position not to snap immediately, got ${earlyX}`);

    // After another 2.5s of sustained gentle right intent: eagle banks gracefully right and carves +X
    for (let i = 0; i < 150; i++) {
      flight.update(1 / 60);
    }
    assert.ok(flight.state.roll > 0.28, `Expected sustained bank into right turn, got ${flight.state.roll}`);
    assert.ok(flight.state.x > 2.2, `Expected eagle to carve rightward with momentum, got ${flight.state.x}`);
    assert.ok(flight.state.z < -25, `Expected continuous forward glide down -Z, got ${flight.state.z}`);
  });

  it('triggers slow wingbeats and climbs smoothly on thermal lift', () => {
    const flight = createEagleFlightController({ profile: 'balanced' });
    const startY = flight.state.y;
    flight.triggerThermalLift(1.0);

    const events: string[] = [];
    for (let i = 0; i < 180; i++) {
      events.push(...flight.update(1 / 60));
    }

    assert.ok(events.includes('wingbeat'), `Expected wingbeat audio event during thermal climb, got ${JSON.stringify(events)}`);
    assert.ok(events.includes('thermal-call'), `Expected distant thermal-call event, got ${JSON.stringify(events)}`);
    assert.ok(flight.state.y > startY + 1.5, `Expected altitude gain from thermal, start=${startY}, end=${flight.state.y}`);
  });

  it('autonomously steers gently away from an upcoming birch trunk', () => {
    const corridor = {
      corridorLength: 200,
      trees: [
        {
          id: 0,
          x: 0.4,
          z: -8.0,
          scale: 1.1,
          variant: 0,
          rotY: 0,
          leanX: 0,
          leanZ: 0,
          trunkRadius: 0.55,
          isBirch: true,
          layer: 0,
          swayPhase: 0,
        },
      ],
    };

    const push = computeTreeAvoidance(0.0, 0.0, 12.2, corridor);
    assert.ok(push < -0.25, `Expected smooth leftward avoidance away from trunk at x=0.4, got ${push}`);
  });

  it('recycles corridor trees seamlessly ahead as the eagle flies forward', () => {
    const corridor = generateCorridorTrees(60, 180, 1234);
    const flight = createEagleFlightController({ corridor });

    // Fly ~240 units forward
    for (let i = 0; i < 1200; i++) {
      flight.update(1 / 60);
    }

    const aheadTrees = corridor.trees.filter((t) => t.z < flight.state.z && t.z > flight.state.z - 180);
    assert.ok(aheadTrees.length >= 45, `Expected recycled trees ahead of eagle, got ${aheadTrees.length}`);
  });
});
