/**
 * Two-Hand Webcam Wind/River Tracker (MediaPipe HandLandmarker) + Standalone Breath Mic.
 *
 * Strictly obeys SCENE_GUIDE.md:
 *   - Never auto-prompts for camera or microphone on page load.
 *   - Reports lc:webcam-status back to parent Low Cortisol host.
 *   - Releases every MediaStreamTrack immediately on stopAll() / lc:stop-sensors.
 */

import { clamp, evaluateBreathWind, lerp } from './sceneryLogic.js';

const MEDIAPIPE_VERSION = '0.10.22-rc.20250304';
const MEDIAPIPE_BUNDLE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/vision_bundle.mjs`;
const MEDIAPIPE_WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`;
const HAND_MODEL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

export function createScenerySensors(overlayCanvas) {
  // Breath microphone state
  let micActive = false;
  let micLoading = false;
  let micCtx = null;
  let micStream = null;
  let micSource = null;
  let micWorklet = null;
  let micSink = null;
  let noiseFloor = 0.012;
  let calibFrames = 0;
  let latestBreath = 0;

  // Webcam 2-hand tracking state
  let camActive = false;
  let camLoading = false;
  let video = null;
  let videoStream = null;
  let handLandmarker = null;
  let lastVideoTime = -1;
  let prevSampleMs = 0;

  // Track smoothed state per hand slot (up to 2 hands)
  const handSlots = [
    { active: false, ndcX: 0, ndcY: 0, prevX: 0, prevZ: 0, vx: 0, vz: 0, palmScale: 0.15, pinched: false, justPinched: false },
    { active: false, ndcX: 0, ndcY: 0, prevX: 0, prevZ: 0, vx: 0, vz: 0, palmScale: 0.15, pinched: false, justPinched: false },
  ];

  const overlayCtx = overlayCanvas ? overlayCanvas.getContext('2d') : null;

  function postWebcamStatus(error = null) {
    if (window.self !== window.top) {
      window.parent.postMessage(
        {
          type: 'lc:webcam-status',
          active: camActive,
          loading: camLoading,
          error,
        },
        window.location.origin
      );
    }
  }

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
      micWorklet = new AudioWorkletNode(micCtx, 'scenery-breath-processor');
      micSink = micCtx.createGain();
      micSink.gain.value = 0;

      calibFrames = 0;
      noiseFloor = 0.012;
      latestBreath = 0;

      micWorklet.port.onmessage = (ev) => {
        const m = ev.data;
        if (!m || typeof m.rms !== 'number') return;
        if (calibFrames < 24) {
          noiseFloor = calibFrames === 0 ? Math.max(0.004, m.rms) : noiseFloor * 0.85 + m.rms * 0.15;
          calibFrames++;
        } else if (m.rms < noiseFloor * 1.45) {
          noiseFloor = noiseFloor * 0.992 + m.rms * 0.008;
        }
        latestBreath = evaluateBreathWind({ ...m, noiseFloor }, 0.74);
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
    latestBreath = 0;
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
        numHands: 2,
        minHandDetectionConfidence: 0.45,
        minHandPresenceConfidence: 0.45,
        minTrackingConfidence: 0.45,
      });
    } catch {
      handLandmarker = await HandLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: HAND_MODEL, delegate: 'CPU' },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.45,
        minHandPresenceConfidence: 0.45,
        minTrackingConfidence: 0.45,
      });
    }
  }

  async function startCamera() {
    if (camActive || camLoading) return camActive;
    camLoading = true;
    postWebcamStatus(null);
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
      prevSampleMs = performance.now();
      postWebcamStatus(null);
      return true;
    } catch (err) {
      const errMsg =
        err && err.name === 'NotAllowedError'
          ? 'Camera permission denied · Touch & mouse remain active'
          : 'Could not start webcam · Touch & mouse remain active';
      stopCamera();
      postWebcamStatus(errMsg);
      throw err;
    } finally {
      camLoading = false;
    }
  }

  function clearOverlay() {
    if (overlayCtx && overlayCanvas) {
      overlayCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
    }
  }

  function stopCamera() {
    camActive = false;
    camLoading = false;
    for (const s of handSlots) {
      s.active = false;
      s.pinched = false;
      s.justPinched = false;
    }
    clearOverlay();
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
    postWebcamStatus(null);
  }

  /**
   * Poll up to 2 hands, map palm centroids into Scenery world XZ coordinates,
   * detect pinch-to-skip-stone / seed-gust edges, and draw subtle gossamer wind wisps.
   */
  function updateHands(nowMs, projectNdcToLandscape, vcamClean = false) {
    for (const s of handSlots) {
      s.justPinched = false;
    }

    if (!camActive || !video || !handLandmarker || video.readyState < 2) {
      for (const s of handSlots) s.active = false;
      clearOverlay();
      return { activeCount: 0, hands: handSlots, meanNdcX: 0, meanNdcY: 0 };
    }

    const vt = video.currentTime;
    if (vt !== lastVideoTime) {
      lastVideoTime = vt;
      const dt = clamp((nowMs - prevSampleMs) / 1000, 0.01, 0.2);
      prevSampleMs = nowMs;

      try {
        const res = handLandmarker.detectForVideo(video, nowMs);
        const landmarksList = (res && res.landmarks) || [];

        for (let i = 0; i < 2; i++) {
          const slot = handSlots[i];
          const lm = landmarksList[i];
          if (!lm) {
            slot.active = false;
            slot.pinched = false;
            continue;
          }

          // Mirrored palm center (wrist 0 + middle MCP 9 + index MCP 5)
          const rawX = 1.0 - (lm[0].x + lm[9].x + lm[5].x) / 3.0;
          const rawY = (lm[0].y + lm[9].y + lm[5].y) / 3.0;
          const ndcX = clamp((rawX - 0.5) * 2.15, -1, 1);
          const ndcY = clamp((0.5 - rawY) * 2.15, -1, 1);

          slot.ndcX = slot.active ? lerp(slot.ndcX, ndcX, 0.48) : ndcX;
          slot.ndcY = slot.active ? lerp(slot.ndcY, ndcY, 0.48) : ndcY;

          // Palm apparent span -> Z proximity (closer hand = wider wind/water wake!)
          const palmSpan = Math.hypot(lm[0].x - lm[9].x, lm[0].y - lm[9].y);
          slot.palmScale = lerp(slot.palmScale, clamp(palmSpan, 0.06, 0.36), 0.35);

          // Thumb tip (4) to index tip (8) pinch with hysteresis
          const pinchDist = Math.hypot(lm[4].x - lm[8].x, lm[4].y - lm[8].y) / Math.max(0.05, palmSpan);
          const prevPinched = slot.pinched;
          if (!prevPinched && pinchDist < 0.36) {
            slot.pinched = true;
            slot.justPinched = true;
          } else if (prevPinched && pinchDist > 0.50) {
            slot.pinched = false;
          }

          const worldPt = projectNdcToLandscape(slot.ndcX, slot.ndcY);
          if (slot.active) {
            slot.vx = clamp((worldPt.x - slot.prevX) / dt, -14, 14);
            slot.vz = clamp((worldPt.z - slot.prevZ) / dt, -14, 14);
          } else {
            slot.vx = 0;
            slot.vz = 0;
          }
          slot.prevX = worldPt.x;
          slot.prevZ = worldPt.z;
          slot.worldX = worldPt.x;
          slot.worldZ = worldPt.z;
          slot.radius = clamp(1.4 + (slot.palmScale - 0.08) * 9.5, 1.4, 4.2);
          slot.active = true;
        }
      } catch {
        for (const s of handSlots) s.active = false;
      }
    }

    // Draw whisper-quiet gossamer wind aura on overlay canvas so hand presence is intuitive
    if (overlayCtx && overlayCanvas) {
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (overlayCanvas.width !== w || overlayCanvas.height !== h) {
        overlayCanvas.width = w;
        overlayCanvas.height = h;
      }
      overlayCtx.clearRect(0, 0, w, h);
      if (!vcamClean) {
        for (const s of handSlots) {
          if (!s.active) continue;
          const sx = (s.ndcX * 0.5 + 0.5) * w;
          const sy = (-s.ndcY * 0.5 + 0.5) * h;
          const rPx = 26 + s.palmScale * 110;
          const grad = overlayCtx.createRadialGradient(sx, sy, 2, sx, sy, rPx);
          if (s.pinched) {
            grad.addColorStop(0, 'rgba(255, 236, 178, 0.55)');
            grad.addColorStop(0.45, 'rgba(240, 198, 108, 0.20)');
            grad.addColorStop(1, 'rgba(240, 198, 108, 0)');
          } else {
            grad.addColorStop(0, 'rgba(255, 248, 226, 0.28)');
            grad.addColorStop(0.5, 'rgba(226, 206, 152, 0.10)');
            grad.addColorStop(1, 'rgba(226, 206, 152, 0)');
          }
          overlayCtx.fillStyle = grad;
          overlayCtx.beginPath();
          overlayCtx.arc(sx, sy, rPx, 0, Math.PI * 2);
          overlayCtx.fill();
        }
      }
    }

    let activeCount = 0;
    let sumX = 0;
    let sumY = 0;
    for (const s of handSlots) {
      if (s.active) {
        activeCount++;
        sumX += s.ndcX;
        sumY += s.ndcY;
      }
    }

    return {
      activeCount,
      hands: handSlots,
      meanNdcX: activeCount > 0 ? sumX / activeCount : 0,
      meanNdcY: activeCount > 0 ? sumY / activeCount : 0,
    };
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
    updateHands,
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
    get breathWind() {
      return latestBreath;
    },
  };
}
