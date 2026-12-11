import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  LOW_CORTISOL_SCENES,
  wrapGalleryOffset,
  type LowCortisolSceneId,
} from './sceneCatalog';

export interface SceneGalleryProps {
  initialSceneId?: LowCortisolSceneId;
  onEnterScene: (id: LowCortisolSceneId) => void;
}

const TOTAL = LOW_CORTISOL_SCENES.length;
const DRAG_THRESHOLD_PX = 8;

function mod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

export function SceneGallery({ initialSceneId = 'moss', onEnterScene }: SceneGalleryProps) {
  const initialIdx = Math.max(
    0,
    LOW_CORTISOL_SCENES.findIndex((s) => s.id === initialSceneId)
  );

  // React state only updates when the snapped focused scene index changes or user interacts
  const [focusedIndex, setFocusedIndex] = useState<number>(initialIdx);
  const [hasInteracted, setHasInteracted] = useState<boolean>(false);
  const [enteringId, setEnteringId] = useState<LowCortisolSceneId | null>(null);

  // Continuous physics refs updated at 60fps directly on DOM nodes (zero React re-renders per frame)
  const stageRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Array<HTMLDivElement | null>>([]);
  const backdropRefs = useRef<Array<HTMLImageElement | null>>([]);
  const foregroundRefs = useRef<Array<HTMLImageElement | null>>([]);
  const titleRefs = useRef<Array<HTMLDivElement | null>>([]);
  const noteRef = useRef<HTMLParagraphElement | null>(null);
  const noteHoveredRef = useRef<boolean>(false);
  const noteHoverSmoothRef = useRef<number>(0);

  const posRef = useRef<number>(initialIdx);
  const targetRef = useRef<number>(initialIdx);
  const velRef = useRef<number>(0);
  const draggingRef = useRef<boolean>(false);
  const dragMovedRef = useRef<boolean>(false);
  const dragStartXRef = useRef<number>(0);
  const dragLastXRef = useRef<number>(0);
  const dragLastTimeRef = useRef<number>(0);
  const dragVelocityRef = useRef<number>(0);
  const wheelSnapTimerRef = useRef<number | null>(null);

  // Pointer parallax normalized [-1, 1] with smooth spring follow
  const pointerTargetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const pointerSmoothRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const hoverFocusedRef = useRef<boolean>(false);
  const hoverSmoothRef = useRef<number>(0);
  const lastReportedFocusRef = useRef<number>(initialIdx);

  const stepBy = useCallback((delta: number) => {
    setHasInteracted(true);
    targetRef.current = Math.round(targetRef.current) + delta;
  }, []);

  const jumpToIndex = useCallback((index: number) => {
    setHasInteracted(true);
    const currentWrapped = mod(posRef.current, TOTAL);
    const diff = wrapGalleryOffset(index, currentWrapped, TOTAL);
    targetRef.current = posRef.current + diff;
  }, []);

  const launchScene = useCallback(
    (id: LowCortisolSceneId) => {
      if (enteringId) return;
      setEnteringId(id);
      window.setTimeout(() => {
        onEnterScene(id);
      }, 240);
    },
    [enteringId, onEnterScene]
  );

  // 60fps spring-driven focus-stage drift + 3-layer parallax compositor loop
  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let lastMs = performance.now();

    const frame = (nowMs: number) => {
      rafId = window.requestAnimationFrame(frame);
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) / 1000));
      lastMs = nowMs;
      const t = nowMs * 0.001;

      // 1. Advance continuous scroll position with critically-damped spring
      if (!draggingRef.current) {
        if (prefersReduced) {
          posRef.current = targetRef.current;
          velRef.current = 0;
        } else {
          const displacement = targetRef.current - posRef.current;
          const stiffness = 68;
          const damping = 15.2;
          const accel = displacement * stiffness - velRef.current * damping;
          velRef.current += accel * dt;
          posRef.current += velRef.current * dt;
          if (Math.abs(displacement) < 0.0004 && Math.abs(velRef.current) < 0.0004) {
            posRef.current = targetRef.current;
            velRef.current = 0;
          }
        }
      }

      // 2. Smooth pointer parallax & hover lift
      const ptrEase = prefersReduced ? 1 : 1 - Math.exp(-dt * 7.5);
      pointerSmoothRef.current.x += (pointerTargetRef.current.x - pointerSmoothRef.current.x) * ptrEase;
      pointerSmoothRef.current.y += (pointerTargetRef.current.y - pointerSmoothRef.current.y) * ptrEase;
      const hoverTarget = hoverFocusedRef.current ? 1 : 0;
      hoverSmoothRef.current += (hoverTarget - hoverSmoothRef.current) * (1 - Math.exp(-dt * 8));

      const px = prefersReduced ? 0 : pointerSmoothRef.current.x;
      const py = prefersReduced ? 0 : pointerSmoothRef.current.y;
      const hover = hoverSmoothRef.current;

      // Subtle wispy mouse-reactive motion + occasional atmospheric mist fade on the intro note
      const noteEl = noteRef.current;
      if (noteEl) {
        const noteHoverTarget = noteHoveredRef.current ? 1 : 0;
        noteHoverSmoothRef.current += (noteHoverTarget - noteHoverSmoothRef.current) * (1 - Math.exp(-dt * 9));
        const nh = noteHoverSmoothRef.current;

        if (prefersReduced) {
          noteEl.style.transform = 'translate3d(0, 0, 0)';
          noteEl.style.opacity = '0.88';
          noteEl.style.filter = 'none';
        } else {
          // Gentle pointer breeze + slow organic drift; stabilizes cleanly when hovered to read/click links
          const breezeX = -px * 11 * (1 - nh * 0.65) + Math.sin(t * 0.38) * 3.2 * (1 - nh);
          const breezeY = -py * 6.5 * (1 - nh * 0.65) + Math.cos(t * 0.31) * 2.0 * (1 - nh);
          // Occasional slow mist exhale (mostly luminous ~0.92, gently dipping to ~0.64 every ~11s)
          const mistWave = 0.5 + 0.5 * Math.sin(t * 0.54 + Math.sin(t * 0.19) * 1.4);
          const occasionalFade = Math.pow(mistWave, 2.2);
          const pointerWake = Math.min(1, Math.hypot(px, py) * 0.45);
          const baseOpacity = 0.64 + occasionalFade * 0.26 + pointerWake * 0.08;
          const finalOpacity = baseOpacity + (1 - baseOpacity) * nh;
          const wispBlur = Math.max(0, (1 - occasionalFade) * 0.42 * (1 - nh));

          noteEl.style.transform = `translate3d(${breezeX.toFixed(2)}px, ${breezeY.toFixed(2)}px, 0)`;
          noteEl.style.opacity = Math.min(1, finalOpacity).toFixed(4);
          noteEl.style.filter = wispBlur > 0.08 ? `blur(${wispBlur.toFixed(2)}px)` : 'none';
        }
      }

      // 3. Report focused scene index changes cleanly (only when snapped nearest changes)
      const nearestIdx = mod(Math.round(posRef.current), TOTAL);
      if (nearestIdx !== lastReportedFocusRef.current) {
        lastReportedFocusRef.current = nearestIdx;
        setFocusedIndex(nearestIdx);
      }

      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const isCompact = vw < 720;
      const spacingX = isCompact ? Math.max(vw * 0.78, 300) : Math.min(vw * 0.44, 620);

      // Instantaneous horizontal drift velocity feeds 3-layer shear separation during glide!
      const driftShear = prefersReduced ? 0 : Math.max(-1.4, Math.min(1.4, velRef.current * 0.24));

      // 4. Position every floating 3-layer composition in open space
      for (let i = 0; i < TOTAL; i++) {
        const el = itemRefs.current[i];
        if (!el) continue;

        const offset = wrapGalleryOffset(i, mod(posRef.current, TOTAL), TOTAL);
        const absOff = Math.abs(offset);

        // Hide distant wraps cleanly so GPU only composites visible depth pieces
        if (absOff > 2.65) {
          el.style.opacity = '0';
          el.style.visibility = 'hidden';
          el.style.pointerEvents = 'none';
          continue;
        }

        const scene = LOW_CORTISOL_SCENES[i];
        const focusWeight = Math.max(0, 1 - Math.min(1, absOff));
        const smoothFocus = focusWeight * focusWeight * (3 - 2 * focusWeight);

        // Non-linear spatial spread: hero breathes generously in center, neighbors drift gently in peripheral depth
        const sign = offset < 0 ? -1 : 1;
        const curvedOff = sign * Math.pow(absOff, 0.92);
        const x = curvedOff * spacingX;

        // Subtle organic vertical wave (so neighbors float organically rather than sitting on a rigid carousel track!)
        const organicArcY = Math.sin(offset * 1.15) * (isCompact ? 18 : 28) + absOff * absOff * (isCompact ? 8 : 14);

        // Depth recession
        const z = -absOff * (isCompact ? 160 : 240);
        const scale = 1 - Math.min(1, absOff * 0.36) * 0.72;
        const opacity = absOff < 0.02 ? 1 : Math.max(0, 1 - Math.pow(absOff / 2.45, 1.32));
        const zIndex = Math.round(50 - absOff * 16);

        // Subtle 3D tilt responding to pointer only when centered
        const rotY = px * 7.5 * smoothFocus - offset * 8.5;
        const rotX = -py * 5.2 * smoothFocus;

        el.style.visibility = 'visible';
        el.style.opacity = opacity.toFixed(4);
        el.style.zIndex = String(zIndex);
        el.style.pointerEvents = absOff < 1.55 ? 'auto' : 'none';
        el.style.transform = `translate3d(${x.toFixed(2)}px, ${organicArcY.toFixed(2)}px, ${z.toFixed(2)}px) scale(${scale.toFixed(4)}) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg)`;

        // --- 3 SEPARATED FLOATING LAYERS (holding together with organic phase drift & differential parallax) ---
        const phase = i * 1.37;
        const floatAmp = prefersReduced ? 0 : (isCompact ? 4 : 6.5) * (0.45 + 0.55 * smoothFocus);
        const bgFloatY = Math.sin(t * 0.72 + phase) * floatAmp * 0.65;
        const fgFloatY = Math.sin(t * 0.86 + phase + 1.15) * floatAmp;
        const titleFloatY = Math.sin(t * 0.78 + phase + 2.2) * floatAmp * 0.45;

        const hoverLift = smoothFocus * hover;
        const parallaxX = px * (isCompact ? 14 : 34) * (0.35 + 0.65 * smoothFocus);
        const parallaxY = py * (isCompact ? 10 : 22) * (0.35 + 0.65 * smoothFocus);

        // Layer 1: Backdrop (rear plane, lags slightly during drift, slowest parallax)
        const bgEl = backdropRefs.current[i];
        if (bgEl) {
          const bgX = -parallaxX * 0.45 - driftShear * 34 - offset * 20;
          const bgY = -parallaxY * 0.42 + bgFloatY;
          const bgZ = -65 - hoverLift * 18;
          const bgScale = 1.0 + hoverLift * 0.015;
          const bgBlur = absOff > 0.25 ? Math.min(7, (absOff - 0.25) * 3.4) : 0;
          bgEl.style.transform = `translate3d(${bgX.toFixed(2)}px, ${bgY.toFixed(2)}px, ${bgZ.toFixed(2)}px) scale(${bgScale.toFixed(4)})`;
          bgEl.style.filter = bgBlur > 0.15 ? `blur(${bgBlur.toFixed(2)}px) brightness(${(1 - absOff * 0.14).toFixed(3)})` : 'none';
        }

        // Layer 2: Foreground (mid-front plane, breaks past backdrop edges, 1.0x parallax + hover elevation)
        const fgEl = foregroundRefs.current[i];
        if (fgEl) {
          const fgBaseScale = scene.gallery.foregroundScale ?? 1.06;
          const fgBaseY = (scene.gallery.foregroundOffsetY ?? 0) * (vh < 720 ? 0.65 : 1);
          const fgX = parallaxX * 0.85 + driftShear * 18 + offset * 14;
          const fgY = parallaxY * 0.78 + fgFloatY + fgBaseY - hoverLift * 7;
          const fgZ = 52 + hoverLift * 28;
          const fgScale = fgBaseScale + hoverLift * 0.038;
          const fgBlur = absOff > 0.4 ? Math.min(5, (absOff - 0.4) * 2.6) : 0;
          fgEl.style.transform = `translate3d(${fgX.toFixed(2)}px, ${fgY.toFixed(2)}px, ${fgZ.toFixed(2)}px) scale(${fgScale.toFixed(4)})`;
          const dropShadow = `drop-shadow(0 ${(24 + hoverLift * 14).toFixed(0)}px ${(34 + hoverLift * 16).toFixed(0)}px rgba(0, 0, 0, ${(0.58 + hoverLift * 0.14).toFixed(2)}))`;
          fgEl.style.filter = fgBlur > 0.15 ? `${dropShadow} blur(${fgBlur.toFixed(2)}px)` : dropShadow;
        }

        // Layer 3: Scene Name (topmost floating typography plane, sharpest parallax & drift lead)
        const titleEl = titleRefs.current[i];
        if (titleEl) {
          const titleX = parallaxX * 1.42 + driftShear * 52 + offset * 34;
          const titleY = parallaxY * 1.12 + titleFloatY - hoverLift * 4;
          const titleZ = 118 + hoverLift * 26;
          const titleOpacity = Math.max(0, 1 - absOff * 0.62);
          titleEl.style.transform = `translate3d(${titleX.toFixed(2)}px, ${titleY.toFixed(2)}px, ${titleZ.toFixed(2)}px)`;
          titleEl.style.opacity = titleOpacity.toFixed(4);
        }
      }
    };

    rafId = window.requestAnimationFrame(frame);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  // Wheel & trackpad scroll-to-drift (both vertical and horizontal gestures glide smoothly)
  useEffect(() => {
    const node = stageRef.current;
    if (!node) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setHasInteracted(true);
      const dominant = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      // Normalize pixel/line wheel deltas smoothly
      const stepDelta = dominant * 0.0022;
      targetRef.current += stepDelta;

      if (wheelSnapTimerRef.current !== null) {
        window.clearTimeout(wheelSnapTimerRef.current);
      }
      wheelSnapTimerRef.current = window.setTimeout(() => {
        targetRef.current = Math.round(targetRef.current);
        wheelSnapTimerRef.current = null;
      }, 140);
    };

    node.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      node.removeEventListener('wheel', onWheel);
      if (wheelSnapTimerRef.current !== null) {
        window.clearTimeout(wheelSnapTimerRef.current);
      }
    };
  }, []);

  // Keyboard navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        e.preventDefault();
        stepBy(1);
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        e.preventDefault();
        stepBy(-1);
      } else if (e.key === 'Home') {
        e.preventDefault();
        jumpToIndex(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        jumpToIndex(TOTAL - 1);
      } else if (e.key === 'Enter' || e.key === ' ') {
        if (
          document.activeElement &&
          (document.activeElement.tagName === 'BUTTON' || document.activeElement.tagName === 'A')
        ) {
          return;
        }
        e.preventDefault();
        const focused = LOW_CORTISOL_SCENES[mod(Math.round(targetRef.current), TOTAL)];
        if (focused) launchScene(focused.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [jumpToIndex, launchScene, stepBy]);

  // Pointer drag / swipe & parallax tracking on the open gallery stage
  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if ((e.target as HTMLElement).closest('[data-gallery-nav="true"]')) return;
    draggingRef.current = true;
    dragMovedRef.current = false;
    dragStartXRef.current = e.clientX;
    dragLastXRef.current = e.clientX;
    dragLastTimeRef.current = performance.now();
    dragVelocityRef.current = 0;
    velRef.current = 0;
    if (wheelSnapTimerRef.current !== null) {
      window.clearTimeout(wheelSnapTimerRef.current);
      wheelSnapTimerRef.current = null;
    }
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const vw = Math.max(1, window.innerWidth);
    const vh = Math.max(1, window.innerHeight);
    pointerTargetRef.current = {
      x: (e.clientX / vw) * 2 - 1,
      y: (e.clientY / vh) * 2 - 1,
    };

    if (!draggingRef.current) return;
    const dxTotal = e.clientX - dragStartXRef.current;
    if (Math.abs(dxTotal) > DRAG_THRESHOLD_PX) {
      dragMovedRef.current = true;
      setHasInteracted(true);
    }

    const now = performance.now();
    const dt = Math.max(0.008, (now - dragLastTimeRef.current) / 1000);
    const dx = e.clientX - dragLastXRef.current;
    const dragScale = vw < 720 ? vw * 0.68 : Math.min(vw * 0.44, 540);
    const deltaUnits = -dx / dragScale;

    posRef.current += deltaUnits;
    targetRef.current = posRef.current;
    dragVelocityRef.current = deltaUnits / dt;
    dragLastXRef.current = e.clientX;
    dragLastTimeRef.current = now;
  };

  const finishDrag = () => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    if (dragMovedRef.current) {
      const projected = posRef.current + Math.max(-1.35, Math.min(1.35, dragVelocityRef.current * 0.2));
      targetRef.current = Math.round(projected);
      velRef.current = dragVelocityRef.current * 0.35;
    }
  };

  const handleStagePointerLeave = () => {
    pointerTargetRef.current = { x: 0, y: 0 };
    hoverFocusedRef.current = false;
    finishDrag();
  };

  const focusedScene = LOW_CORTISOL_SCENES[focusedIndex] ?? LOW_CORTISOL_SCENES[0];
  const formattedIndex = String(focusedIndex + 1).padStart(2, '0');
  const formattedTotal = String(TOTAL).padStart(2, '0');

  return (
    <section
      ref={stageRef}
      data-testid="scene-gallery"
      data-focused-scene={focusedScene.id}
      aria-label="Low Cortisol scene gallery"
      onPointerDown={handleStagePointerDown}
      onPointerMove={handleStagePointerMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
      onPointerLeave={handleStagePointerLeave}
      className={`lc-gallery-root fixed inset-0 w-full h-full overflow-hidden select-none touch-none transition-opacity duration-300 ${
        enteringId ? 'opacity-0 scale-[1.03]' : 'opacity-100 scale-100'
      }`}
      style={
        {
          '--gallery-glow': focusedScene.gallery.atmosphereGlow,
          '--gallery-glow-secondary': focusedScene.gallery.atmosphereSecondary,
          '--gallery-accent': focusedScene.gallery.accent,
        } as React.CSSProperties
      }
    >
      {/* Continuous open atmospheric site background — always visible through and around every floating layer */}
      <div className="lc-gallery-atmosphere" aria-hidden="true">
        <div className="lc-gallery-glow-primary" />
        <div className="lc-gallery-glow-secondary" />
        <div className="lc-gallery-grain" />
      </div>

      {/* Minimal unboxed top bar: CORTISOL brand mark + live index */}
      <header className="fixed top-0 left-0 right-0 z-40 flex items-center justify-between px-[max(1.5rem,env(safe-area-inset-left))] pr-[max(1.5rem,env(safe-area-inset-right))] sm:px-10 pt-[max(1.25rem,env(safe-area-inset-top))] sm:pt-7 pointer-events-none">
        <div className="flex items-center gap-3">
          <span
            className="w-2 h-2 rounded-full transition-colors duration-700"
            style={{
              backgroundColor: focusedScene.gallery.accent,
              boxShadow: `0 0 14px ${focusedScene.gallery.accent}`,
            }}
            aria-hidden="true"
          />
          <h1 className="m-0 text-sm sm:text-[15px] font-bold tracking-[0.22em] text-white/92 uppercase">
            Cortisol
          </h1>
        </div>

        <div className="font-mono-nums text-[11px] sm:text-xs tracking-[0.18em] text-white/55 uppercase">
          <span style={{ color: focusedScene.gallery.accent }}>{formattedIndex}</span>
          <span className="mx-1.5 opacity-40">/</span>
          <span>{formattedTotal}</span>
        </div>
      </header>

      {/* Wispy atmospheric intro note — floats subtly below title, reacts to pointer & scene palette */}
      <div className="lc-gallery-wisp-wrap fixed top-[max(56px,calc(env(safe-area-inset-top,0px)+44px))] sm:top-[64px] left-0 right-0 z-30 flex justify-center px-6 sm:px-10 pointer-events-none">
        <p
          ref={noteRef}
          data-gallery-nav="true"
          onMouseEnter={() => {
            noteHoveredRef.current = true;
          }}
          onMouseLeave={() => {
            noteHoveredRef.current = false;
          }}
          className="lc-gallery-wisp-note pointer-events-auto"
        >
          <span className="lc-wisp-phrase lc-wisp-phrase-1">
            An experimental playground for multi-modal input with WebGPU, Three.js and TSL.{' '}
          </span>
          <span className="lc-wisp-phrase lc-wisp-phrase-2">
            Now with{' '}
            <a
              data-gallery-nav="true"
              href="https://databot.us.com"
              target="_blank"
              rel="noopener noreferrer"
              className="lc-gallery-wisp-link"
            >
              DATABOT
            </a>{' '}
            integration, along with webcam, audio, and touch controls.{' '}
          </span>
          <span className="lc-wisp-phrase lc-wisp-phrase-3">
            Select a scene and start experimenting. Make your own with the open source repo on{' '}
            <a
              data-gallery-nav="true"
              href="https://github.com/jamesrice/low-cortisol"
              target="_blank"
              rel="noopener noreferrer"
              className="lc-gallery-wisp-link"
            >
              GitHub
            </a>
            .
          </span>
        </p>
      </div>

      {/* Open 3D Perspective Focus Stage — zero card outlines, zero frames, pure floating 3-layer sculptures */}
      <div className="lc-gallery-stage" role="region" aria-roledescription="interactive scene gallery">
        {LOW_CORTISOL_SCENES.map((scene, idx) => {
          const isFocused = idx === focusedIndex;
          const sceneNumber = String(idx + 1).padStart(2, '0');
          return (
            <div
              key={scene.id}
              ref={(el) => {
                itemRefs.current[idx] = el;
              }}
              data-gallery-item={scene.id}
              data-focused={isFocused ? 'true' : 'false'}
              className="lc-gallery-cluster"
              onMouseEnter={() => {
                if (isFocused) hoverFocusedRef.current = true;
              }}
              onMouseLeave={() => {
                if (isFocused) hoverFocusedRef.current = false;
              }}
              onClick={() => {
                if (dragMovedRef.current) return;
                if (isFocused) {
                  launchScene(scene.id);
                } else {
                  jumpToIndex(idx);
                }
              }}
            >
              {/* Invisible accessible hit target without any outline/box on mouse interaction */}
              <button
                type="button"
                aria-label={
                  isFocused
                    ? `Enter ${scene.name} — ${scene.subtitle}`
                    : `Focus ${scene.name}`
                }
                aria-current={isFocused ? 'true' : undefined}
                onFocus={() => {
                  if (!isFocused) jumpToIndex(idx);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    e.stopPropagation();
                    if (isFocused) launchScene(scene.id);
                    else jumpToIndex(idx);
                  }
                }}
                className="lc-gallery-hit"
              />

              {/* LAYER 1: Soft-feathered organic Backdrop (no border, no box, blends into site background) */}
              <img
                ref={(el) => {
                  backdropRefs.current[idx] = el;
                }}
                src={scene.gallery.backdropSrc}
                alt=""
                aria-hidden="true"
                draggable={false}
                loading={idx < 3 || idx === TOTAL - 1 ? 'eager' : 'lazy'}
                decoding="async"
                className="lc-gallery-layer lc-gallery-layer-backdrop"
              />

              {/* LAYER 2: Isolated transparent Foreground subject breaking out past backdrop edges */}
              <img
                ref={(el) => {
                  foregroundRefs.current[idx] = el;
                }}
                src={scene.gallery.foregroundSrc}
                alt={`${scene.name} — ${scene.subtitle}`}
                draggable={false}
                loading={idx < 3 || idx === TOTAL - 1 ? 'eager' : 'lazy'}
                decoding="async"
                className="lc-gallery-layer lc-gallery-layer-foreground"
              />

              {/* LAYER 3: Top floating Scene Name typography — pure unboxed sculptural type */}
              <div
                ref={(el) => {
                  titleRefs.current[idx] = el;
                }}
                className="lc-gallery-layer-title"
              >
                <span
                  className="lc-gallery-scene-num font-mono-nums"
                  style={{ color: scene.gallery.accent }}
                >
                  {sceneNumber}
                </span>
                <h2 className="lc-gallery-scene-name">{scene.name}</h2>
                <p className="lc-gallery-scene-sub">{scene.subtitle}</p>
                <span
                  className={`lc-gallery-enter-cue ${isFocused ? 'is-visible' : ''}`}
                  style={{ color: scene.gallery.accent }}
                >
                  <span>Enter</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Whisper-quiet unboxed left/right drift arrows */}
      <button
        type="button"
        data-gallery-nav="true"
        onClick={() => stepBy(-1)}
        aria-label="Previous scene"
        className="lc-gallery-edge-btn left-3 sm:left-7"
      >
        <ChevronLeft className="w-6 h-6" aria-hidden="true" />
      </button>

      <button
        type="button"
        data-gallery-nav="true"
        onClick={() => stepBy(1)}
        aria-label="Next scene"
        className="lc-gallery-edge-btn right-3 sm:right-7"
      >
        <ChevronRight className="w-6 h-6" aria-hidden="true" />
      </button>

      {/* Unboxed horizon scrub rail & whisper-quiet interaction hint */}
      <footer className="fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] sm:bottom-[max(1.75rem,env(safe-area-inset-bottom))] left-0 right-0 z-40 flex flex-col items-center gap-2.5 sm:gap-3.5 px-6 pointer-events-none">
        <nav
          aria-label="Scene index"
          className="flex items-center gap-1.5 sm:gap-2 pointer-events-auto"
        >
          {LOW_CORTISOL_SCENES.map((scene, idx) => {
            const active = idx === focusedIndex;
            return (
              <button
                key={scene.id}
                type="button"
                data-gallery-nav="true"
                onClick={() => jumpToIndex(idx)}
                aria-label={`Jump to ${scene.name}`}
                aria-current={active ? 'true' : undefined}
                title={scene.name}
                className="group py-2 px-0.5 cursor-pointer bg-transparent border-0"
              >
                <span
                  className="block h-[2px] rounded-full transition-all duration-300"
                  style={{
                    width: active ? '28px' : '10px',
                    backgroundColor: active
                      ? focusedScene.gallery.accent
                      : 'rgba(255, 255, 255, 0.24)',
                    boxShadow: active ? `0 0 12px ${focusedScene.gallery.accent}` : 'none',
                  }}
                />
              </button>
            );
          })}
        </nav>

        <p
          className={`m-0 text-[11px] tracking-[0.08em] text-white/40 transition-opacity duration-700 ${
            hasInteracted ? 'opacity-30' : 'opacity-75'
          }`}
        >
          <span className="hidden sm:inline">Scroll, drag, or use arrow keys · Click to enter</span>
          <span className="sm:hidden">Swipe to drift · Tap to enter</span>
        </p>
      </footer>

      {/* Bottom-right GitHub repository link */}
      <a
        data-gallery-nav="true"
        href="https://github.com/jamesrice/low-cortisol"
        target="_blank"
        rel="noopener noreferrer"
        aria-label="View source on GitHub"
        title="View source on GitHub"
        className="fixed right-[max(1.25rem,env(safe-area-inset-right))] sm:right-10 bottom-[max(1.1rem,env(safe-area-inset-bottom))] sm:bottom-[max(1.75rem,env(safe-area-inset-bottom))] z-40 inline-flex items-center gap-2 py-1.5 px-2 text-xs font-medium tracking-[0.04em] text-white/50 hover:text-white/95 transition-colors no-underline"
      >
        <svg viewBox="0 0 16 16" className="w-[15px] h-[15px] fill-current shrink-0" aria-hidden="true">
          <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
        </svg>
        <span className="hidden sm:inline">GitHub</span>
      </a>
    </section>
  );
}
