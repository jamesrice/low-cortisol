import { LayoutGrid, SlidersHorizontal, Sparkles, Volume2, VolumeX } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createElectricAudio, type ElectricAudioController } from './audio/electricAudio';
import {
  createVoiceInput,
  type VoiceFrame,
  type VoiceInputController,
  type VoiceInputState,
} from './audio/voiceInput';
import { ControlsPanel, type ControlsInputTab } from './components/ControlsPanel';
import { HudOverlay, type HudStats, type InteractionMode } from './components/HudOverlay';
import {
  buildEmbeddedSceneUrl,
  getSceneById,
  hasExplicitSceneQuery,
  LOW_CORTISOL_SCENES,
  resolveSceneFromQuery,
  type LowCortisolSceneId,
} from './components/sceneCatalog';
import { SceneGallery } from './components/SceneGallery';
import { ScenePicker } from './components/ScenePicker';
import {
  DatabotClient,
  isWebBluetoothSupported,
  type DatabotClientState,
} from './databot/databotClient';
import {
  DATABOT_BLUE_LED,
  hexToDatabotLed,
  type DatabotSample,
} from './databot/databotProtocol';
import {
  applyYetiPreset,
  collectRequiredHardwareKeys,
  collectStreamingHardwareKeys,
  createDefaultBindingsForScene,
  type SensorBinding,
  type YetiDatabotPreset,
} from './databot/sceneBindings';
import {
  DatabotSensorMapper,
  type BindingRuntimeTelemetry,
} from './databot/sensorMapper';
import {
  applyPreset,
  clearStrings,
  createElectricString,
  createSimulationState,
  DEFAULT_SIM_CONFIG,
  ELECTRIC_PALETTES,
  exciteString,
  findNearestAnchor,
  interactTouchesWithStrings,
  rescaleStrings,
  resolvePaletteForNewString,
  SPECTRUM_ORDER,
  stepSimulation,
  type ElectricPaletteId,
  type SimConfig,
  type SimulationState,
  type StringPresetId,
  type SweptTouch,
  type Vec2,
} from './physics/electricString';
import {
  renderElectricScene,
  type ActiveCursorVisual,
  type CameraViewMode,
  type PreviewLine,
  type SkeletonStyle,
} from './renderer/canvasRenderer';
import { createHandTracker, type HandTrackerController } from './vision/handTracker';

interface PointerTrack {
  prevX: number;
  prevY: number;
  x: number;
  y: number;
  down: boolean;
  lastTime: number;
}

interface ActiveDrawGesture {
  pointerId: number;
  start: Vec2;
  end: Vec2;
  palette: Exclude<ElectricPaletteId, 'spectrum'>;
}

interface ActiveAnchorDrag {
  pointerId: number;
  stringId: number;
  end: 'start' | 'end';
}

interface TwoHandPinchState {
  active: boolean;
  start: Vec2;
  end: Vec2;
  palette: Exclude<ElectricPaletteId, 'spectrum'>;
}

interface HeldAnchorByHand {
  handIndex: number;
  stringId: number;
  end: 'start' | 'end';
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const remoteIframeRef = useRef<HTMLIFrameElement | null>(null);

  // React UI state (only updated on deliberate user actions or ~4Hz stats sync — never at 60Hz)
  const [galleryOpen, setGalleryOpen] = useState<boolean>(
    () => !hasExplicitSceneQuery(window.location.search)
  );
  const [activeScene, setActiveScene] = useState<LowCortisolSceneId>(() =>
    resolveSceneFromQuery(new URLSearchParams(window.location.search).get('demo'))
  );
  const initialRemoteDemoRef = useRef<string | null>(
    !hasExplicitSceneQuery(window.location.search) ||
      activeScene === 'arc' ||
      activeScene === 'rocky' ||
      activeScene === 'yeti' ||
      activeScene === 'stephenson' ||
      activeScene === 'telomere' ||
      activeScene === 'eagle' ||
      activeScene === 'mirror' ||
      activeScene === 'bonfire' ||
      activeScene === 'scenery'
      ? null
      : (getSceneById(activeScene).liveDemoParam ?? 'moss')
  );
  const [vcamClean, setVcamClean] = useState<boolean>(() => {
    const p = new URLSearchParams(window.location.search);
    return p.get('vcam') === '1' || p.get('clean') === '1';
  });
  const [mode, setMode] = useState<InteractionMode>('strum');
  const [optionsOpen, setOptionsOpen] = useState<boolean>(false);
  const [remoteOptionsOpen, setRemoteOptionsOpen] = useState<boolean>(false);
  const [inputsPanelOpen, setInputsPanelOpen] = useState<boolean>(false);
  const [inputsActiveTab, setInputsActiveTab] = useState<ControlsInputTab>('databot');
  const [databotPaused, setDatabotPaused] = useState<boolean>(false);
  const [databotLedSync, setDatabotLedSync] = useState<boolean>(false);
  const [voiceState, setVoiceState] = useState<VoiceInputState>({
    active: false,
    loading: false,
    error: null,
  });
  const [voiceFrame, setVoiceFrame] = useState<VoiceFrame>({
    active: false,
    level: 0,
    breath: 0,
    pitch: 0.5,
    puff: false,
  });
  const [voiceSensitivity, setVoiceSensitivity] = useState<number>(0.65);
  const [webcamError, setWebcamError] = useState<string | null>(null);
  const [databotBindingsByScene, setDatabotBindingsByScene] = useState<
    Record<LowCortisolSceneId, SensorBinding[]>
  >(() => {
    const map = {} as Record<LowCortisolSceneId, SensorBinding[]>;
    for (const scene of LOW_CORTISOL_SCENES) {
      map[scene.id] = createDefaultBindingsForScene(scene.id);
    }
    return map;
  });
  const [databotClientState, setDatabotClientState] = useState<DatabotClientState>(() => ({
    mode: 'off',
    status: 'disconnected',
    deviceName: null,
    batteryPercent: null,
    activeHardwareKeys: [],
    errorMessage: null,
    webBluetoothSupported: isWebBluetoothSupported(),
    packetsReceived: 0,
  }));
  const [databotTelemetry, setDatabotTelemetry] = useState<
    Record<string, BindingRuntimeTelemetry>
  >({});
  const [palette, setPalette] = useState<ElectricPaletteId>('lime');
  const [activePreset, setActivePreset] = useState<StringPresetId | null>('single');
  const [config, setConfig] = useState<SimConfig>(DEFAULT_SIM_CONFIG);
  const [handsActive, setHandsActive] = useState<boolean>(false);
  const [handsLoading, setHandsLoading] = useState<boolean>(false);
  const [handsCount, setHandsCount] = useState<number>(0);
  const [cameraViewMode, setCameraViewMode] = useState<CameraViewMode>('full');
  const [skeletonStyle, setSkeletonStyle] = useState<SkeletonStyle>('tracker');
  const [audioEnabled, setAudioEnabled] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [stats, setStats] = useState<HudStats>({ stringCount: 1, fps: 60, totalPlucks: 0 });
  const [humIntensity, setHumIntensity] = useState<number>(0);
  const [hasInteractedArc, setHasInteractedArc] = useState<boolean>(false);
  const [sceneVeilVisible, setSceneVeilVisible] = useState<boolean>(
    () => hasExplicitSceneQuery(window.location.search)
  );

  // Live simulation refs accessed directly by the 60fps requestAnimationFrame loop
  const galleryOpenRef = useRef<boolean>(galleryOpen);
  const activeSceneRef = useRef<LowCortisolSceneId>(activeScene);
  const simRef = useRef<SimulationState>(createSimulationState());
  const configRef = useRef<SimConfig>(DEFAULT_SIM_CONFIG);
  const modeRef = useRef<InteractionMode>('strum');
  const paletteRef = useRef<ElectricPaletteId>('lime');
  const cameraViewModeRef = useRef<CameraViewMode>('full');
  const skeletonStyleRef = useRef<SkeletonStyle>('tracker');
  const audioRef = useRef<ElectricAudioController | null>(null);
  const trackerRef = useRef<HandTrackerController | null>(null);

  const pointersRef = useRef<Map<number, PointerTrack>>(new Map());
  const drawGestureRef = useRef<ActiveDrawGesture | null>(null);
  const anchorDragRef = useRef<ActiveAnchorDrag | null>(null);
  const twoHandPinchRef = useRef<TwoHandPinchState | null>(null);
  const heldAnchorHandRef = useRef<HeldAnchorByHand | null>(null);
  const cursorVisualRef = useRef<ActiveCursorVisual | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const veilTimerRef = useRef<number | null>(null);
  const hasInteractedArcRef = useRef<boolean>(false);

  // Persistent Universal Input refs (Databot + Voice + Webcam + Audio survive scene switches)
  const databotClientRef = useRef<DatabotClient | null>(null);
  const databotMapperRef = useRef<DatabotSensorMapper>(new DatabotSensorMapper());
  const databotBindingsRef = useRef<Record<LowCortisolSceneId, SensorBinding[]>>(databotBindingsByScene);
  const inputsPanelOpenRef = useRef<boolean>(inputsPanelOpen);
  const databotPausedRef = useRef<boolean>(databotPaused);
  const databotLedSyncRef = useRef<boolean>(databotLedSync);
  const arcDatabotModRef = useRef<Record<string, number> | null>(null);
  const arcVoiceLevelRef = useRef<number>(0);
  const lastTelemetryUiSyncMsRef = useRef<number>(0);
  const lastVoiceUiSyncMsRef = useRef<number>(0);
  const voiceInputRef = useRef<VoiceInputController | null>(null);
  const universalAudioRef = useRef<boolean>(audioEnabled);
  const universalWebcamRef = useRef<boolean>(handsActive);

  const showToast = useCallback((msg: string, durationMs = 3200) => {
    setToastMessage(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, durationMs);
  }, []);

  const markArcInteracted = useCallback(() => {
    if (!hasInteractedArcRef.current) {
      hasInteractedArcRef.current = true;
      setHasInteractedArc(true);
    }
  }, []);

  const revealSceneVeilSoon = useCallback((delayMs = 260) => {
    if (veilTimerRef.current !== null) {
      window.clearTimeout(veilTimerRef.current);
    }
    veilTimerRef.current = window.setTimeout(() => {
      setSceneVeilVisible(false);
      veilTimerRef.current = null;
    }, delayMs);
  }, []);

  // Dissolve initial direct-URL veil gently once mounted
  useEffect(() => {
    if (sceneVeilVisible && !galleryOpen) {
      revealSceneVeilSoon(activeScene === 'arc' ? 220 : 520);
    }
    return () => {
      if (veilTimerRef.current !== null) {
        window.clearTimeout(veilTimerRef.current);
      }
    };
  }, [activeScene, galleryOpen, revealSceneVeilSoon, sceneVeilVisible]);

  const syncUniversalInputsToIframe = useCallback((win: Window | null | undefined) => {
    if (!win) return;
    win.postMessage(
      { type: 'lc:set-audio', enabled: universalAudioRef.current },
      window.location.origin
    );
    win.postMessage(
      { type: 'lc:set-webcam', enabled: universalWebcamRef.current },
      window.location.origin
    );
  }, []);

  const handleSelectScene = useCallback(
    (next: LowCortisolSceneId, options?: { pushHistory?: boolean }) => {
      const wasInGallery = galleryOpenRef.current;
      galleryOpenRef.current = false;
      activeSceneRef.current = next;
      if (
        next === 'arc' ||
        next === 'rocky' ||
        next === 'yeti' ||
        next === 'stephenson' ||
        next === 'telomere' ||
        next === 'eagle' ||
        next === 'mirror' ||
        next === 'bonfire' ||
        next === 'scenery'
      ) {
        // Explicitly release outgoing iframe hardware tracks before unmount so incoming scene can claim them cleanly
        remoteIframeRef.current?.contentWindow?.postMessage(
          { type: 'lc:stop-sensors' },
          window.location.origin
        );
        initialRemoteDemoRef.current = null;
      } else if (!initialRemoteDemoRef.current || wasInGallery) {
        initialRemoteDemoRef.current = getSceneById(next).liveDemoParam ?? 'moss';
      } else {
        // Already inside the persistent embedded WebGPU host — switch instantaneously & keep universal inputs synced
        const win = remoteIframeRef.current?.contentWindow;
        if (win) {
          win.postMessage(
            { type: 'lc:select-scene', scene: getSceneById(next).liveDemoParam ?? 'moss' },
            window.location.origin
          );
          window.setTimeout(() => syncUniversalInputsToIframe(win), 180);
        }
      }
      setGalleryOpen(false);
      setActiveScene(next);
      setSceneVeilVisible(true);
      revealSceneVeilSoon(next === 'arc' ? 180 : 680);
      setOptionsOpen(false);
      setRemoteOptionsOpen(false);
      setWebcamError(null);

      // Sync Arc String's native audio & hand tracker to the universal state without resetting it!
      if (next === 'arc') {
        if (universalAudioRef.current) {
          if (!audioRef.current) audioRef.current = createElectricAudio();
          void audioRef.current.setEnabled(true);
        }
        if (universalWebcamRef.current) {
          if (!trackerRef.current) trackerRef.current = createHandTracker();
          setHandsLoading(true);
          void trackerRef.current
            .start()
            .then(() => {
              setWebcamError(null);
            })
            .catch((err) => {
              const msg =
                err instanceof Error && err.name === 'NotAllowedError'
                  ? 'Camera permission declined.'
                  : 'Unable to start webcam.';
              setWebcamError(msg);
              universalWebcamRef.current = false;
              setHandsActive(false);
            })
            .finally(() => setHandsLoading(false));
        }
      } else {
        // Release Arc String's own camera & audio node while another scene owns them (keep universal toggle ON!)
        trackerRef.current?.stop();
        setHandsCount(0);
        if (audioRef.current?.enabled) {
          void audioRef.current.setEnabled(false);
        }
      }

      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.set('demo', next);
      if (options?.pushHistory ?? wasInGallery) {
        window.history.pushState({ view: 'scene', scene: next }, '', nextUrl.toString());
      } else {
        window.history.replaceState({ view: 'scene', scene: next }, '', nextUrl.toString());
      }
    },
    [syncUniversalInputsToIframe]
  );

  const handleOpenGallery = useCallback(
    (options?: { skipHistory?: boolean }) => {
      remoteIframeRef.current?.contentWindow?.postMessage(
        { type: 'lc:stop-sensors' },
        window.location.origin
      );
      trackerRef.current?.stop();
      setHandsCount(0);
      if (audioRef.current?.enabled) {
        void audioRef.current.setEnabled(false);
      }
      initialRemoteDemoRef.current = null;
      galleryOpenRef.current = true;
      setGalleryOpen(true);
      setOptionsOpen(false);
      setRemoteOptionsOpen(false);
      setInputsPanelOpen(false);
      arcDatabotModRef.current = null;
      arcVoiceLevelRef.current = 0;
      if (!options?.skipHistory) {
        const nextUrl = new URL(window.location.href);
        nextUrl.searchParams.delete('demo');
        window.history.pushState({ view: 'gallery' }, '', nextUrl.toString());
      }
    },
    []
  );

  // Support browser Back/Forward seamlessly between the floating gallery and scenes
  useEffect(() => {
    const onPopState = () => {
      if (!hasExplicitSceneQuery(window.location.search)) {
        handleOpenGallery({ skipHistory: true });
      } else {
        const target = resolveSceneFromQuery(new URLSearchParams(window.location.search).get('demo'));
        handleSelectScene(target, { pushHistory: false });
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [handleOpenGallery, handleSelectScene]);

  const clearRemoteDatabotMod = useCallback(() => {
    arcDatabotModRef.current = null;
    remoteIframeRef.current?.contentWindow?.postMessage(
      {
        type: 'lc:databot-mod',
        active: false,
        sceneId: activeSceneRef.current,
        values: {},
        normalized: {},
        triggers: [],
      },
      window.location.origin
    );
  }, []);

  const getActiveDatabotLed = useCallback(
    (sceneId: LowCortisolSceneId, syncEnabled: boolean) =>
      syncEnabled ? hexToDatabotLed(getSceneById(sceneId).gallery.accent) : DATABOT_BLUE_LED,
    []
  );

  // Keep live Databot refs synchronized with React state
  useEffect(() => {
    databotBindingsRef.current = databotBindingsByScene;
  }, [databotBindingsByScene]);

  useEffect(() => {
    inputsPanelOpenRef.current = inputsPanelOpen;
  }, [inputsPanelOpen]);

  useEffect(() => {
    universalAudioRef.current = audioEnabled;
  }, [audioEnabled]);

  useEffect(() => {
    universalWebcamRef.current = handsActive;
  }, [handsActive]);

  useEffect(() => {
    databotPausedRef.current = databotPaused;
    if (databotPaused) {
      clearRemoteDatabotMod();
    }
  }, [databotPaused, clearRemoteDatabotMod]);

  useEffect(() => {
    databotLedSyncRef.current = databotLedSync;
  }, [databotLedSync]);

  // Mount persistent host-level Databot client once
  useEffect(() => {
    const client = new DatabotClient({
      onStateChange: (nextState) => {
        setDatabotClientState(nextState);
        if (nextState.status !== 'connected') {
          arcDatabotModRef.current = null;
          remoteIframeRef.current?.contentWindow?.postMessage(
            {
              type: 'lc:databot-mod',
              active: false,
              sceneId: activeSceneRef.current,
              values: {},
              normalized: {},
              triggers: [],
            },
            window.location.origin
          );
        }
      },
      onSample: (sample: DatabotSample) => {
        const sceneId = activeSceneRef.current;
        const bindings = databotBindingsRef.current[sceneId] ?? [];
        const nowMs = performance.now();
        const result = databotMapperRef.current.evaluate(sceneId, bindings, sample, nowMs / 1000);

        if (inputsPanelOpenRef.current && nowMs - lastTelemetryUiSyncMsRef.current >= 75) {
          lastTelemetryUiSyncMsRef.current = nowMs;
          setDatabotTelemetry(result.telemetry);
        }

        if (galleryOpenRef.current || databotPausedRef.current) {
          return;
        }

        if (sceneId === 'arc') {
          arcDatabotModRef.current = result.packet.values;
          const v = result.packet.values.voltage;
          if (typeof v === 'number' && v > 1.28) {
            const sim = simRef.current;
            const w = window.innerWidth;
            const gentleVel = (v - 1.2) * 210;
            for (const s of sim.strings) {
              if (s.energy < 0.35) {
                exciteString(sim, s, 0.5, (Math.random() < 0.5 ? 1 : -1) * gentleVel, 0.35, configRef.current, w);
              }
            }
          }
          if (result.packet.triggers.includes('strum')) {
            markArcInteracted();
            const sim = simRef.current;
            const w = window.innerWidth;
            sim.strings.forEach((s, i) => {
              const ev = exciteString(
                sim,
                s,
                0.5,
                (i % 2 === 0 ? 1 : -1) * 620,
                0.72,
                configRef.current,
                w
              );
              audioRef.current?.triggerPluck(ev, configRef.current.reverb);
            });
          }
        } else {
          remoteIframeRef.current?.contentWindow?.postMessage(
            result.packet,
            window.location.origin
          );
        }
      },
    });

    databotClientRef.current = client;
    return () => {
      client.dispose();
      databotClientRef.current = null;
    };
  }, []);

  // Keep hardware stream synced only if a scene/binding requests an extra key outside the active superset
  useEffect(() => {
    const client = databotClientRef.current;
    if (!client) return;
    const st = client.getState();
    if (st.mode === 'off' || st.status !== 'connected') return;
    const bindings = databotBindingsByScene[activeScene] ?? [];
    const requiredKeys = collectRequiredHardwareKeys(bindings);
    const led = getActiveDatabotLed(activeScene, databotLedSyncRef.current);
    void client.reconfigureSensors(requiredKeys, led);
  }, [activeScene, databotBindingsByScene, getActiveDatabotLed]);

  // Mount persistent universal host-level Voice/Breath engine once (survives all scene switches)
  useEffect(() => {
    const voice = createVoiceInput({
      onStateChange: (st) => {
        setVoiceState(st);
        if (!st.active) {
          arcVoiceLevelRef.current = 0;
          setVoiceFrame({ active: false, level: 0, breath: 0, pitch: 0.5, puff: false });
        }
      },
      onFrame: (frame) => {
        const nowMs = performance.now();
        if (inputsPanelOpenRef.current && nowMs - lastVoiceUiSyncMsRef.current >= 60) {
          lastVoiceUiSyncMsRef.current = nowMs;
          setVoiceFrame(frame);
        }

        if (galleryOpenRef.current) {
          arcVoiceLevelRef.current = 0;
          return;
        }

        const sceneId = activeSceneRef.current;
        if (sceneId === 'arc') {
          arcVoiceLevelRef.current = frame.active ? frame.level : 0;
          if (frame.active && frame.puff) {
            markArcInteracted();
            const sim = simRef.current;
            const w = window.innerWidth;
            sim.strings.forEach((s, i) => {
              const ev = exciteString(
                sim,
                s,
                0.5,
                (i % 2 === 0 ? 1 : -1) * 580,
                0.68,
                configRef.current,
                w
              );
              audioRef.current?.triggerPluck(ev, configRef.current.reverb);
            });
          }
        } else {
          remoteIframeRef.current?.contentWindow?.postMessage(
            { type: 'lc:voice-frame', ...frame },
            window.location.origin
          );
        }
      },
    });
    voiceInputRef.current = voice;
    return () => {
      voice.dispose();
      voiceInputRef.current = null;
    };
  }, []);

  const handleToggleVoice = useCallback(async () => {
    const voice = voiceInputRef.current;
    if (!voice) return;
    if (voice.active) {
      voice.stop();
    } else {
      await voice.start();
    }
  }, []);

  const handleVoiceSensitivityChange = useCallback((val: number) => {
    setVoiceSensitivity(val);
    voiceInputRef.current?.setSensitivity(val);
  }, []);

  const isWideViewport = () => typeof window !== 'undefined' && window.innerWidth >= 1180;

  const handleToggleInputsPanel = useCallback(() => {
    setInputsPanelOpen((prev) => {
      const next = !prev;
      if (next && !isWideViewport()) {
        setOptionsOpen(false);
        if (remoteOptionsOpen) {
          remoteIframeRef.current?.contentWindow?.postMessage(
            { type: 'lc:toggle-controls' },
            window.location.origin
          );
        }
      }
      return next;
    });
  }, [remoteOptionsOpen]);

  const handleConnectDatabot = useCallback(
    (showAllDevices = false) => {
      const client = databotClientRef.current;
      if (!client) return;
      const bindings = databotBindingsRef.current[activeSceneRef.current] ?? [];
      const keys = collectStreamingHardwareKeys(bindings);
      const led = getActiveDatabotLed(activeSceneRef.current, databotLedSyncRef.current);
      setDatabotPaused(false);
      void client.connectBluetooth(keys, { showAllDevices, led });
    },
    [getActiveDatabotLed]
  );

  const handleReconnectDatabot = useCallback(() => {
    const client = databotClientRef.current;
    if (!client) return;
    const bindings = databotBindingsRef.current[activeSceneRef.current] ?? [];
    const keys = collectStreamingHardwareKeys(bindings);
    const led = getActiveDatabotLed(activeSceneRef.current, databotLedSyncRef.current);
    setDatabotPaused(false);
    void client.reconnectBluetooth(keys, led);
  }, [getActiveDatabotLed]);

  const handleStartDatabotSimulator = useCallback(() => {
    const client = databotClientRef.current;
    if (!client) return;
    const bindings = databotBindingsRef.current[activeSceneRef.current] ?? [];
    const keys = collectRequiredHardwareKeys(bindings);
    setDatabotPaused(false);
    client.startSimulator(keys);
  }, []);

  const handleDisconnectDatabot = useCallback(() => {
    databotClientRef.current?.disconnect();
    databotMapperRef.current.reset();
    setDatabotTelemetry({});
    clearRemoteDatabotMod();
  }, [clearRemoteDatabotMod]);

  const handleCaptureRoomZero = useCallback(() => {
    databotMapperRef.current.captureRoomZero();
  }, []);

  const handleResetDatabotBindings = useCallback(() => {
    const sceneId = activeSceneRef.current;
    setDatabotBindingsByScene((prev) => ({
      ...prev,
      [sceneId]: createDefaultBindingsForScene(sceneId),
    }));
  }, []);

  const handleApplyYetiDatabotPreset = useCallback((presetId: YetiDatabotPreset['id']) => {
    setDatabotBindingsByScene((prev) => ({
      ...prev,
      yeti: applyYetiPreset(prev.yeti ?? createDefaultBindingsForScene('yeti'), presetId),
    }));
  }, []);

  const handleUpdateDatabotBinding = useCallback(
    (bindingId: string, patch: Partial<SensorBinding>) => {
      const sceneId = activeSceneRef.current;
      setDatabotBindingsByScene((prev) => ({
        ...prev,
        [sceneId]: (prev[sceneId] ?? []).map((b) =>
          b.id === bindingId ? { ...b, ...patch } : b
        ),
      }));
    },
    []
  );

  const handleToggleRemoteOptions = useCallback(() => {
    if (!isWideViewport()) {
      setInputsPanelOpen(false);
    }
    const win = remoteIframeRef.current?.contentWindow;
    if (win) {
      win.postMessage({ type: 'lc:toggle-controls' }, window.location.origin);
    }
  }, []);

  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      if (ev.origin !== window.location.origin) return;
      if (ev.data && typeof ev.data === 'object') {
        if (ev.data.type === 'lc:controls-state') {
          setRemoteOptionsOpen(Boolean(ev.data.open));
        } else if (ev.data.type === 'lc:vcam-mode') {
          setVcamClean(Boolean(ev.data.active));
        } else if (ev.data.type === 'lc:webcam-status') {
          setHandsLoading(Boolean(ev.data.loading));
          if (typeof ev.data.error === 'string' && ev.data.error) {
            setWebcamError(ev.data.error);
            if (!ev.data.active) {
              universalWebcamRef.current = false;
              setHandsActive(false);
            }
          } else if (ev.data.active) {
            setWebcamError(null);
          }
        }
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  // Global hotkeys: Esc dismisses open drawers, Shift+V toggles clean OBS feed, Alt+1 Mirror, Alt+2 Arc String
  useEffect(() => {
    const onGlobalKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setInputsPanelOpen(false);
        setOptionsOpen(false);
        if (remoteOptionsOpen) {
          remoteIframeRef.current?.contentWindow?.postMessage(
            { type: 'lc:toggle-controls' },
            window.location.origin
          );
        }
        return;
      }
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
        return;
      }
      if (e.shiftKey && (e.key === 'V' || e.key === 'v')) {
        e.preventDefault();
        setVcamClean((prev) => {
          const next = !prev;
          remoteIframeRef.current?.contentWindow?.postMessage(
            { type: 'lc:vcam-mode', active: next },
            window.location.origin
          );
          return next;
        });
      } else if (e.altKey && e.code === 'Digit1') {
        e.preventDefault();
        handleSelectScene('mirror');
      } else if (e.altKey && e.code === 'Digit2') {
        e.preventDefault();
        handleSelectScene('arc');
      }
    };
    window.addEventListener('keydown', onGlobalKey);
    return () => window.removeEventListener('keydown', onGlobalKey);
  }, [handleSelectScene, remoteOptionsOpen]);

  // Keep body theme class synced with active scene or selected electric palette
  useEffect(() => {
    activeSceneRef.current = activeScene;
    paletteRef.current = palette;
    const body = document.body;
    body.classList.remove('theme-violet', 'theme-cyan', 'theme-amber', 'theme-spectrum');
    if (
      activeScene === 'snow' ||
      activeScene === 'yeti' ||
      activeScene === 'telomere' ||
      activeScene === 'eagle' ||
      activeScene === 'mirror'
    ) {
      body.classList.add('theme-cyan');
    } else if (
      activeScene === 'dog' ||
      activeScene === 'rocky' ||
      activeScene === 'stephenson' ||
      activeScene === 'bonfire' ||
      activeScene === 'scenery'
    ) {
      body.classList.add('theme-amber');
    } else if (activeScene === 'film') {
      body.classList.add('theme-spectrum');
    } else if (activeScene === 'arc') {
      if (palette === 'spectrum') {
        body.classList.add('theme-spectrum');
      } else {
        const cls = ELECTRIC_PALETTES[palette].bodyTheme;
        if (cls) body.classList.add(cls);
      }
    }
  }, [palette, activeScene]);

  useEffect(() => {
    configRef.current = config;
  }, [config]);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    cameraViewModeRef.current = cameraViewMode;
  }, [cameraViewMode]);

  const handleCameraViewModeChange = useCallback(
    (next: CameraViewMode) => {
      setCameraViewMode(next);
      showToast(
        next === 'full'
          ? 'Camera: Full View'
          : next === 'dim'
            ? 'Camera: 50% Opacity'
            : 'Camera: Off',
        1800
      );
    },
    [showToast]
  );

  useEffect(() => {
    skeletonStyleRef.current = skeletonStyle;
  }, [skeletonStyle]);

  const handlePaletteChange = useCallback((next: ElectricPaletteId) => {
    setPalette(next);
    const sim = simRef.current;
    // Immediately re-tint existing strings so palette changes feel tactile & instant
    sim.strings.forEach((s, idx) => {
      s.palette = next === 'spectrum' ? SPECTRUM_ORDER[idx % SPECTRUM_ORDER.length] : next;
      s.anchorFlash = 0.7;
    });
  }, []);

  const handleApplyPreset = useCallback(
    (preset: StringPresetId) => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      applyPreset(simRef.current, preset, w, h, paletteRef.current);
      setActivePreset(preset);
      setStats((prev) => ({
        ...prev,
        stringCount: simRef.current.strings.length,
        totalPlucks: simRef.current.totalPlucks,
      }));
      audioRef.current?.triggerAnchorSnap(0);
    },
    []
  );

  const handleClearStrings = useCallback(() => {
    clearStrings(simRef.current);
    setActivePreset(null);
    setStats((prev) => ({ ...prev, stringCount: 0 }));
    showToast('Stage cleared · Switch to Draw or pick a preset');
  }, [showToast]);

  const handlePulseAll = useCallback(() => {
    markArcInteracted();
    const sim = simRef.current;
    const w = window.innerWidth;
    if (sim.strings.length === 0) {
      applyPreset(sim, 'single', w, window.innerHeight, paletteRef.current);
      setActivePreset('single');
    }
    sim.strings.forEach((s, i) => {
      const dir = i % 2 === 0 ? 1 : -1;
      const ev = exciteString(sim, s, 0.35 + ((i * 0.17) % 0.32), dir * 680, 0.72, configRef.current, w);
      audioRef.current?.triggerPluck(ev, configRef.current.reverb);
    });
    setStats((prev) => ({
      ...prev,
      stringCount: sim.strings.length,
      totalPlucks: sim.totalPlucks,
    }));
  }, []);

  const handleConfigChange = useCallback((patch: Partial<SimConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleToggleAudio = useCallback(async () => {
    const next = !universalAudioRef.current;
    universalAudioRef.current = next;
    setAudioEnabled(next);

    if (activeSceneRef.current === 'arc') {
      if (!audioRef.current) {
        audioRef.current = createElectricAudio();
      }
      try {
        await audioRef.current.setEnabled(next);
        showToast(next ? 'Audio on' : 'Audio muted', 1800);
      } catch {
        showToast('Web Audio unavailable in this browser');
      }
    } else {
      remoteIframeRef.current?.contentWindow?.postMessage(
        { type: 'lc:set-audio', enabled: next },
        window.location.origin
      );
    }
  }, [showToast]);

  const handleToggleHands = useCallback(async () => {
    const next = !universalWebcamRef.current;
    universalWebcamRef.current = next;
    setWebcamError(null);

    if (activeSceneRef.current !== 'arc') {
      setHandsActive(next);
      setHandsLoading(next);
      remoteIframeRef.current?.contentWindow?.postMessage(
        { type: 'lc:set-webcam', enabled: next },
        window.location.origin
      );
      window.setTimeout(() => setHandsLoading(false), 1800);
      return;
    }

    if (!trackerRef.current) {
      trackerRef.current = createHandTracker();
    }
    const tracker = trackerRef.current;
    if (!next) {
      tracker.stop();
      twoHandPinchRef.current = null;
      heldAnchorHandRef.current = null;
      setHandsActive(false);
      setHandsCount(0);
      showToast('Webcam off', 1800);
      return;
    }

    setHandsLoading(true);
    showToast('Starting webcam & hand model…', 4000);
    try {
      await tracker.start();
      setHandsActive(true);
      showToast('Webcam ready · Pinch two hands to draw, finger to shock', 3800);
    } catch (err) {
      const message =
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Camera permission denied · Touch & mouse remain active'
          : err instanceof Error && err.name === 'NotFoundError'
            ? 'No webcam detected · Touch & mouse remain active'
            : 'Could not start webcam · Touch & mouse remain active';
      setWebcamError(message);
      showToast(message, 4000);
      universalWebcamRef.current = false;
      setHandsActive(false);
    } finally {
      setHandsLoading(false);
    }
  }, [showToast]);

  // Mount initial preset, animation loop, keyboard shortcuts, and pointer handlers once
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    audioRef.current = createElectricAudio();
    trackerRef.current = createHandTracker();

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      const prevW = width;
      const prevH = height;
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;

      // Proportionally rescale existing spring-mass chains on viewport resize so they stay framed
      if (prevW > 0 && prevH > 0 && simRef.current.strings.length > 0) {
        rescaleStrings(simRef.current, width / prevW, height / prevH);
      }
    };

    resize();
    // Seed initial glowing electric line right in the sweet spot like the screenshots
    applyPreset(simRef.current, 'single', width, height, paletteRef.current);
    setStats({ stringCount: simRef.current.strings.length, fps: 60, totalPlucks: simRef.current.totalPlucks });

    window.addEventListener('resize', resize);

    const onKeyDown = (e: KeyboardEvent) => {
      if (galleryOpenRef.current || activeSceneRef.current !== 'arc') return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'd' || e.key === 'D') {
        setMode((m) => (m === 'draw' ? 'strum' : 'draw'));
      } else if (e.key === 'c' || e.key === 'C') {
        clearStrings(simRef.current);
        setActivePreset(null);
      } else if (e.key === ' ') {
        e.preventDefault();
        markArcInteracted();
        const sim = simRef.current;
        sim.strings.forEach((s, i) => {
          const ev = exciteString(sim, s, 0.5, (i % 2 === 0 ? 1 : -1) * 650, 0.7, configRef.current, width);
          audioRef.current?.triggerPluck(ev, configRef.current.reverb);
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);

    // Frame loop
    let rafId = 0;
    let lastMs = performance.now();
    let fpsAccumulator = 0;
    let fpsFrames = 0;
    let lastStatsSyncMs = lastMs;
    let lastHandCountSync = 0;

    const tick = (nowMs: number) => {
      rafId = window.requestAnimationFrame(tick);
      if (galleryOpenRef.current || activeSceneRef.current !== 'arc') {
        lastMs = nowMs;
        lastStatsSyncMs = nowMs;
        fpsAccumulator = 0;
        fpsFrames = 0;
        return;
      }
      const dt = Math.min(0.033, Math.max(0.001, (nowMs - lastMs) / 1000));
      lastMs = nowMs;

      fpsAccumulator += dt;
      fpsFrames += 1;

      const sim = simRef.current;
      const baseCfg = configRef.current;
      const dbMod = arcDatabotModRef.current;
      const voiceBoost = arcVoiceLevelRef.current;
      const cfg: SimConfig =
        dbMod || voiceBoost > 0.04
          ? {
              tension: dbMod?.tension ?? baseCfg.tension,
              reverb: dbMod?.reverb ?? baseCfg.reverb,
              sparkIntensity: Math.min(
                2.0,
                (dbMod?.sparkIntensity ?? baseCfg.sparkIntensity) + voiceBoost * 0.55
              ),
              voltage: Math.min(
                2.0,
                (dbMod?.voltage ?? baseCfg.voltage) + voiceBoost * 0.65
              ),
            }
          : baseCfg;
      const sweptTouches: SweptTouch[] = [];

      // 1. Collect active mouse & multi-touch swept motions (when not actively drawing or dragging an anchor)
      for (const [pid, ptr] of pointersRef.current.entries()) {
        if (drawGestureRef.current?.pointerId === pid || anchorDragRef.current?.pointerId === pid) {
          ptr.prevX = ptr.x;
          ptr.prevY = ptr.y;
          continue;
        }
        const dx = ptr.x - ptr.prevX;
        const dy = ptr.y - ptr.prevY;
        const moveDt = Math.max(0.008, dt);
        sweptTouches.push({
          id: `ptr-${pid}`,
          prevX: ptr.prevX,
          prevY: ptr.prevY,
          x: ptr.x,
          y: ptr.y,
          vx: dx / moveDt,
          vy: dy / moveDt,
          down: ptr.down,
          radius: ptr.down ? 26 : 18,
        });
        ptr.prevX = ptr.x;
        ptr.prevY = ptr.y;
      }

      // 2. Poll MediaPipe webcam hand tracker & run two-hand pinch-to-draw + fingertip plucking
      const handSnap = trackerRef.current
        ? trackerRef.current.update(width, height, dt)
        : { active: false, loading: false, hands: [], video: null };

      if (handSnap.hands.length !== lastHandCountSync) {
        lastHandCountSync = handSnap.hands.length;
        setHandsCount(handSnap.hands.length);
      }

      const hands = handSnap.hands;

      if (hands.length >= 2) {
        const h0 = hands[0];
        const h1 = hands[1];

        if (h0.isPinched && h1.isPinched) {
          // Two-hand pinch & pull creates a dashed charging line between both pinched nodes (IMG_2038)
          if (!twoHandPinchRef.current) {
            twoHandPinchRef.current = {
              active: true,
              start: { x: h0.pinchX, y: h0.pinchY },
              end: { x: h1.pinchX, y: h1.pinchY },
              palette: resolvePaletteForNewString(sim, paletteRef.current),
            };
          } else {
            twoHandPinchRef.current.start = { x: h0.pinchX, y: h0.pinchY };
            twoHandPinchRef.current.end = { x: h1.pinchX, y: h1.pinchY };
          }
          heldAnchorHandRef.current = null;
        } else if (twoHandPinchRef.current) {
          // Releasing either pinch anchors the stretched electric line live in mid-air!
          const created = createElectricString(
            sim,
            twoHandPinchRef.current.start,
            twoHandPinchRef.current.end,
            twoHandPinchRef.current.palette,
            { initialEnergy: 0.9 }
          );
          if (created) {
            setActivePreset(null);
            audioRef.current?.triggerAnchorSnap(
              ((created.start.x + created.end.x) * 0.5 / Math.max(1, width)) * 2 - 1
            );
            // If one hand is STILL pinched, keep holding that endpoint so the other hand can pluck it (IMG_2041!)
            if (h0.isPinched && !h1.isPinched) {
              heldAnchorHandRef.current = { handIndex: 0, stringId: created.id, end: 'start' };
            } else if (h1.isPinched && !h0.isPinched) {
              heldAnchorHandRef.current = { handIndex: 1, stringId: created.id, end: 'end' };
            }
          }
          twoHandPinchRef.current = null;
        }
      } else if (twoHandPinchRef.current) {
        // One hand exited frame while pinching -> finalize line if long enough
        const created = createElectricString(
          sim,
          twoHandPinchRef.current.start,
          twoHandPinchRef.current.end,
          twoHandPinchRef.current.palette,
          { initialEnergy: 0.85 }
        );
        if (created) {
          setActivePreset(null);
          audioRef.current?.triggerAnchorSnap(
            ((created.start.x + created.end.x) * 0.5 / Math.max(1, width)) * 2 - 1
          );
        }
        twoHandPinchRef.current = null;
      }

      // Single-hand pinch can hold & tilt an existing string anchor while the other hand plucks it!
      if (!twoHandPinchRef.current) {
        if (heldAnchorHandRef.current) {
          const held = heldAnchorHandRef.current;
          const hand = hands[held.handIndex];
          const str = sim.strings.find((s) => s.id === held.stringId);
          if (hand && hand.isPinched && str) {
            if (held.end === 'start') {
              str.start.x = hand.pinchX;
              str.start.y = hand.pinchY;
            } else {
              str.end.x = hand.pinchX;
              str.end.y = hand.pinchY;
            }
            str.anchorFlash = Math.max(str.anchorFlash, 0.45);
          } else {
            heldAnchorHandRef.current = null;
          }
        } else {
          // Check if a pinched hand grabbed near any existing anchor endpoint
          for (let hi = 0; hi < hands.length; hi++) {
            const h = hands[hi];
            if (!h.isPinched) continue;
            const near = findNearestAnchor(sim, h.pinchX, h.pinchY, 54);
            if (near) {
              heldAnchorHandRef.current = { handIndex: hi, stringId: near.stringId, end: near.end };
              break;
            }
          }
        }
      }

      // Convert non-pinched extended fingertips into swept touches that shock & pluck strings
      for (let hi = 0; hi < hands.length; hi++) {
        const h = hands[hi];
        if (h.isPinched) continue;
        for (const finger of h.fingers) {
          if (!finger.extended) continue;
          const prevX = finger.x - finger.vx * dt;
          const prevY = finger.y - finger.vy * dt;
          sweptTouches.push({
            id: `hand-${hi}-${finger.tipIndex}`,
            prevX,
            prevY,
            x: finger.x,
            y: finger.y,
            vx: finger.vx,
            vy: finger.vy,
            radius: finger.tipIndex === 8 ? 24 : 18,
          });
        }
      }

      // 3. Evaluate swept interactions -> plucks, corona arcs, audio
      const plucks = interactTouchesWithStrings(sim, sweptTouches, cfg, width);
      if (plucks.length > 0) {
        markArcInteracted();
        if (audioRef.current) {
          for (const ev of plucks) {
            audioRef.current.triggerPluck(ev, cfg.reverb);
          }
        }
      }

      // 4. Advance 2D coupled spring-mass simulation + proximity resonance + sparks
      stepSimulation(sim, dt, cfg, width);

      if (audioRef.current?.enabled) {
        let sumE = 0;
        for (const s of sim.strings) sumE += s.energy;
        audioRef.current.updateAmbientEnergy(sumE, sim.proximityResonance);
      }

      // 5. Build preview line (either pointer draw or two-hand pinch)
      let previewLine: PreviewLine | null = null;
      if (twoHandPinchRef.current) {
        previewLine = {
          start: twoHandPinchRef.current.start,
          end: twoHandPinchRef.current.end,
          palette: twoHandPinchRef.current.palette,
          source: 'hands',
        };
      } else if (drawGestureRef.current) {
        previewLine = {
          start: drawGestureRef.current.start,
          end: drawGestureRef.current.end,
          palette: drawGestureRef.current.palette,
          source: 'pointer',
        };
      }

      // 6. Render frame
      renderElectricScene(ctx, sim, {
        width,
        height,
        dpr,
        config: cfg,
        activePalette: paletteRef.current,
        previewLine,
        hands,
        video: handSnap.video,
        cameraViewMode: handSnap.active ? cameraViewModeRef.current : 'off',
        skeletonStyle: skeletonStyleRef.current,
        cursor: cursorVisualRef.current,
        humIntensity: sim.proximityResonance.intensity,
        showInitialShimmer: !hasInteractedArcRef.current,
      });

      // 7. Throttled HUD telemetry sync (~4Hz)
      if (nowMs - lastStatsSyncMs > 260) {
        const measuredFps = fpsAccumulator > 0 ? Math.round(fpsFrames / fpsAccumulator) : 60;
        fpsAccumulator = 0;
        fpsFrames = 0;
        lastStatsSyncMs = nowMs;
        setStats({
          stringCount: sim.strings.length,
          fps: Math.min(120, Math.max(1, measuredFps)),
          totalPlucks: sim.totalPlucks,
        });
        setHumIntensity(Number(sim.proximityResonance.intensity.toFixed(2)));
      }
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('keydown', onKeyDown);
      audioRef.current?.dispose();
      trackerRef.current?.dispose();
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Pointer & Multi-Touch Handlers on the full-viewport canvas
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic pointer events without an active pointer
    }

    pointersRef.current.set(e.pointerId, {
      prevX: x,
      prevY: y,
      x,
      y,
      down: true,
      lastTime: performance.now(),
    });

    cursorVisualRef.current = { x, y, active: true, mode: modeRef.current };

    if (modeRef.current === 'draw' || e.shiftKey) {
      markArcInteracted();
      // Begin stretching a new electric line
      const previewPalette = resolvePaletteForNewString(simRef.current, paletteRef.current);
      drawGestureRef.current = {
        pointerId: e.pointerId,
        start: { x, y },
        end: { x, y },
        palette: previewPalette,
      };
      return;
    }

    // In Strum mode: check if user grabbed an anchor endpoint to reposition/stretch an existing line
    const anchorHit = findNearestAnchor(simRef.current, x, y, 28);
    if (anchorHit) {
      markArcInteracted();
      anchorDragRef.current = {
        pointerId: e.pointerId,
        stringId: anchorHit.stringId,
        end: anchorHit.end,
      };
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const existing = pointersRef.current.get(e.pointerId);
    if (existing) {
      existing.x = x;
      existing.y = y;
      existing.lastTime = performance.now();
    } else if (e.pointerType === 'mouse') {
      // Allow effortless hover strumming on desktop mouse
      pointersRef.current.set(e.pointerId, {
        prevX: x,
        prevY: y,
        x,
        y,
        down: false,
        lastTime: performance.now(),
      });
    }

    cursorVisualRef.current = {
      x,
      y,
      active: Boolean(existing?.down),
      mode: modeRef.current,
    };

    if (drawGestureRef.current && drawGestureRef.current.pointerId === e.pointerId) {
      drawGestureRef.current.end = { x, y };
      return;
    }

    if (anchorDragRef.current && anchorDragRef.current.pointerId === e.pointerId) {
      const drag = anchorDragRef.current;
      const target = simRef.current.strings.find((s) => s.id === drag.stringId);
      if (target) {
        if (drag.end === 'start') {
          target.start.x = x;
          target.start.y = y;
        } else {
          target.end.x = x;
          target.end.y = y;
        }
        target.anchorFlash = 0.65;
      }
    }
  };

  const finishPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (drawGestureRef.current && drawGestureRef.current.pointerId === e.pointerId) {
      const gesture = drawGestureRef.current;
      drawGestureRef.current = null;
      const created = createElectricString(
        simRef.current,
        gesture.start,
        gesture.end,
        gesture.palette,
        { initialEnergy: 0.85 }
      );
      if (created) {
        setActivePreset(null);
        // Gentle launch vibration so newly anchored lines hum alive immediately
        const ev = exciteString(
          simRef.current,
          created,
          0.5,
          360,
          0.45,
          configRef.current,
          window.innerWidth
        );
        audioRef.current?.triggerPluck(ev, configRef.current.reverb);
        setStats((prev) => ({
          ...prev,
          stringCount: simRef.current.strings.length,
          totalPlucks: simRef.current.totalPlucks,
        }));
      }
    }

    if (anchorDragRef.current && anchorDragRef.current.pointerId === e.pointerId) {
      anchorDragRef.current = null;
    }

    if (e.pointerType === 'mouse') {
      const ptr = pointersRef.current.get(e.pointerId);
      if (ptr) ptr.down = false;
      if (cursorVisualRef.current) cursorVisualRef.current.active = false;
    } else {
      pointersRef.current.delete(e.pointerId);
      cursorVisualRef.current = null;
    }
  };

  const handlePointerLeave = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'mouse' && !drawGestureRef.current && !anchorDragRef.current) {
      pointersRef.current.delete(e.pointerId);
      cursorVisualRef.current = null;
    }
  };

  const currentSceneMeta = getSceneById(activeScene);
  const isArcScene = activeScene === 'arc';
  const isRockyScene = activeScene === 'rocky';
  const isYetiScene = activeScene === 'yeti';
  const isStephensonScene = activeScene === 'stephenson';
  const isTelomereScene = activeScene === 'telomere';
  const isEagleScene = activeScene === 'eagle';
  const isMirrorScene = activeScene === 'mirror';
  const isBonfireScene = activeScene === 'bonfire';
  const isSceneryScene = activeScene === 'scenery';
  const isStandaloneIframeScene =
    isRockyScene ||
    isYetiScene ||
    isStephensonScene ||
    isTelomereScene ||
    isEagleScene ||
    isMirrorScene ||
    isBonfireScene ||
    isSceneryScene;

  const databotConnected = databotClientState.status === 'connected';
  const databotStreaming = databotConnected && !databotPaused;
  const activeDatabotBindings = databotBindingsByScene[activeScene] ?? [];
  const activeInputCount =
    (databotStreaming ? 1 : 0) + (handsActive ? 1 : 0) + (voiceState.active ? 1 : 0);

  const universalLeftBar = (
    <aside
      aria-label="Scene navigation, options, and audio output"
      className="fixed lc-hud-top-left z-30 flex flex-col items-start gap-2 max-w-[calc(100vw-116px)] sm:max-w-[calc(100vw-164px)] pointer-events-none"
    >
      <div className="lc-glass pointer-events-auto flex items-center gap-0.5 sm:gap-1 p-1 rounded-xl overflow-visible">
        <button
          type="button"
          onClick={() => handleOpenGallery()}
          aria-label="Explore all scenes"
          title="Explore Scenes"
          className="inline-flex items-center gap-1.5 px-2 py-1.5 text-xs font-medium rounded-lg text-[var(--muted)] hover:text-[var(--text)] hover:bg-white/8 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="hidden md:inline">Explore</span>
        </button>
        <div className="w-px h-4 bg-[var(--glass-border)] mx-0.5 shrink-0" aria-hidden="true" />
        <ScenePicker activeScene={activeScene} onSelectScene={handleSelectScene} align="left" />
        <div className="w-px h-4 bg-[var(--glass-border)] mx-0.5 shrink-0" aria-hidden="true" />
        <button
          type="button"
          onClick={handleToggleRemoteOptions}
          aria-expanded={remoteOptionsOpen}
          className={`inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            remoteOptionsOpen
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
          onClick={handleToggleAudio}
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
    </aside>
  );

  const universalRightControls = !galleryOpen && !vcamClean && (
    <aside
      aria-label="Universal input controls"
      className="fixed lc-hud-top-right z-30 flex flex-col items-end gap-2 max-w-[calc(100vw-24px)] pointer-events-none"
    >
      <div className="lc-glass pointer-events-auto flex items-center gap-1 p-1 rounded-xl">
        <button
          type="button"
          onClick={handleToggleInputsPanel}
          aria-expanded={inputsPanelOpen}
          aria-controls="universal-controls-panel"
          title="Universal Input Controls (Databot, Webcam, Voice)"
          className={`inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
            inputsPanelOpen
              ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
              : activeInputCount > 0
                ? 'text-[var(--text)] hover:bg-white/8'
                : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-white/8'
          }`}
        >
          <Sparkles
            className="w-3.5 h-3.5 shrink-0"
            style={
              inputsPanelOpen || activeInputCount > 0
                ? { color: currentSceneMeta.gallery.accent }
                : undefined
            }
            aria-hidden="true"
          />
          <span>Controls</span>
          {activeInputCount > 0 && (
            <span className="inline-flex items-center gap-1 ml-0.5" aria-label={`${activeInputCount} inputs active`}>
              {databotStreaming && (
                <span
                  className="w-1.5 h-1.5 rounded-full lc-db-pulse"
                  style={{ backgroundColor: currentSceneMeta.gallery.accent }}
                  title="Databot active"
                />
              )}
              {handsActive && (
                <span
                  className="w-1.5 h-1.5 rounded-full"
                  style={{ backgroundColor: currentSceneMeta.gallery.accent }}
                  title="Webcam active"
                />
              )}
              {voiceState.active && (
                <span
                  className="w-1.5 h-1.5 rounded-full lc-db-pulse"
                  style={{ backgroundColor: currentSceneMeta.gallery.accent }}
                  title="Voice active"
                />
              )}
            </span>
          )}
        </button>
      </div>

      {inputsPanelOpen && (
        <ControlsPanel
          activeScene={activeScene}
          activeTab={inputsActiveTab}
          onSelectTab={setInputsActiveTab}
          databotActive={databotStreaming}
          databotProps={{
            activeScene,
            clientState: databotClientState,
            bindings: activeDatabotBindings,
            telemetry: databotTelemetry,
            paused: databotPaused,
            ledSyncEnabled: databotLedSync,
            onConnectBluetooth: handleConnectDatabot,
            onReconnectBluetooth: handleReconnectDatabot,
            onStartSimulator: handleStartDatabotSimulator,
            onDisconnect: handleDisconnectDatabot,
            onTogglePaused: () => setDatabotPaused((p) => !p),
            onCaptureRoomZero: handleCaptureRoomZero,
            onResetBindings: handleResetDatabotBindings,
            onUpdateBinding: handleUpdateDatabotBinding,
            onToggleLedSync: () => setDatabotLedSync((v) => !v),
            onPulseSimShake: () => databotClientRef.current?.pulseSimulatorShake(),
            onPulseSimBreath: () => databotClientRef.current?.pulseSimulatorBreath(),
            onPulseSimAction: (action) => databotClientRef.current?.pulseSimulatorAction(action),
            onApplyYetiPreset: handleApplyYetiDatabotPreset,
          }}
          webcamEnabled={handsActive}
          webcamLoading={handsLoading}
          webcamError={webcamError}
          onToggleWebcam={() => void handleToggleHands()}
          cameraViewMode={cameraViewMode}
          onCameraViewModeChange={handleCameraViewModeChange}
          skeletonStyle={skeletonStyle}
          onSkeletonStyleChange={setSkeletonStyle}
          voiceState={voiceState}
          voiceFrame={voiceFrame}
          voiceSensitivity={voiceSensitivity}
          onVoiceSensitivityChange={handleVoiceSensitivityChange}
          onToggleVoice={() => void handleToggleVoice()}
        />
      )}
    </aside>
  );

  return (
    <main
      className="relative w-full h-full overflow-hidden select-none"
      data-testid="arc-string-stage"
      data-scene={activeScene}
      data-mode={mode}
      data-palette={palette}
      data-string-count={stats.stringCount}
      data-plucks={stats.totalPlucks}
      data-hum-intensity={humIntensity}
      data-hands={handsActive ? 'on' : 'off'}
      data-camera-mode={cameraViewMode}
    >
      <canvas
        ref={canvasRef}
        data-testid="electric-canvas"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishPointer}
        onPointerCancel={finishPointer}
        onPointerLeave={handlePointerLeave}
        className={`fixed inset-0 w-full h-full block touch-none ${
          mode === 'draw' ? 'cursor-crosshair' : 'cursor-pointer'
        } ${!galleryOpen && isArcScene ? '' : 'opacity-0 pointer-events-none'}`}
        aria-label="Interactive electric arc string stage"
      />

      {galleryOpen ? (
        <SceneGallery
          initialSceneId={activeScene}
          onEnterScene={(id) => handleSelectScene(id, { pushHistory: true })}
        />
      ) : isArcScene ? (
        !vcamClean && (
          <HudOverlay
            activeScene={activeScene}
            onSelectScene={handleSelectScene}
            onOpenGallery={() => handleOpenGallery()}
            mode={mode}
            onModeChange={setMode}
            optionsOpen={optionsOpen}
            onToggleOptions={() => {
              if (!isWideViewport()) setInputsPanelOpen(false);
              setOptionsOpen((v) => !v);
            }}
            palette={palette}
            onPaletteChange={handlePaletteChange}
            activePreset={activePreset}
            onApplyPreset={handleApplyPreset}
            onClearStrings={handleClearStrings}
            onPulseAll={handlePulseAll}
            config={config}
            onConfigChange={handleConfigChange}
            handsActive={handsActive}
            handsCount={handsCount}
            audioEnabled={audioEnabled}
            onToggleAudio={handleToggleAudio}
            hasInteracted={hasInteractedArc}
            toastMessage={toastMessage}
            stats={stats}
          />
        )
      ) : isStandaloneIframeScene ? (
        <>
          <iframe
            ref={remoteIframeRef}
            key={
              isSceneryScene
                ? 'low-cortisol-scenery'
                : isBonfireScene
                  ? 'low-cortisol-bonfire'
                  : isMirrorScene
                    ? 'low-cortisol-mirror'
                    : isYetiScene
                      ? 'low-cortisol-yeti'
                      : isStephensonScene
                        ? 'low-cortisol-stephenson'
                        : isTelomereScene
                          ? 'low-cortisol-telomere'
                          : isEagleScene
                            ? 'low-cortisol-eagle'
                            : 'low-cortisol-rocky'
            }
            title={
              isSceneryScene
                ? 'Scenery — Low Cortisol'
                : isBonfireScene
                  ? 'Bonfire — Low Cortisol'
                  : isMirrorScene
                    ? 'Fogged Mirror — Low Cortisol'
                    : isYetiScene
                      ? 'Cryptid — Low Cortisol'
                      : isStephensonScene
                        ? 'Stephenson Bot — Low Cortisol'
                        : isTelomereScene
                          ? 'Telomere — Low Cortisol'
                          : isEagleScene
                            ? 'Winter Eagle — Low Cortisol'
                            : 'Rocky — Low Cortisol'
            }
            src={
              isSceneryScene
                ? (() => {
                    const incoming = new URLSearchParams(window.location.search);
                    const out = new URLSearchParams();
                    if (vcamClean) out.set('vcam', '1');
                    if (incoming.has('debug')) out.set('debug', incoming.get('debug') || '1');
                    const setting = incoming.get('setting');
                    if (setting && /^(camas|sawtooth|serenity)$/i.test(setting)) {
                      out.set('setting', setting.toLowerCase());
                    }
                    const qs = out.toString();
                    return qs ? `/scenery/index.html?${qs}` : '/scenery/index.html';
                  })()
                : isBonfireScene
                  ? '/bonfire/index.html'
                  : isMirrorScene
                    ? vcamClean
                      ? '/mirror/index.html?vcam=1'
                      : '/mirror/index.html'
                    : isYetiScene
                      ? '/yeti/index.html'
                      : isStephensonScene
                        ? '/stephenson/index.html'
                        : isTelomereScene
                          ? '/telomere/index.html'
                          : isEagleScene
                            ? '/eagle/index.html'
                            : '/rocky/index.html'
            }
            onLoad={() => {
              revealSceneVeilSoon(180);
              window.setTimeout(
                () => syncUniversalInputsToIframe(remoteIframeRef.current?.contentWindow),
                200
              );
            }}
            className={`fixed inset-0 w-full h-full border-0 ${
              isSceneryScene
                ? 'bg-[#0c1012]'
                : isBonfireScene
                  ? 'bg-[#080a0f]'
                  : isMirrorScene
                    ? 'bg-[#080d14]'
                    : isYetiScene
                      ? 'bg-[#0c1118]'
                      : isStephensonScene
                        ? 'bg-[#0f0d0c]'
                        : isTelomereScene
                          ? 'bg-[#040913]'
                          : isEagleScene
                            ? 'bg-[#6e7e8a]'
                            : 'bg-[#131110]'
            }`}
            allow="camera; microphone; autoplay"
          />
          {!vcamClean && universalLeftBar}
        </>
      ) : (
        <>
          <iframe
            ref={remoteIframeRef}
            key="low-cortisol-host"
            title={`${currentSceneMeta.name} — Low Cortisol`}
            src={buildEmbeddedSceneUrl(
              initialRemoteDemoRef.current ?? currentSceneMeta.liveDemoParam ?? 'moss',
              window.location.search
            )}
            onLoad={() => {
              revealSceneVeilSoon(220);
              const targetDemo = currentSceneMeta.liveDemoParam ?? 'moss';
              const win = remoteIframeRef.current?.contentWindow;
              if (targetDemo !== initialRemoteDemoRef.current) {
                win?.postMessage(
                  { type: 'lc:select-scene', scene: targetDemo },
                  window.location.origin
                );
              }
              window.setTimeout(() => syncUniversalInputsToIframe(win), 260);
            }}
            className="fixed inset-0 w-full h-full border-0 bg-black"
            allow="camera; microphone; autoplay"
          />
          {!vcamClean && universalLeftBar}
        </>
      )}

      {/* Cinematic Dark-Cave Scene Entrance Veil */}
      {!galleryOpen && !vcamClean && (
        <div
          aria-hidden="true"
          className={`lc-scene-veil ${sceneVeilVisible ? 'opacity-100' : 'opacity-0'}`}
          style={{ ['--veil-glow' as string]: currentSceneMeta.gallery.atmosphereGlow }}
        />
      )}

      {/* Subtle Stillness Breath during Databot 2s BLE Handshake */}
      {!galleryOpen &&
        !vcamClean &&
        (databotClientState.status === 'connecting' ||
          databotClientState.status === 'reconfiguring') && (
          <div
            aria-hidden="true"
            className="lc-db-settle-veil"
            style={{ ['--veil-glow' as string]: currentSceneMeta.gallery.atmosphereGlow }}
          />
        )}

      {universalRightControls}
    </main>
  );
}
