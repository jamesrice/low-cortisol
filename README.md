# Low Cortisol — Multi-Modal Interactive Sensory & WebGPU Playground

**Author:** James Rice  
**Live:** [cortisol.backlands.com](https://cortisol.backlands.com/)

An experimental playground for multi-modal input combining **WebGPU**, **Three.js**, **TSL (Three Shading Language)**, **Canvas2D**, and **procedural Web Audio** across **13 interactive scenes**—launched from a floating 3-layer parallax **Scene Gallery** and controlled seamlessly with **[DATABOT](https://databot.us.com)** physical sensors (BLE), **Webcam** hand tracking, **Voice & Breath** microphone DSP, and **Touch / Mouse**.

---

## Interactive Scenes (13)

1. **Moss & Pappus** *(default, `?demo=moss`)* — Macro-focused gnarled forest tree covered in 32k–145k GPU-simulated moss cushion fronds, swaying sporophytes, rising optical-bokeh spores, and sculpted 3D dandelion pappus parachutes floating in woodland sunbeams, with dipole air wakes and serene `Drift Blooms`.

2. **Snow & Light** (`?demo=snow`) — Tens of thousands of procedural 3D dendritic ice crystals and optical-bokeh frost dust swirling before shimmering frozen glass and deep blue volumetric rays, with `Repel Shield` / `Crystal Vortex` field modes, `Blizzard Drift`, `Frozen Rays`, `Field Radius`, `Frost Gust`, and `Starlight Drift`.

3. **Petting Fur** (`?demo=dog`, optional `&breed=labrador|husky|bernese`) — A touch-first macro view of petting a dog's living double-coat fur (38k–136k GPU-simulated anisotropic strands + sunlit coat motes). Supports multi-touch petting (up to 5 fingers or webcam digits), breath wind ripples, and live GPU morphing between **Black Labrador**, **Husky**, and **Bernese Mountain Dog**.

4. **Film Bloom** (`?demo=film`, optional `&surface=lake|veined|fracture`) — Physically modeled 9-band CIE two-beam thin-film interference over a coupled 2D capillary-ripple and Marangoni nanometer-thickness fluid simulation on a nocturnal still lake, with 3D falling liquid beads, live-morphing surface presets (`Still Lake`, `Micro-Veined`, `Fracture Lines`), GPU meniscus mist motes, and Minnaert water-drop bubble synthesis.

5. **Arc String** (`?demo=arc`) — Interactive 2D coupled spring-mass electric plasma lines (`src/physics/electricString.ts`, `src/renderer/canvasRenderer.ts`, `src/audio/electricAudio.ts`) featuring bowstring pull-and-snap grabs, sympathetic proximity resonance & chromatic interference shimmer, procedural Lydian-pentatonic electric harp synthesis, 5 palettes (`Lime`, `Violet`, `Cyan`, `Amber`, `Mix`), 4 layout presets (`Single`, `Duo`, `Harp`, `Prism`), and two-hand webcam pinch-to-draw.

6. **Rocky** (`?demo=rocky`) — A 5-digit Eridian companion inspired by *Project Hail Mary*, featuring 2-bone inverse kinematics, 3D limb-to-limb and carapace collision avoidance, a 2-leg grounded stability controller, musical chordal Eridian speech synthesis, and 3D pointing/waving gestures.

7. **Cryptid** (`?demo=cryptid`, aliases `yeti`, `bigfoot`) — Expressive tactile fur creature with live morphing between **Yeti** and **Bigfoot**, emotional mood state machine (*wary → curious → seeking → nurturing*), persistent fur combing memory, chin scritches, playful nose boops, frost shake-offs, and sympathetic head/eye tracking.

8. **Stephenson Bot** (`?demo=stephenson`) — An Artificial General Engineer rapid discovery engine compressing millennia of science across four epochs (`Calculus`, `Cipher`, `Diamond`, `Orbital`) with deterministic 3D lattice geometry, chest orrery tempo control, visor epigrams, and interactive breakthrough collapse.

9. **Telomere** (`?demo=telomere`) — Cryo-EM 3D human telomere T-loop lariat (`5′-TTAGGG-3′`) with elastic chromatin stretching, D-loop aperture opening, draggable Shelterin protein complex docking (`TRF2`, `POT1–TPP1`, `Telomerase`), catalytic repeat synthesis, and shifting microscopy lighting (`Drift`, `Cryo`, `Halo`, `ATP`).

10. **Winter Eagle** (`?demo=eagle`) — Upward cathedral canopy glide through an endless winter birch forest with aerodynamic directional-intent flight, autonomous tree avoidance, thermal updrafts, bokeh snowfall, and two-hand webcam wingspan banking.

11. **Fogged Mirror** (`?demo=mirror`, optional `?vcam=1`) — Optical WebGL2 steam condensation shader with real breath fogging, gravity water droplets leaving clear trails, palm wiping, index-finger doodling, OBS Virtual Camera clean broadcast mode (`Shift+V`), and optional **Gemini Neon Glass** doodle enhancement.

12. **Bonfire** (`?demo=bonfire`) — Volumetric 3D living hearth across four nocturnal settings (`Pine Forest`, `Moonlit Beach`, `Alpine Ridge`, `Rain Shelter`) with breath-oxygenated coals, rising ember drift, tap-to-settle log spark showers, and procedural wood crackle audio.

13. **Scenery** (`?demo=scenery`, optional `&setting=camas|sawtooth|serenity`) — Photorealistic Idaho landscapes across **Camas Prairie** (90k wind-swept harvest-gold bearded wheat stalks & Soldier Mountains in Camas County, Idaho), **Sawtooth River** (freestone snowmelt river, Ponderosa/Spruce conifers & batholith granite boulders), and **Camas Spring** (June emerald prairie & wild blue *Camassia quamash* blooms beneath storm-break sunbeams), featuring two-hand stalk parting, river stone skipping, Chinook breath gusts, spatial meadowlark/river soundscapes, and an optional `?debug=1` 68-parameter live Visual Tuner.

---

## Universal Multi-Modal Controls & DATABOT Integration

Low Cortisol uses a symmetric two-anchor glass HUD that keeps the center stage clear and **persists all active inputs and audio state seamlessly across scene switches**:

- **Top-Left Bar (`Explore · Scene Picker · Options · Audio Output`)**: Return to the floating 3-layer gallery, jump between all 13 scenes, open scene-specific `Options`, or toggle **universal Audio Output** on/off (separate from microphone input).
- **Top-Right Hub (`Controls → Databot | Webcam | Voice`)**: One persistent input drawer shared across all 13 scenes (staying open alongside `Options` on wide desktops, mutually exclusive on smaller screens, `Esc` to close).

### [DATABOT](https://databot.us.com) V2 / V3 BLE Sensor Input
Pair a physical **Databot 2.0 or V3** wirelessly over Web Bluetooth (`Chrome` / `Edge` on desktop or Android, GATT service `0000ffe0-...`)—or click **Simulate** in any browser to test live virtual signals without hardware:

- **15 Expressive Sensor Channels** grouped across 4 families:
  - *Motion & Orientation*: `Tilt Angle`, `Roll (Left ↔ Right)`, `Pitch (Up ↔ Down)`, `Motion / Shake`, `Spin Rate (Gyro)`, `Magnetic Field`, `Compass Heading`
  - *Proximity & Sound*: `Hand Proximity (ToF Laser)`, `Sound Level`
  - *Light & Optics*: `Ambient Light (logarithmic lux)`
  - *Air, Breath & Warmth*: `Breath CO₂`, `Breath Humidity`, `Air VOC`, `Barometric Lift`, `External Temp Probe`
- **Databot Home Position Polarity**: Hold flat, face-up with the Databot logo closest to your wrist—banking right (`+Roll`) steers/looks right, tipping nose up (`+Pitch`) looks up or climbs, and pulling your hand away from the ToF laser releases cleanly to open air.
- **Curated Scene Presets & Live Patchbay**: Every one of the 13 scenes ships with a tailored default sensor preset (e.g., *Idaho Field Station* on Scenery, *Held Wings* on Winter Eagle, *Gentle Presence* on Cryptid, *Breath & Hearth* on Bonfire, *Living Condensation* on Fogged Mirror, *Cryo-EM Probe* on Telomere, *Electric Theremin* on Arc String), live readouts, **Zero to Room** baseline calibration, per-link `Influence` / `Calm Smoothing` / `Invert` tuning, and optional **Databot LED** scene-color sync.
- **Dual Firmware Support**: Auto-detects Databot V3 (`g`, `BP` battery %, `\r\n` framing) and Databot 2.0 (`m/s²`, `B` battery %, `m<time>;` framing) seamlessly.

### Universal Webcam & Voice / Breath Input
- **Webcam (`@mediapipe/tasks-vision`)**: Lazy-loaded on demand and preserved across scene switches with context-aware gestures per scene (and Arc String’s `Camera Backdrop` and `Hand Overlay` modes centralized inside the `Webcam` tab).
- **Voice & Breath (`src/audio/voiceInput.ts`)**: Persistent host-level microphone DSP sensing breath energy, voice loudness, spectral brightness, and soft puffs across all 13 scenes—rolling Chinook wheat gusts in Scenery, stoking Bonfire coals, steaming Fogged Mirror, swirling Moss & Snow, strumming Arc String, soothing Cryptid, and riding Winter Eagle thermals.
- **Touch & Mouse**: Always active with multi-touch drag, pinch-to-zoom, and keyboard shortcuts (`Arrow` keys in gallery, `Esc` to close drawers, `Shift+V` clean VCam mode).

---

## Running Locally

**Prerequisites:** Node.js 22+ (no API keys or `.env` file required).

```bash
# 1. Install dependencies
npm install

# 2. Start the local Vite dev server
npm run dev
```

Open the local URL printed by Vite (default `http://localhost:5173/`):
- **Gallery (home):** `/`
- **Direct scene URLs:** `/?demo=moss`, `snow`, `dog`, `film`, `arc`, `rocky`, `cryptid` (or `yeti`/`bigfoot`), `stephenson`, `telomere`, `eagle`, `mirror`, `bonfire`, `scenery` (or `camas`/`sawtooth`/`serenity`)

### Supported WebGPU URL Flags
Runtime flags on the top-level URL are forwarded automatically to the embedded WebGPU engine:
- `?q=low|medium|high|ultra` — Override automatic quality tier
- `?dpr=1.5` — Force device pixel ratio
- `?drs=0` — Disable dynamic resolution scaling governor
- `?webgl` — Force WebGL2 fallback backend
- `?debug` — Expose `window.__collisionEngine` and `window.__activeDemo` inside the WebGPU scene frame

### Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start Vite dev server (serves React app + live unbundled `public/scenes/` & standalone 3D scenes) |
| `npm test` | Run unit tests (`tsx --test`) across Databot protocol/mapper, physics, catalog, renderer & all scenes |
| `npm run lint` | Run TypeScript type checking (`tsc --noEmit`) |
| `npm run build` | Build React SPA into `dist/` and bundle WebGPU scenes into `dist/scenes/bundle.js` |
| `npm run preview` | Preview the production `dist/` build locally |
| `npm run deploy:cloudflare` | Build production assets and deploy to Cloudflare Workers (`wrangler deploy`) |
| `npm run clean` | Remove `dist/` |

---

## Project Structure

```text
.
├── index.html                               # Vite SPA entry HTML & social metadata
├── vite.config.ts                           # Vite 8 + React 19 + Tailwind CSS v4 config
├── wrangler.jsonc                           # Cloudflare Workers Static Assets config (dist/)
├── ARCHITECTURE.md                          # WebGPU + TSL engine & unified host architecture
├── SCENE_GUIDE.md                           # Scene authoring, mobile ergonomics & UX handoff guide
├── OBS_VIRTUAL_CAM_GUIDE.md                 # Virtual camera broadcast guide for Fogged Mirror
├── CLOUDFLARE_SETUP.md                      # Cloudflare Workers & GitHub Actions auto-deploy guide
├── scripts/
│   ├── build-scenes-bundle.mjs              # Offline esbuild bundler for public/scenes/ -> dist/scenes/bundle.js
│   └── *.test.ts                            # Pure physics, stability, flight, mood & build unit tests
├── src/                                     # Unified React host, Databot BLE stack & Arc String
│   ├── main.tsx                             # React root mount
│   ├── App.tsx                              # Scene router, universal input host & Arc String loop
│   ├── index.css                            # Theme tokens, glass UI & gallery atmosphere styles
│   ├── databot/
│   │   ├── databotProtocol.ts               # Databot V2/V3 GATT UUIDs, packet framer, IMU & sensor normalizer
│   │   ├── databotClient.ts                 # Persistent Web Bluetooth client & Virtual Databot Simulator
│   │   ├── sceneBindings.ts                 # Curated sensor presets & behavior targets for all 13 scenes
│   │   ├── sensorMapper.ts                  # Room Zero calibration, smoothing & debounced trigger engine
│   │   └── databot.test.ts                  # Protocol, Home Position polarity, ToF & mapper unit tests
│   ├── audio/
│   │   ├── electricAudio.ts                 # Procedural Web Audio electric harp, crackle & dissonant hum
│   │   └── voiceInput.ts                    # Persistent host-level Voice & Breath microphone DSP
│   ├── physics/
│   │   └── electricString.ts                # 2D coupled spring-mass solver, bowstring grab & resonance
│   ├── renderer/
│   │   └── canvasRenderer.ts                # Feathered optical bloom, sparks, shimmer & hand rigs
│   ├── vision/
│   │   └── handTracker.ts                   # MediaPipe HandLandmarker wrapper with cover-fit mapping
│   └── components/
│       ├── SceneGallery.tsx                 # Floating 3-layer focus-stage gallery & wispy intro note
│       ├── ScenePicker.tsx                  # Accessible keyboard + pointer dropdown scene switcher
│       ├── HudOverlay.tsx                   # Arc String left bar, Options drawer & hints
│       ├── ControlsPanel.tsx                # Right-anchored universal Controls hub (Databot/Webcam/Voice)
│       ├── DatabotPanel.tsx                 # Databot BLE/Simulator connection & sensor patchbay UI
│       └── sceneCatalog.ts                  # 13-scene catalog, ?demo= aliases & gallery themes
└── public/
    ├── gallery/                             # Paired 3-layer WebP backdrop & foreground assets for all 13 scenes
    ├── scenes/                              # Self-hosted WebGPU + Three.js r187 + TSL engine & 4 scenes
    │   └── src/
    │       ├── engine/                      # General-purpose WebGPU + TSL collision framework
    │       └── examples/                    # moss-tree, snow-and-light, dog-fur, film-bloom
    ├── rocky/                               # 5-digit Eridian companion with 2-bone IK & 3D limb collisions
    ├── yeti/                                # Cryptid (Yeti / Bigfoot) fur & emotional mood simulation
    ├── stephenson/                          # Stephenson Bot rapid discovery engine
    ├── telomere/                            # Cryo-EM 3D DNA T-loop stretching & Shelterin docking
    ├── eagle/                               # Winter Eagle aerodynamic birch canopy flight
    ├── mirror/                              # Fogged Mirror condensation shader & Gemini Neon Glass
    ├── bonfire/                             # Volumetric 3D living bonfire hearth
    └── scenery/                             # Camas County wheat prairie & Sawtooth river landscapes
```

---

## Building Your Own WebGPU Collision Scene

The collision framework lives under `public/scenes/src/engine/` and can be used standalone or added as a new scene:

```js
import * as THREE from 'three/webgpu';
import { Fn, instanceIndex, vec4, float } from 'three/tsl';
import {
	createCollisionEngine,
	createCollider,
	createStorageBuffers,
	createGPUBodySystem,
	TSL
} from './src/engine/index.js';

const engine = await createCollisionEngine( {
	container: document.getElementById( 'stage' ),
	background: 0x06090c,
	camera: { fov: 32, distance: 10 },
	post: { focusSlab: 0.6, focalRange: 3.0, bokeh: 12 }
} );

const player = createCollider( {
	camera: engine.camera,
	element: document.getElementById( 'stage' ),
	mode: 'plane',
	radius: 0.85,
	stiffness: 65,
	damping: 0.65
} );
engine.colliders.add( player );

const count = 20000;
const buffers = createStorageBuffers( count, {
	pos: {}, vel: {}, rot: {}, ang: {}, data: {}, home: {}
} );

const bodies = createGPUBodySystem( {
	name: 'Game Debris',
	count,
	buffers,
	geometry: new THREE.BoxGeometry( 0.08, 0.08, 0.08 ),
	material: new THREE.MeshStandardNodeMaterial(),
	targetScene: engine.scene,
	buildComputeFn: ( B ) => Fn( () => {
		const P = B.pos.element( instanceIndex );
		const V = B.vel.element( instanceIndex );
		const p = P.xyz.toVar();
		const v = V.xyz.toVar();

		const hit = TSL.applySweptSphereCollision( {
			p, v,
			prev: player.uniforms.previous,
			curr: player.uniforms.position,
			colliderVel: player.uniforms.velocity,
			radius: player.uniforms.radius,
			stiffness: float( 420 ),
			damping: float( 26 ),
			dt: float( 1 / 60 )
		} );

		p.addAssign( v.mul( 1 / 60 ) );
		P.assign( vec4( p, TSL.decayHeat( P.w, hit.impact, 1.5, 0.12, float( 1 / 60 ) ) ) );
		V.assign( vec4( v, 0 ) );
	} )
} );

engine.addSystem( {
	bodyCount: count,
	update: ( dt, time, { renderer } ) => bodies.dispatch( renderer ),
	dispose: () => bodies.dispose()
} );

engine.start();
```

See [`ARCHITECTURE.md`](ARCHITECTURE.md), [`SCENE_GUIDE.md`](SCENE_GUIDE.md), and [`CLOUDFLARE_SETUP.md`](CLOUDFLARE_SETUP.md) for the full technical architecture, scene authoring contract, and deployment instructions.

---

## License

Released under the [MIT License](LICENSE). © 2026 James Rice.
