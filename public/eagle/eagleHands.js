/**
 * Lazy-loaded MediaPipe Webcam Hand Pilot for Winter Eagle.
 * Never prompts for camera permission on load — activates only when user clicks #btn-hands.
 *
 * Supports two natural flight idioms:
 *  - 1 Hand (Wind Guide): move your open palm smoothly to bias the wind direction;
 *    pinch briefly or lift sharply to invite a slow thermal wingbeat.
 *  - 2 Hands (Wingspan Mode): tilt the line between your two hands like outstretched
 *    eagle wings to bank left/right; raise both hands to climb; flap gently down/up
 *    to invite a majestic wingbeat!
 */

const MEDIAPIPE_VERSION = '0.10.22-rc.20250304';
const MEDIAPIPE_BUNDLE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/vision_bundle.mjs`;
const MEDIAPIPE_WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`;
const HAND_MODEL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function createEagleHandTracker(overlayCanvas) {
  let landmarker = null;
  let video = null;
  let stream = null;
  let active = false;
  let loading = false;
  let lastVideoTime = -1;

  const tracked = [];
  let prevAvgY = null;
  let flapPulseCooldown = 0;

  async function ensureLandmarker() {
    if (landmarker) return landmarker;
    const vision = await import(/* @vite-ignore */ MEDIAPIPE_BUNDLE);
    const { HandLandmarker, FilesetResolver } = vision;
    const fileset = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM);
    try {
      landmarker = await HandLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: HAND_MODEL, delegate: 'GPU' },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.42,
        minHandPresenceConfidence: 0.42,
        minTrackingConfidence: 0.42,
      });
    } catch {
      landmarker = await HandLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: HAND_MODEL, delegate: 'CPU' },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.42,
        minHandPresenceConfidence: 0.42,
        minTrackingConfidence: 0.42,
      });
    }
    return landmarker;
  }

  async function start() {
    if (active || loading) return active;
    loading = true;
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Camera API unavailable');
      }
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
        audio: false,
      });
      video = document.createElement('video');
      video.srcObject = stream;
      video.playsInline = true;
      video.muted = true;
      await video.play();
      await ensureLandmarker();
      active = true;
      lastVideoTime = -1;
      tracked.length = 0;
      prevAvgY = null;
      return true;
    } catch (err) {
      stop();
      throw err;
    } finally {
      loading = false;
    }
  }

  function stop() {
    active = false;
    loading = false;
    tracked.length = 0;
    prevAvgY = null;
    if (stream) {
      for (const track of stream.getTracks()) {
        try {
          track.stop();
        } catch {}
      }
      stream = null;
    }
    if (video) {
      try {
        video.pause();
        video.srcObject = null;
      } catch {}
      video = null;
    }
    if (overlayCanvas) {
      const ctx = overlayCanvas.getContext('2d');
      if (ctx) ctx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
    }
  }

  function update(dt, width, height) {
    if (!active || !landmarker || !video || video.readyState < 2) {
      return { hasHands: false, mode: 'idle', intentX: 0, intentY: 0, wingbeatCue: false };
    }

    const safeDt = Math.max(0.005, Math.min(0.05, dt));
    flapPulseCooldown = Math.max(0, flapPulseCooldown - safeDt);

    if (video.currentTime !== lastVideoTime) {
      lastVideoTime = video.currentTime;
      const result = landmarker.detectForVideo(video, performance.now());
      const rawHands = result?.landmarks || [];

      const alpha = 1 - Math.exp(-safeDt * 12);
      while (tracked.length > rawHands.length) tracked.pop();

      for (let i = 0; i < rawHands.length; i++) {
        const lms = rawHands[i];
        // Mirrored horizontal coordinates so moving hand right guides eagle right
        const palmNormX = 1 - (lms[0].x + lms[9].x) * 0.5;
        const palmNormY = (lms[0].y + lms[9].y) * 0.5;

        const px = palmNormX * width;
        const py = palmNormY * height;
        const handScale = Math.max(0.05, Math.hypot(lms[9].x - lms[0].x, lms[9].y - lms[0].y));
        const pinchRatio = Math.hypot(lms[4].x - lms[8].x, lms[4].y - lms[8].y) / handScale;
        const isPinched = pinchRatio < 0.36;

        if (!tracked[i]) {
          tracked[i] = {
            x: px,
            y: py,
            normX: palmNormX,
            normY: palmNormY,
            isPinched,
            wasPinched: false,
            pinchJustStarted: false,
          };
        } else {
          tracked[i].x += (px - tracked[i].x) * alpha;
          tracked[i].y += (py - tracked[i].y) * alpha;
          tracked[i].normX = tracked[i].x / Math.max(1, width);
          tracked[i].normY = tracked[i].y / Math.max(1, height);
          tracked[i].pinchJustStarted = isPinched && !tracked[i].wasPinched;
          tracked[i].wasPinched = isPinched;
          tracked[i].isPinched = isPinched;
        }
      }
    }

    // Derive directional intent from 1 hand (wind guide) or 2 hands (wingspan bank)
    let intentX = 0;
    let intentY = 0;
    let wingbeatCue = false;
    let mode = 'idle';

    if (tracked.length >= 2) {
      mode = 'hands-wingspan';
      // Sort left-to-right in screen space
      const leftH = tracked[0].x <= tracked[1].x ? tracked[0] : tracked[1];
      const rightH = tracked[0].x <= tracked[1].x ? tracked[1] : tracked[0];
      const dx = Math.max(0.08, rightH.normX - leftH.normX);
      const dy = rightH.normY - leftH.normY; // positive when right hand dips lower -> bank right!
      const tiltBank = clamp((dy / dx) * 1.15, -1, 1);
      const centerShift = clamp(((leftH.normX + rightH.normX) * 0.5 - 0.5) * 1.1, -0.5, 0.5);
      intentX = clamp(tiltBank * 0.78 + centerShift * 0.45, -1, 1);

      const avgY = (leftH.normY + rightH.normY) * 0.5;
      intentY = clamp((0.52 - avgY) * 2.0, -1, 1);

      if (prevAvgY !== null && flapPulseCooldown <= 0) {
        const verticalSpeed = (avgY - prevAvgY) / safeDt; // downward sweep of both palms triggers wingbeat!
        if (verticalSpeed > 0.78) {
          wingbeatCue = true;
          flapPulseCooldown = 1.6;
        }
      }
      prevAvgY = avgY;
    } else if (tracked.length === 1) {
      mode = 'hands-single';
      const h = tracked[0];
      intentX = clamp((h.normX - 0.5) * 2.1, -1, 1);
      intentY = clamp((0.52 - h.normY) * 2.1, -1, 1);
      if (h.pinchJustStarted && flapPulseCooldown <= 0) {
        wingbeatCue = true;
        flapPulseCooldown = 1.4;
      }
      prevAvgY = h.normY;
    } else {
      prevAvgY = null;
    }

    // Draw minimal frosted-air gossamer hand cues on overlayCanvas
    if (overlayCanvas) {
      if (overlayCanvas.width !== width || overlayCanvas.height !== height) {
        overlayCanvas.width = width;
        overlayCanvas.height = height;
      }
      const ctx = overlayCanvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, width, height);

        if (tracked.length >= 2) {
          const a = tracked[0];
          const b = tracked[1];
          // Gossamer wingspan arc linking both palms
          const midX = (a.x + b.x) * 0.5;
          const midY = (a.y + b.y) * 0.5 - 18;
          ctx.strokeStyle = 'rgba(220, 236, 248, 0.42)';
          ctx.lineWidth = 1.6;
          ctx.setLineDash([5, 6]);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.quadraticCurveTo(midX, midY, b.x, b.y);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        for (const h of tracked) {
          const r = h.isPinched ? 20 : 30;
          const grad = ctx.createRadialGradient(h.x, h.y, 2, h.x, h.y, r);
          grad.addColorStop(0, h.isPinched ? 'rgba(255, 236, 196, 0.65)' : 'rgba(218, 236, 248, 0.48)');
          grad.addColorStop(0.55, 'rgba(200, 224, 240, 0.14)');
          grad.addColorStop(1, 'rgba(200, 224, 240, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(h.x, h.y, r, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = h.isPinched ? 'rgba(255, 236, 196, 0.8)' : 'rgba(226, 240, 250, 0.56)';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(h.x, h.y, h.isPinched ? 8 : 13, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    }

    return {
      hasHands: tracked.length > 0,
      mode,
      intentX,
      intentY,
      wingbeatCue,
    };
  }

  return {
    get active() {
      return active;
    },
    get loading() {
      return loading;
    },
    start,
    stop,
    update,
  };
}
