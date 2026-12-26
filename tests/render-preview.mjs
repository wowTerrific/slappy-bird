import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

import {
  CHARACTER_ORDER,
  FIXED_DT,
  MODES,
  PALETTES,
  SCREEN_HEIGHT,
  SCREEN_WIDTH,
  STATES,
  getMedalForScore,
} from '../src/constants.js';
import { Framebuffer } from '../src/framebuffer.js';
import { SlappyBirdGame } from '../src/game.js';
import { generateQRCode } from '../src/qrcode.js';
import { renderGame } from '../src/renderer.js';
import { CHARACTER_SPRITES } from '../src/sprites.js';
import { SaveStorage } from '../src/storage.js';

/**
 * Minimal zero-dependency PNG encoder (RGBA 8-bit) for crisp visual inspection
 * of our 160x144 retro LCD framebuffer frames!
 */
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter None
    Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride).copy(
      raw,
      y * (stride + 1) + 1,
    );
  }
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function scaleNearest(rgba, w, h, scale) {
  const sw = w * scale;
  const sh = h * scale;
  const out = new Uint8ClampedArray(sw * sh * 4);
  for (let y = 0; y < sh; y++) {
    const sy = Math.floor(y / scale);
    for (let x = 0; x < sw; x++) {
      const sx = Math.floor(x / scale);
      const src = (sy * w + sx) * 4;
      const dst = (y * sw + x) * 4;
      out[dst] = rgba[src];
      out[dst + 1] = rgba[src + 1];
      out[dst + 2] = rgba[src + 2];
      out[dst + 3] = rgba[src + 3];
    }
  }
  return out;
}

const outDir = process.argv[2] || '/tmp/slappy-bird-preview';
fs.mkdirSync(outDir, { recursive: true });

const fb = new Framebuffer(SCREEN_WIDTH, SCREEN_HEIGHT);
const mem = new Map();
const storage = new SaveStorage({
  getItem: (k) => mem.get(k) ?? null,
  setItem: (k, v) => mem.set(k, v),
});
storage.recordRun({ score: 34, slaps: 81, mode: MODES.CLASSIC });
storage.recordRun({ score: 18, slaps: 42, mode: MODES.SWAY });
storage.recordRun({ score: 12, slaps: 28, mode: MODES.CLASSIC });

const game = new SlappyBirdGame({ storage, rng: () => 0.45 });

function saveFrame(name, paletteId = 'dmg') {
  renderGame(fb, game);
  const rgba = fb.toRGBA(PALETTES[paletteId]);
  const scaled = scaleNearest(rgba, SCREEN_WIDTH, SCREEN_HEIGHT, 3);
  const png = encodePng(SCREEN_WIDTH * 3, SCREEN_HEIGHT * 3, scaled);
  const filePath = path.join(outDir, `${name}.png`);
  fs.writeFileSync(filePath, png);
  console.log(`Rendered ${filePath}`);
}

// 1. Title screen
game.enterTitle();
game.elapsed = 0.2;
saveFrame('01-title-dmg', 'dmg');

// 2. Get Ready screen
game.startRun();
game.elapsed = 0.25;
saveFrame('02-ready-dmg', 'dmg');

// 3. Active Gameplay mid-slap with pipes & score!
game.state = STATES.PLAYING;
game.score = 14;
game.pipes = [
  { x: 20, baseGapTop: 34, gapTop: 34, swayAmp: 0, swayPhase: 0, swaySpeed: 0, scored: true },
  { x: 96, baseGapTop: 48, gapTop: 48, swayAmp: 0, swayPhase: 0, swaySpeed: 0, scored: false },
];
game.bird.x = 38;
game.bird.y = 52;
game.performSlap();
game.floatTexts.push({ text: '+1', x: 46, y: 40, life: 0.3, vy: -22 });
saveFrame('03-playing-slap-dmg', 'dmg');

// 4. Game Over screen with Gold medal & NEW! badge
game.bird.dead = true;
game.bird.y = 117;
game.state = STATES.GAMEOVER;
game.score = 34;
game.displayedScore = 34;
game.runSlaps = 81;
game.isNewBest = true;
game.earnedMedal = getMedalForScore(34);
game.gameOverTimer = 1.0;
game.elapsed = 0.05;
saveFrame('04-gameover-gold-dmg', 'dmg');

// 5. Records screen
game.state = STATES.STATS;
saveFrame('05-records-dmg', 'dmg');

// 6. Options screen (in GB Light palette preview!)
game.state = STATES.OPTIONS;
game.optionsCursor = 1;
saveFrame('06-options-pocket', 'pocket');

// 7. Pause overlay
game.state = STATES.PAUSED;
game.score = 14;
game.bird.dead = false;
game.bird.y = 52;
saveFrame('07-paused-dmg', 'dmg');

// 8. Character Select screen showing FLUSHY (Flying Toilet!)
game.state = STATES.CHAR_SELECT;
game.bird.dead = false;
game.charCursor = 1; // flushy
game.storage.updateSetting('character', 'flushy');
game.bird.wingPhase = 1.1; // slapDown / open lid frame!
game.elapsed = 0.2;
saveFrame('08-char-select-flushy', 'dmg');

// 9. Gameplay with FLUSHY the Flying Toilet flapping through pipes!
game.state = STATES.PLAYING;
game.score = 7;
game.pipes = [
  { x: 20, baseGapTop: 34, gapTop: 34, swayAmp: 0, swayPhase: 0, swaySpeed: 0, scored: true },
  { x: 96, baseGapTop: 48, gapTop: 48, swayAmp: 0, swayPhase: 0, swaySpeed: 0, scored: false },
];
game.bird.x = 35;
game.bird.y = 52;
game.performSlap();
saveFrame('09-playing-flushy-toilet', 'dmg');

// 10. Full 5-character x 5-frame sprite roster sheet at 5x zoom!
const sheetW = 114;
const sheetH = 104;
const sheetFb = new Framebuffer(sheetW, sheetH);
sheetFb.clear(0);
const frameNames = ['glide', 'slapDown', 'wingsUp', 'dive', 'bonk'];
CHARACTER_ORDER.forEach((charId, rowIdx) => {
  const set = CHARACTER_SPRITES[charId];
  frameNames.forEach((frameName, colIdx) => {
    sheetFb.drawSprite(set[frameName], 4 + colIdx * 22, 4 + rowIdx * 20);
  });
});
const sheetRgba = sheetFb.toRGBA(PALETTES.dmg);
const sheetScaled = scaleNearest(sheetRgba, sheetW, sheetH, 5);
const sheetPath = path.join(outDir, '10-all-characters-sheet.png');
fs.writeFileSync(sheetPath, encodePng(sheetW * 5, sheetH * 5, sheetScaled));
console.log(`Rendered ${sheetPath}`);

// 11. Share Nearby QR Code preview (with 4-module quiet zone at 8x scale)
const qr = generateQRCode('https://wowterrific.github.io/slappy-bird/');
const quiet = 4;
const modScale = 8;
const qrTotal = qr.size + quiet * 2;
const qrPx = qrTotal * modScale;
const qrRgba = new Uint8ClampedArray(qrPx * qrPx * 4);
for (let y = 0; y < qrPx; y++) {
  const mr = Math.floor(y / modScale) - quiet;
  for (let x = 0; x < qrPx; x++) {
    const mc = Math.floor(x / modScale) - quiet;
    const isDark = mr >= 0 && mr < qr.size && mc >= 0 && mc < qr.size && qr.modules[mr][mc] === 1;
    const o = (y * qrPx + x) * 4;
    if (isDark) {
      qrRgba[o] = 15; qrRgba[o + 1] = 56; qrRgba[o + 2] = 15; qrRgba[o + 3] = 255;
    } else {
      qrRgba[o] = 247; qrRgba[o + 1] = 251; qrRgba[o + 2] = 232; qrRgba[o + 3] = 255;
    }
  }
}
const qrPath = path.join(outDir, '11-share-qr.png');
fs.writeFileSync(qrPath, encodePng(qrPx, qrPx, qrRgba));
console.log(`Rendered ${qrPath}`);
