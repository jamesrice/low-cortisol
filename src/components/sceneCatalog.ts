export type LowCortisolSceneId =
  | 'arc'
  | 'moss'
  | 'snow'
  | 'dog'
  | 'film'
  | 'rocky'
  | 'yeti'
  | 'stephenson'
  | 'telomere'
  | 'eagle'
  | 'mirror'
  | 'bonfire';

export type MotionTrackerStrategy = 'arc-custom' | 'engine-default' | 'standalone-hands';

export interface SceneDescriptor {
  id: LowCortisolSceneId;
  name: string;
  subtitle: string;
  motionTracker: MotionTrackerStrategy;
  liveDemoParam?: string;
}

export const LOW_CORTISOL_SCENES: ReadonlyArray<SceneDescriptor> = [
  {
    id: 'moss',
    name: 'Moss & Pappus',
    subtitle: 'Macro mossy trunk & dandelion seeds',
    motionTracker: 'engine-default',
    liveDemoParam: 'moss',
  },
  {
    id: 'snow',
    name: 'Snow & Light',
    subtitle: 'Frozen-glass drift & light shafts',
    motionTracker: 'engine-default',
    liveDemoParam: 'snow',
  },
  {
    id: 'dog',
    name: 'Petting Fur',
    subtitle: 'Multi-touch tactile coat simulation',
    motionTracker: 'engine-default',
    liveDemoParam: 'dog',
  },
  {
    id: 'film',
    name: 'Film Bloom',
    subtitle: 'Iridescent thin-film water optics',
    motionTracker: 'engine-default',
    liveDemoParam: 'film',
  },
  {
    id: 'arc',
    name: 'Arc String',
    subtitle: 'Electric spring-mass plasma lines',
    motionTracker: 'arc-custom',
  },
  {
    id: 'rocky',
    name: 'Rocky',
    subtitle: '5-digit Eridian companion with 2-leg stability',
    motionTracker: 'standalone-hands',
  },
  {
    id: 'yeti',
    name: 'Yeti & Bigfoot',
    subtitle: 'Scarred gentle giant · pet fur to calm & nurture',
    motionTracker: 'standalone-hands',
  },
  {
    id: 'stephenson',
    name: 'Stephenson Bot',
    subtitle: 'Artificial General Engineer · rapid discovery engine',
    motionTracker: 'standalone-hands',
  },
  {
    id: 'telomere',
    name: 'Telomere',
    subtitle: 'Cryo-EM T-loop · stretch DNA & dock shelterin',
    motionTracker: 'standalone-hands',
  },
  {
    id: 'eagle',
    name: 'Winter Eagle',
    subtitle: 'Birch canopy glide · bend the wind, never force',
    motionTracker: 'standalone-hands',
  },
  {
    id: 'mirror',
    name: 'Fogged Mirror',
    subtitle: 'Breath steam, hand wipe & Gemini Neon Glass',
    motionTracker: 'standalone-hands',
  },
  {
    id: 'bonfire',
    name: 'Bonfire',
    subtitle: 'Living hearth · blow to stoke coals & stir sparks',
    motionTracker: 'standalone-hands',
  },
];

export function getSceneById(id: LowCortisolSceneId): SceneDescriptor {
  return LOW_CORTISOL_SCENES.find((s) => s.id === id) ?? LOW_CORTISOL_SCENES[0];
}

export function getNextSceneIndex(currentIndex: number, delta: 1 | -1, total = LOW_CORTISOL_SCENES.length): number {
  return (currentIndex + delta + total) % total;
}

export function resolveSceneFromQuery(param: string | null | undefined): LowCortisolSceneId {
  const normalized = (param ?? '').trim().toLowerCase();
  if (normalized === 'arc' || normalized === 'arc-string' || normalized === 'electric' || normalized === 'shock' || normalized === 'string') return 'arc';
  if (normalized === 'snow' || normalized === 'snow-and-light' || normalized === 'light') return 'snow';
  if (normalized === 'dog' || normalized === 'fur' || normalized === 'dog-fur' || normalized === 'petting') return 'dog';
  if (normalized === 'film' || normalized === 'film-bloom' || normalized === 'bloom' || normalized === 'lake') return 'film';
  if (normalized === 'rocky' || normalized === 'eridian' || normalized === 'hail-mary') return 'rocky';
  if (normalized === 'yeti' || normalized === 'bigfoot' || normalized === 'sasquatch') return 'yeti';
  if (
    normalized === 'stephenson' ||
    normalized === 'stephenson-bot' ||
    normalized === 'neal' ||
    normalized === 'age' ||
    normalized === 'engineer' ||
    normalized === 'diamond-age'
  ) {
    return 'stephenson';
  }
  if (
    normalized === 'telomere' ||
    normalized === 'dna' ||
    normalized === 't-loop' ||
    normalized === 'shelterin' ||
    normalized === 'telomerase' ||
    normalized === 'chromosome'
  ) {
    return 'telomere';
  }
  if (
    normalized === 'eagle' ||
    normalized === 'winter-eagle' ||
    normalized === 'canopy' ||
    normalized === 'soar' ||
    normalized === 'hawk' ||
    normalized === 'raptor' ||
    normalized === 'bird'
  ) {
    return 'eagle';
  }
  if (
    normalized === 'mirror' ||
    normalized === 'fogged-mirror' ||
    normalized === 'fog' ||
    normalized === 'steam' ||
    normalized === 'bathroom' ||
    normalized === 'vcam' ||
    normalized === 'glass' ||
    normalized === 'neon-glass'
  ) {
    return 'mirror';
  }
  if (
    normalized === 'bonfire' ||
    normalized === 'fire' ||
    normalized === 'campfire' ||
    normalized === 'hearth' ||
    normalized === 'flames' ||
    normalized === 'embers' ||
    normalized === 'yule'
  ) {
    return 'bonfire';
  }
  return 'moss';
}

const FORWARDED_SCENE_FLAGS = new Set([
  'q',
  'dpr',
  'drs',
  'webgl',
  'debug',
  'breed',
  'surface',
  'debug-input',
]);

/** Build the self-hosted iframe URL for a WebGPU scene, forwarding supported engine runtime flags. */
export function buildEmbeddedSceneUrl(demoParam: string, currentSearch = ''): string {
  const params = new URLSearchParams();
  params.set('demo', demoParam);
  if (currentSearch) {
    const incoming = new URLSearchParams(currentSearch);
    for (const [key, value] of incoming.entries()) {
      if (FORWARDED_SCENE_FLAGS.has(key) && value.length <= 32) {
        params.set(key, value);
      }
    }
  }
  return `/scenes/?${params.toString()}`;
}
