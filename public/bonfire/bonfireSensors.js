/**
 * Optional Breath Microphone (AudioWorklet) + Webcam Hand-Warmth / Spark-Swirl Controller.
 *
 * Strictly obeys SCENE_GUIDE.md:
 *   - Never auto-prompts for camera or microphone on load.
 *   - Cleanly stops every MediaStreamTrack on stopAll() / lc:stop-sensors.
 */

import { clamp, evaluateBreathStoke } from './bonfireLogic.js';

const MEDIAPIPE_VERSION = '0.10.22-rc.20250304';
const MEDIAPIPE_BUNDLE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/vision_bundle.mjs`;
const MEDIAPIPE_WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`;
const HAND_MODEL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

export function createBonfireSensors() {
  // Breath mic state
  let micActive = false;
  let micLoading = false;
  let micCtx = null;
  let micStream = null;
  let micSource = null;
  let micWorklet = null;
  let micSink = null;
  let noiseFloor = 0.012;
  let calibFrames = 0;
  let latestBreathStoke = 0;

  // Webcam hand tracking state
  let camActive = false;
  let camLoading = false;
  let video = null;
  let videoStream = null;
  let handLandmarker = null;
  let lastVideoTime = -1;
  let latestHand = { active: false, x: 0, y: 0.75, z: 0, ndcX: 0, ndcY: 0 };

  async function startMic() {
    if (micActive || micLoading) return micActive;
    micLoading = true;
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Microphone unavailable in this browser');
      }
      micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          channelCount: { ideal: 1 },
        },
        video: false,
      });

      const AC = window.AudioContext || window.webkitAudioContext;
      micCtx = new AC({ latencyHint: 'interactive' });
      if (micCtx.state !== 'running') {
        await micCtx.resume();
      }

      const workletUrl = new URL('./breath-worklet.js', import.meta.url).href;
      await micCtx.audioWorklet.addModule(workletUrl);

      micSource = micCtx.createMediaStreamSource(micStream);
      micWorklet = new AudioWorkletNode(micCtx, 'bonfire-breath-processor');
      micSink = micCtx.createGain();
      micSink.gain.value = 0;

      calibFrames = 0;
      noiseFloor = 0.012;
      latestBreathStoke = 0;

      micWorklet.port.onmessage = (ev) => {
        const m = ev.data;
        if (!m || typeof m.rms !== 'number') return;

        if (calibFrames < 24) {
          noiseFloor = calibFrames === 0 ? Math.max(0.004, m.rms) : noiseFloor * 0.85 + m.rms * 0.15;
          calibFrames++;
        } else if (m.rms < noiseFloor * 1.45) {
          noiseFloor = noiseFloor * 0.992 + m.rms * 0.008;
        }

        latestBreathStoke = evaluateBreathStoke({ ...m, noiseFloor }, 0.72);
      };

      micSource.connect(micWorklet);
      micWorklet.connect(micSink);
      micSink.connect(micCtx.destination);
      micActive = true;
      return true;
    } catch (err) {
      stopMic();
      throw err;
    } finally {
      micLoading = false;
    }
  }

  function stopMic() {
    micActive = false;
    micLoading = false;
    latestBreathStoke = 0;
    if (micWorklet) {
      try {
        micWorklet.port.onmessage = null;
        micWorklet.disconnect();
      } catch {}
      micWorklet = null;
    }
    if (micSource) {
      try {
        micSource.disconnect();
      } catch {}
      micSource = null;
    }
    if (micSink) {
      try {
        micSink.disconnect();
      } catch {}
      micSink = null;
    }
    if (micCtx) {
      try {
        void micCtx.close();
      } catch {}
      micCtx = null;
    }
    if (micStream) {
      for (const track of micStream.getTracks()) {
        try {
          track.stop();
        } catch {}
      }
      micStream = null;
    }
  }

  async function ensureHandLandmarker() {
    if (handLandmarker) return;
    const vision = await import(/* @vite-ignore */ MEDIAPIPE_BUNDLE);
    const { HandLandmarker, FilesetResolver } = vision;
    const fileset = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM);
    try {
      handLandmarker = await HandLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: HAND_MODEL, delegate: 'GPU' },
        runningMode: 'VIDEO',
        numHands: 1,
        minHandDetectionConfidence: 0.45,
        minHandPresenceConfidence: 0.45,
        minTrackingConfidence: 0.45,
      });
    } catch {
      handLandmarker = await HandLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: HAND_MODEL, delegate: 'CPU' },
        runningMode: 'VIDEO',
        numHands: 1,
        minHandDetectionConfidence: 0.45,
        minHandPresenceConfidence: 0.45,
        minTrackingConfidence: 0.45,
      });
    }
  }

  async function startCamera() {
    if (camActive || camLoading) return camActive;
    camLoading = true;
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Camera unavailable in this browser');
      }
      videoStream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 },
          frameRate: { ideal: 30 },
        },
        audio: false,
      });
      video = document.createElement('video');
      video.srcObject = videoStream;
      video.playsInline = true;
      video.muted = true;
      await video.play();
      await ensureHandLandmarker();
      camActive = true;
      lastVideoTime = -1;
      return true;
    } catch (err) {
      stopCamera();
      throw err;
    } finally {
      camLoading = false;
    }
  }

  function stopCamera() {
    camActive = false;
    camLoading = false;
    latestHand = { active: false, x: 0, y: 0.75, z: 0, ndcX: 0, ndcY: 0 };
    if (videoStream) {
      for (const track of videoStream.getTracks()) {
        try {
          track.stop();
        } catch {}
      }
      videoStream = null;
    }
    if (video) {
      try {
        video.pause();
        video.srcObject = null;
      } catch {}
      video = null;
    }
  }

  function updateHand(nowMs) {
    if (!camActive || !video || !handLandmarker || video.readyState < 2) {
      latestHand.active = false;
      return latestHand;
    }
    const vt = video.currentTime;
    if (vt === lastVideoTime) return latestHand;
    lastVideoTime = vt;

    try {
      const res = handLandmarker.detectForVideo(video, nowMs);
      if (res && res.landmarks && res.landmarks.length > 0) {
        const lm = res.landmarks[0];
        // Palm centroid (wrist 0, middle MCP 9) mirrored for natural facing interaction
        const px = 1.0 - (lm[0].x + lm[9].x) * 0.5;
        const py = (lm[0].y + lm[9].y) * 0.5;
        const ndcX = clamp((px - 0.5) * 2, -1, 1);
        const ndcY = clamp((0.5 - py) * 2, -1, 1);
        latestHand = {
          active: true,
          x: ndcX * 1.15,
          y: clamp(0.92 + ndcY * 0.75, 0.2, 1.95),
          z: 0.18,
          ndcX,
          ndcY,
        };
      } else {
        latestHand.active = false;
      }
    } catch {
      latestHand.active = false;
    }
    return latestHand;
  }

  function stopAll() {
    stopMic();
    stopCamera();
  }

  return {
    startMic,
    stopMic,
    startCamera,
    stopCamera,
    stopAll,
    updateHand,
    get micActive() {
      return micActive;
    },
    get micLoading() {
      return micLoading;
    },
    get camActive() {
      return camActive;
    },
    get camLoading() {
      return camLoading;
    },
    get breathStoke() {
      return latestBreathStoke;
    },
    get latestHand() {
      return latestHand;
    },
  };
}
