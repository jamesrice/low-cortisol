import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyHandBrush,
  DEFAULT_GEMINI_MODEL,
  DropletSystem,
  evaluateBreathFusion,
  FALLBACK_GEMINI_MODEL,
  parseNeonGlassResponse,
  resolveGeminiModel,
  smoothDoodleToNeon,
} from '../public/mirror/mirrorLogic.js';

function makeHandLandmarks({ indexOpen = false, middleOpen = false, ringOpen = false, pinkyOpen = false, spread = 0.03 } = {}) {
  const pts = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.65, z: 0 }));
  // Wrist
  pts[0] = { x: 0.5, y: 0.72, z: 0 };
  // MCP knuckles
  pts[5] = { x: 0.44, y: 0.58, z: 0 };
  pts[9] = { x: 0.50, y: 0.56, z: 0 };
  pts[13] = { x: 0.56, y: 0.58, z: 0 };
  pts[17] = { x: 0.61, y: 0.61, z: 0 };

  // PIP joints
  pts[6] = { x: 0.44, y: 0.50, z: 0 };
  pts[10] = { x: 0.50, y: 0.48, z: 0 };
  pts[14] = { x: 0.56, y: 0.50, z: 0 };
  pts[18] = { x: 0.61, y: 0.54, z: 0 };

  // Tips (extended upward vs curled back toward wrist)
  pts[8] = indexOpen ? { x: 0.44 - spread, y: 0.34, z: 0 } : { x: 0.45, y: 0.60, z: 0 };
  pts[12] = middleOpen ? { x: 0.50 + spread, y: 0.32, z: 0 } : { x: 0.50, y: 0.60, z: 0 };
  pts[16] = ringOpen ? { x: 0.56, y: 0.35, z: 0 } : { x: 0.56, y: 0.61, z: 0 };
  pts[20] = pinkyOpen ? { x: 0.62, y: 0.40, z: 0 } : { x: 0.60, y: 0.63, z: 0 };
  return pts;
}

test('evergreen Gemini model aliases default to gemini-flash-lite-latest and block legacy pinned strings', () => {
  assert.equal(DEFAULT_GEMINI_MODEL, 'gemini-flash-lite-latest');
  assert.equal(FALLBACK_GEMINI_MODEL, 'gemini-flash-latest');
  assert.equal(resolveGeminiModel(null), 'gemini-flash-lite-latest');
  assert.equal(resolveGeminiModel('gemini-flash-latest'), 'gemini-flash-latest');
  assert.equal(resolveGeminiModel('gemini-1.5-flash-001'), 'gemini-flash-lite-latest');
});

test('3-sensor breath fusion detects warm huffing/blowing and rejects voiced speech', () => {
  const faceBlowing = {
    present: true,
    mouthX: 0.42,
    mouthY: 0.58,
    mouthFunnel: 0.62,
    mouthPucker: 0.3,
    jawOpen: 0.25,
    proximity: 0.8,
    yaw: 0.2,
    pitch: -0.1,
  };

  // Turbulent broadband breath
  const breathRes = evaluateBreathFusion({
    audio: {
      rms: 0.14,
      lowRms: 0.04,
      midRms: 0.08,
      highRms: 0.07,
      zcr: 0.19,
      crest: 2.6,
      noiseFloor: 0.012,
    },
    face: faceBlowing,
    sensitivity: 0.65,
    requireFaceGate: true,
  });

  assert.equal(breathRes.blowing, true);
  assert.ok(breathRes.intensity > 0.35);
  assert.ok(breathRes.originX > 0.42 && breathRes.originX < 0.5);

  // Voiced normal Google Meet speech (low-heavy, low ZCR, spiky crest, closed/non-funnel mouth)
  const speechRes = evaluateBreathFusion({
    audio: {
      rms: 0.11,
      lowRms: 0.10,
      midRms: 0.02,
      highRms: 0.008,
      zcr: 0.04,
      crest: 5.2,
      noiseFloor: 0.012,
    },
    face: {
      present: true,
      mouthX: 0.5,
      mouthY: 0.55,
      mouthFunnel: 0.04,
      mouthPucker: 0.02,
      jawOpen: 0.10,
      proximity: 0.5,
      yaw: 0,
      pitch: 0,
    },
    sensitivity: 0.65,
    requireFaceGate: true,
  });

  assert.equal(speechRes.blowing, false);
  assert.equal(speechRes.speechRejected, true);
});

test('classifyHandBrush separates index doodle, open palm squeegee, peace sign, and closed fist', () => {
  const doodle = classifyHandBrush(makeHandLandmarks({ indexOpen: true }));
  assert.equal(doodle?.mode, 'doodle');
  assert.equal(doodle?.brushes.length, 1);
  assert.equal(doodle?.brushes[0].isDoodle, true);

  const palm = classifyHandBrush(
    makeHandLandmarks({ indexOpen: true, middleOpen: true, ringOpen: true, pinkyOpen: true })
  );
  assert.equal(palm?.mode, 'palm');
  assert.ok((palm?.brushes.length ?? 0) >= 3);
  assert.equal(palm?.brushes[0].isDoodle, false);

  const peace = classifyHandBrush(makeHandLandmarks({ indexOpen: true, middleOpen: true, spread: 0.06 }));
  assert.equal(peace?.mode, 'peace');

  const fist = classifyHandBrush(makeHandLandmarks({}));
  assert.equal(fist?.mode, 'fist');
  assert.equal(fist?.brushes.length, 0);
});

test('DropletSystem coalesces nearby beads, hangs briefly, then trickles downward leaving clear trails', () => {
  const sys = new DropletSystem(20);
  sys.spawn(0.5, 0.2, 0.008, 0.05);
  // Spawn right next to it -> should coalesce instead of duplicating
  sys.spawn(0.504, 0.203, 0.008, 0.05);
  assert.equal(sys.droplets.length, 1);
  assert.ok(sys.droplets[0].radius > 0.008);

  let trailCount = 0;
  for (let i = 0; i < 40; i++) {
    const trails = sys.step(1 / 30, 0.7);
    trailCount += trails.length;
  }
  assert.ok(trailCount > 10, 'Expected sliding droplet to emit clear trails');
  assert.ok(sys.droplets[0].y > 0.22, 'Expected droplet to slide downward under gravity');
});

test('parseNeonGlassResponse safely parses fenced Gemini JSON and clamps coordinates', () => {
  const raw = '```json\n{"title":"Rocket Arrow","caption":"Up and to the right","palette":"magenta","paths":[{"points":[[-0.2,0.8],[0.5,0.2],[1.4,0.2]],"closed":false,"color":"cyan","width":1.4}],"labels":[{"text":"Q4 +42%","x":0.5,"y":0.18,"size":1.3}]}\n```';
  const parsed = parseNeonGlassResponse(raw);
  assert.ok(parsed);
  assert.equal(parsed.title, 'Rocket Arrow');
  assert.equal(parsed.palette, 'magenta');
  assert.equal(parsed.paths.length, 1);
  assert.equal(parsed.paths[0].points[0][0], 0.02);
  assert.equal(parsed.paths[0].points[2][0], 0.98);
  assert.equal(parsed.labels[0].text, 'Q4 +42%');

  assert.equal(parseNeonGlassResponse('not json at all'), null);

  const smoothed = smoothDoodleToNeon([
    [
      [0.2, 0.5],
      [0.4, 0.3],
      [0.6, 0.5],
    ],
  ]);
  assert.ok(smoothed && smoothed.paths[0].points.length > 3);
});
