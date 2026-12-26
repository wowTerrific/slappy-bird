import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BIRD_HITBOX,
  CHARACTER_ORDER,
  FIXED_DT,
  GROUND_Y,
  MODES,
  PALETTES,
  PIPE_GAP,
  PIPE_MAX_DELTA,
  PIPE_MAX_TOP,
  PIPE_MIN_TOP,
  PIPE_WIDTH,
  SCREEN_HEIGHT,
  SCREEN_WIDTH,
  STATES,
  getMedalForScore,
} from '../src/constants.js';
import { drawBigScore, drawText, measureText } from '../src/font.js';
import { Framebuffer } from '../src/framebuffer.js';
import { SlappyBirdGame } from '../src/game.js';
import { renderGame } from '../src/renderer.js';
import { CHARACTER_SPRITES } from '../src/sprites.js';
import { SaveStorage, sanitizeSave } from '../src/storage.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

function createMockAudio() {
  const events = [];
  return {
    events,
    unlock() { events.push('unlock'); },
    playBootDing() { events.push('bootDing'); },
    playSlap() { events.push('slap'); },
    playScore() { events.push('score'); },
    playHit() { events.push('hit'); },
    playGameOver() { events.push('gameOver'); },
    playNewBest() { events.push('newBest'); },
    playMenuMove() { events.push('menuMove'); },
    playMenuSelect() { events.push('menuSelect'); },
    syncBgm(state) { events.push(`bgm:${state}`); },
  };
}

function createDeterministicRng(seed = 42) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

// ---------------------------------------------------------------------------
// Framebuffer & Font Tests
// ---------------------------------------------------------------------------

test('Framebuffer clips out-of-bounds pixels, inverts cleanly, and converts to RGBA', () => {
  const fb = new Framebuffer(SCREEN_WIDTH, SCREEN_HEIGHT);
  fb.clear(0);
  fb.setPixel(-5, -5, 3);
  fb.setPixel(SCREEN_WIDTH + 10, SCREEN_HEIGHT + 10, 3);
  fb.setPixel(10, 20, 3);
  assert.equal(fb.getPixel(10, 20), 3);
  assert.equal(fb.getPixel(0, 0), 0);

  fb.invert();
  assert.equal(fb.getPixel(10, 20), 0);
  assert.equal(fb.getPixel(0, 0), 3);

  const rgba = fb.toRGBA(PALETTES.dmg);
  assert.equal(rgba.length, SCREEN_WIDTH * SCREEN_HEIGHT * 4);
  // Pixel (0, 0) is shade 3 -> [15, 56, 15, 255]
  assert.deepEqual(Array.from(rgba.slice(0, 4)), [15, 56, 15, 255]);
});

test('Bitmap font measures and draws text & big scores within framebuffer bounds', () => {
  const fb = new Framebuffer();
  fb.clear(0);
  assert.equal(measureText('SLAPPY BIRD', 2, 1), 120);
  drawText(fb, 'SLAPPY BIRD', SCREEN_WIDTH / 2, 10, { shade: 3, align: 'center', scale: 2 });
  drawBigScore(fb, 42, SCREEN_WIDTH / 2, 40, { fillShade: 0, outlineShade: 3 });

  let nonZero = 0;
  for (let i = 0; i < fb.pixels.length; i++) {
    if (fb.pixels[i] > 0) nonZero++;
  }
  assert.ok(nonZero > 200, 'Expected drawn text and score pixels');
});

// ---------------------------------------------------------------------------
// Storage Persistence Tests
// ---------------------------------------------------------------------------

test('SaveStorage persists separate mode records, medals, stats, and settings', () => {
  const backend = createMemoryStorage();
  const store = new SaveStorage(backend);

  const r1 = store.recordRun({ score: 12, slaps: 30, mode: MODES.CLASSIC });
  assert.equal(r1.isNewBest, true);
  assert.equal(r1.bestScore, 12);
  assert.equal(r1.medal.id, 'bronze');

  const r2 = store.recordRun({ score: 8, slaps: 18, mode: MODES.CLASSIC });
  assert.equal(r2.isNewBest, false);
  assert.equal(r2.bestScore, 12);
  assert.equal(r2.medal, null);

  const r3 = store.recordRun({ score: 25, slaps: 55, mode: MODES.SWAY });
  assert.equal(r3.isNewBest, true);
  assert.equal(r3.medal.id, 'silver');

  store.updateSetting('palette', 'pocket');
  store.updateSetting('bgm', false);

  // Reload from same backend to verify true persistence
  const reloaded = new SaveStorage(backend);
  assert.equal(reloaded.getBestScore(MODES.CLASSIC), 12);
  assert.equal(reloaded.getBestMedal(MODES.CLASSIC), 'bronze');
  assert.equal(reloaded.getBestScore(MODES.SWAY), 25);
  assert.equal(reloaded.getBestMedal(MODES.SWAY), 'silver');
  assert.equal(reloaded.data.stats.gamesPlayed, 3);
  assert.equal(reloaded.data.stats.totalScore, 45);
  assert.equal(reloaded.data.stats.totalSlaps, 103);
  assert.equal(reloaded.data.stats.recentRuns.length, 3);
  assert.equal(reloaded.data.settings.palette, 'pocket');
  assert.equal(reloaded.data.settings.bgm, false);

  // Reset records keeps user settings intact
  reloaded.resetRecords();
  assert.equal(reloaded.getBestScore(MODES.CLASSIC), 0);
  assert.equal(reloaded.data.stats.gamesPlayed, 0);
  assert.equal(reloaded.data.settings.palette, 'pocket');
  assert.equal(reloaded.data.settings.bgm, false);
});

test('SaveStorage handles corrupted JSON and throwing storage gracefully', () => {
  const brokenBackend = {
    getItem: () => '{not valid json!!!',
    setItem: () => { throw new Error('QuotaExceededError'); },
  };
  const store = new SaveStorage(brokenBackend);
  assert.equal(store.getBestScore(MODES.CLASSIC), 0);
  assert.doesNotThrow(() => store.recordRun({ score: 5, slaps: 10, mode: MODES.CLASSIC }));
  assert.equal(store.getBestScore(MODES.CLASSIC), 5);

  const sanitized = sanitizeSave({
    bestScores: { classic: -99, sway: 41 },
    settings: { palette: 'invalid_palette', mode: 'sway' },
  });
  assert.equal(sanitized.bestScores.classic, 0);
  assert.equal(sanitized.bestScores.sway, 41);
  assert.equal(sanitized.bestMedals.sway, 'platinum');
  assert.equal(sanitized.settings.palette, 'dmg');
  assert.equal(sanitized.settings.mode, MODES.SWAY);
});

// ---------------------------------------------------------------------------
// Physics, Pipe Fairness, and Collision Tests
// ---------------------------------------------------------------------------

test('Slap impulse produces snappy ~19px apex height and obeys ceiling clamp', () => {
  const game = new SlappyBirdGame({
    storage: new SaveStorage(createMemoryStorage()),
    audio: createMockAudio(),
    rng: createDeterministicRng(7),
  });
  game.startRun();
  game.pressA(); // Starts PLAYING and slaps once
  assert.equal(game.state, STATES.PLAYING);

  const startY = game.bird.y;
  let minY = startY;
  for (let i = 0; i < 30; i++) {
    game.step(FIXED_DT);
    if (game.bird.y < minY) minY = game.bird.y;
  }
  const apexGain = startY - minY;
  assert.ok(apexGain >= 17 && apexGain <= 22, `Expected ~19.4px apex, got ${apexGain.toFixed(2)}`);

  // Rapid slapping cannot escape above ceiling
  for (let i = 0; i < 30; i++) {
    game.pressA();
    game.step(FIXED_DT);
  }
  assert.ok(game.bird.y >= -4, `Bird escaped ceiling: ${game.bird.y}`);
});

test('Generated pipes always stay in fair bounds and reachable consecutive deltas', () => {
  const game = new SlappyBirdGame({
    storage: new SaveStorage(createMemoryStorage()),
    audio: createMockAudio(),
    rng: createDeterministicRng(12345),
  });
  game.startRun();

  let prevGap = game.lastGapTop;
  for (let i = 0; i < 100; i++) {
    game.spawnPipe(160 + i * 76);
    const pipe = game.pipes[game.pipes.length - 1];
    assert.ok(pipe.gapTop >= PIPE_MIN_TOP && pipe.gapTop <= PIPE_MAX_TOP);
    assert.ok(Math.abs(pipe.gapTop - prevGap) <= PIPE_MAX_DELTA);
    prevGap = pipe.gapTop;
  }
});

test('Autopilot can cleanly thread 12+ pipes, earn Bronze medal, and persist score on death', () => {
  const backend = createMemoryStorage();
  const audio = createMockAudio();
  const game = new SlappyBirdGame({
    storage: new SaveStorage(backend),
    audio,
    rng: createDeterministicRng(99),
  });

  // Boot intro plays ding then enters title
  assert.equal(game.state, STATES.BOOT);
  for (let i = 0; i < 90; i++) game.step(FIXED_DT);
  assert.equal(game.state, STATES.TITLE);
  assert.ok(audio.events.includes('bootDing'));

  // Start run -> READY -> first slap enters PLAYING
  game.pressA();
  assert.equal(game.state, STATES.READY);
  game.pressA();
  assert.equal(game.state, STATES.PLAYING);

  // Simple feedback autopilot aiming for the center of the next unpassed pipe gap
  let frames = 0;
  while (game.score < 12 && frames < 2400) {
    assert.equal(game.state, STATES.PLAYING, `Unexpected death at frame ${frames}, score ${game.score}`);
    const nextPipe = game.pipes.find((p) => p.x + PIPE_WIDTH > game.bird.x + BIRD_HITBOX.offsetX);
    const targetY = nextPipe ? nextPipe.gapTop + PIPE_GAP * 0.56 : 64;
    const birdCenterY = game.bird.y + BIRD_HITBOX.offsetY + BIRD_HITBOX.height / 2;

    if (birdCenterY > targetY && game.bird.vy >= -10) {
      game.pressA();
    }
    game.step(FIXED_DT);
    frames++;
  }

  assert.ok(game.score >= 12, `Expected score >= 12, got ${game.score}`);
  assert.equal(getMedalForScore(game.score).id, 'bronze');

  // Test Pause & Resume
  game.pressStart();
  assert.equal(game.state, STATES.PAUSED);
  const frozenY = game.bird.y;
  for (let i = 0; i < 20; i++) game.step(FIXED_DT);
  assert.equal(game.bird.y, frozenY, 'Bird must stay frozen while paused');
  game.pressStart();
  assert.equal(game.state, STATES.PLAYING);

  // Stop slapping and let gravity carry bird to ground -> DYING -> GAMEOVER
  let fallFrames = 0;
  while (game.state === STATES.PLAYING && fallFrames < 300) {
    game.step(FIXED_DT);
    fallFrames++;
  }
  assert.equal(game.state, STATES.DYING);
  assert.ok(audio.events.includes('hit'));

  // Score is already persisted even during DYING
  const reloadedMidDeath = new SaveStorage(backend);
  assert.equal(reloadedMidDeath.getBestScore(MODES.CLASSIC), game.score);
  assert.equal(reloadedMidDeath.getBestMedal(MODES.CLASSIC), 'bronze');

  // Finish tumble to GAMEOVER
  let dyingFrames = 0;
  while (game.state === STATES.DYING && dyingFrames < 180) {
    game.step(FIXED_DT);
    dyingFrames++;
  }
  assert.equal(game.state, STATES.GAMEOVER);
  assert.ok(audio.events.includes('newBest'));

  // Input lockout prevents accidental instant retry during first 0.42s
  game.pressA();
  assert.equal(game.state, STATES.GAMEOVER);

  for (let i = 0; i < 35; i++) game.step(FIXED_DT);
  game.pressA();
  assert.equal(game.state, STATES.READY);
});

test('Renderer draws every game state cleanly with valid 2-bit pixel shades', () => {
  const fb = new Framebuffer();
  const game = new SlappyBirdGame({
    storage: new SaveStorage(createMemoryStorage()),
    audio: createMockAudio(),
    rng: createDeterministicRng(5),
  });

  const statesToVerify = [
    () => { game.state = STATES.BOOT; game.bootTimer = 0.6; },
    () => { game.enterTitle(); },
    () => { game.state = STATES.CHAR_SELECT; game.charCursor = 1; },
    () => { game.startRun(); },
    () => { game.state = STATES.PLAYING; game.spawnPipe(104); game.performSlap(); game.score = 7; },
    () => { game.state = STATES.PAUSED; },
    () => { game.state = STATES.DYING; game.flashTimer = 0.08; },
    () => { game.state = STATES.GAMEOVER; game.score = 32; game.displayedScore = 32; game.isNewBest = true; game.earnedMedal = getMedalForScore(32); game.gameOverTimer = 1.0; },
    () => { game.state = STATES.STATS; },
    () => { game.state = STATES.OPTIONS; },
  ];

  for (const setup of statesToVerify) {
    setup();
    renderGame(fb, game);
    let shadeMask = 0;
    for (let i = 0; i < fb.pixels.length; i++) {
      const px = fb.pixels[i];
      assert.ok(px >= 0 && px <= 3, `Invalid shade ${px} in state ${game.state}`);
      shadeMask |= (1 << px);
    }
    assert.ok(shadeMask > 1, `Expected non-blank rendering in state ${game.state}`);
  }
});

test('All playable characters have valid 20x16 5-frame sprite sets', () => {
  assert.ok(CHARACTER_ORDER.includes('flushy'), 'Expected flying toilet character');
  assert.ok(CHARACTER_ORDER.length >= 5, 'Expected multiple playable characters');
  for (const charId of CHARACTER_ORDER) {
    const set = CHARACTER_SPRITES[charId];
    assert.ok(set, `Missing sprite set for ${charId}`);
    for (const frameName of ['glide', 'slapDown', 'wingsUp', 'dive', 'bonk']) {
      const sprite = set[frameName];
      assert.equal(sprite.length, 16, `${charId}.${frameName} height must be 16`);
      for (const row of sprite) {
        assert.equal(row.length, 20, `${charId}.${frameName} width must be 20`);
        assert.match(row, /^[.0123]+$/);
      }
    }
  }
});

test('Character Select navigates roster, persists choice in storage, and launches gameplay', () => {
  const backend = createMemoryStorage();
  const audio = createMockAudio();
  const game = new SlappyBirdGame({
    storage: new SaveStorage(backend),
    audio,
    rng: createDeterministicRng(11),
  });

  game.enterTitle();
  assert.equal(game.characterId, 'slappy');

  // Move to CHARACTERS menu item and open Character Select
  game.pressDown();
  assert.equal(game.titleCursor, 1);
  game.pressA();
  assert.equal(game.state, STATES.CHAR_SELECT);

  // Cycle right to FLUSHY (the flying toilet!)
  game.pressRight();
  assert.equal(game.characterId, 'flushy');

  // Confirm with A to launch READY with FLUSHY selected
  game.pressA();
  assert.equal(game.state, STATES.READY);
  assert.equal(game.characterId, 'flushy');

  // Reload storage from same backend to confirm persistence
  const reloaded = new SaveStorage(backend);
  assert.equal(reloaded.data.settings.character, 'flushy');
});
