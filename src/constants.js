// Authentic Game Boy (DMG-01) display & Slappy Bird constants

export const SCREEN_WIDTH = 160;
export const SCREEN_HEIGHT = 144;
export const GROUND_HEIGHT = 16;
export const GROUND_Y = SCREEN_HEIGHT - GROUND_HEIGHT; // 128

export const FIXED_FPS = 60;
export const FIXED_DT = 1 / FIXED_FPS;

// 2-bit Game Boy shade indices (0 = lightest / LCD bg, 3 = darkest / ink)
export const SHADE_0 = 0;
export const SHADE_1 = 1;
export const SHADE_2 = 2;
export const SHADE_3 = 3;
export const TRANSPARENT = -1;

// Authentic 4-shade monochrome palettes
export const PALETTES = {
  dmg: {
    id: 'dmg',
    name: 'DMG-01',
    shades: [
      [155, 188, 15],  // #9bbc0f - Classic pea-soup green lightest
      [139, 172, 15],  // #8bac0f - Light green
      [48, 98, 48],    // #306230 - Dark green
      [15, 56, 15],    // #0f380f - Darkest ink green
    ],
    css: ['#9bbc0f', '#8bac0f', '#306230', '#0f380f'],
  },
  pocket: {
    id: 'pocket',
    name: 'POCKET',
    shades: [
      [196, 207, 161], // #c4cfa1
      [139, 149, 109], // #8b956d
      [77, 83, 60],    // #4d533c
      [31, 31, 31],    // #1f1f1f
    ],
    css: ['#c4cfa1', '#8b956d', '#4d533c', '#1f1f1f'],
  },
  light: {
    id: 'light',
    name: 'GB LIGHT',
    shades: [
      [0, 181, 156],   // #00b59c - Electroluminescent teal
      [0, 145, 132],   // #009184
      [0, 90, 91],     // #005a5b
      [0, 43, 54],     // #002b36
    ],
    css: ['#00b59c', '#009184', '#005a5b', '#002b36'],
  },
  amber: {
    id: 'amber',
    name: 'AMBER',
    shades: [
      [244, 226, 152], // #f4e298
      [204, 166, 78],  // #cca64e
      [122, 86, 36],   // #7a5624
      [42, 26, 12],    // #2a1a0c
    ],
    css: ['#f4e298', '#cca64e', '#7a5624', '#2a1a0c'],
  },
};

export const PALETTE_ORDER = ['dmg', 'pocket', 'light', 'amber'];

// Physics & gameplay tuning (scaled cleanly for 160x144 at 60 FPS)
export const BIRD_X = 35;
export const BIRD_START_Y = 55;
export const BIRD_SPRITE_W = 20;
export const BIRD_SPRITE_H = 16;

// Forgiving arcade hitbox inside the 20x16 goofy bird sprite (tight around torso)
export const BIRD_HITBOX = {
  offsetX: 4,
  offsetY: 4,
  width: 10,
  height: 8,
};

export const GRAVITY = 520;           // px/s^2
export const SLAP_VELOCITY = -142;    // px/s (gives ~19.4px apex)
export const MAX_FALL_SPEED = 215;    // px/s
export const CEILING_Y = -4;          // Allows slight graze at top without leaving screen

export const SCROLL_SPEED = 52;       // px/s (classic pipe & ground speed)
export const PIPE_WIDTH = 22;
export const PIPE_CAP_WIDTH = 26;
export const PIPE_CAP_HEIGHT = 9;
export const PIPE_GAP = 42;           // Fair 42px vertical gap (5.25x hitbox height)
export const PIPE_SPACING = 76;       // Horizontal distance between pipe centers
export const PIPE_MIN_TOP = 16;
export const PIPE_MAX_TOP = GROUND_Y - 16 - PIPE_GAP; // 70
export const PIPE_MAX_DELTA = 38;     // Max vertical step between consecutive pipes
export const FIRST_PIPE_X = SCREEN_WIDTH + 34;

// Game modes
export const MODES = {
  CLASSIC: 'classic',
  SWAY: 'sway',
};

// Game state machine
export const STATES = {
  BOOT: 'BOOT',
  TITLE: 'TITLE',
  CHAR_SELECT: 'CHAR_SELECT',
  READY: 'READY',
  PLAYING: 'PLAYING',
  PAUSED: 'PAUSED',
  DYING: 'DYING',
  GAMEOVER: 'GAMEOVER',
  STATS: 'STATS',
  OPTIONS: 'OPTIONS',
};

// Playable character roster
export const CHARACTERS = {
  slappy: {
    id: 'slappy',
    name: 'SLAPPY',
    tagline: 'GOOFY WING SLAP',
    particleStyle: 'slap',
  },
  flushy: {
    id: 'flushy',
    name: 'FLUSHY',
    tagline: 'FLYING TOILET',
    particleStyle: 'splash',
  },
  toasty: {
    id: 'toasty',
    name: 'TOASTY',
    tagline: 'BUTTERED TOAST',
    particleStyle: 'crumb',
  },
  chonk: {
    id: 'chonk',
    name: 'CHONK',
    tagline: 'ROUND LOAF CAT',
    particleStyle: 'fluff',
  },
  dmg: {
    id: 'dmg',
    name: 'DMG-01',
    tagline: 'FLYING GAME BOY',
    particleStyle: 'pixel',
  },
};

export const CHARACTER_ORDER = ['slappy', 'flushy', 'toasty', 'chonk', 'dmg'];

// Medal thresholds
export const MEDALS = [
  { id: 'platinum', name: 'PLATINUM', minScore: 40 },
  { id: 'gold', name: 'GOLD', minScore: 30 },
  { id: 'silver', name: 'SILVER', minScore: 20 },
  { id: 'bronze', name: 'BRONZE', minScore: 10 },
];

export function getMedalForScore(score) {
  for (const medal of MEDALS) {
    if (score >= medal.minScore) {
      return medal;
    }
  }
  return null;
}

export function getMedalRank(medalId) {
  switch (medalId) {
    case 'bronze': return 1;
    case 'silver': return 2;
    case 'gold': return 3;
    case 'platinum': return 4;
    default: return 0;
  }
}
