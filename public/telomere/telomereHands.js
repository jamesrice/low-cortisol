/**
 * Lazy-loaded Webcam Hand Tracker & Optical-Tweezer Overlay for Telomere.
 *
 * - Never prompts for camera permission on load (only when user clicks #btn-hands)
 * - Tracks up to 2 hands with thumb+index pinch hysteresis for smooth mid-air grabbing,
 *   carrying, and elastic telomere stretching
 * - Supports optional subtle mirrored camera underlay ('off' | 'dim') and refined
 *   biophysical optical-tweezer reticle rendering
 */

const MEDIAPIPE_VERSION = '0.10.22-rc.20250304';
const MEDIAPIPE_BUNDLE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/vision_bundle.mjs`;
const MEDIAPIPE_WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`;
const HAND_MODEL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

export function createTelomereHandTracker(overlayCanvas) {
  let landmarker = null;
  let video = null;
  let stream = null;
  let active = false;
  let loading = false;
  let lastVideoTime = -1;
  let cameraUnderlay = 'off'; // 'off' | 'dim'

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
        minHandDetectionConfidence: 0.45,
        minHandPresenceConfidence: 0.45,
        minTrackingConfidence: 0.45,
      });
    } catch {
      landmarker = await HandLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: HAND_MODEL, delegate: 'CPU' },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.45,
        minHandPresenceConfidence: 0.45,
        minTrackingConfidence: 0.45,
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

  function setCameraUnderlay(mode) {
    cameraUnderlay = mode === 'dim' ? 'dim' : 'off';
  }

  function update(dt, width, height, accentHex = '#67e8f9') {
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
        // Mirrored coordinates so moving right moves right on screen
        const pinchNormX = 1 - (lms[4].x + lms[8].x) * 0.5;
        const pinchNormY = (lms[4].y + lms[8].y) * 0.5;
        const palmNormX = 1 - (lms[0].x + lms[9].x) * 0.5;
        const palmNormY = (lms[0].y + lms[9].y) * 0.5;

        const px = pinchNormX * width;
        const py = pinchNormY * height;
        const palmX = palmNormX * width;
        const palmY = palmNormY * height;

        const handScale = Math.max(0.05, Math.hypot(lms[9].x - lms[0].x, lms[9].y - lms[0].y));
        const pinchRatio = Math.hypot(lms[4].x - lms[8].x, lms[4].y - lms[8].y) / handScale;

        // Hysteresis prevents flicker while carrying protein complexes or stretching DNA
        const prevPinched = tracked[i]?.isPinched || false;
        const isPinched = prevPinched ? pinchRatio < 0.48 : pinchRatio < 0.36;

        const screenLms = lms.map((p) => ({ x: (1 - p.x) * width, y: p.y * height }));

        if (!tracked[i]) {
          tracked[i] = {
            pinchX: px,
            pinchY: py,
            palmX,
            palmY,
            vx: 0,
            vy: 0,
            ndcX: pinchNormX * 2 - 1,
            ndcY: -(pinchNormY * 2 - 1),
            palmNdcX: palmNormX * 2 - 1,
            palmNdcY: -(palmNormY * 2 - 1),
            isPinched,
            wasPinched: false,
            pinchJustStarted: isPinched,
            pinchJustEnded: false,
            landmarks: screenLms,
          };
        } else {
          const prevX = tracked[i].pinchX;
          const prevY = tracked[i].pinchY;
          tracked[i].pinchX += (px - tracked[i].pinchX) * alpha;
          tracked[i].pinchY += (py - tracked[i].pinchY) * alpha;
          tracked[i].palmX += (palmX - tracked[i].palmX) * alpha;
          tracked[i].palmY += (palmY - tracked[i].palmY) * alpha;
          tracked[i].vx = (tracked[i].pinchX - prevX) / safeDt;
          tracked[i].vy = (tracked[i].pinchY - prevY) / safeDt;
          tracked[i].ndcX = (tracked[i].pinchX / Math.max(1, width)) * 2 - 1;
          tracked[i].ndcY = -((tracked[i].pinchY / Math.max(1, height)) * 2 - 1);
          tracked[i].palmNdcX = (tracked[i].palmX / Math.max(1, width)) * 2 - 1;
          tracked[i].palmNdcY = -((tracked[i].palmY / Math.max(1, height)) * 2 - 1);
          tracked[i].pinchJustStarted = isPinched && !tracked[i].isPinched;
          tracked[i].pinchJustEnded = !isPinched && tracked[i].isPinched;
          tracked[i].wasPinched = tracked[i].isPinched;
          tracked[i].isPinched = isPinched;
          tracked[i].landmarks = screenLms;
        }
      }
    }

    // Draw high-tech gossamer optical-tweezer overlay & optional dim mirrored camera underlay
    if (overlayCanvas) {
      if (overlayCanvas.width !== width || overlayCanvas.height !== height) {
        overlayCanvas.width = width;
        overlayCanvas.height = height;
      }
      const ctx = overlayCanvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, width, height);

        if (cameraUnderlay === 'dim' && video && video.videoWidth > 0) {
          ctx.save();
          ctx.globalAlpha = 0.22;
          ctx.translate(width, 0);
          ctx.scale(-1, 1);
          const vAspect = video.videoWidth / video.videoHeight;
          const cAspect = width / Math.max(1, height);
          let dw = width;
          let dh = height;
          let dx = 0;
          let dy = 0;
          if (vAspect > cAspect) {
            dw = height * vAspect;
            dx = (width - dw) * 0.5;
          } else {
            dh = width / vAspect;
            dy = (height - dh) * 0.5;
          }
          ctx.drawImage(video, dx, dy, dw, dh);
          ctx.restore();
        }

        for (const h of tracked) {
          // Ultra-fine translucent biometric skeleton lines
          if (h.landmarks) {
            ctx.strokeStyle = h.isPinched ? 'rgba(246, 202, 124, 0.36)' : 'rgba(130, 224, 245, 0.24)';
            ctx.lineWidth = 1.25;
            ctx.beginPath();
            for (const [a, b] of HAND_CONNECTIONS) {
              const pa = h.landmarks[a];
              const pb = h.landmarks[b];
              ctx.moveTo(pa.x, pa.y);
              ctx.lineTo(pb.x, pb.y);
            }
            ctx.stroke();

            // Subtle luminous fingertip nodes on thumb (4) and index (8)
            for (const tipIdx of [4, 8]) {
              const p = h.landmarks[tipIdx];
              ctx.fillStyle = h.isPinched ? 'rgba(255, 228, 168, 0.9)' : 'rgba(180, 240, 255, 0.72)';
              ctx.beginPath();
              ctx.arc(p.x, p.y, h.isPinched ? 3.5 : 2.8, 0, Math.PI * 2);
              ctx.fill();
            }
          }

          // Optical-tweezer pinch reticle centered between thumb & index
          const outerR = h.isPinched ? 20 : 30;
          const grad = ctx.createRadialGradient(h.pinchX, h.pinchY, 2, h.pinchX, h.pinchY, outerR);
          grad.addColorStop(0, h.isPinched ? 'rgba(255, 225, 155, 0.55)' : 'rgba(130, 232, 255, 0.32)');
          grad.addColorStop(0.55, 'rgba(130, 232, 255, 0.1)');
          grad.addColorStop(1, 'rgba(130, 232, 255, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(h.pinchX, h.pinchY, outerR, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = h.isPinched ? 'rgba(255, 224, 148, 0.9)' : accentHex;
          ctx.globalAlpha = h.isPinched ? 0.92 : 0.62;
          ctx.lineWidth = h.isPinched ? 1.8 : 1.25;
          ctx.beginPath();
          ctx.arc(h.pinchX, h.pinchY, h.isPinched ? 9 : 14, 0, Math.PI * 2);
          ctx.stroke();

          // Precision crosshair ticks on the optical tweezer ring
          const r0 = h.isPinched ? 12 : 17;
          const r1 = h.isPinched ? 17 : 22;
          ctx.beginPath();
          for (let k = 0; k < 4; k++) {
            const ang = (k / 4) * Math.PI * 2;
            ctx.moveTo(h.pinchX + Math.cos(ang) * r0, h.pinchY + Math.sin(ang) * r0);
            ctx.lineTo(h.pinchX + Math.cos(ang) * r1, h.pinchY + Math.sin(ang) * r1);
          }
          ctx.stroke();
          ctx.globalAlpha = 1;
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
    get cameraUnderlay() {
      return cameraUnderlay;
    },
    start,
    stop,
    setCameraUnderlay,
    update,
  };
}
