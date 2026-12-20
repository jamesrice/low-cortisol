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
  | 'bonfire'
  | 'scenery';

export type MotionTrackerStrategy = 'arc-custom' | 'engine-default' | 'standalone-hands';

export interface SceneGalleryTheme {
  backdropSrc: string;
  foregroundSrc: string;
  /** Ambient radial wash tint blended softly into the continuous dark site background */
  atmosphereGlow: string;
  /** Secondary deeper hue for atmospheric depth */
  atmosphereSecondary: string;
  /** Subtle accent color for index numerals and focus cues */
  accent: string;
  /** Slight vertical/scale tuning for foreground sculptural balance */
  foregroundScale?: number;
  foregroundOffsetY?: number;
}

export interface SceneDescriptor {
  id: LowCortisolSceneId;
  name: string;
  subtitle: string;
  motionTracker: MotionTrackerStrategy;
  liveDemoParam?: string;
  gallery: SceneGalleryTheme;
}

export const LOW_CORTISOL_SCENES: ReadonlyArray<SceneDescriptor> = [
  {
    id: 'moss',
    name: 'Moss & Pappus',
    subtitle: 'Macro mossy trunk & dandelion seeds',
    motionTracker: 'engine-default',
    liveDemoParam: 'moss',
    gallery: {
      backdropSrc: '/gallery/moss-backdrop.webp',
      foregroundSrc: '/gallery/moss-foreground.webp',
      atmosphereGlow: 'rgba(116, 186, 68, 0.24)',
      atmosphereSecondary: 'rgba(24, 58, 32, 0.28)',
      accent: '#a6ea57',
      foregroundScale: 1.06,
      foregroundOffsetY: -6,
    },
  },
  {
    id: 'snow',
    name: 'Snow & Light',
    subtitle: 'Frozen-glass drift & light shafts',
    motionTracker: 'engine-default',
    liveDemoParam: 'snow',
    gallery: {
      backdropSrc: '/gallery/snow-backdrop.webp',
      foregroundSrc: '/gallery/snow-foreground.webp',
      atmosphereGlow: 'rgba(92, 174, 245, 0.24)',
      atmosphereSecondary: 'rgba(18, 42, 86, 0.30)',
      accent: '#74d4ff',
      foregroundScale: 1.08,
      foregroundOffsetY: -4,
    },
  },
  {
    id: 'dog',
    name: 'Petting Fur',
    subtitle: 'Multi-touch tactile coat simulation',
    motionTracker: 'engine-default',
    liveDemoParam: 'dog',
    gallery: {
      backdropSrc: '/gallery/dog-backdrop.webp',
      foregroundSrc: '/gallery/dog-foreground.webp',
      atmosphereGlow: 'rgba(218, 158, 96, 0.22)',
      atmosphereSecondary: 'rgba(64, 42, 24, 0.28)',
      accent: '#f2b974',
      foregroundScale: 1.04,
      foregroundOffsetY: 10,
    },
  },
  {
    id: 'film',
    name: 'Film Bloom',
    subtitle: 'Iridescent thin-film water optics',
    motionTracker: 'engine-default',
    liveDemoParam: 'film',
    gallery: {
      backdropSrc: '/gallery/film-backdrop.webp',
      foregroundSrc: '/gallery/film-foreground.webp',
      atmosphereGlow: 'rgba(84, 148, 240, 0.22)',
      atmosphereSecondary: 'rgba(186, 114, 48, 0.20)',
      accent: '#6ce5d6',
      foregroundScale: 1.06,
      foregroundOffsetY: -2,
    },
  },
  {
    id: 'arc',
    name: 'Arc String',
    subtitle: 'Electric spring-mass plasma lines',
    motionTracker: 'arc-custom',
    gallery: {
      backdropSrc: '/gallery/arc-backdrop.webp',
      foregroundSrc: '/gallery/arc-foreground.webp',
      atmosphereGlow: 'rgba(176, 242, 66, 0.22)',
      atmosphereSecondary: 'rgba(56, 189, 248, 0.18)',
      accent: '#c8f542',
      foregroundScale: 1.12,
      foregroundOffsetY: -4,
    },
  },
  {
    id: 'rocky',
    name: 'Rocky',
    subtitle: '5-digit Eridian companion with 2-leg stability',
    motionTracker: 'standalone-hands',
    gallery: {
      backdropSrc: '/gallery/rocky-backdrop.webp',
      foregroundSrc: '/gallery/rocky-foreground.webp',
      atmosphereGlow: 'rgba(214, 134, 76, 0.22)',
      atmosphereSecondary: 'rgba(62, 136, 114, 0.18)',
      accent: '#f2b974',
      foregroundScale: 1.08,
      foregroundOffsetY: 4,
    },
  },
  {
    id: 'yeti',
    name: 'Cryptid',
    subtitle: 'Yeti or Bigfoot · pet fur to calm & nurture',
    motionTracker: 'standalone-hands',
    gallery: {
      backdropSrc: '/gallery/yeti-backdrop.webp',
      foregroundSrc: '/gallery/yeti-foreground.webp',
      atmosphereGlow: 'rgba(116, 184, 246, 0.22)',
      atmosphereSecondary: 'rgba(28, 48, 76, 0.28)',
      accent: '#7cc8ff',
      foregroundScale: 1.04,
      foregroundOffsetY: 6,
    },
  },
  {
    id: 'stephenson',
    name: 'Stephenson Bot',
    subtitle: 'Artificial General Engineer · rapid discovery engine',
    motionTracker: 'standalone-hands',
    gallery: {
      backdropSrc: '/gallery/stephenson-backdrop.webp',
      foregroundSrc: '/gallery/stephenson-foreground.webp',
      atmosphereGlow: 'rgba(232, 174, 88, 0.22)',
      atmosphereSecondary: 'rgba(54, 38, 22, 0.26)',
      accent: '#eab566',
      foregroundScale: 1.08,
      foregroundOffsetY: -6,
    },
  },
  {
    id: 'telomere',
    name: 'Telomere',
    subtitle: 'Cryo-EM T-loop · stretch DNA & dock shelterin',
    motionTracker: 'standalone-hands',
    gallery: {
      backdropSrc: '/gallery/telomere-backdrop.webp',
      foregroundSrc: '/gallery/telomere-foreground.webp',
      atmosphereGlow: 'rgba(84, 212, 244, 0.22)',
      atmosphereSecondary: 'rgba(92, 74, 186, 0.20)',
      accent: '#67e8f9',
      foregroundScale: 1.08,
      foregroundOffsetY: -2,
    },
  },
  {
    id: 'eagle',
    name: 'Winter Eagle',
    subtitle: 'Birch canopy glide · bend the wind, never force',
    motionTracker: 'standalone-hands',
    gallery: {
      backdropSrc: '/gallery/eagle-backdrop.webp',
      foregroundSrc: '/gallery/eagle-foreground.webp',
      atmosphereGlow: 'rgba(174, 206, 228, 0.24)',
      atmosphereSecondary: 'rgba(64, 84, 102, 0.28)',
      accent: '#cde4f5',
      foregroundScale: 1.14,
      foregroundOffsetY: -8,
    },
  },
  {
    id: 'mirror',
    name: 'Fogged Mirror',
    subtitle: 'Breath steam, hand wipe & Gemini Neon Glass',
    motionTracker: 'standalone-hands',
    gallery: {
      backdropSrc: '/gallery/mirror-backdrop.webp',
      foregroundSrc: '/gallery/mirror-foreground.webp',
      atmosphereGlow: 'rgba(110, 216, 248, 0.22)',
      atmosphereSecondary: 'rgba(196, 108, 214, 0.16)',
      accent: '#52e3ff',
      foregroundScale: 1.06,
      foregroundOffsetY: -2,
    },
  },
  {
    id: 'bonfire',
    name: 'Bonfire',
    subtitle: 'Living hearth · blow to stoke coals & stir sparks',
    motionTracker: 'standalone-hands',
    gallery: {
      backdropSrc: '/gallery/bonfire-backdrop.webp',
      foregroundSrc: '/gallery/bonfire-foreground.webp',
      atmosphereGlow: 'rgba(255, 134, 52, 0.26)',
      atmosphereSecondary: 'rgba(82, 26, 12, 0.30)',
      accent: '#ff9442',
      foregroundScale: 1.1,
      foregroundOffsetY: -4,
    },
  },
  {
    id: 'scenery',
    name: 'Scenery',
    subtitle: 'Camas County wheat prairie & Sawtooth river',
    motionTracker: 'standalone-hands',
    gallery: {
      backdropSrc: '/gallery/scenery-backdrop.webp',
      foregroundSrc: '/gallery/scenery-foreground.webp',
      atmosphereGlow: 'rgba(232, 196, 104, 0.24)',
      atmosphereSecondary: 'rgba(42, 86, 68, 0.28)',
      accent: '#e8c468',
      foregroundScale: 1.08,
      foregroundOffsetY: -2,
    },
  },
];

export function getSceneById(id: LowCortisolSceneId): SceneDescriptor {
  return LOW_CORTISOL_SCENES.find((s) => s.id === id) ?? LOW_CORTISOL_SCENES[0];
}

export function getNextSceneIndex(currentIndex: number, delta: 1 | -1, total = LOW_CORTISOL_SCENES.length): number {
  return (currentIndex + delta + total) % total;
}

/**
 * Returns true when the URL explicitly requests a specific scene via `?demo=<id>`.
 * Bare `/` without `?demo=` opens the main floating gallery menu.
 */
export function hasExplicitSceneQuery(search: string | null | undefined): boolean {
  if (!search) return false;
  const demo = new URLSearchParams(search).get('demo');
  return Boolean(demo && demo.trim().length > 0);
}

/**
 * Computes the shortest signed circular offset from `focus` to `index` in a ring of length `total`,
 * returning values in `[-total / 2, total / 2)` for smooth infinite gallery drift.
 */
export function wrapGalleryOffset(index: number, focus: number, total = LOW_CORTISOL_SCENES.length): number {
  if (total <= 0) return 0;
  let diff = ((index - focus) % total + total) % total;
  if (diff >= total / 2) diff -= total;
  return diff;
}

export function resolveSceneFromQuery(param: string | null | undefined): LowCortisolSceneId {
  const normalized = (param ?? '').trim().toLowerCase();
  if (normalized === 'arc' || normalized === 'arc-string' || normalized === 'electric' || normalized === 'shock' || normalized === 'string') return 'arc';
  if (normalized === 'snow' || normalized === 'snow-and-light' || normalized === 'light') return 'snow';
  if (normalized === 'dog' || normalized === 'fur' || normalized === 'dog-fur' || normalized === 'petting') return 'dog';
  if (normalized === 'film' || normalized === 'film-bloom' || normalized === 'bloom' || normalized === 'lake') return 'film';
  if (normalized === 'rocky' || normalized === 'eridian' || normalized === 'hail-mary') return 'rocky';
  if (normalized === 'cryptid' || normalized === 'yeti' || normalized === 'bigfoot' || normalized === 'sasquatch') return 'yeti';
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
  if (
    normalized === 'scenery' ||
    normalized === 'serenity' ||
    normalized === 'camas' ||
    normalized === 'prairie' ||
    normalized === 'wheat' ||
    normalized === 'sawtooth' ||
    normalized === 'idaho' ||
    normalized === 'river' ||
    normalized === 'landscape'
  ) {
    return 'scenery';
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
