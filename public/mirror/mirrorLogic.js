/**
 * Pure simulation, 3-sensor fusion, gesture classification, gravity droplet physics,
 * and Gemini Neon Glass response parsing for the Fogged Bathroom Mirror scene.
 *
 * Kept strictly free of DOM / WebGL / browser globals so every behavior can be
 * exhaustively unit-tested under Node (`scripts/mirror-physics.test.ts`).
 */

export const DEFAULT_GEMINI_MODEL = 'gemini-flash-lite-latest';
export const FALLBACK_GEMINI_MODEL = 'gemini-flash-latest';

export const ALLOWED_GEMINI_MODELS = Object.freeze([
  'gemini-flash-lite-latest',
  'gemini-flash-latest',
]);

export function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

/**
 * Resolve a safe evergreen Gemini model alias.
 * Never allows pinned/dated legacy model IDs to sneak in as defaults.
 */
export function resolveGeminiModel(requested) {
  if (typeof requested === 'string') {
    const trimmed = requested.trim().toLowerCase();
    if (ALLOWED_GEMINI_MODELS.includes(trimmed)) {
      return trimmed;
    }
  }
  return DEFAULT_GEMINI_MODEL;
}

/**
 * 3-Sensor Fusion: Audio Breath DSP + MediaPipe FaceLandmarker Blendshapes.
 *
 * Separates deliberate blowing/huffing onto cold glass from normal presentation speech:
 *   - Voiced speech carries concentrated harmonic energy in <350Hz with lower ZCR and higher crest spikes.
 *   - Breath ("haaaa" warm huff or "whooo" blow) has broadband turbulent mid/high air energy,
 *     smoother envelope (lower crest factor), and when face tracking is active, matches mouth
 *     funnel/pucker/open geometry + proximity to the lens.
 *
 * @param {object} input
 * @param {object|null} input.audio - { rms, lowRms, midRms, highRms, zcr, crest, noiseFloor }
 * @param {object|null} input.face  - { present, mouthX, mouthY, mouthFunnel, mouthPucker, jawOpen, proximity, yaw, pitch }
 * @param {number} [input.sensitivity=0.62] - 0..1 user sensitivity slider
 * @param {boolean} [input.manualBlow=false] - Spacebar / UI manual breath override
 * @param {boolean} [input.requireFaceGate=true] - When face is tracked, use mouth shape to suppress talking
 */
export function evaluateBreathFusion({
  audio = null,
  face = null,
  sensitivity = 0.62,
  manualBlow = false,
  requireFaceGate = true,
} = {}) {
  // Default breath target: slightly below center if no face is detected
  let originX = 0.5;
  let originY = 0.56;
  let proximity = 0.55;

  if (face && face.present) {
    // Project slightly along head yaw/pitch so blowing off-center hits that region of glass
    const yawOffset = clamp((face.yaw ?? 0) * 0.14, -0.18, 0.18);
    const pitchOffset = clamp((face.pitch ?? 0) * 0.12, -0.14, 0.14);
    originX = clamp((face.mouthX ?? 0.5) + yawOffset, 0.08, 0.92);
    originY = clamp((face.mouthY ?? 0.56) + pitchOffset, 0.1, 0.9);
    proximity = clamp(face.proximity ?? 0.55, 0.2, 1.0);
  }

  if (manualBlow) {
    return {
      blowing: true,
      intensity: 0.88,
      originX,
      originY,
      radius: lerp(0.16, 0.34, proximity),
      warmth: 0.92,
      speechRejected: false,
      reason: 'manual',
    };
  }

  if (!audio || typeof audio.rms !== 'number') {
    return {
      blowing: false,
      intensity: 0,
      originX,
      originY,
      radius: 0.22,
      warmth: 0,
      speechRejected: false,
      reason: 'no-audio',
    };
  }

  const sens = clamp(sensitivity, 0.1, 1.0);
  const floor = Math.max(0.004, audio.noiseFloor ?? 0.012);
  const threshold = floor * lerp(3.4, 1.45, sens) + lerp(0.022, 0.005, sens);

  if (audio.rms < threshold) {
    return {
      blowing: false,
      intensity: 0,
      originX,
      originY,
      radius: 0.22,
      warmth: 0,
      speechRejected: false,
      reason: 'below-floor',
    };
  }

  const low = Math.max(0, audio.lowRms ?? 0);
  const mid = Math.max(0, audio.midRms ?? 0);
  const high = Math.max(0, audio.highRms ?? 0);
  const bandSum = low + mid + high + 1e-6;
  const lowRatio = low / bandSum;
  const airRatio = (mid + high) / bandSum;
  const zcr = clamp(audio.zcr ?? 0, 0, 1);
  const crest = Math.max(1, audio.crest ?? 2.8);

  // Voiced speech detector:
  // Strong low-fundamental dominance + low ZCR + spikier waveform crest factor.
  // Warm "haaaa" breath has balanced mid/high turbulence (airRatio >= 0.38) and lower crest (< 4.6).
  // Strong "whooo" blow has either very high RMS turbulence or high ZCR (> 0.11).
  const looksLikeVoicedSpeech =
    lowRatio > 0.64 && zcr < 0.095 && crest > 3.6 && airRatio < 0.38;

  // Spectral breath score (0..1)
  const airScore = clamp((airRatio - 0.28) / 0.45, 0, 1);
  const zcrScore = clamp((zcr - 0.05) / 0.22, 0, 1);
  const smoothScore = clamp((5.4 - crest) / 2.8, 0, 1);
  let breathConfidence = 0.48 * airScore + 0.32 * zcrScore + 0.20 * smoothScore;

  // Strong direct mic puff ("blowing right onto capsule") creates broadband pressure surge
  const snr = (audio.rms - threshold) / Math.max(0.018, threshold * 2.4);
  const energyNorm = clamp(snr, 0, 1);

  if (energyNorm > 0.65 && crest < 5.0) {
    breathConfidence = Math.max(breathConfidence, 0.68);
  }

  // Face fusion gate: dramatically cuts false triggers when talking in a Google Meet
  let faceMultiplier = 1.0;
  let speechRejected = looksLikeVoicedSpeech;

  if (face && face.present && requireFaceGate) {
    const funnel = clamp(face.mouthFunnel ?? 0, 0, 1);
    const pucker = clamp(face.mouthPucker ?? 0, 0, 1);
    const jawOpen = clamp(face.jawOpen ?? 0, 0, 1);
    const blowPose = Math.max(funnel * 1.15, pucker * 1.05, jawOpen * 0.92);

    if (blowPose >= 0.16) {
      // Deliberate "O" blow or open "haaaa" huff mouth pose
      faceMultiplier = lerp(0.85, 1.35, clamp((blowPose - 0.16) / 0.45, 0, 1));
      if (blowPose > 0.32 && airRatio > 0.32) {
        speechRejected = false;
      }
    } else if (looksLikeVoicedSpeech) {
      faceMultiplier = 0.12;
      speechRejected = true;
    } else {
      // Mouth mostly closed while sound is occurring -> likely background noise or nasal speech
      faceMultiplier = 0.45;
    }

    // Leaning closer to the glass makes warm breath hit harder and denser
    faceMultiplier *= lerp(0.75, 1.25, proximity);
  }

  if (speechRejected && breathConfidence < 0.62) {
    return {
      blowing: false,
      intensity: 0,
      originX,
      originY,
      radius: lerp(0.16, 0.32, proximity),
      warmth: 0,
      speechRejected: true,
      reason: 'speech-rejected',
    };
  }

  const rawIntensity = energyNorm * (0.45 + 0.55 * breathConfidence) * faceMultiplier;
  const minActivation = lerp(0.24, 0.09, sens);
  const blowing = rawIntensity >= minActivation;
  const intensity = blowing ? clamp((rawIntensity - minActivation * 0.5) / 0.85, 0.12, 1.0) : 0;

  return {
    blowing,
    intensity,
    originX,
    originY,
    radius: lerp(0.14, 0.36, clamp(0.45 * proximity + 0.55 * intensity, 0, 1)),
    warmth: clamp(0.5 + 0.5 * intensity, 0, 1),
    speechRejected: false,
    reason: blowing ? 'breath-detected' : 'weak-signal',
  };
}

function dist2D(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

/**
 * Classify a 21-landmark MediaPipe hand into an intuitive mirror interaction tool:
 *   - 'doodle': Only index finger extended -> fine fingertip brush + stroke recording for Gemini Neon Glass
 *   - 'palm':   2+ fingers extended -> broad squeegee wipe using palm + active fingertips
 *   - 'peace':  Index + middle extended, ring + pinky curled -> optional gesture cue
 *   - 'fist':   All fingers curled -> idle (does not accidentally erase fog while gesturing!)
 *
 * Landmarks are expected in normalized screen space `[0..1, 0..1]`.
 */
export function classifyHandBrush(landmarks, prevState = null, dt = 1 / 30) {
  if (!Array.isArray(landmarks) || landmarks.length < 21) {
    return null;
  }

  const wrist = landmarks[0];
  const indexMcp = landmarks[5];
  const middleMcp = landmarks[9];
  const ringMcp = landmarks[13];
  const pinkyMcp = landmarks[17];

  const palmScale = Math.max(0.04, dist2D(wrist, middleMcp));

  const isExtended = (tipIdx, pipIdx, ratio = 1.12) => {
    const tipDist = dist2D(wrist, landmarks[tipIdx]);
    const pipDist = dist2D(wrist, landmarks[pipIdx]);
    return tipDist > pipDist * ratio && tipDist > palmScale * 1.18;
  };

  const indexOpen = isExtended(8, 6, 1.1);
  const middleOpen = isExtended(12, 10, 1.12);
  const ringOpen = isExtended(16, 14, 1.12);
  const pinkyOpen = isExtended(20, 18, 1.12);
  const openCount = (indexOpen ? 1 : 0) + (middleOpen ? 1 : 0) + (ringOpen ? 1 : 0) + (pinkyOpen ? 1 : 0);

  const palmCenter = {
    x: (wrist.x + indexMcp.x + middleMcp.x + ringMcp.x + pinkyMcp.x) * 0.2,
    y: (wrist.y + indexMcp.y + middleMcp.y + ringMcp.y + pinkyMcp.y) * 0.2,
  };

  const indexTip = { x: landmarks[8].x, y: landmarks[8].y };
  const middleTip = { x: landmarks[12].x, y: landmarks[12].y };
  const ringTip = { x: landmarks[16].x, y: landmarks[16].y };

  let mode = 'fist';
  if (indexOpen && !middleOpen && !ringOpen && !pinkyOpen) {
    mode = 'doodle';
  } else if (indexOpen && middleOpen && !ringOpen && !pinkyOpen) {
    // Check if fingers are spread in a V ("peace") vs pressed together (2-finger wipe)
    const tipSep = dist2D(indexTip, middleTip) / palmScale;
    mode = tipSep > 0.42 ? 'peace' : 'palm';
  } else if (openCount >= 2) {
    mode = 'palm';
  }

  const primary = mode === 'doodle' ? indexTip : palmCenter;
  const safeDt = Math.max(1 / 120, Math.min(0.2, dt || 1 / 30));
  const prevPrimary = prevState ? prevState.primary : primary;
  const speed = dist2D(primary, prevPrimary) / safeDt; // normalized screen widths / sec

  // Fast swipes leave slight realistic damp streaks; slow deliberate wipes clear squeaky-clean
  const speedNorm = clamp(speed / 2.2, 0, 1);
  const clearStrength = mode === 'doodle' ? 0.96 : lerp(0.95, 0.56, speedNorm);
  const streakAmount = mode === 'doodle' ? 0.15 : lerp(0.18, 0.72, speedNorm);

  // Build swept brush stamps for the GPU condensation buffer
  const brushes = [];
  if (mode === 'doodle') {
    const r = clamp(palmScale * 0.14, 0.013, 0.026);
    brushes.push({
      x0: prevPrimary.x,
      y0: prevPrimary.y,
      x1: indexTip.x,
      y1: indexTip.y,
      radius: r,
      strength: clearStrength,
      streak: streakAmount,
      isDoodle: true,
    });
  } else if (mode === 'palm') {
    const palmRadius = clamp(palmScale * 0.58, 0.055, 0.155);
    brushes.push({
      x0: prevPrimary.x,
      y0: prevPrimary.y,
      x1: palmCenter.x,
      y1: palmCenter.y,
      radius: palmRadius,
      strength: clearStrength,
      streak: streakAmount,
      isDoodle: false,
    });
    // Add finger-pad sub-brushes so the wipe silhouette looks organic like real fingers on glass
    const fingerR = palmRadius * 0.42;
    const prevFingers = prevState?.fingerTips ?? [indexTip, middleTip, ringTip];
    const currFingers = [indexTip, middleTip, ringTip];
    for (let i = 0; i < currFingers.length; i++) {
      brushes.push({
        x0: prevFingers[i].x,
        y0: prevFingers[i].y,
        x1: currFingers[i].x,
        y1: currFingers[i].y,
        radius: fingerR,
        strength: clearStrength * 0.9,
        streak: streakAmount * 1.15,
        isDoodle: false,
      });
    }
  }

  return {
    mode,
    primary,
    palmCenter,
    palmScale,
    speed,
    fingerTips: [indexTip, middleTip, ringTip],
    brushes,
  };
}

/**
 * Gravity-driven refractive water beads that form on saturated glass or along
 * freshly wiped meniscus ridges, hang by surface tension, then trickle downward
 * carving thin glossy trails through the condensation.
 */
export class DropletSystem {
  constructor(maxDroplets = 72) {
    this.maxDroplets = maxDroplets;
    this.droplets = [];
    this.nextSeed = 1337;
  }

  _rand() {
    // Deterministic LCG so unit tests and headless renders are reproducible
    this.nextSeed = (this.nextSeed * 1664525 + 1013904223) >>> 0;
    return this.nextSeed / 4294967296;
  }

  /**
   * @param {number} x
   * @param {number} y
   * @param {number} [radius=0.0085]
   * @param {number|null} [hangTime=null]
   */
  spawn(x, y, radius = 0.0085, hangTime = null) {
    const cx = clamp(x, 0.02, 0.98);
    const cy = clamp(y, 0.02, 0.96);
    const r = clamp(radius, 0.0045, 0.019);

    // Coalesce with a very close existing droplet for natural water bead merging
    for (let i = 0; i < this.droplets.length; i++) {
      const d = this.droplets[i];
      const dist = Math.hypot(d.x - cx, d.y - cy);
      if (dist < (d.radius + r) * 1.55) {
        d.radius = Math.min(0.021, Math.hypot(d.radius, r * 0.85));
        d.hang = Math.max(0, d.hang - 0.35);
        d.mass = d.radius * d.radius * 12000;
        return d;
      }
    }

    if (this.droplets.length >= this.maxDroplets) {
      // Recycle oldest small droplet
      this.droplets.shift();
    }

    const drop = {
      x: cx,
      y: cy,
      prevX: cx,
      prevY: cy,
      radius: r,
      vy: 0,
      vx: 0,
      hang: hangTime ?? lerp(0.15, 1.35, this._rand()),
      wobblePhase: this._rand() * Math.PI * 2,
      mass: r * r * 12000,
      sliding: false,
    };
    this.droplets.push(drop);
    return drop;
  }

  clear() {
    this.droplets.length = 0;
  }

  /**
   * Advance droplet physics and return swept clear-trail segments for sliding beads.
   * @param {number} dt - seconds
   * @param {number} globalFog - approximate average fog 0..1 (higher fog feeds droplets!)
   */
  step(dt, globalFog = 0.4) {
    const safeDt = clamp(dt, 0.001, 0.05);
    const trails = [];

    for (let i = this.droplets.length - 1; i >= 0; i--) {
      const d = this.droplets[i];
      d.prevX = d.x;
      d.prevY = d.y;

      if (d.hang > 0) {
        d.hang -= safeDt * (0.7 + globalFog * 0.8 + d.mass * 0.3);
        d.sliding = false;
        continue;
      }

      d.sliding = true;
      // Gravity vs glass surface tension stick-slip
      const gravity = 0.24 * (0.55 + d.mass * 0.9);
      const drag = 1.85;
      d.vy += (gravity - d.vy * drag) * safeDt;
      d.vy = clamp(d.vy, 0.015, 0.34);

      d.wobblePhase += safeDt * (4.5 + d.vy * 14);
      const meander = Math.sin(d.wobblePhase) * 0.012 * safeDt;
      d.x = clamp(d.x + meander, 0.01, 0.99);
      d.y += d.vy * safeDt;

      // Droplets lose tiny volume into their wet trail, or grow slightly if fog is thick
      const radiusDelta = (globalFog > 0.35 ? 0.00035 : -0.00075) * safeDt;
      d.radius = clamp(d.radius + radiusDelta, 0.003, 0.022);
      d.mass = d.radius * d.radius * 12000;

      trails.push({
        x0: d.prevX,
        y0: d.prevY,
        x1: d.x,
        y1: d.y,
        radius: d.radius * 0.92,
        strength: 0.88,
        streak: 0.45,
        isDoodle: false,
      });

      if (d.y > 1.03 || d.radius <= 0.0031) {
        this.droplets.splice(i, 1);
      }
    }

    return trails;
  }
}

/**
 * Parse and sanitize the structured JSON returned by Gemini Neon Glass
 * (`gemini-flash-lite-latest` / `gemini-flash-latest`).
 *
 * Guarantees valid normalized `[0..1]` vector paths, shapes, labels, and color palette
 * even if the model wraps JSON in markdown fences or omits optional fields.
 */
export function parseNeonGlassResponse(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    return null;
  }

  // Strip optional ```json ... ``` fencing
  let cleaned = rawText.trim();
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }

  // Extract outermost JSON object if stray prose surrounds it
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    cleaned = cleaned.slice(firstBrace, lastBrace + 1);
  }

  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== 'object') return null;

  const validPalettes = new Set(['cyan', 'magenta', 'lime', 'amber', 'ice']);
  const palette = validPalettes.has(parsed.palette) ? parsed.palette : 'cyan';

  const paths = [];
  if (Array.isArray(parsed.paths)) {
    for (const entry of parsed.paths.slice(0, 28)) {
      if (!entry || !Array.isArray(entry.points) || entry.points.length < 2) continue;
      const pts = [];
      for (const p of entry.points.slice(0, 64)) {
        if (Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1])) {
          pts.push([clamp(p[0], 0.02, 0.98), clamp(p[1], 0.02, 0.98)]);
        } else if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) {
          pts.push([clamp(p.x, 0.02, 0.98), clamp(p.y, 0.02, 0.98)]);
        }
      }
      if (pts.length >= 2) {
        paths.push({
          points: pts,
          closed: Boolean(entry.closed),
          color: validPalettes.has(entry.color) ? entry.color : palette,
          width: clamp(Number(entry.width) || 1.0, 0.5, 2.5),
        });
      }
    }
  }

  const labels = [];
  if (Array.isArray(parsed.labels)) {
    for (const lbl of parsed.labels.slice(0, 10)) {
      if (!lbl || typeof lbl.text !== 'string' || !lbl.text.trim()) continue;
      labels.push({
        text: lbl.text.trim().slice(0, 48),
        x: clamp(Number(lbl.x) || 0.5, 0.08, 0.92),
        y: clamp(Number(lbl.y) || 0.25, 0.08, 0.92),
        size: clamp(Number(lbl.size) || 1.0, 0.65, 2.2),
        color: validPalettes.has(lbl.color) ? lbl.color : palette,
      });
    }
  }

  const title = typeof parsed.title === 'string' ? parsed.title.trim().slice(0, 56) : '';
  const caption = typeof parsed.caption === 'string' ? parsed.caption.trim().slice(0, 110) : '';

  if (paths.length === 0 && labels.length === 0 && !title) {
    return null;
  }

  return {
    title,
    caption,
    palette,
    paths,
    labels,
  };
}

/**
 * Local fallback Neon Ink beautifier (Chaikin corner-cutting smooth) so users can
 * immediately preview Neon Glass stroke ignition even before entering a Gemini API key.
 */
export function smoothDoodleToNeon(strokes, palette = 'cyan') {
  if (!Array.isArray(strokes) || strokes.length === 0) {
    return null;
  }

  const chaikin = (pts, iterations = 2) => {
    let curr = pts;
    for (let it = 0; it < iterations; it++) {
      if (curr.length < 3) break;
      const next = [curr[0]];
      for (let i = 0; i < curr.length - 1; i++) {
        const a = curr[i];
        const b = curr[i + 1];
        next.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]]);
        next.push([0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]);
      }
      next.push(curr[curr.length - 1]);
      curr = next;
    }
    return curr;
  };

  const paths = [];
  for (const stroke of strokes.slice(-18)) {
    if (!Array.isArray(stroke) || stroke.length < 2) continue;
    // Downsample slightly before Chaikin smoothing
    const sampled = [stroke[0]];
    for (let i = 1; i < stroke.length; i++) {
      const prev = sampled[sampled.length - 1];
      if (Math.hypot(stroke[i][0] - prev[0], stroke[i][1] - prev[1]) > 0.012) {
        sampled.push(stroke[i]);
      }
    }
    if (sampled.length < 2) sampled.push(stroke[stroke.length - 1]);
    paths.push({
      points: chaikin(sampled, 2),
      closed: false,
      color: palette,
      width: 1.25,
    });
  }

  if (paths.length === 0) return null;

  return {
    title: 'Neon Glass Ink',
    caption: 'Local trace preview · Add a Gemini API key in Controls for AI sketch recognition',
    palette,
    paths,
    labels: [],
  };
}
