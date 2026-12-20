import { Hand, Mic, Radio, Video, VideoOff } from 'lucide-react';
import type { VoiceFrame, VoiceInputState } from '../audio/voiceInput';
import type { CameraViewMode, SkeletonStyle } from '../renderer/canvasRenderer';
import { DatabotPanel, type DatabotPanelProps } from './DatabotPanel';
import { getSceneById, type LowCortisolSceneId } from './sceneCatalog';

export type ControlsInputTab = 'databot' | 'webcam' | 'voice';

export interface ControlsPanelProps {
  activeScene: LowCortisolSceneId;
  activeTab: ControlsInputTab;
  onSelectTab: (tab: ControlsInputTab) => void;
  // Databot tab
  databotProps: DatabotPanelProps;
  databotActive: boolean;
  // Webcam tab (universal across all 12 scenes)
  webcamEnabled: boolean;
  webcamLoading: boolean;
  webcamError: string | null;
  onToggleWebcam: () => void;
  cameraViewMode: CameraViewMode;
  onCameraViewModeChange: (mode: CameraViewMode) => void;
  skeletonStyle: SkeletonStyle;
  onSkeletonStyleChange: (style: SkeletonStyle) => void;
  // Voice tab (universal across all 12 scenes)
  voiceState: VoiceInputState;
  voiceFrame: VoiceFrame;
  voiceSensitivity: number;
  onVoiceSensitivityChange: (value: number) => void;
  onToggleVoice: () => void;
}

const WEBCAM_SCENE_TIPS: Record<LowCortisolSceneId, string> = {
  moss: 'Wave an open palm to swirl pappus seeds, or move closer to deepen focus.',
  snow: 'Sweep hands across the frame to part drifting snowflakes and bend light shafts.',
  dog: 'Move your hand softly across the frame to pet and part the plush coat.',
  film: 'Glide a palm to stir iridescent ripples across the thin-film liquid pool.',
  arc: 'Pinch both hands to stretch a new plasma string, or swipe your index finger to strum.',
  rocky: 'Move a hand to guide Rocky’s curious 3D claw, or pinch a digit to wave.',
  yeti: 'Pet slowly in mid-air to calm and nurture the Cryptid, or pinch near the nose to boop.',
  stephenson: 'Glide a hand over the specimen to accelerate discovery, or pinch to collapse a breakthrough.',
  telomere: 'Pinch shelterin proteins in mid-air to dock them, or stretch the DNA T-loop.',
  eagle: 'Spread both hands to bank wings smoothly through the birch canopy.',
  mirror: 'Live camera reflection with face breath tracking, palm wiping, and index doodling.',
  bonfire: 'Hold hands near the hearth to warm them and stir glowing embers upward.',
  scenery: 'Sweep open palms to part golden Camas wheat & trail river ripples; pinch to skip a stone.',
};

const VOICE_SCENE_TIPS: Record<LowCortisolSceneId, string> = {
  moss: 'Exhale gently to stir a spore breeze; puff softly to send an awakening wave.',
  snow: 'Blow across the stage to swirl snow; a crisp puff unleashes a frost gust.',
  dog: 'Soft breath ripples the coat smoothly; a sharp puff triggers a playful shake-off.',
  film: 'Breath creates silky Marangoni ripples; a puff drops a fresh water bead.',
  arc: 'Voice and hum charge plasma voltage; a sharp puff or clap strums every string.',
  rocky: 'Speak or hum to catch Rocky’s attention; a sharp cue sparks an excited wave.',
  yeti: 'Gentle humming or slow breath calms and nurtures the Cryptid; a sudden puff gives a playful boop.',
  stephenson: 'Voice energy accelerates hypothesis synthesis; a puff triggers a breakthrough.',
  telomere: 'Slow breath swells fluorescence halo and DNA tension; a puff extends TTAGGG repeats.',
  eagle: 'Exhale to ride rising thermal updrafts; a sharp puff cues graceful wingbeats.',
  mirror: 'Warm exhales condense realistic steam across the glass.',
  bonfire: 'Blow softly to oxygenate coals and lift tall flames; a sharp puff showers sparks.',
  scenery: 'Exhale steadily to roll Chinook wind waves across the prairie; a crisp puff skips a river stone.',
};

const CAMERA_VIEW_OPTIONS: ReadonlyArray<{ id: CameraViewMode; label: string }> = [
  { id: 'full', label: 'Full View' },
  { id: 'dim', label: '50%' },
  { id: 'off', label: 'Off' },
];

export function ControlsPanel({
  activeScene,
  activeTab,
  onSelectTab,
  databotProps,
  databotActive,
  webcamEnabled,
  webcamLoading,
  webcamError,
  onToggleWebcam,
  cameraViewMode,
  onCameraViewModeChange,
  skeletonStyle,
  onSkeletonStyleChange,
  voiceState,
  voiceFrame,
  voiceSensitivity,
  onVoiceSensitivityChange,
  onToggleVoice,
}: ControlsPanelProps) {
  const sceneMeta = getSceneById(activeScene);
  const accent = sceneMeta.gallery.accent;

  const tabs: ReadonlyArray<{
    id: ControlsInputTab;
    label: string;
    active: boolean;
    icon: typeof Radio;
  }> = [
    { id: 'databot', label: 'Databot', active: databotActive, icon: Radio },
    { id: 'webcam', label: 'Webcam', active: webcamEnabled, icon: Hand },
    { id: 'voice', label: 'Voice', active: voiceState.active, icon: Mic },
  ];

  return (
    <section
      id="universal-controls-panel"
      data-testid="universal-controls-panel"
      aria-label="Universal input controls"
      className="lc-glass lc-drawer-max-h pointer-events-auto w-[min(352px,calc(100vw-24px))] rounded-xl flex flex-col text-xs overflow-hidden"
      style={{ ['--db-accent' as string]: accent }}
    >
      {/* Input Modality Tab Strip */}
      <div
        role="tablist"
        aria-label="Input sources"
        className="grid grid-cols-3 gap-1 p-1.5 border-b border-[var(--glass-border)] bg-black/22 shrink-0"
      >
        {tabs.map((t) => {
          const Icon = t.icon;
          const selected = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => onSelectTab(t.id)}
              className={`relative inline-flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-[11.5px] font-medium transition-colors cursor-pointer ${
                selected
                  ? 'bg-white/12 text-[var(--text)] font-semibold'
                  : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-white/5'
              }`}
            >
              <Icon
                className="w-3.5 h-3.5 shrink-0"
                style={selected || t.active ? { color: accent } : undefined}
                aria-hidden="true"
              />
              <span>{t.label}</span>
              {t.active && (
                <span
                  className="w-1.5 h-1.5 rounded-full lc-db-pulse shrink-0"
                  style={{ backgroundColor: accent }}
                  aria-hidden="true"
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Tab Body */}
      <div className="p-3.5 overflow-y-auto overscroll-contain touch-pan-y flex-1 min-h-0 flex flex-col gap-3">
        {activeTab === 'databot' ? (
          <DatabotPanel {...databotProps} embedded />
        ) : activeTab === 'webcam' ? (
          <div className="flex flex-col gap-3.5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="m-0 text-[13px] font-semibold text-[var(--text)]">
                  Webcam Tracking
                </h2>
                <p className="m-0 mt-1 text-[11px] text-[var(--muted)] leading-relaxed">
                  Universal across every scene—stays active as you explore.
                </p>
              </div>
              <button
                type="button"
                disabled={webcamLoading}
                onClick={onToggleWebcam}
                aria-pressed={webcamEnabled}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-[11.5px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-55"
                style={
                  webcamEnabled
                    ? { backgroundColor: accent, color: '#07100a' }
                    : {
                        backgroundColor: 'rgba(255,255,255,0.08)',
                        color: 'var(--text)',
                      }
                }
              >
                {webcamEnabled ? (
                  <>
                    <Video className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>On</span>
                  </>
                ) : (
                  <>
                    <VideoOff className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{webcamLoading ? 'Starting…' : 'Enable'}</span>
                  </>
                )}
              </button>
            </div>

            {webcamError && (
              <div
                role="alert"
                className="px-2.5 py-2 rounded-lg bg-amber-500/12 border border-amber-400/30 text-[11px] text-amber-100 leading-snug"
              >
                {webcamError}
              </div>
            )}

            <div className="pt-3 border-t border-[var(--glass-border)] flex flex-col gap-1">
              <div className="text-[11px] font-medium text-[var(--text)]">
                In {sceneMeta.name}
              </div>
              <p className="m-0 text-[11px] text-[var(--muted)] leading-relaxed">
                {WEBCAM_SCENE_TIPS[activeScene]}
              </p>
            </div>

            {/* Arc String-specific camera backdrop & skeleton controls live cleanly inside Webcam tab */}
            {activeScene === 'arc' && (
              <div className="pt-3 border-t border-[var(--glass-border)] flex flex-col gap-2.5">
                <div className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-medium text-[var(--text)]">
                    Camera Backdrop
                  </span>
                  <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-black/35">
                    {CAMERA_VIEW_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onCameraViewModeChange(opt.id)}
                        aria-pressed={cameraViewMode === opt.id}
                        className={`py-1.5 px-1.5 text-[11px] rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                          cameraViewMode === opt.id
                            ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                            : 'text-[var(--muted)] hover:text-[var(--text)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-medium text-[var(--text)]">
                    Hand Overlay
                  </span>
                  <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-black/35">
                    <button
                      type="button"
                      onClick={() => onSkeletonStyleChange('tracker')}
                      aria-pressed={skeletonStyle === 'tracker'}
                      className={`py-1.5 px-2 text-[11px] rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        skeletonStyle === 'tracker'
                          ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                          : 'text-[var(--muted)] hover:text-[var(--text)]'
                      }`}
                    >
                      Tracker Rig
                    </button>
                    <button
                      type="button"
                      onClick={() => onSkeletonStyleChange('gossamer')}
                      aria-pressed={skeletonStyle === 'gossamer'}
                      className={`py-1.5 px-2 text-[11px] rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        skeletonStyle === 'gossamer'
                          ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                          : 'text-[var(--muted)] hover:text-[var(--text)]'
                      }`}
                    >
                      Gossamer
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-3.5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="m-0 text-[13px] font-semibold text-[var(--text)]">
                  Voice & Breath Input
                </h2>
                <p className="m-0 mt-1 text-[11px] text-[var(--muted)] leading-relaxed">
                  Persistent microphone sensing for breath, hums, and soft puffs across all 12 scenes.
                </p>
              </div>
              <button
                type="button"
                disabled={voiceState.loading}
                onClick={onToggleVoice}
                aria-pressed={voiceState.active}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-[11.5px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-55"
                style={
                  voiceState.active
                    ? { backgroundColor: accent, color: '#07100a' }
                    : {
                        backgroundColor: 'rgba(255,255,255,0.08)',
                        color: 'var(--text)',
                      }
                }
              >
                <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {voiceState.active
                    ? 'On'
                    : voiceState.loading
                      ? 'Starting…'
                      : 'Enable'}
                </span>
              </button>
            </div>

            {voiceState.error && (
              <div
                role="alert"
                className="px-2.5 py-2 rounded-lg bg-amber-500/12 border border-amber-400/30 text-[11px] text-amber-100 leading-snug"
              >
                {voiceState.error}
              </div>
            )}

            {/* Live Voice & Breath Signal Meters */}
            <div className="flex flex-col gap-2 pt-3 border-t border-[var(--glass-border)]">
              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-[11px] text-[var(--muted)]">
                  <span>Breath Energy</span>
                  <span className="font-mono-nums">
                    {voiceState.active ? `${Math.round(voiceFrame.breath * 100)}%` : 'Idle'}
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-[width] duration-75"
                    style={{
                      backgroundColor: voiceState.active ? accent : 'rgba(255,255,255,0.2)',
                      width: `${Math.round(voiceFrame.breath * 100)}%`,
                    }}
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-[11px] text-[var(--muted)]">
                  <span>Voice Level</span>
                  <span className="font-mono-nums">
                    {voiceState.active ? `${Math.round(voiceFrame.level * 100)}%` : 'Idle'}
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-[width] duration-75"
                    style={{
                      backgroundColor: voiceState.active ? accent : 'rgba(255,255,255,0.2)',
                      width: `${Math.round(voiceFrame.level * 100)}%`,
                    }}
                  />
                </div>
              </div>

              <label className="flex flex-col gap-1 pt-1">
                <span className="flex items-center justify-between text-[11px] text-[var(--muted)]">
                  <span className="text-[var(--text)] font-medium">Mic Sensitivity</span>
                  <span className="font-mono-nums">{Math.round(voiceSensitivity * 100)}%</span>
                </span>
                <input
                  type="range"
                  min={0.15}
                  max={1}
                  step={0.05}
                  value={voiceSensitivity}
                  onChange={(e) => onVoiceSensitivityChange(Number.parseFloat(e.target.value))}
                  className="lc-range"
                />
              </label>
            </div>

            <div className="pt-3 border-t border-[var(--glass-border)] flex flex-col gap-1">
              <div className="text-[11px] font-medium text-[var(--text)]">
                In {sceneMeta.name}
              </div>
              <p className="m-0 text-[11px] text-[var(--muted)] leading-relaxed">
                {VOICE_SCENE_TIPS[activeScene]}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Quiet Universal Input Footer */}
      <div className="px-3.5 py-2 border-t border-[var(--glass-border)] text-[10.5px] text-[var(--muted)] flex items-center justify-between bg-black/18 shrink-0">
        <span>Touch & mouse always active</span>
        <span className="opacity-70">Esc to close</span>
      </div>
    </section>
  );
}
