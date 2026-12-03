/**
 * Lazy-loaded Webcam Hand Tracking for Yeti & Bigfoot.
 * Never prompts for camera permission on load — activates only when user clicks #btn-hands.
 * Lets the user pet Yeti's 46k fur strands in mid-air, guide his expressive gaze,
 * and boop his nose with a pinch or index finger tap!
 */

const MEDIAPIPE_VERSION = '0.10.22-rc.20250304';
const MEDIAPIPE_BUNDLE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/vision_bundle.mjs`;
const MEDIAPIPE_WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`;
const HAND_MODEL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

export function createYetiHandTracker(overlayCanvas) {
  let landmarker = null;
  let video = null;
  let stream = null;
  let active = false;
  let loading = false;
  let lastVideoTime = -1;

  // Smoothed hand state (up to 2 hands)
  const tracked = [];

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
      return [];
    }

    const safeDt = Math.max(0.005, Math.min(0.05, dt));
    if (video.currentTime !== lastVideoTime) {
      lastVideoTime = video.currentTime;
      const result = landmarker.detectForVideo(video, performance.now());
      const rawHands = result?.landmarks || [];

      const alpha = 1 - Math.exp(-safeDt * 18);
      while (tracked.length > rawHands.length) tracked.pop();

      for (let i = 0; i < rawHands.length; i++) {
        const lms = rawHands[i];
        // Palm center (average of wrist #0 and middle MCP #9) + index tip #8, mirrored horizontally
        const palmNormX = 1 - (lms[0].x + lms[9].x) * 0.5;
        const palmNormY = (lms[0].y + lms[9].y) * 0.5;
        const tipNormX = 1 - lms[8].x;
        const tipNormY = lms[8].y;

        const px = palmNormX * width;
        const py = palmNormY * height;
        const handScale = Math.max(0.05, Math.hypot(lms[9].x - lms[0].x, lms[9].y - lms[0].y));
        const pinchRatio = Math.hypot(lms[4].x - lms[8].x, lms[4].y - lms[8].y) / handScale;
        const isPinched = pinchRatio < 0.38;

        if (!tracked[i]) {
          tracked[i] = {
            x: px,
            y: py,
            tipX: tipNormX * width,
            tipY: tipNormY * height,
            vx: 0,
            vy: 0,
            ndcX: palmNormX * 2 - 1,
            ndcY: -(palmNormY * 2 - 1),
            isPinched,
            wasPinched: false,
            pinchJustStarted: false,
          };
        } else {
          const prevX = tracked[i].x;
          const prevY = tracked[i].y;
          tracked[i].x += (px - tracked[i].x) * alpha;
          tracked[i].y += (py - tracked[i].y) * alpha;
          tracked[i].tipX += (tipNormX * width - tracked[i].tipX) * alpha;
          tracked[i].tipY += (tipNormY * height - tracked[i].tipY) * alpha;
          tracked[i].vx = (tracked[i].x - prevX) / safeDt;
          tracked[i].vy = (tracked[i].y - prevY) / safeDt;
          tracked[i].ndcX = (tracked[i].x / Math.max(1, width)) * 2 - 1;
          tracked[i].ndcY = -((tracked[i].y / Math.max(1, height)) * 2 - 1);
          tracked[i].pinchJustStarted = isPinched && !tracked[i].wasPinched;
          tracked[i].wasPinched = isPinched;
          tracked[i].isPinched = isPinched;
        }
      }
    }

    // Draw subtle gossamer hand aura on overlayCanvas
    if (overlayCanvas) {
      if (overlayCanvas.width !== width || overlayCanvas.height !== height) {
        overlayCanvas.width = width;
        overlayCanvas.height = height;
      }
      const ctx = overlayCanvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, width, height);
        for (const h of tracked) {
          const r = h.isPinched ? 22 : 34;
          const grad = ctx.createRadialGradient(h.x, h.y, 2, h.x, h.y, r);
          grad.addColorStop(0, h.isPinched ? 'rgba(255, 224, 150, 0.72)' : 'rgba(148, 218, 255, 0.52)');
          grad.addColorStop(0.55, 'rgba(148, 218, 255, 0.16)');
          grad.addColorStop(1, 'rgba(148, 218, 255, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(h.x, h.y, r, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = h.isPinched ? 'rgba(255, 224, 150, 0.85)' : 'rgba(186, 232, 255, 0.65)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(h.x, h.y, h.isPinched ? 9 : 14, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    }

    return tracked;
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
