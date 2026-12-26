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
import { generateQRCode, rsComputeRemainder } from '../src/qrcode.js';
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

test('Offline QR code encoder produces valid ISO/IEC 18004 matrix with exact RS parity and round-trip decode', () => {
  const url = 'https://wowterrific.github.io/slappy-bird/';
  const qr = generateQRCode(url);

  // 42-byte URL fits Version 3 (29x29) at Error Correction M
  assert.equal(qr.version, 3);
  assert.equal(qr.size, 29);
  assert.equal(qr.modules.length, 29);
  assert.ok(qr.mask >= 0 && qr.mask <= 7);

  const m = qr.modules;
  const size = qr.size;

  // 1. Verify all 3 finder patterns (7x7 outer ring + 3x3 dark core)
  const checkFinder = (r0, c0) => {
    for (let dr = 0; dr < 7; dr++) {
      for (let dc = 0; dc < 7; dc++) {
        const expected =
          dr === 0 || dr === 6 || dc === 0 || dc === 6 ||
          (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4) ? 1 : 0;
        assert.equal(m[r0 + dr][c0 + dc], expected, `Finder mismatch at (${r0 + dr},${c0 + dc})`);
      }
    }
  };
  checkFinder(0, 0);
  checkFinder(0, size - 7);
  checkFinder(size - 7, 0);

  // 2. Verify dark module at (4*version + 9, 8) and alternating timing patterns
  assert.equal(m[4 * qr.version + 9][8], 1);
  for (let i = 8; i < size - 8; i++) {
    assert.equal(m[6][i], i % 2 === 0 ? 1 : 0);
    assert.equal(m[i][6], i % 2 === 0 ? 1 : 0);
  }

  // 3. Read both 15-bit format info copies and verify they match & decode to (EC=M=0, qr.mask)
  const tlCoords = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
    [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  ];
  let fmt1 = 0;
  for (const [r, c] of tlCoords) fmt1 = (fmt1 << 1) | m[r][c];

  let fmt2 = 0;
  for (let i = 0; i < 7; i++) fmt2 = (fmt2 << 1) | m[size - 1 - i][8];
  for (let i = 0; i < 8; i++) fmt2 = (fmt2 << 1) | m[8][size - 8 + i];

  assert.equal(fmt1, fmt2, 'Both format information copies must be identical');
  const unmaskedFmt = fmt1 ^ 0x5412;
  const ecLevel = (unmaskedFmt >> 13) & 3;
  const decodedMask = (unmaskedFmt >> 10) & 7;
  assert.equal(ecLevel, 0, 'EC level should be M (00)');
  assert.equal(decodedMask, qr.mask);

  // 4. Unmask data modules in zig-zag order, check RS parity, and decode exact URL bytes!
  const maskFns = [
    (r, c) => (r + c) % 2 === 0,
    (r) => r % 2 === 0,
    (_r, c) => c % 3 === 0,
    (r, c) => (r + c) % 3 === 0,
    (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
    (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
    (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
    (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
  ];
  const isFunc = (r, c) => {
    if ((r <= 8 && c <= 8) || (r <= 8 && c >= size - 8) || (r >= size - 8 && c <= 8)) return true;
    if (r === 6 || c === 6) return true;
    // Version 3 alignment pattern centered at (22, 22)
    if (r >= 20 && r <= 24 && c >= 20 && c <= 24) return true;
    return false;
  };

  const bits = [];
  let upward = true;
  for (let rightCol = size - 1; rightCol >= 1; rightCol -= 2) {
    if (rightCol === 6) rightCol = 5;
    for (let step = 0; step < size; step++) {
      const r = upward ? size - 1 - step : step;
      for (let off = 0; off < 2; off++) {
        const c = rightCol - off;
        if (isFunc(r, c)) continue;
        const rawBit = m[r][c];
        bits.push(maskFns[decodedMask](r, c) ? rawBit ^ 1 : rawBit);
      }
    }
    upward = !upward;
  }

  const codewords = new Uint8Array(70);
  for (let i = 0; i < 70; i++) {
    let b = 0;
    for (let k = 0; k < 8; k++) b = (b << 1) | bits[i * 8 + k];
    codewords[i] = b;
  }

  // Verify Reed-Solomon EC bytes match independently recomputed remainder
  const dataPart = codewords.slice(0, 44);
  const ecPart = codewords.slice(44, 70);
  const expectedEc = rsComputeRemainder(dataPart, 26);
  assert.deepEqual(Array.from(ecPart), Array.from(expectedEc));

  // Decode Byte mode payload back to string
  const dataBits = bits.slice(0, 44 * 8);
  const readBits = (offset, len) => {
    let v = 0;
    for (let i = 0; i < len; i++) v = (v << 1) | dataBits[offset + i];
    return v;
  };
  assert.equal(readBits(0, 4), 0b0100, 'Mode indicator must be Byte (0100)');
  const payloadLen = readBits(4, 8);
  assert.equal(payloadLen, url.length);
  const decodedBytes = new Uint8Array(payloadLen);
  for (let i = 0; i < payloadLen; i++) {
    decodedBytes[i] = readBits(12 + i * 8, 8);
  }
  assert.equal(new TextDecoder().decode(decodedBytes), url);

  // Also test multi-block Version 4/5/6 URLs encode cleanly without throwing
  const longUrl = 'https://wowterrific.github.io/slappy-bird/?share=nearby&mode=classic&char=flushy';
  const qrLong = generateQRCode(longUrl);
  assert.ok(qrLong.version >= 4 && qrLong.version <= 6);
});
