# Google Meet Virtual Camera Setup (macOS + OBS)

Use **Low Cortisol** (**Fogged Mirror**, **Arc String**, and every interactive scene) as a live 60fps virtual camera in **Google Meet** on macOS.

---

## 1. Open Low Cortisol in a Clean 16:9 Chrome Window

1. Run locally (`npm run dev` → `http://localhost:5173/?demo=mirror`) or open your deployed URL (`https://cortisol.backlands.com/?demo=mirror`).
2. Click the **Camera** icon and **Microphone** icon in the top-right dock to grant permissions and start **Face + Hand + Breath** tracking.
3. *(Optional — Phase 2 Gemini Neon Glass)* Open **Controls** (top-left), keep the evergreen default `gemini-flash-lite-latest`, and paste your Gemini API key (saved locally in browser storage only).
4. Press **`V`** (or **`Shift+V`** from the host app) to enter **Virtual Camera Clean Mode** — all UI buttons, controls, and reticles vanish for a pure frameless stage. Press **`V`** again anytime to bring controls back.

> **Tip on Mirroring for Google Meet:** Google Meet mirrors *your local preview* while sending an un-mirrored image to everyone else. Toggle **Mirror: On / Meet** (`M` key) if you plan to write readable words or diagrams in the fog so your audience reads them forward.

---

## 2. Pipe Into OBS Virtual Camera (2-Minute Setup)

1. Open **OBS Studio** on macOS.
2. In **Settings → Video**, set **Base** and **Output Resolution** to `1280×720` (or `1920×1080`) at `30` or `60` fps.
3. Under **Sources**, click **`+` → macOS Screen Capture** (uses low-latency Apple Silicon ScreenCaptureKit).
   - Method: **Window Capture**
   - Window: select your Chrome window running **Low Cortisol**.
   - Uncheck **Show Cursor** (keeps mouse pointer hidden from your Google Meet audience).
   - Crop top Chrome tab/address bar (hold `Option` and drag the top red handle in OBS, or open Chrome in app mode: `open -na "Google Chrome" --args --app="http://localhost:5173/?demo=mirror"` for zero browser tabs!).
4. Right-click the source → **Transform → Fit to Screen** (`Cmd+F`).
5. Click **Start Virtual Camera** in the bottom-right OBS Controls panel.

---

## 3. Select in Google Meet

1. Join your Google Meet call.
2. Click **More options (`⋮`) → Settings → Video → Camera → `OBS Virtual Camera`**.
3. Keep Google Meet's **Noise Cancellation** enabled! Meet strips mic wind noise before your audience hears it, while Fogged Mirror reads raw breath locally via its `AudioWorklet` — so blowing on your mic fogs the glass cleanly without blasting your audience with wind noise.

---

## 4. Live Presentation Hotkeys & Gestures

| Action | Hand / Mic Gesture | Keyboard Hotkey |
|---|---|---|
| **Fog the mirror** | Blow or huff toward camera/mic | Hold `Space` |
| **Broad squeegee wipe** | Wave open palm across frame | Drag mouse (Palm mode) |
| **Write / draw in fog** | Extend **only your index finger** | Hold `Shift` + drag (or Mouse → Doodle) |
| **Gemini Neon Glass ✨** | Hold **Peace Sign ✌️** for `0.75s` | `G` |
| **Clear Neon / Reveal** | — | `X` |
| **Clear all fog** | — | `C` |
| **Toggle Clean OBS Mode** | — | `V` (or `Shift+V` globally) |
| **Flip Mirror / Meet Mode** | — | `M` |
| **Switch Scene Live** | — | `Alt+1` Fogged Mirror · `Alt+2` Arc String |
