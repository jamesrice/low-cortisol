/**
 * Unified 3-Sensor Fusion Controller for Fogged Mirror:
 *   1. Webcam (`1280x720` cover-fit) shared cleanly with WebGL2 + MediaPipe
 *   2. MediaPipe `FaceLandmarker` (478 landmarks + 52 ARKit blendshapes: mouthFunnel, mouthPucker, jawOpen, proximity, yaw/pitch)
 *   3. MediaPipe `HandLandmarker` (up to 2 hands -> open palm squeegee vs. index finger doodle)
 *   4. 48 kHz `AudioWorklet` Breath DSP (`breath-worklet.js`) with raw un-suppressed mic capture
 *
 * Strictly honors SCENE_GUIDE.md:
 *   - Never auto-prompts for camera or microphone on page load.
 *   - Cleanly stops every MediaStreamTrack on stop() / dispose().
 */

import { clamp } from './mirrorLogic.js';

const MEDIAPIPE_VERSION = '0.10.22-rc.20250304';
const MEDIAPIPE_BUNDLE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/vision_bundle.mjs`;
const MEDIAPIPE_WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`;
const HAND_MODEL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const FACE_MODEL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

/**
 * Map a normalized MediaPipe landmark (in source video UV) into viewport screen UV
 * matching the exact cover-fit transform used by SOURCE_FRAG in mirrorRenderer.js.
 */
export function mapVideoLandmarkToViewport(nx, ny, videoW, videoH, vpW, vpH, mirrorVideo = true) {
  const vpAspect = vpW / Math.max(1, vpH);
  const vidAspect = videoW / Math.max(1, videoH);

  let x = mirrorVideo ? 1.0 - nx : nx;
  let y = ny;

  if (vidAspect > vpAspect) {
    // Video is wider than viewport: horizontal edges cropped
    const scale = vidAspect / vpAspect;
    x = (x - 0.5) * scale + 0.5;
  } else {
    // Video is taller than viewport: vertical edges cropped
    const scale = vpAspect / vidAspect;
    y = (y - 0.5) * scale + 0.5;
  }

  return { x, y };
}

export function createMirrorSensors() {
  let video = null;
  let videoStream = null;
  let handLandmarker = null;
  let faceLandmarker = null;
  let cameraActive = false;
  let cameraLoading = false;
  let lastVideoTime = -1;
  let frameCounter = 0;

  // Breath mic AudioWorklet state
  let micActive = false;
  let micLoading = false;
  let micCtx = null;
  let micStream = null;
  let micSource = null;
  let micWorklet = null;
  let micSink = null;
  let noiseFloor = 0.012;
  let calibFrames = 0;
  let latestAudio = null;

  // Latest vision detections
  let latestFace = {
    present: false,
    mouthX: 0.5,
    mouthY: 0.56,
    mouthFunnel: 0,
    mouthPucker: 0,
    jawOpen: 0,
    proximity: 0.55,
    yaw: 0,
    pitch: 0,
  };
  let latestHands = [];

  async function ensureLandmarkers() {
    if (handLandmarker && faceLandmarker) return;
    const vision = await import(/* @vite-ignore */ MEDIAPIPE_BUNDLE);
    const { HandLandmarker, FaceLandmarker, FilesetResolver } = vision;
    const fileset = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM);

    const createWithFallback = async (createFn, opts) => {
      try {
        return await createFn(fileset, {
          ...opts,
          baseOptions: { ...opts.baseOptions, delegate: 'GPU' },
        });
      } catch {
        return await createFn(fileset, {
          ...opts,
          baseOptions: { ...opts.baseOptions, delegate: 'CPU' },
        });
      }
    };

    const [hands, face] = await Promise.all([
      handLandmarker ||
        createWithFallback(HandLandmarker.createFromOptions, {
          baseOptions: { modelAssetPath: HAND_MODEL },
          runningMode: 'VIDEO',
          numHands: 2,
          minHandDetectionConfidence: 0.42,
          minHandPresenceConfidence: 0.42,
          minTrackingConfidence: 0.42,
        }),
      faceLandmarker ||
        createWithFallback(FaceLandmarker.createFromOptions, {
          baseOptions: { modelAssetPath: FACE_MODEL },
          runningMode: 'VIDEO',
          numFaces: 1,
          outputFaceBlendshapes: true,
          minFaceDetectionConfidence: 0.45,
          minFacePresenceConfidence: 0.45,
          minTrackingConfidence: 0.45,
        }),
    ]);

    handLandmarker = hands;
    faceLandmarker = face;
  }

  async function startCamera() {
    if (cameraActive || cameraLoading) return cameraActive;
    cameraLoading = true;
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Camera API unavailable in this browser');
      }
      videoStream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 30 },
        },
        audio: false,
      });
      video = document.createElement('video');
      video.srcObject = videoStream;
      video.playsInline = true;
      video.muted = true;
      await video.play();
      await ensureLandmarkers();
      cameraActive = true;
      lastVideoTime = -1;
      frameCounter = 0;
      return true;
    } catch (err) {
      stopCamera();
      throw err;
    } finally {
      cameraLoading = false;
    }
  }

  function stopCamera() {
    cameraActive = false;
    cameraLoading = false;
    latestHands = [];
    latestFace.present = false;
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

  async function startMic() {
    if (micActive || micLoading) return micActive;
    micLoading = true;
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Microphone API unavailable in this browser');
      }
      // Request RAW mic audio so breath turbulence isn't stripped by browser voice-isolation
      // (meanwhile Google Meet's own noise suppression keeps blowing quiet for meeting attendees!)
      micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          channelCount: { ideal: 1 },
        },
        video: false,
      });

      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      micCtx = new AudioCtx({ latencyHint: 'interactive' });
      if (micCtx.state !== 'running') {
        await micCtx.resume();
      }

      const workletUrl = new URL('./breath-worklet.js', import.meta.url).href;
      await micCtx.audioWorklet.addModule(workletUrl);

      micSource = micCtx.createMediaStreamSource(micStream);
      micWorklet = new AudioWorkletNode(micCtx, 'mirror-breath-processor');
      micSink = micCtx.createGain();
      micSink.gain.value = 0;

      calibFrames = 0;
      noiseFloor = 0.012;
      latestAudio = null;

      micWorklet.port.onmessage = (ev) => {
        const m = ev.data;
        if (!m || typeof m.rms !== 'number') return;

        // First ~25 blocks (~0.5s): calibrate ambient room noise floor smoothly
        if (calibFrames < 25) {
          noiseFloor = calibFrames === 0 ? Math.max(0.004, m.rms) : noiseFloor * 0.85 + m.rms * 0.15;
          calibFrames++;
        } else if (m.rms < noiseFloor * 1.45) {
          // Very slow ambient drift adaptation when quiet
          noiseFloor = noiseFloor * 0.992 + m.rms * 0.008;
        }

        latestAudio = {
          rms: m.rms,
          lowRms: m.lowRms,
          midRms: m.midRms,
          highRms: m.highRms,
          zcr: m.zcr,
          crest: m.crest,
          noiseFloor,
        };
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
    latestAudio = null;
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

  function stopAll() {
    stopCamera();
    stopMic();
  }

  /**
   * Run MediaPipe Face + Hand inference on each new webcam frame.
   * Alternates FaceLandmarker every other frame if needed for ultra-smooth 60fps rendering.
   */
  function updateVision(nowMs, vpW, vpH, mirrorVideo = true) {
    if (!cameraActive || !video || video.readyState < 2 || video.videoWidth <= 0) {
      return { face: latestFace, hands: latestHands };
    }

    const vTime = video.currentTime;
    if (vTime === lastVideoTime) {
      return { face: latestFace, hands: latestHands };
    }
    lastVideoTime = vTime;
    frameCounter++;

    const vw = video.videoWidth;
    const vh = video.videoHeight;

    // 1. Hand tracking every new video frame (~30fps) for ultra-responsive wiping & doodling
    if (handLandmarker) {
      try {
        const res = handLandmarker.detectForVideo(video, nowMs);
        const mapped = [];
        if (res && Array.isArray(res.landmarks)) {
          for (const lmList of res.landmarks) {
            mapped.push(
              lmList.map((pt) => {
                const p = mapVideoLandmarkToViewport(pt.x, pt.y, vw, vh, vpW, vpH, mirrorVideo);
                return { x: p.x, y: p.y, z: pt.z };
              })
            );
          }
        }
        latestHands = mapped;
      } catch {}
    }

    // 2. Face tracking + blendshapes every 2nd video frame (~15fps — plenty fast for mouth pose & breath origin)
    if (faceLandmarker && frameCounter % 2 === 1) {
      try {
        const res = faceLandmarker.detectForVideo(video, nowMs);
        if (res && res.faceLandmarks && res.faceLandmarks.length > 0) {
          const lm = res.faceLandmarks[0];
          // Landmarks: 13=upper inner lip, 14=lower inner lip, 33=left eye outer, 263=right eye outer, 1=nose tip
          const upperLip = lm[13];
          const lowerLip = lm[14];
          const leftEye = lm[33];
          const rightEye = lm[263];
          const nose = lm[1];

          const rawMouthX = (upperLip.x + lowerLip.x) * 0.5;
          const rawMouthY = (upperLip.y + lowerLip.y) * 0.5;
          const mouthScreen = mapVideoLandmarkToViewport(rawMouthX, rawMouthY, vw, vh, vpW, vpH, mirrorVideo);

          // Face proximity from inter-ocular distance (typical seated ~0.12, leaning close to fog ~0.26+)
          const eyeDist = Math.hypot(rightEye.x - leftEye.x, rightEye.y - leftEye.y);
          const proximity = clamp((eyeDist - 0.08) / 0.22, 0.15, 1.0);

          // Approximate head yaw & pitch relative to eye midpoint
          const eyeMidX = (leftEye.x + rightEye.x) * 0.5;
          const eyeMidY = (leftEye.y + rightEye.y) * 0.5;
          const rawYaw = (nose.x - eyeMidX) / Math.max(0.05, eyeDist);
          const yaw = clamp(mirrorVideo ? -rawYaw : rawYaw, -1, 1);
          const pitch = clamp(((nose.y - eyeMidY) / Math.max(0.05, eyeDist)) - 0.34, -1, 1);

          // Extract mouth blendshapes
          let mouthFunnel = 0;
          let mouthPucker = 0;
          let jawOpen = 0;
          const shapes = res.faceBlendshapes?.[0]?.categories;
          if (Array.isArray(shapes)) {
            for (const cat of shapes) {
              if (cat.categoryName === 'mouthFunnel') mouthFunnel = cat.score;
              else if (cat.categoryName === 'mouthPucker') mouthPucker = cat.score;
              else if (cat.categoryName === 'jawOpen') jawOpen = cat.score;
            }
          }

          latestFace = {
            present: true,
            mouthX: mouthScreen.x,
            mouthY: mouthScreen.y,
            mouthFunnel,
            mouthPucker,
            jawOpen,
            proximity,
            yaw,
            pitch,
          };
        } else {
          latestFace.present = false;
        }
      } catch {}
    }

    return { face: latestFace, hands: latestHands };
  }

  return {
    startCamera,
    stopCamera,
    startMic,
    stopMic,
    stopAll,
    updateVision,
    get video() {
      return video;
    },
    get cameraActive() {
      return cameraActive;
    },
    get cameraLoading() {
      return cameraLoading;
    },
    get micActive() {
      return micActive;
    },
    get micLoading() {
      return micLoading;
    },
    get latestAudio() {
      return latestAudio;
    },
    get latestFace() {
      return latestFace;
    },
    get latestHands() {
      return latestHands;
    },
  };
}
