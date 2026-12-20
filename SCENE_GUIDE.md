# Low Cortisol — Scene Authoring & Handoff Guide

Compact reference for adding new interactive scenes to `low-cortisol` so every scene matches the app's UX, mobile ergonomics, audio/camera hygiene, and CI/CD pipeline.

---

## 1. Architecture & Where New Scenes Live

`low-cortisol` currently hosts three scene patterns from [`src/App.tsx`](src/App.tsx) and [`src/components/sceneCatalog.ts`](src/components/sceneCatalog.ts):

1. **WebGPU Engine Scenes (`moss`, `snow`, `dog`, `film`)**: Live in `public/scenes/src/examples/` and are bundled into `dist/scenes/bundle.js` by `scripts/build-scenes-bundle.mjs`. Do **not** alter their default `HandInput.js` behavior unless explicitly requested.
2. **Native React 2D Canvas (`arc`)**: Rendered directly in `src/App.tsx` with its dedicated MediaPipe hand tracker (`src/vision/handTracker.ts`) and 3-state camera view (`full` / `dim` / `off`).
3. **Standalone Zero-Build 3D WebGL Scenes (`rocky`, `yeti`, `stephenson`, `telomere`, `eagle`, `mirror`, `bonfire`, `scenery`) — Recommended for new character/3D scenes**:
   - Live in `public/<scene-id>/` (`index.html`, `main.js`, mesh/physics/audio/hands modules).
   - Import Three.js directly from CDN ESM (`https://cdn.jsdelivr.net/npm/three@0.172.0/build/three.module.js`) — **avoid bare `'three'` imports** inside `public/` or Vite dev scripts.
   - Copied verbatim into `dist/<scene-id>/` by `vite build` with zero impact on `dist/scenes/bundle.js`.
   - Use [`public/yeti/`](public/yeti/) (with dynamic instanced fur + webcam hand tracking) or [`public/rocky/`](public/rocky/) (with 2-bone IK + 3D limb collision physics) as templates.

---

## 2. Hard Rules & UX Conventions

### Menu Order & Default Scene
- **Moss & Pappus (`moss`) MUST always remain first (index `0`) and the default scene** when `/` loads without a `?demo=` query parameter (`LOW_CORTISOL_SCENES` and `resolveSceneFromQuery()` in [`src/components/sceneCatalog.ts`](src/components/sceneCatalog.ts)).
- Add new scenes at the end of `LOW_CORTISOL_SCENES`, add URL aliases in `resolveSceneFromQuery()`, and update [`src/components/sceneCatalog.test.ts`](src/components/sceneCatalog.test.ts).

### Unified Low Cortisol UI Layout
- **Clean Stage by Default**: No persistent bottom docks, no upper-right status badges/text notations, and no redundant scene titles when embedded (`if (window.self !== window.top) document.body.classList.add('embedded');`).
- **Upper-Left `[ScenePicker | Controls]` Bar**:
  - Rendered by [`src/App.tsx`](src/App.tsx) using the `lc:toggle-controls` / `lc:controls-state` `postMessage` bridge.
  - Clicking **Controls** toggles a collapsible upper-left glass drawer (`#controls-panel`, closed by default, positioned at `top: 64px; left: 16px; width: min(272px, calc(100vw - 32px))`).
- **Upper-Right `.sensory-dock` Icon Buttons**:
  - Audio (and optional Webcam Hand Tracking) use circular `40px × 40px` glass icon buttons (`.sensory-btn`, `44px × 44px` on `@media (pointer: coarse)`), never text pills.
  - On mobile (`@media (max-width: 600px)`), drop `.sensory-dock` a row below the left menu:
    ```css
    @media (max-width: 600px) {
      .sensory-dock {
        top: calc(max(16px, env(safe-area-inset-top)) + 56px);
        right: 10px;
      }
    }
    ```
- **Feedback / Descriptive Copy (`#phrase-pill`)**:
  - Always place transient descriptive text at **bottom-center** (`bottom: max(22px, env(safe-area-inset-bottom))`), never top-center (where it collides with mobile menu items).

### Mobile Ergonomics & iOS Chrome/WebKit Audio
- **iOS Audio Unlock (Mandatory for every audio module)**:
  - On Chrome for iOS / Safari (WebKit), Web Audio stays silent when the hardware Ring/Silent switch is on or if `ctx.resume()` runs after an `await`.
  - Always run these synchronously inside the user's tap gesture before any `await`:
    1. Set `navigator.audioSession.type = 'playback'` (when `'audioSession' in navigator`).
    2. Play a tiny silent WAV via `new Audio('data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA')` with `playsInline = true`.
    3. Trigger a 1-sample silent `AudioBufferSourceNode` and call `ctx.resume()` synchronously.
    4. Recover from both `'suspended'` and iOS `'interrupted'` states by checking `if (ctx.state !== 'running')`.
  - See [`public/yeti/yetiAudio.js`](public/yeti/yetiAudio.js) for the reference implementation.
- **Touch Zoom & Orbit**:
  - Support single-finger drag to orbit/interact and **two-finger pinch/expand to zoom** (via Pointer Events `activePointers` Map), plus `gesturestart`/`gesturechange` `preventDefault()` on the canvas so iOS doesn't hijack pinch gestures.
  - Reset pointer anchor when going from 2 fingers → 1 finger to avoid camera jumps or accidental taps.

### Camera & Sensor Hygiene
- **Never auto-prompt** for camera or microphone permission on page load — only start when the user explicitly clicks the Hand/Mic icon.
- If a scene uses webcam tracking inside an iframe, grant `allow="camera; autoplay"` on its `<iframe>` in `src/App.tsx`.
- Always listen for `{ type: 'lc:stop-sensors' }` via `window.addEventListener('message', ...)` and stop all `MediaStreamTrack`s + mute audio cleanly on scene switch.

---

## 3. Prototyping, Verification & Deployment

- **Prototyping before merging**: If exploring a new concept first, build in `prototypes/<name>/` (served by `npm run dev` at `http://localhost:5173/prototypes/<name>/index.html`, ignored by `vite build`). Once approved, move to `public/<name>/` and wire into `src/components/sceneCatalog.ts` and `src/App.tsx`.
- **Tests**: Put pure logic (state machines, physics, collision solvers) in standalone ES modules with no Three.js/DOM imports, add unit tests in `scripts/<scene>.test.ts`, and include them in `package.json`'s `"test"` script.
- **Pre-push checklist**:
  ```bash
  npm test && npm run lint && npm run build
  ```
- **Visual verification**: Capture screenshots in headless Chrome (`--headless=new --use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader`) via CDP and visually inspect before deploying.
- **CI/CD**: Pushing to `main` automatically runs tests, type-check, build, and deploys to Cloudflare Workers (`https://cortisol.backlands.com/` and `https://collision.backlands.com/`) via [`.github/workflows/deploy-cloudflare.yml`](.github/workflows/deploy-cloudflare.yml).
