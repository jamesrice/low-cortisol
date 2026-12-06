/**
 * Phase 2 — Gemini Neon Glass Multimodal Sketch Enhancer & Wipe-to-Reveal Generator.
 *
 * Uses official evergreen Gemini API aliases so you never have to worry about model deprecation:
 *   - Default:  `gemini-flash-lite-latest` (fastest, cheapest, ultra-low latency)
 *   - Optional: `gemini-flash-latest`      (automatic fallback & higher-reasoning mode)
 *
 * API Key hygiene:
 *   - Stored strictly in browser localStorage (`lc_gemini_api_key`) for static Cloudflare Workers hosting.
 *   - Sent directly from browser to `https://generativelanguage.googleapis.com/v1beta/models/...`.
 */

import {
  DEFAULT_GEMINI_MODEL,
  FALLBACK_GEMINI_MODEL,
  parseNeonGlassResponse,
  resolveGeminiModel,
  smoothDoodleToNeon,
} from './mirrorLogic.js';

const STORAGE_KEY_API = 'lc_gemini_api_key';
const STORAGE_KEY_MODEL = 'lc_gemini_model';

export const NEON_PALETTES = Object.freeze({
  cyan: { core: '#e8feff', mid: '#38f2ff', glow: '#00a8ff', accent: '#7ce8ff' },
  magenta: { core: '#fff0fb', mid: '#ff52d9', glow: '#b81dff', accent: '#ff9ae8' },
  lime: { core: '#f6ffe8', mid: '#a8ff35', glow: '#28d840', accent: '#c9ff7a' },
  amber: { core: '#fff9e6', mid: '#ffbe3d', glow: '#ff6a00', accent: '#ffd67a' },
  ice: { core: '#f4faff', mid: '#9fd8ff', glow: '#3b82f6', accent: '#cde8ff' },
});

export function getSavedApiKey() {
  try {
    return (window.localStorage.getItem(STORAGE_KEY_API) || '').trim();
  } catch {
    return '';
  }
}

export function setSavedApiKey(key) {
  try {
    const trimmed = (key || '').trim();
    if (trimmed) {
      window.localStorage.setItem(STORAGE_KEY_API, trimmed);
    } else {
      window.localStorage.removeItem(STORAGE_KEY_API);
    }
  } catch {}
}

export function getSavedModel() {
  try {
    return resolveGeminiModel(window.localStorage.getItem(STORAGE_KEY_MODEL));
  } catch {
    return DEFAULT_GEMINI_MODEL;
  }
}

export function setSavedModel(model) {
  const resolved = resolveGeminiModel(model);
  try {
    window.localStorage.setItem(STORAGE_KEY_MODEL, resolved);
  } catch {}
  return resolved;
}

/**
 * Render the user's recorded finger-doodle strokes onto a crisp 512x288 high-contrast
 * offscreen canvas (and optionally blend a soft thumbnail of the mirror stage) so Gemini
 * can read the sketch with ultra-low token cost and sub-second latency.
 */
export function buildDoodleSnapshotBase64(strokes, sourceCanvas = null) {
  const w = 512;
  const h = 288;
  const off = document.createElement('canvas');
  off.width = w;
  off.height = h;
  const ctx = off.getContext('2d');

  ctx.fillStyle = '#070b12';
  ctx.fillRect(0, 0, w, h);

  // Faint mirror background context (gives spatial grounding without distracting from the doodle)
  if (sourceCanvas) {
    ctx.save();
    ctx.globalAlpha = 0.24;
    ctx.drawImage(sourceCanvas, 0, 0, w, h);
    ctx.restore();
  }

  // Crisp bright white strokes representing what the user wiped into the fog
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 7;

  for (const stroke of strokes) {
    if (!stroke || stroke.length < 2) continue;
    ctx.beginPath();
    ctx.moveTo(stroke[0][0] * w, stroke[0][1] * h);
    for (let i = 1; i < stroke.length; i++) {
      ctx.lineTo(stroke[i][0] * w, stroke[i][1] * h);
    }
    ctx.stroke();
  }

  const dataUrl = off.toDataURL('image/jpeg', 0.82);
  return dataUrl.split(',')[1] || '';
}

async function callGeminiGenerate({ apiKey, model, parts }) {
  const resolvedModel = resolveGeminiModel(model);
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    resolvedModel
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const body = {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      temperature: 0.35,
      maxOutputTokens: 900,
      responseMimeType: 'application/json',
    },
  };

  const t0 = performance.now();
  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    const err = new Error(`Gemini API ${resp.status}: ${errText.slice(0, 180)}`);
    err.status = resp.status;
    throw err;
  }

  const json = await resp.json();
  const latencyMs = Math.round(performance.now() - t0);
  const text = json?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('\n') || '';
  return { text, modelUsed: resolvedModel, latencyMs };
}

async function callWithEvergreenFallback({ apiKey, preferredModel, parts }) {
  const primary = resolveGeminiModel(preferredModel);
  try {
    return await callGeminiGenerate({ apiKey, model: primary, parts });
  } catch (err) {
    // Only auto-fallback if the primary alias isn't available (404 / 400 / 503); don't retry bad keys (401/403)
    const fallback = primary === DEFAULT_GEMINI_MODEL ? FALLBACK_GEMINI_MODEL : DEFAULT_GEMINI_MODEL;
    if (err && (err.status === 404 || err.status === 503 || err.status === 429)) {
      return await callGeminiGenerate({ apiKey, model: fallback, parts });
    }
    throw err;
  }
}

const SKETCH_SYSTEM_PROMPT = `You are "Gemini Neon Glass", an ultra-fast live presentation visual enhancer.
The user wiped a rough finger-drawing or word into a fogged-up bathroom mirror camera during a Google Meet presentation (white strokes on dark background).
Recognize what they sketched (e.g. flowchart, arrow, star, heart, chart, lightbulb, word, box, checkmark, question mark, logo, smiley, architecture diagram, etc.) and transform it into a CRISP, clean, geometric luminous neon vector graphic placed in the SAME approximate region [0..1, 0..1] of the frame.

Return ONLY valid JSON matching this schema:
{
  "title": "Short 2-4 word recognition label",
  "caption": "Optional crisp 1-line presentation callout (<= 60 chars)",
  "palette": "cyan" | "magenta" | "lime" | "amber" | "ice",
  "paths": [
    {
      "points": [[x, y], [x, y], ...],
      "closed": false,
      "color": "cyan",
      "width": 1.2
    }
  ],
  "labels": [
    { "text": "Short label", "x": 0.5, "y": 0.25, "size": 1.1, "color": "cyan" }
  ]
}

Rules:
- All x, y coordinates MUST be normalized floats between 0.05 and 0.95 (0,0 = top-left, 1,1 = bottom-right).
- Keep paths clean, iconic, minimal (3 to 14 paths max, smooth geometric vertices — never noisy scribbles).
- If they wrote a word or number, include it cleanly in "labels" plus an underline/frame path around it!
- Keep response compact for minimum latency.`;

/**
 * Snap a fogged-mirror finger doodle into glowing Neon Glass vector graphics via Gemini.
 * Falls back gracefully to local Chaikin neon smoothing when no API key is configured.
 */
export async function enhanceMirrorDoodle({ strokes, sourceCanvas, apiKey, model, mirrorOutput = false }) {
  if (!strokes || strokes.length === 0) {
    return {
      graphic: null,
      mode: 'empty',
      latencyMs: 0,
      modelUsed: resolveGeminiModel(model),
    };
  }

  const trimmedKey = (apiKey || '').trim();
  if (!trimmedKey) {
    return {
      graphic: smoothDoodleToNeon(strokes, 'cyan'),
      mode: 'local-preview',
      latencyMs: 0,
      modelUsed: 'local-preview',
    };
  }

  const base64 = buildDoodleSnapshotBase64(strokes, sourceCanvas);
  const { text, modelUsed, latencyMs } = await callWithEvergreenFallback({
    apiKey: trimmedKey,
    preferredModel: model,
    parts: [
      { text: SKETCH_SYSTEM_PROMPT },
      { inlineData: { mimeType: 'image/jpeg', data: base64 } },
    ],
  });

  const graphic = parseNeonGlassResponse(text) || smoothDoodleToNeon(strokes, 'cyan');
  return {
    graphic,
    mode: 'gemini',
    latencyMs,
    modelUsed,
    mirrorOutput,
  };
}

/**
 * Generate a glowing Neon Presentation Card from a short text prompt
 * (perfect for "Wipe-to-Reveal": blow fog onto the mirror, then wipe your hand to reveal the slide!).
 */
export async function generateRevealGraphic({ prompt, apiKey, model }) {
  const topic = (prompt || '').trim();
  if (!topic) return null;

  const trimmedKey = (apiKey || '').trim();
  if (!trimmedKey) {
    // Clean instant local neon card when no API key is set yet
    return {
      graphic: {
        title: topic.slice(0, 42),
        caption: 'Wipe the mirror to reveal · Add Gemini API key for AI diagrams',
        palette: 'cyan',
        paths: [
          {
            points: [
              [0.18, 0.28],
              [0.82, 0.28],
              [0.82, 0.72],
              [0.18, 0.72],
            ],
            closed: true,
            color: 'cyan',
            width: 1.4,
          },
          {
            points: [
              [0.24, 0.62],
              [0.76, 0.62],
            ],
            closed: false,
            color: 'magenta',
            width: 1.0,
          },
        ],
        labels: [{ text: topic.slice(0, 32), x: 0.5, y: 0.46, size: 1.55, color: 'cyan' }],
      },
      mode: 'local-preview',
      latencyMs: 0,
      modelUsed: 'local-preview',
    };
  }

  const revealPrompt = `Create a sleek, high-impact minimalist neon glass diagram/callout card for a live Google Meet presentation on the topic: "${topic}".
Leave the center-bottom slightly open for the presenter's face if helpful, or frame a bold iconic visual (chart, 3-node diagram, bold metric badge, or glowing frame).
Return ONLY valid JSON with:
{
  "title": "Short title",
  "caption": "Punchy takeaway <= 60 chars",
  "palette": "cyan" | "magenta" | "lime" | "amber" | "ice",
  "paths": [{ "points": [[x,y],...], "closed": false, "color": "cyan", "width": 1.3 }],
  "labels": [{ "text": "Short text", "x": 0.5, "y": 0.25, "size": 1.3, "color": "cyan" }]
}
Coordinates normalized 0.08..0.92. Max 10 clean paths, max 4 crisp labels.`;

  const { text, modelUsed, latencyMs } = await callWithEvergreenFallback({
    apiKey: trimmedKey,
    preferredModel: model,
    parts: [{ text: revealPrompt }],
  });

  const graphic = parseNeonGlassResponse(text);
  return {
    graphic,
    mode: 'gemini',
    latencyMs,
    modelUsed,
  };
}

/**
 * Draw a luminous Neon Glass vector graphic onto a 2D canvas (either the floating glass overlay
 * OR the behind-the-fog reveal texture!). Supports smooth animated draw-in progress [0..1].
 */
export function drawNeonGraphicToCanvas(ctx, graphic, w, h, progress = 1.0, timeSec = 0) {
  ctx.clearRect(0, 0, w, h);
  if (!graphic) return;

  const p = Math.max(0, Math.min(1, progress));
  const pulse = 0.94 + 0.06 * Math.sin(timeSec * 3.2);

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // 1. Draw glowing neon vector paths with progressive stroke reveal
  const totalPaths = graphic.paths?.length || 0;
  for (let i = 0; i < totalPaths; i++) {
    const path = graphic.paths[i];
    const pts = path.points;
    if (!pts || pts.length < 2) continue;

    const pal = NEON_PALETTES[path.color] || NEON_PALETTES[graphic.palette] || NEON_PALETTES.cyan;
    const pathStart = (i / Math.max(1, totalPaths)) * 0.6;
    const localP = Math.max(0, Math.min(1, (p - pathStart) / 0.4));
    if (localP <= 0.01) continue;

    const drawPts = path.closed ? [...pts, pts[0]] : pts;
    const totalSegs = drawPts.length - 1;
    const segBudget = localP * totalSegs;

    const tracePath = () => {
      ctx.beginPath();
      ctx.moveTo(drawPts[0][0] * w, drawPts[0][1] * h);
      for (let s = 0; s < totalSegs; s++) {
        if (s + 1 <= segBudget) {
          ctx.lineTo(drawPts[s + 1][0] * w, drawPts[s + 1][1] * h);
        } else if (s < segBudget) {
          const frac = segBudget - s;
          const nx = drawPts[s][0] + (drawPts[s + 1][0] - drawPts[s][0]) * frac;
          const ny = drawPts[s][1] + (drawPts[s + 1][1] - drawPts[s][1]) * frac;
          ctx.lineTo(nx * w, ny * h);
          break;
        }
      }
    };

    const baseWidth = Math.max(2.2, (w / 420) * (path.width || 1.1));

    // Outer additive halo
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = pal.glow;
    ctx.globalAlpha = 0.28 * pulse;
    ctx.lineWidth = baseWidth * 5.2;
    tracePath();
    ctx.stroke();

    // Mid electric neon tube
    ctx.strokeStyle = pal.mid;
    ctx.globalAlpha = 0.78 * pulse;
    ctx.lineWidth = baseWidth * 2.1;
    tracePath();
    ctx.stroke();

    // White-hot inner plasma core
    ctx.strokeStyle = pal.core;
    ctx.globalAlpha = 0.96;
    ctx.lineWidth = baseWidth * 0.85;
    tracePath();
    ctx.stroke();
    ctx.restore();
  }

  // 2. Draw crisp glowing neon typographic labels
  const labelAlpha = Math.max(0, Math.min(1, (p - 0.35) / 0.45));
  if (labelAlpha > 0.01 && Array.isArray(graphic.labels)) {
    for (const lbl of graphic.labels) {
      const pal = NEON_PALETTES[lbl.color] || NEON_PALETTES[graphic.palette] || NEON_PALETTES.cyan;
      const fontPx = Math.round(Math.max(16, (w / 42) * (lbl.size || 1.0)));
      ctx.save();
      ctx.font = `600 ${fontPx}px -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const lx = lbl.x * w;
      const ly = lbl.y * h;

      // Soft dark backing halo for readability over bright webcam backgrounds
      ctx.globalAlpha = labelAlpha * 0.42;
      ctx.lineWidth = fontPx * 0.24;
      ctx.strokeStyle = '#040912';
      ctx.strokeText(lbl.text, lx, ly);

      // Outer neon bloom
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = labelAlpha * 0.65 * pulse;
      ctx.shadowColor = pal.glow;
      ctx.shadowBlur = fontPx * 0.55;
      ctx.fillStyle = pal.mid;
      ctx.fillText(lbl.text, lx, ly);

      // Crisp core text
      ctx.shadowBlur = 0;
      ctx.globalAlpha = labelAlpha * 0.96;
      ctx.fillStyle = pal.core;
      ctx.fillText(lbl.text, lx, ly);
      ctx.restore();
    }
  }

  ctx.restore();
}
