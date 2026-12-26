import { CHARACTER_ORDER, MODES, PALETTE_ORDER, getMedalForScore, getMedalRank } from './constants.js';

export const STORAGE_KEY = 'slappy_bird_gb_save_v1';

export function createDefaultSave() {
  return {
    version: 1,
    bestScores: {
      [MODES.CLASSIC]: 0,
      [MODES.SWAY]: 0,
    },
    bestMedals: {
      [MODES.CLASSIC]: null,
      [MODES.SWAY]: null,
    },
    stats: {
      gamesPlayed: 0,
      totalScore: 0,
      totalSlaps: 0,
      recentRuns: [],
    },
    settings: {
      character: 'slappy',
      palette: 'dmg',
      sfx: true,
      bgm: true,
      lcdGrid: true,
      bootIntro: true,
      mode: MODES.CLASSIC,
      compact: false,
    },
  };
}

function clampNonNegInt(val, fallback = 0) {
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return Math.floor(n);
}

function sanitizeMedal(val) {
  return ['bronze', 'silver', 'gold', 'platinum'].includes(val) ? val : null;
}

export function sanitizeSave(raw) {
  const def = createDefaultSave();
  if (!raw || typeof raw !== 'object') return def;

  const bestScores = raw.bestScores && typeof raw.bestScores === 'object' ? raw.bestScores : {};
  const bestMedals = raw.bestMedals && typeof raw.bestMedals === 'object' ? raw.bestMedals : {};
  const stats = raw.stats && typeof raw.stats === 'object' ? raw.stats : {};
  const settings = raw.settings && typeof raw.settings === 'object' ? raw.settings : {};

  const classicBest = clampNonNegInt(bestScores[MODES.CLASSIC], 0);
  const swayBest = clampNonNegInt(bestScores[MODES.SWAY], 0);

  // Derive at least the medal implied by bestScore if missing
  const derivedClassicMedal = getMedalForScore(classicBest)?.id ?? null;
  const derivedSwayMedal = getMedalForScore(swayBest)?.id ?? null;
  const savedClassicMedal = sanitizeMedal(bestMedals[MODES.CLASSIC]);
  const savedSwayMedal = sanitizeMedal(bestMedals[MODES.SWAY]);

  const recentRuns = Array.isArray(stats.recentRuns)
    ? stats.recentRuns
      .filter((r) => r && typeof r === 'object')
      .slice(0, 5)
      .map((r) => ({
        score: clampNonNegInt(r.score, 0),
        mode: r.mode === MODES.SWAY ? MODES.SWAY : MODES.CLASSIC,
      }))
    : [];

  return {
    version: 1,
    bestScores: {
      [MODES.CLASSIC]: classicBest,
      [MODES.SWAY]: swayBest,
    },
    bestMedals: {
      [MODES.CLASSIC]:
        getMedalRank(savedClassicMedal) >= getMedalRank(derivedClassicMedal)
          ? savedClassicMedal
          : derivedClassicMedal,
      [MODES.SWAY]:
        getMedalRank(savedSwayMedal) >= getMedalRank(derivedSwayMedal)
          ? savedSwayMedal
          : derivedSwayMedal,
    },
    stats: {
      gamesPlayed: clampNonNegInt(stats.gamesPlayed, 0),
      totalScore: clampNonNegInt(stats.totalScore, 0),
      totalSlaps: clampNonNegInt(stats.totalSlaps, 0),
      recentRuns,
    },
    settings: {
      character: CHARACTER_ORDER.includes(settings.character) ? settings.character : def.settings.character,
      palette: PALETTE_ORDER.includes(settings.palette) ? settings.palette : def.settings.palette,
      sfx: typeof settings.sfx === 'boolean' ? settings.sfx : def.settings.sfx,
      bgm: typeof settings.bgm === 'boolean' ? settings.bgm : def.settings.bgm,
      lcdGrid: typeof settings.lcdGrid === 'boolean' ? settings.lcdGrid : def.settings.lcdGrid,
      bootIntro: typeof settings.bootIntro === 'boolean' ? settings.bootIntro : def.settings.bootIntro,
      mode: settings.mode === MODES.SWAY ? MODES.SWAY : MODES.CLASSIC,
      compact: typeof settings.compact === 'boolean' ? settings.compact : def.settings.compact,
    },
  };
}

/**
 * Safe browser persistence wrapper around localStorage with automatic
 * in-memory fallback when storage is unavailable or restricted.
 */
export class SaveStorage {
  constructor(backend = null, key = STORAGE_KEY) {
    this.key = key;
    this.backend = backend || SaveStorage.detectLocalStorage();
    this.memoryFallback = null;
    this.data = this.load();
  }

  static detectLocalStorage() {
    try {
      if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
        const probe = '__slappy_probe__';
        globalThis.localStorage.setItem(probe, '1');
        globalThis.localStorage.removeItem(probe);
        return globalThis.localStorage;
      }
    } catch {
      // Blocked in sandboxed iframe / private mode
    }
    return null;
  }

  load() {
    try {
      const rawStr = this.backend
        ? this.backend.getItem(this.key)
        : this.memoryFallback;
      if (!rawStr) {
        return createDefaultSave();
      }
      return sanitizeSave(JSON.parse(rawStr));
    } catch {
      return createDefaultSave();
    }
  }

  save() {
    const serialized = JSON.stringify(this.data);
    this.memoryFallback = serialized;
    if (this.backend) {
      try {
        this.backend.setItem(this.key, serialized);
        return true;
      } catch {
        // QuotaExceededError or SecurityError
        return false;
      }
    }
    return true;
  }

  getBestScore(mode = this.data.settings.mode) {
    return this.data.bestScores[mode] ?? 0;
  }

  getBestMedal(mode = this.data.settings.mode) {
    return this.data.bestMedals[mode] ?? null;
  }

  recordRun({ score, slaps, mode }) {
    const safeMode = mode === MODES.SWAY ? MODES.SWAY : MODES.CLASSIC;
    const safeScore = clampNonNegInt(score, 0);
    const safeSlaps = clampNonNegInt(slaps, 0);

    const prevBest = this.data.bestScores[safeMode] ?? 0;
    const isNewBest = safeScore > prevBest;
    if (isNewBest) {
      this.data.bestScores[safeMode] = safeScore;
    }

    const earnedMedal = getMedalForScore(safeScore);
    if (earnedMedal) {
      const prevMedal = this.data.bestMedals[safeMode];
      if (getMedalRank(earnedMedal.id) > getMedalRank(prevMedal)) {
        this.data.bestMedals[safeMode] = earnedMedal.id;
      }
    }

    this.data.stats.gamesPlayed += 1;
    this.data.stats.totalScore += safeScore;
    this.data.stats.totalSlaps += safeSlaps;
    this.data.stats.recentRuns.unshift({ score: safeScore, mode: safeMode });
    if (this.data.stats.recentRuns.length > 5) {
      this.data.stats.recentRuns.length = 5;
    }

    this.save();
    return {
      isNewBest,
      bestScore: this.data.bestScores[safeMode],
      medal: earnedMedal,
    };
  }

  updateSetting(key, value) {
    if (!(key in this.data.settings)) return;
    this.data.settings[key] = value;
    this.data = sanitizeSave(this.data);
    this.save();
  }

  resetRecords() {
    const preservedSettings = { ...this.data.settings };
    this.data = createDefaultSave();
    this.data.settings = preservedSettings;
    this.save();
  }
}
