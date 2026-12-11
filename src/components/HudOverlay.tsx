import {
  LayoutGrid,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { ElectricPaletteId, SimConfig, StringPresetId } from '../physics/electricString';
import type { LowCortisolSceneId } from './sceneCatalog';
import { ScenePicker } from './ScenePicker';

export type InteractionMode = 'strum' | 'draw';

export interface HudStats {
  stringCount: number;
  fps: number;
  totalPlucks: number;
}

export interface HudOverlayProps {
  activeScene: LowCortisolSceneId;
  onSelectScene: (scene: LowCortisolSceneId) => void;
  onOpenGallery: () => void;
  mode: InteractionMode;
  onModeChange: (mode: InteractionMode) => void;
  optionsOpen: boolean;
  onToggleOptions: () => void;
  palette: ElectricPaletteId;
  onPaletteChange: (palette: ElectricPaletteId) => void;
  activePreset: StringPresetId | null;
  onApplyPreset: (preset: StringPresetId) => void;
  onClearStrings: () => void;
  onPulseAll: () => void;
  config: SimConfig;
  onConfigChange: (patch: Partial<SimConfig>) => void;
  handsActive: boolean;
  handsCount: number;
  audioEnabled: boolean;
  onToggleAudio: () => void;
  hasInteracted: boolean;
  toastMessage: string | null;
  stats: HudStats;
}

const PALETTE_OPTIONS: ReadonlyArray<{ id: ElectricPaletteId; label: string }> = [
  { id: 'lime', label: 'Lime' },
  { id: 'violet', label: 'Violet' },
  { id: 'cyan', label: 'Cyan' },
  { id: 'amber', label: 'Amber' },
  { id: 'spectrum', label: 'Mix' },
];

const PRESET_OPTIONS: ReadonlyArray<{ id: StringPresetId; label: string }> = [
  { id: 'single', label: 'Single' },
  { id: 'duo', label: 'Duo' },
  { id: 'harp', label: 'Harp' },
  { id: 'prism', label: 'Prism' },
];

export function HudOverlay({
  activeScene,
  onSelectScene,
  onOpenGallery,
  mode,
  onModeChange,
  optionsOpen,
  onToggleOptions,
  palette,
  onPaletteChange,
  activePreset,
  onApplyPreset,
  onClearStrings,
  onPulseAll,
  config,
  onConfigChange,
  handsActive,
  handsCount,
  audioEnabled,
  onToggleAudio,
  hasInteracted,
  toastMessage,
  stats,
}: HudOverlayProps) {
  const hintText = handsActive
    ? handsCount >= 2
      ? 'Pinch both hands to stretch a line · Swipe index finger across any line to reverberate'
      : 'Show both hands to pinch-draw a line · Point index finger through any line to shock it'
    : mode === 'draw'
      ? 'Drag anywhere to stretch a new electric line · Release to anchor it in space'
      : 'Swipe across any electric line to shock & reverberate · Drag an anchor node to stretch';

  const mobileHintText = handsActive
    ? 'Pinch two hands to draw · Finger to pluck'
    : mode === 'draw'
      ? 'Drag to draw a new electric line'
      : 'Swipe across lines to shock & pluck';

  return (
    <>
      {/* Top-Left World Bar: Explore · Scene Picker · Strum/Draw · Options · Universal Audio Output */}
      <aside
        className="fixed lc-hud-top-left z-30 flex flex-col items-start gap-2 max-w-[calc(100vw-116px)] sm:max-w-[calc(100vw-164px)] pointer-events-none"
        aria-label="Scene navigation and options"
      >
        <div className="lc-glass pointer-events-auto flex items-center gap-1 p-1 rounded-xl overflow-visible">
          <button
            type="button"
            onClick={onOpenGallery}
            aria-label="Explore all scenes"
            title="Explore Scenes"
            className="inline-flex items-center gap-1.5 px-2 py-1.5 text-xs font-medium rounded-lg text-[var(--muted)] hover:text-[var(--text)] hover:bg-white/8 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden md:inline">Explore</span>
          </button>

          <div className="w-px h-4 bg-[var(--glass-border)] mx-0.5 shrink-0" aria-hidden="true" />
          <ScenePicker activeScene={activeScene} onSelectScene={onSelectScene} align="left" />
          <div className="w-px h-4 bg-[var(--glass-border)] mx-0.5 shrink-0 hidden sm:block" aria-hidden="true" />

          <button
            type="button"
            onClick={() => onModeChange('strum')}
            aria-pressed={mode === 'strum'}
            className={`hidden sm:inline-flex px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'strum'
                ? 'bg-[var(--accent)] text-[var(--accent-ink)] font-semibold'
                : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-white/5'
            }`}
          >
            Strum
          </button>

          <button
            type="button"
            onClick={() => onModeChange('draw')}
            aria-pressed={mode === 'draw'}
            className={`hidden sm:inline-flex px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'draw'
                ? 'bg-[var(--accent)] text-[var(--accent-ink)] font-semibold'
                : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-white/5'
            }`}
          >
            Draw
          </button>

          <div className="w-px h-4 bg-[var(--glass-border)] mx-0.5 shrink-0" aria-hidden="true" />

          <button
            type="button"
            onClick={onToggleOptions}
            aria-expanded={optionsOpen}
            aria-controls="arc-options-panel"
            className={`inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              optionsOpen
                ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-white/5'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Options</span>
          </button>

          <div className="w-px h-4 bg-[var(--glass-border)] mx-0.5 shrink-0" aria-hidden="true" />

          <button
            type="button"
            onClick={onToggleAudio}
            aria-pressed={audioEnabled}
            aria-label={audioEnabled ? 'Mute sound output' : 'Enable sound output'}
            title={audioEnabled ? 'Audio Output: On (universal)' : 'Audio Output: Muted'}
            className={`inline-flex items-center justify-center w-7 h-7 rounded-lg transition-colors shrink-0 cursor-pointer ${
              audioEnabled
                ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-white/8'
            }`}
          >
            {audioEnabled ? (
              <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>
        </div>

        {/* Collapsible Scene Options Drawer */}
        {optionsOpen && (
          <section
            id="arc-options-panel"
            className="lc-glass lc-drawer-max-h pointer-events-auto w-[min(308px,calc(100vw-24px))] p-3.5 rounded-xl flex flex-col gap-3 text-xs overflow-y-auto"
            aria-label="Arc String scene options"
          >
            {/* Mobile Strum/Draw Switcher */}
            <div className="flex sm:hidden flex-col gap-1.5">
              <strong className="font-medium text-[var(--text)]">Interaction Mode</strong>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-black/35">
                <button
                  type="button"
                  onClick={() => onModeChange('strum')}
                  aria-pressed={mode === 'strum'}
                  className={`py-1.5 px-2 text-[11px] rounded-md transition-colors cursor-pointer ${
                    mode === 'strum'
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                      : 'text-[var(--muted)] hover:text-[var(--text)]'
                  }`}
                >
                  Strum
                </button>
                <button
                  type="button"
                  onClick={() => onModeChange('draw')}
                  aria-pressed={mode === 'draw'}
                  className={`py-1.5 px-2 text-[11px] rounded-md transition-colors cursor-pointer ${
                    mode === 'draw'
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                      : 'text-[var(--muted)] hover:text-[var(--text)]'
                  }`}
                >
                  Draw
                </button>
              </div>
            </div>

            {/* Electric Palette */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[var(--muted)]">
                <strong className="font-medium text-[var(--text)]">Electric Color</strong>
              </div>
              <div className="grid grid-cols-5 gap-1 p-1 rounded-lg bg-black/35">
                {PALETTE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onPaletteChange(opt.id)}
                    aria-pressed={palette === opt.id}
                    className={`py-1.5 px-1 text-[11px] rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      palette === opt.id
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                        : 'text-[var(--muted)] hover:text-[var(--text)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* String Presets */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[var(--muted)]">
                <strong className="font-medium text-[var(--text)]">Layout Preset</strong>
              </div>
              <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-black/35">
                {PRESET_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onApplyPreset(opt.id)}
                    aria-pressed={activePreset === opt.id}
                    className={`py-1.5 px-1 text-[11px] rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      activePreset === opt.id
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                        : 'text-[var(--muted)] hover:text-[var(--text)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Physics Sliders */}
            <div className="flex flex-col gap-2.5 pt-2 border-t border-[var(--glass-border)]">
              <label className="flex flex-col gap-1">
                <span className="flex items-center justify-between text-[var(--muted)]">
                  <strong className="font-medium text-[var(--text)]">String Tension</strong>
                  <span className="font-mono-nums">{config.tension.toFixed(2)}x</span>
                </span>
                <input
                  type="range"
                  min={0.4}
                  max={2.0}
                  step={0.05}
                  value={config.tension}
                  onChange={(e) => onConfigChange({ tension: parseFloat(e.target.value) })}
                  className="lc-range"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="flex items-center justify-between text-[var(--muted)]">
                  <strong className="font-medium text-[var(--text)]">Reverb Sustain</strong>
                  <span className="font-mono-nums">{config.reverb.toFixed(2)}x</span>
                </span>
                <input
                  type="range"
                  min={0.4}
                  max={2.0}
                  step={0.05}
                  value={config.reverb}
                  onChange={(e) => onConfigChange({ reverb: parseFloat(e.target.value) })}
                  className="lc-range"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="flex items-center justify-between text-[var(--muted)]">
                  <strong className="font-medium text-[var(--text)]">Spark Shower</strong>
                  <span className="font-mono-nums">{config.sparkIntensity.toFixed(2)}x</span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={2.0}
                  step={0.05}
                  value={config.sparkIntensity}
                  onChange={(e) => onConfigChange({ sparkIntensity: parseFloat(e.target.value) })}
                  className="lc-range"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="flex items-center justify-between text-[var(--muted)]">
                  <strong className="font-medium text-[var(--text)]">Arc Voltage</strong>
                  <span className="font-mono-nums">{config.voltage.toFixed(2)}x</span>
                </span>
                <input
                  type="range"
                  min={0.4}
                  max={2.0}
                  step={0.05}
                  value={config.voltage}
                  onChange={(e) => onConfigChange({ voltage: parseFloat(e.target.value) })}
                  className="lc-range"
                />
              </label>
            </div>

            {/* Action Row */}
            <div className="flex gap-1.5 pt-1">
              <button
                type="button"
                onClick={onPulseAll}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg border border-[var(--glass-border)] bg-white/5 hover:bg-[var(--accent-hover)] hover:border-[var(--accent-border)] text-[var(--text)] font-medium transition-colors whitespace-nowrap cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Strum All</span>
              </button>
              <button
                type="button"
                onClick={onClearStrings}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg border border-[var(--glass-border)] bg-white/5 hover:bg-red-500/15 hover:border-red-400/40 text-[var(--text)] font-medium transition-colors whitespace-nowrap cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Clear</span>
              </button>
            </div>

            {/* Quiet Telemetry Footer */}
            <div className="flex items-center justify-between pt-2 border-t border-[var(--glass-border)] text-[11px] text-[var(--muted)] font-mono-nums">
              <span>{stats.stringCount} {stats.stringCount === 1 ? 'line' : 'lines'}</span>
              <span aria-hidden="true">·</span>
              <span>{stats.totalPlucks} plucks</span>
              <span aria-hidden="true">·</span>
              <span>{stats.fps > 0 ? `${stats.fps} fps` : '-- fps'}</span>
            </div>
          </section>
        )}
      </aside>

      {/* Transient Status Toast */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="lc-glass fixed top-16 left-1/2 -translate-x-1/2 z-20 px-3.5 py-2 rounded-lg text-xs text-[var(--text)] max-w-[320px] pointer-events-none"
        >
          {toastMessage}
        </div>
      )}

      {/* Vanishing First-Touch Hint (fades away permanently after the first interaction) */}
      <div
        className={`fixed lc-hud-bottom left-1/2 -translate-x-1/2 z-10 pointer-events-none max-w-[calc(100vw-32px)] transition-all duration-700 ${
          hasInteracted ? 'opacity-0 translate-y-2' : 'opacity-100 translate-y-0'
        }`}
        aria-hidden={hasInteracted}
      >
        <p className="lc-glass m-0 px-3.5 py-1.5 rounded-lg text-[11px] sm:text-xs text-[var(--muted)] text-center whitespace-nowrap overflow-hidden text-ellipsis">
          <span className="hidden sm:inline">{hintText}</span>
          <span className="sm:hidden">{mobileHintText}</span>
        </p>
      </div>
    </>
  );
}
