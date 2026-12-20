import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { rewriteScenesHtmlToBundle } from './build-scenes-bundle.mjs';

test('rewriteScenesHtmlToBundle swaps ./src/main.js to ./bundle.js idempotently', () => {
  const raw =
    '<!doctype html><html><head></head><body><script type="module" src="./src/main.js"></script></body></html>';
  const rewritten = rewriteScenesHtmlToBundle(raw);
  assert.ok(rewritten.includes('<script type="module" src="./bundle.js"></script>'));
  assert.ok(!rewritten.includes('./src/main.js'));
  assert.equal(rewriteScenesHtmlToBundle(rewritten), rewritten);

  const versioned =
    '<!doctype html><html><body><script type="module" src="./src/main.js?v=13"></script></body></html>';
  assert.ok(
    rewriteScenesHtmlToBundle(versioned).includes('<script type="module" src="./bundle.js"></script>')
  );
});

test('public/scenes contains embedded bridge and bundle-safe AudioWorklet/BreathWorklet URLs', () => {
  const root = process.cwd();
  const scenesHtml = fs.readFileSync(path.join(root, 'public/scenes/index.html'), 'utf8');
  assert.ok(scenesHtml.includes('id="lc-embed-nav-override"'));
  assert.ok(scenesHtml.includes('id="lc-embed-nav-bridge"'));
  assert.ok(scenesHtml.includes('src="./src/main.js"'));

  const audioEngine = fs.readFileSync(path.join(root, 'public/scenes/src/engine/AudioEngine.js'), 'utf8');
  assert.ok(
    audioEngine.includes("new URL( './src/engine/audio-worklet.js', window.location.href )"),
    'AudioEngine must resolve audio-worklet.js from document URL so bundled mode finds it'
  );
  assert.ok(fs.existsSync(path.join(root, 'public/scenes/src/engine/audio-worklet.js')));

  const breathInput = fs.readFileSync(path.join(root, 'public/scenes/src/engine/BreathInput.js'), 'utf8');
  assert.ok(
    breathInput.includes("new URL( './src/engine/breath-worklet.js', window.location.href )"),
    'BreathInput must resolve breath-worklet.js from document URL so bundled mode finds it'
  );
  assert.ok(fs.existsSync(path.join(root, 'public/scenes/src/engine/breath-worklet.js')));
});

test('public/scenes/src/main.js supports extensible per-scene customHandTracking and clean sensor teardown', () => {
  const root = process.cwd();
  const mainJs = fs.readFileSync(path.join(root, 'public/scenes/src/main.js'), 'utf8');
  assert.ok(mainJs.includes('demo.customHandTracking'));
  assert.ok(mainJs.includes('currentDemo.toggleHands'));
  assert.ok(mainJs.includes('currentDemo.stopHands'));
  assert.ok(mainJs.includes('demo.getExtraDockControls'));
  assert.ok(mainJs.includes("ev.data.type === 'lc:stop-sensors'"));
  assert.ok(mainJs.includes("window.addEventListener( 'pagehide'"));
});

test('Arc String uses dedicated src/vision/handTracker.ts with original spec parameters', () => {
  const root = process.cwd();
  const trackerTs = fs.readFileSync(path.join(root, 'src/vision/handTracker.ts'), 'utf8');
  assert.ok(trackerTs.includes("const MP_VERSION = '1.2.3';"));
  assert.ok(trackerTs.includes('minHandDetectionConfidence: 0.4'));
  assert.ok(trackerTs.includes('const enterThresh = 0.34;'));
  assert.ok(trackerTs.includes('const exitThresh = 0.47;'));
  assert.ok(trackerTs.includes('dTip > dPip * 1.07'));
  assert.ok(trackerTs.includes('width: { ideal: 1280 }'));
  assert.ok(trackerTs.includes('height: { ideal: 720 }'));
});

test('every standalone 3D scene wires lazy webcam hand tracking, #btn-hands, lc:stop-sensors, and iframe camera permission', () => {
  const root = process.cwd();
  const standaloneScenes = ['rocky', 'yeti', 'stephenson', 'telomere', 'eagle'];

  for (const id of standaloneScenes) {
    const html = fs.readFileSync(path.join(root, 'public', id, 'index.html'), 'utf8');
    const mainJs = fs.readFileSync(path.join(root, 'public', id, 'main.js'), 'utf8');
    assert.ok(html.includes('id="btn-hands"'), `public/${id}/index.html must include circular #btn-hands toggle`);
    assert.ok(html.includes('id="hand-overlay"'), `public/${id}/index.html must include #hand-overlay canvas`);
    assert.ok(mainJs.includes('lc:stop-sensors'), `public/${id}/main.js must handle lc:stop-sensors teardown`);
    assert.ok(mainJs.includes('hands.stop()'), `public/${id}/main.js must stop webcam tracks cleanly`);
  }

  const mirrorHtml = fs.readFileSync(path.join(root, 'public', 'mirror', 'index.html'), 'utf8');
  const mirrorMain = fs.readFileSync(path.join(root, 'public', 'mirror', 'main.js'), 'utf8');
  assert.ok(mirrorHtml.includes('id="btn-camera"'), 'public/mirror/index.html must include #btn-camera toggle');
  assert.ok(mirrorHtml.includes('id="btn-mic"'), 'public/mirror/index.html must include #btn-mic toggle');
  assert.ok(mirrorMain.includes('lc:stop-sensors'), 'public/mirror/main.js must handle lc:stop-sensors teardown');
  assert.ok(mirrorMain.includes('sensors.stopAll()'), 'public/mirror/main.js must stop camera & mic tracks cleanly');

  const bonfireHtml = fs.readFileSync(path.join(root, 'public', 'bonfire', 'index.html'), 'utf8');
  const bonfireMain = fs.readFileSync(path.join(root, 'public', 'bonfire', 'main.js'), 'utf8');
  assert.ok(bonfireHtml.includes('id="btn-hands"'), 'public/bonfire/index.html must include #btn-hands toggle');
  assert.ok(bonfireHtml.includes('id="btn-mic"'), 'public/bonfire/index.html must include #btn-mic toggle');
  assert.ok(bonfireHtml.includes('id="btn-audio"'), 'public/bonfire/index.html must include #btn-audio toggle');
  assert.ok(bonfireMain.includes('lc:stop-sensors'), 'public/bonfire/main.js must handle lc:stop-sensors teardown');
  assert.ok(bonfireMain.includes('sensors.stopAll()'), 'public/bonfire/main.js must stop camera & mic tracks cleanly');

  const sceneryHtml = fs.readFileSync(path.join(root, 'public', 'scenery', 'index.html'), 'utf8');
  const sceneryMain = fs.readFileSync(path.join(root, 'public', 'scenery', 'main.js'), 'utf8');
  assert.ok(sceneryHtml.includes('id="btn-hands"'), 'public/scenery/index.html must include #btn-hands toggle');
  assert.ok(sceneryHtml.includes('id="btn-mic"'), 'public/scenery/index.html must include #btn-mic toggle');
  assert.ok(sceneryHtml.includes('id="btn-audio"'), 'public/scenery/index.html must include #btn-audio toggle');
  assert.ok(sceneryHtml.includes('id="hand-overlay"'), 'public/scenery/index.html must include #hand-overlay canvas');
  assert.ok(!sceneryHtml.includes('sceneryDebugPanel.js'), 'public/scenery/index.html must not statically load debug panel');
  assert.ok(sceneryMain.includes('lc:stop-sensors'), 'public/scenery/main.js must handle lc:stop-sensors teardown');
  assert.ok(sceneryMain.includes('sensors.stopAll()'), 'public/scenery/main.js must stop camera & mic tracks cleanly');

  const appTsx = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8');
  assert.ok(
    appTsx.includes('allow="camera; microphone; autoplay"'),
    'src/App.tsx must grant camera & microphone permission to all standalone scene iframes'
  );
  assert.ok(
    !appTsx.includes("allow={isYetiScene || isTelomereScene ? 'camera; autoplay' : 'autoplay'}"),
    'src/App.tsx must not restrict camera permission to only a subset of standalone scenes'
  );
});
