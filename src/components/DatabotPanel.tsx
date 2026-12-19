import {
  Activity,
  Battery,
  Bluetooth,
  BluetoothOff,
  ChevronDown,
  Crosshair,
  Hand,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Wind,
  Zap,
} from 'lucide-react';
import { useState } from 'react';
import type { DatabotClientState } from '../databot/databotClient';
import {
  DATABOT_CHANNELS,
  DATABOT_FAMILY_LABELS,
  getChannelSpec,
  type DatabotChannelId,
  type DatabotSensorFamily,
} from '../databot/databotProtocol';
import {
  getSceneDatabotProfile,
  YETI_DATABOT_PRESETS,
  type SceneBehaviorTarget,
  type SensorBinding,
  type YetiDatabotPreset,
} from '../databot/sceneBindings';
import type { BindingRuntimeTelemetry } from '../databot/sensorMapper';
import { getSceneById, type LowCortisolSceneId } from './sceneCatalog';

export interface DatabotPanelProps {
  activeScene: LowCortisolSceneId;
  embedded?: boolean;
  clientState: DatabotClientState;
  bindings: ReadonlyArray<SensorBinding>;
  telemetry: Record<string, BindingRuntimeTelemetry>;
  paused: boolean;
  ledSyncEnabled: boolean;
  onConnectBluetooth: (showAllDevices?: boolean) => void;
  onReconnectBluetooth: () => void;
  onStartSimulator: () => void;
  onDisconnect: () => void;
  onTogglePaused: () => void;
  onCaptureRoomZero: () => void;
  onResetBindings: () => void;
  onUpdateBinding: (bindingId: string, patch: Partial<SensorBinding>) => void;
  onToggleLedSync: () => void;
  onPulseSimShake: () => void;
  onPulseSimBreath: () => void;
  onPulseSimAction?: (
    action: 'hop' | 'duck' | 'spin' | 'recoil' | 'aurora' | 'uva' | 'rgb' | 'heat' | 'pet'
  ) => void;
  onApplyYetiPreset?: (presetId: YetiDatabotPreset['id']) => void;
}

const FAMILIES: ReadonlyArray<DatabotSensorFamily> = ['motion', 'proximity', 'light', 'air'];

function formatSensorValue(channelId: DatabotChannelId, val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '—';
  const spec = getChannelSpec(channelId);
  const formatted = val.toFixed(spec.decimals);
  return spec.unit ? `${formatted}${spec.unit === '°' || spec.unit === '%' ? '' : ' '}${spec.unit}` : formatted;
}

function formatTargetOutput(target: SceneBehaviorTarget, val: number, triggered: boolean): string {
  if (target.kind === 'trigger') {
    return triggered ? 'PULSE' : 'Ready';
  }
  if (target.unit === 'x') {
    return `${val.toFixed(2)}x`;
  }
  if (target.kind === 'bipolar') {
    const sign = val > 0.01 ? '+' : '';
    return `${sign}${Math.round(val * 100)}%`;
  }
  if (target.max <= 1.05 && target.min >= 0) {
    return `${Math.round(val * 100)}%`;
  }
  return val.toFixed(2);
}

export function DatabotPanel({
  activeScene,
  embedded = false,
  clientState,
  bindings,
  telemetry,
  paused,
  ledSyncEnabled,
  onConnectBluetooth,
  onReconnectBluetooth,
  onStartSimulator,
  onDisconnect,
  onTogglePaused,
  onCaptureRoomZero,
  onResetBindings,
  onUpdateBinding,
  onToggleLedSync,
  onPulseSimShake,
  onPulseSimBreath,
  onPulseSimAction,
  onApplyYetiPreset,
}: DatabotPanelProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [zeroedFlash, setZeroedFlash] = useState<boolean>(false);

  const profile = getSceneDatabotProfile(activeScene);
  const sceneMeta = getSceneById(activeScene);
  const accent = sceneMeta.gallery.accent;

  const isConnected = clientState.status === 'connected';
  const isBusy =
    clientState.status === 'connecting' || clientState.status === 'reconfiguring';
  const isSim = clientState.mode === 'simulator' && isConnected;
  const isBle = clientState.mode === 'bluetooth';
  const targetById = new Map(profile.targets.map((t) => [t.id, t]));

  const handleRoomZeroClick = () => {
    onCaptureRoomZero();
    setZeroedFlash(true);
    window.setTimeout(() => setZeroedFlash(false), 1400);
  };

  return (
    <div
      id="databot-controls-panel"
      data-testid="databot-panel"
      aria-label="Databot sensor configuration"
      className={
        embedded
          ? 'flex flex-col gap-3 text-xs'
          : 'lc-glass pointer-events-auto w-[min(344px,calc(100vw-32px))] p-3.5 rounded-xl flex flex-col gap-3 text-xs max-h-[calc(100vh-96px)] overflow-y-auto'
      }
      style={{ ['--db-accent' as string]: accent }}
    >
      {/* Header & Live Status */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`w-2 h-2 rounded-full shrink-0 transition-colors ${
              isConnected && !paused
                ? 'lc-db-pulse'
                : isBusy
                  ? 'bg-amber-400 animate-pulse'
                  : 'bg-white/25'
            }`}
            style={
              isConnected && !paused
                ? { backgroundColor: accent, boxShadow: `0 0 10px ${accent}` }
                : undefined
            }
            aria-hidden="true"
          />
          <div className="min-w-0">
            <div className="font-semibold text-[12px] text-[var(--text)] leading-tight truncate">
              {isConnected
                ? clientState.deviceName || 'Databot'
                : isBusy
                  ? clientState.status === 'reconfiguring'
                    ? 'Switching sensors…'
                    : 'Connecting Databot…'
                  : 'Databot Sensor Control'}
            </div>
            <div className="text-[10.5px] text-[var(--muted)] leading-tight mt-0.5 truncate">
              {isSim
                ? 'Virtual simulator · live organic signals'
                : isConnected
                  ? paused
                    ? 'Streaming paused · manual controls only'
                    : 'Live BLE modulation active'
                  : 'Physical sensor input · preserves all controls'}
            </div>
          </div>
        </div>

        {isConnected && clientState.batteryPercent !== null && (
          <span
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-white/6 text-[10.5px] font-mono-nums text-[var(--muted)] shrink-0"
            title={`Databot battery: ${clientState.batteryPercent}%`}
          >
            <Battery className="w-3 h-3" aria-hidden="true" />
            {clientState.batteryPercent}%
          </span>
        )}
      </div>

      {/* Connection Controls */}
      {!isConnected ? (
        <div className="flex flex-col gap-1.5">
          <div className="flex gap-1.5">
            <button
              type="button"
              disabled={isBusy}
              onClick={() =>
                isBle && clientState.deviceName
                  ? onReconnectBluetooth()
                  : onConnectBluetooth(false)
              }
              className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg font-semibold transition-all whitespace-nowrap cursor-pointer disabled:opacity-55"
              style={{
                backgroundColor: accent,
                color: '#07100a',
              }}
            >
              <Bluetooth className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {isBusy
                  ? 'Pairing…'
                  : isBle && clientState.deviceName
                    ? 'Reconnect'
                    : 'Connect Databot'}
              </span>
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={onStartSimulator}
              className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg border border-[var(--glass-border)] bg-white/5 hover:bg-white/10 text-[var(--text)] font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-55"
              title="Run with live virtual sensor signals (no Databot required)"
            >
              <Activity className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Simulate</span>
            </button>
          </div>

          {!clientState.webBluetoothSupported ? (
            <p className="m-0 text-[10.5px] text-[var(--muted)] leading-snug">
              Web Bluetooth requires Chrome or Edge on desktop/Android. Click{' '}
              <strong className="text-[var(--text)]">Simulate</strong> to test sensor routing now.
            </p>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onConnectBluetooth(true)}
                className="text-[10.5px] text-[var(--muted)] hover:text-[var(--text)] underline underline-offset-2 cursor-pointer bg-transparent border-0 p-0"
              >
                My Databot isn’t listed (show all BLE)
              </button>
              {isBle && clientState.deviceName && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onConnectBluetooth(false)}
                  className="text-[10.5px] hover:opacity-85 underline underline-offset-2 cursor-pointer bg-transparent border-0 p-0"
                  style={{ color: accent }}
                >
                  Fresh scan
                </button>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleRoomZeroClick}
              className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg border border-[var(--glass-border)] bg-white/5 hover:bg-white/10 text-[var(--text)] font-medium transition-colors whitespace-nowrap cursor-pointer"
              title="Capture current room air, light, and resting tilt as baseline zero"
            >
              <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{zeroedFlash ? 'Room Zeroed ✓' : 'Zero to Room'}</span>
            </button>

            <button
              type="button"
              onClick={onTogglePaused}
              aria-pressed={paused}
              className={`inline-flex items-center justify-center gap-1 py-1.5 px-2.5 rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                paused
                  ? 'border-amber-400/40 bg-amber-400/15 text-amber-200'
                  : 'border-[var(--glass-border)] bg-white/5 hover:bg-white/10 text-[var(--text)]'
              }`}
              title={paused ? 'Resume sensor modulation' : 'Temporarily pause sensor modulation'}
            >
              {paused ? (
                <>
                  <Play className="w-3 h-3" aria-hidden="true" />
                  <span>Resume</span>
                </>
              ) : (
                <>
                  <Pause className="w-3 h-3" aria-hidden="true" />
                  <span>Pause</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onDisconnect}
              aria-label="Disconnect Databot"
              title="Disconnect Databot"
              className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-[var(--glass-border)] bg-white/5 hover:bg-red-500/15 hover:border-red-400/40 text-[var(--muted)] hover:text-red-200 transition-colors shrink-0 cursor-pointer"
            >
              <BluetoothOff className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {/* Simulator Impulse Bar */}
          {isSim && (
            <div className="flex flex-col gap-1.5 p-1.5 rounded-lg bg-black/30 border border-white/8">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] uppercase tracking-wider text-[var(--muted)] px-1">
                  Sim Cue
                </span>
                <button
                  type="button"
                  onClick={onPulseSimShake}
                  className="flex-1 inline-flex items-center justify-center gap-1 py-1 px-2 rounded-md bg-white/7 hover:bg-white/14 text-[11px] text-[var(--text)] font-medium transition-colors cursor-pointer"
                >
                  <Zap className="w-3 h-3" style={{ color: accent }} aria-hidden="true" />
                  <span>Shake</span>
                </button>
                <button
                  type="button"
                  onClick={onPulseSimBreath}
                  className="flex-1 inline-flex items-center justify-center gap-1 py-1 px-2 rounded-md bg-white/7 hover:bg-white/14 text-[11px] text-[var(--text)] font-medium transition-colors cursor-pointer"
                >
                  <Wind className="w-3 h-3" style={{ color: accent }} aria-hidden="true" />
                  <span>Breath</span>
                </button>
                {activeScene === 'yeti' && onPulseSimAction && (
                  <button
                    type="button"
                    onClick={() => onPulseSimAction('pet')}
                    className="flex-1 inline-flex items-center justify-center gap-1 py-1 px-2 rounded-md bg-white/7 hover:bg-white/14 text-[11px] text-[var(--text)] font-medium transition-colors cursor-pointer"
                  >
                    <Hand className="w-3 h-3" style={{ color: accent }} aria-hidden="true" />
                    <span>Pet</span>
                  </button>
                )}
              </div>
              {activeScene === 'yeti' && onPulseSimAction && (
                <div className="grid grid-cols-4 gap-1">
                  {(
                    [
                      ['hop', 'Hop'],
                      ['duck', 'Duck'],
                      ['spin', 'Spin'],
                      ['recoil', 'Recoil'],
                      ['aurora', 'Aurora'],
                      ['uva', 'UVa'],
                      ['rgb', 'RGB'],
                      ['heat', 'Sweat'],
                    ] as const
                  ).map(([act, lbl]) => (
                    <button
                      key={act}
                      type="button"
                      onClick={() => onPulseSimAction(act)}
                      className="py-1 px-1.5 rounded-md bg-white/6 hover:bg-white/14 text-[10.5px] text-[var(--text)] font-medium transition-colors cursor-pointer"
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {clientState.errorMessage && (
        <div
          role="alert"
          className="px-2.5 py-2 rounded-lg bg-amber-500/12 border border-amber-400/30 text-[11px] text-amber-100 leading-snug"
        >
          {clientState.errorMessage}
        </div>
      )}

      {/* Active Scene Preset Bar */}
      <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--glass-border)]">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text)]">
            <Sparkles className="w-3 h-3 shrink-0" style={{ color: accent }} aria-hidden="true" />
            <span className="truncate">{profile.presetName}</span>
          </div>
          <p className="m-0 mt-0.5 text-[10.5px] text-[var(--muted)] leading-snug">
            {profile.presetSummary}
          </p>
        </div>
        <button
          type="button"
          onClick={onResetBindings}
          title="Restore curated default sensor links for this scene"
          className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10.5px] text-[var(--muted)] hover:text-[var(--text)] hover:bg-white/8 transition-colors shrink-0 cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" aria-hidden="true" />
          <span>Reset</span>
        </button>
      </div>

      {/* Cryptid One-Click Multi-Sensor Lesson Presets */}
      {activeScene === 'yeti' && onApplyYetiPreset && (
        <div className="flex flex-wrap gap-1">
          {YETI_DATABOT_PRESETS.map((preset) => {
            const enabledSet = new Set(preset.enabledTargets);
            const isActivePreset =
              bindings.length > 0 &&
              bindings.every((b) => b.enabled === enabledSet.has(b.targetId));
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onApplyYetiPreset(preset.id)}
                className={`px-2 py-1 rounded-md text-[10.5px] font-medium transition-colors cursor-pointer border ${
                  isActivePreset
                    ? 'border-[var(--db-accent)] bg-white/12 text-[var(--text)]'
                    : 'border-white/10 bg-white/4 text-[var(--muted)] hover:text-[var(--text)] hover:bg-white/8'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Sensor -> Behavior Patchbay (hairline-separated rows, zero nested card chrome) */}
      <div className="flex flex-col divide-y divide-white/8 border-t border-[var(--glass-border)]">
        {bindings.map((binding) => {
          const target = targetById.get(binding.targetId);
          if (!target) return null;

          const runtime = telemetry[binding.id];
          const spec = getChannelSpec(binding.sensorId);
          const norm = runtime?.normalized ?? (target.kind === 'bipolar' ? 0.5 : 0);
          const mappedVal = runtime?.mappedValue ?? target.neutral;
          const triggered = Boolean(runtime?.triggered);
          const expanded = expandedId === binding.id;

          return (
            <div
              key={binding.id}
              className={`py-2.5 flex flex-col gap-2 transition-opacity ${
                binding.enabled ? '' : 'opacity-55'
              }`}
            >
              {/* Behavior Header Row */}
              <div className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-2 min-w-0 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={binding.enabled}
                    onChange={(e) =>
                      onUpdateBinding(binding.id, { enabled: e.target.checked })
                    }
                    className="w-3.5 h-3.5 rounded accent-[var(--db-accent)] cursor-pointer shrink-0"
                  />
                  <span className="font-medium text-[11.5px] text-[var(--text)] truncate">
                    {target.label}
                  </span>
                </label>

                <div className="flex items-center gap-1.5 shrink-0">
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono-nums transition-colors ${
                      triggered
                        ? 'font-bold'
                        : 'bg-white/6 text-[var(--muted)]'
                    }`}
                    style={
                      triggered
                        ? { backgroundColor: accent, color: '#07100a' }
                        : undefined
                    }
                  >
                    {isConnected && binding.enabled && !paused
                      ? formatTargetOutput(target, mappedVal, triggered)
                      : target.kind === 'trigger'
                        ? 'Cue'
                        : 'Idle'}
                  </span>

                  <button
                    type="button"
                    onClick={() => setExpandedId(expanded ? null : binding.id)}
                    aria-expanded={expanded}
                    aria-label={`Tune ${target.label} sensor link`}
                    className="inline-flex items-center justify-center w-5 h-5 rounded text-[var(--muted)] hover:text-[var(--text)] hover:bg-white/8 transition-colors cursor-pointer"
                  >
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform ${
                        expanded ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                </div>
              </div>

              {/* Sensor Picker + Live Readout */}
              <div className="flex items-center gap-2">
                <select
                  aria-label={`Databot sensor for ${target.label}`}
                  value={binding.sensorId}
                  onChange={(e) =>
                    onUpdateBinding(binding.id, {
                      sensorId: e.target.value as DatabotChannelId,
                    })
                  }
                  className="lc-select flex-1 min-w-0"
                >
                  {FAMILIES.map((fam) => (
                    <optgroup key={fam} label={DATABOT_FAMILY_LABELS[fam]}>
                      {DATABOT_CHANNELS.filter((c) => c.family === fam).map((ch) => (
                        <option key={ch.id} value={ch.id}>
                          {ch.label}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>

                <span className="font-mono-nums text-[10.5px] text-[var(--muted)] min-w-[54px] text-right shrink-0">
                  {isConnected ? formatSensorValue(binding.sensorId, runtime?.rawValue ?? null) : spec.shortLabel}
                </span>
              </div>

              {/* Live Signal Ribbon */}
              <div className="relative h-1 rounded-full bg-white/10 overflow-hidden">
                {target.kind === 'bipolar' ? (
                  <>
                    <div
                      className="absolute top-0 bottom-0 w-px bg-white/25 left-1/2"
                      aria-hidden="true"
                    />
                    <div
                      className="absolute top-0 bottom-0 rounded-full transition-[left,width] duration-75"
                      style={{
                        backgroundColor: binding.enabled ? accent : 'rgba(255,255,255,0.2)',
                        left: norm >= 0.5 ? '50%' : `${norm * 100}%`,
                        width: `${Math.abs(norm - 0.5) * 100}%`,
                      }}
                    />
                  </>
                ) : (
                  <div
                    className="h-full rounded-full transition-[width] duration-75"
                    style={{
                      backgroundColor: binding.enabled ? accent : 'rgba(255,255,255,0.2)',
                      width: `${Math.max(0, Math.min(100, norm * 100))}%`,
                    }}
                  />
                )}
              </div>

              {/* Collapsible Micro-Tuning */}
              {expanded && (
                <div className="flex flex-col gap-2 pt-2 mt-0.5 border-t border-white/8 text-[11px]">
                  <p className="m-0 text-[10.5px] text-[var(--muted)] leading-snug">
                    {spec.hint}
                  </p>

                  <label className="flex flex-col gap-1">
                    <span className="flex items-center justify-between text-[var(--muted)]">
                      <span>{target.kind === 'trigger' ? 'Sensitivity' : 'Influence'}</span>
                      <span className="font-mono-nums">{Math.round(binding.influence * 100)}%</span>
                    </span>
                    <input
                      type="range"
                      min={0.1}
                      max={1}
                      step={0.05}
                      value={binding.influence}
                      onChange={(e) =>
                        onUpdateBinding(binding.id, {
                          influence: Number.parseFloat(e.target.value),
                        })
                      }
                      className="lc-range"
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="flex items-center justify-between text-[var(--muted)]">
                      <span>Calm Smoothing</span>
                      <span className="font-mono-nums">{Math.round(binding.smoothing * 100)}%</span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={0.95}
                      step={0.05}
                      value={binding.smoothing}
                      onChange={(e) =>
                        onUpdateBinding(binding.id, {
                          smoothing: Number.parseFloat(e.target.value),
                        })
                      }
                      className="lc-range"
                    />
                  </label>

                  <div className="flex items-center gap-1.5 pt-0.5">
                    <button
                      type="button"
                      aria-pressed={binding.invert}
                      onClick={() =>
                        onUpdateBinding(binding.id, { invert: !binding.invert })
                      }
                      className={`flex-1 py-1 px-2 rounded-md border text-[10.5px] transition-colors cursor-pointer ${
                        binding.invert
                          ? 'bg-white/14 border-white/28 text-[var(--text)] font-medium'
                          : 'bg-white/4 border-white/10 text-[var(--muted)] hover:text-[var(--text)]'
                      }`}
                    >
                      Invert: {binding.invert ? 'On' : 'Off'}
                    </button>
                    <button
                      type="button"
                      aria-pressed={binding.useRoomZero}
                      onClick={() =>
                        onUpdateBinding(binding.id, { useRoomZero: !binding.useRoomZero })
                      }
                      className={`flex-1 py-1 px-2 rounded-md border text-[10.5px] transition-colors cursor-pointer ${
                        binding.useRoomZero
                          ? 'bg-white/14 border-white/28 text-[var(--text)] font-medium'
                          : 'bg-white/4 border-white/10 text-[var(--muted)] hover:text-[var(--text)]'
                      }`}
                    >
                      Mode: {binding.useRoomZero ? 'Room Zero' : 'Absolute'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Physical LED Mood Sync (Bluetooth only) */}
      {isBle && isConnected && (
        <label className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--glass-border)] text-[11px] text-[var(--muted)] cursor-pointer">
          <span>Mirror scene accent on Databot LED</span>
          <input
            type="checkbox"
            checked={ledSyncEnabled}
            onChange={onToggleLedSync}
            className="w-3.5 h-3.5 accent-[var(--db-accent)] cursor-pointer"
          />
        </label>
      )}
    </div>
  );
}
