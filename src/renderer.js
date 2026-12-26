import {
  CHARACTERS,
  CHARACTER_ORDER,
  GROUND_HEIGHT,
  GROUND_Y,
  MODES,
  PALETTES,
  PIPE_CAP_HEIGHT,
  PIPE_CAP_WIDTH,
  PIPE_GAP,
  PIPE_WIDTH,
  SCREEN_HEIGHT,
  SCREEN_WIDTH,
  SHADE_0,
  SHADE_1,
  SHADE_2,
  SHADE_3,
  STATES,
} from './constants.js';
import { drawBigScore, drawText } from './font.js';
import { OPTION_ITEMS, PAUSE_MENU_ITEMS, TITLE_MENU_ITEMS } from './game.js';
import {
  CLOUD_LARGE,
  CLOUD_SMALL,
  MEDAL_BRONZE,
  MEDAL_EMPTY,
  MEDAL_GOLD,
  MEDAL_PLATINUM,
  MEDAL_SILVER,
  READY_TAP_ICON,
  SLAP_SPARK,
  SPARKLE_FRAMES,
  getCharacterSprites,
} from './sprites.js';

const MEDAL_SPRITES = {
  bronze: MEDAL_BRONZE,
  silver: MEDAL_SILVER,
  gold: MEDAL_GOLD,
  platinum: MEDAL_PLATINUM,
};

/**
 * Renders the current SlappyBirdGame state into a 160x144 2-bit Framebuffer.
 */
export function renderGame(fb, game) {
  // Micro screen shake offset during impact
  let shakeX = 0;
  let shakeY = 0;
  if (game.shakeTimer > 0) {
    const mag = game.shakeTimer > 0.12 ? 2 : 1;
    shakeX = ((game.tick * 7) % 3 - 1) * mag;
    shakeY = ((game.tick * 13) % 3 - 1) * mag;
  }

  if (game.state === STATES.BOOT) {
    renderBoot(fb, game);
    return;
  }

  // Base sky + parallax background
  fb.clear(SHADE_0);
  drawSkyAndScenery(fb, game, shakeX, shakeY);

  if (
    game.state === STATES.PLAYING ||
    game.state === STATES.PAUSED ||
    game.state === STATES.DYING ||
    game.state === STATES.GAMEOVER
  ) {
    drawPipes(fb, game, shakeX, shakeY);
  }

  // Scrolling ground strip
  drawGround(fb, game, shakeX, shakeY);

  // Foreground entities & UI per state
  switch (game.state) {
    case STATES.TITLE:
      renderTitle(fb, game);
      break;
    case STATES.CHAR_SELECT:
      renderCharSelect(fb, game);
      break;
    case STATES.READY:
      drawBird(fb, game, shakeX, shakeY);
      renderReady(fb, game);
      break;
    case STATES.PLAYING:
      drawParticles(fb, game, shakeX, shakeY);
      drawBird(fb, game, shakeX, shakeY);
      drawFloatTexts(fb, game);
      renderPlayingHud(fb, game);
      break;
    case STATES.PAUSED:
      drawParticles(fb, game, 0, 0);
      drawBird(fb, game, 0, 0);
      renderPlayingHud(fb, game);
      renderPauseOverlay(fb, game);
      break;
    case STATES.DYING:
      drawParticles(fb, game, shakeX, shakeY);
      drawBird(fb, game, shakeX, shakeY);
      renderPlayingHud(fb, game);
      break;
    case STATES.GAMEOVER:
      drawBird(fb, game, 0, 0);
      renderGameOver(fb, game);
      break;
    case STATES.STATS:
      renderStats(fb, game);
      break;
    case STATES.OPTIONS:
      renderOptions(fb, game);
      break;
    default:
      break;
  }

  // Classic Game Boy inverted LCD hit-flash
  if (game.flashTimer > 0.03) {
    fb.invert();
  }
}

// ---------------------------------------------------------------------------
// Background Scenery & Ground
// ---------------------------------------------------------------------------

function drawSkyAndScenery(fb, game, ox, oy) {
  // Subtle sky horizon stipple band right above the skyline
  fb.fillDitherRect(0, 90 + oy, SCREEN_WIDTH, 10, SHADE_0, SHADE_1);

  // Parallax clouds (very soft shade 0/1 so pipes & bird always pop!)
  const cloudX = -Math.floor(game.cloudScroll) + ox;
  const cloudPositions = [
    { x: 10, y: 16, sprite: CLOUD_LARGE },
    { x: 64, y: 28, sprite: CLOUD_SMALL },
    { x: 112, y: 14, sprite: CLOUD_LARGE },
    { x: 148, y: 34, sprite: CLOUD_SMALL },
  ];
  for (const c of cloudPositions) {
    fb.drawSprite(c.sprite, ((c.x + cloudX + 160) % 160) - 20, c.y + oy);
    fb.drawSprite(c.sprite, ((c.x + cloudX + 160) % 160) + 140, c.y + oy);
  }

  // Distant Game Boy skyline / pixel hills (0.3x scroll speed)
  const hillOffset = Math.floor(game.hillScroll);
  const skyline = [
    { x: 0, w: 18, h: 24 },
    { x: 16, w: 12, h: 32 },
    { x: 26, w: 20, h: 18 },
    { x: 44, w: 14, h: 28 },
    { x: 56, w: 24, h: 16 },
    { x: 78, w: 16, h: 30 },
    { x: 92, w: 18, h: 22 },
    { x: 108, w: 14, h: 26 },
    { x: 120, w: 22, h: 18 },
    { x: 140, w: 20, h: 25 },
  ];

  for (const b of skyline) {
    for (let wrap = 0; wrap < 2; wrap++) {
      const bx = b.x - hillOffset + wrap * 160 + ox;
      if (bx + b.w < 0 || bx >= SCREEN_WIDTH) continue;
      const by = GROUND_Y - b.h + oy;
      fb.fillRect(bx, by, b.w, b.h, SHADE_1);
      // Tiny Game Boy building windows (shade 0 highlights)
      for (let wy = by + 3; wy < GROUND_Y - 12; wy += 5) {
        for (let wx = bx + 3; wx < bx + b.w - 3; wx += 4) {
          fb.fillRect(wx, wy, 2, 2, SHADE_0);
        }
      }
    }
  }

  // Soft rounded bush silhouettes directly above ground line
  const bushOffset = Math.floor(game.hillScroll * 1.4) % 36;
  for (let x = -bushOffset; x < SCREEN_WIDTH + 36; x += 36) {
    fb.fillRect(x + 2 + ox, GROUND_Y - 5 + oy, 14, 5, SHADE_1);
    fb.fillRect(x + 4 + ox, GROUND_Y - 8 + oy, 10, 3, SHADE_1);
    fb.fillRect(x + 6 + ox, GROUND_Y - 10 + oy, 6, 2, SHADE_1);
    fb.fillRect(x + 6 + ox, GROUND_Y - 8 + oy, 3, 1, SHADE_0);

    fb.fillRect(x + 19 + ox, GROUND_Y - 4 + oy, 12, 4, SHADE_1);
    fb.fillRect(x + 21 + ox, GROUND_Y - 7 + oy, 8, 3, SHADE_1);
    fb.fillRect(x + 23 + ox, GROUND_Y - 6 + oy, 2, 1, SHADE_0);
  }
}

function drawGround(fb, game, ox, oy) {
  const gy = GROUND_Y + oy;
  // Crisp top ink border
  fb.fillRect(0, gy, SCREEN_WIDTH, 1, SHADE_3);
  fb.fillRect(0, gy + 1, SCREEN_WIDTH, 1, SHADE_0);

  // Classic scrolling diagonal Game Boy grass chevron strip (6px tall)
  const scroll = Math.floor(game.groundScroll);
  for (let y = 0; y < 6; y++) {
    for (let x = 0; x < SCREEN_WIDTH; x++) {
      const pattern = (x + scroll + y) & 7;
      const shade = pattern < 4 ? SHADE_1 : SHADE_2;
      fb.setPixel(x + ox, gy + 2 + y, shade);
    }
  }

  // Ground separator line + dithered dirt base
  fb.fillRect(0, gy + 8, SCREEN_WIDTH, 1, SHADE_3);
  fb.fillDitherRect(0, gy + 9, SCREEN_WIDTH, GROUND_HEIGHT - 9, SHADE_1, SHADE_2);
  // Small pebble accents scrolling with ground
  for (let x = -scroll; x < SCREEN_WIDTH + 16; x += 16) {
    fb.fillRect(x + 3 + ox, gy + 11, 3, 2, SHADE_2);
    fb.fillRect(x + 10 + ox, gy + 13, 2, 1, SHADE_3);
  }
}

// ---------------------------------------------------------------------------
// Pipes (Authentic 4-Shade Cylindrical Game Boy Shading)
// ---------------------------------------------------------------------------

function drawPipes(fb, game, ox, oy) {
  const capOverhang = (PIPE_CAP_WIDTH - PIPE_WIDTH) / 2;

  for (const pipe of game.pipes) {
    const px = Math.floor(pipe.x) + ox;
    if (px + PIPE_CAP_WIDTH < -4 || px - capOverhang > SCREEN_WIDTH + 4) continue;

    const topBottom = Math.floor(pipe.gapTop) + oy;
    const bottomTop = Math.floor(pipe.gapTop + PIPE_GAP) + oy;

    // Top pipe shaft + lip cap
    const topShaftH = Math.max(0, topBottom - PIPE_CAP_HEIGHT);
    if (topShaftH > 0) {
      drawPipeShaft(fb, px, 0, PIPE_WIDTH, topShaftH);
    }
    drawPipeCap(fb, px - capOverhang, topBottom - PIPE_CAP_HEIGHT, PIPE_CAP_WIDTH, PIPE_CAP_HEIGHT);

    // Bottom pipe lip cap + shaft
    drawPipeCap(fb, px - capOverhang, bottomTop, PIPE_CAP_WIDTH, PIPE_CAP_HEIGHT);
    const botShaftY = bottomTop + PIPE_CAP_HEIGHT;
    const botShaftH = Math.max(0, GROUND_Y + oy - botShaftY);
    if (botShaftH > 0) {
      drawPipeShaft(fb, px, botShaftY, PIPE_WIDTH, botShaftH);
    }
  }
}

function drawPipeShaft(fb, x, y, w, h) {
  // Base body
  fb.fillRect(x, y, w, h, SHADE_1);
  // Left specular highlight band
  fb.fillRect(x + 3, y, 3, h, SHADE_0);
  fb.fillRect(x + 7, y, 1, h, SHADE_0);
  // Right cylindrical shadow + dither transition
  fb.fillDitherRect(x + w - 8, y, 3, h, SHADE_1, SHADE_2);
  fb.fillRect(x + w - 5, y, 4, h, SHADE_2);
  // Crisp outer ink borders
  fb.drawVLine(x, y, h, SHADE_3);
  fb.drawVLine(x + w - 1, y, h, SHADE_3);
}

function drawPipeCap(fb, x, y, w, h) {
  fb.fillRect(x, y, w, h, SHADE_1);
  // Specular highlight
  fb.fillRect(x + 3, y + 1, 4, h - 2, SHADE_0);
  fb.fillRect(x + 8, y + 1, 1, h - 2, SHADE_0);
  // Right shadow band
  fb.fillDitherRect(x + w - 9, y + 1, 3, h - 2, SHADE_1, SHADE_2);
  fb.fillRect(x + w - 6, y + 1, 5, h - 2, SHADE_2);
  // Inner horizontal highlight near top of cap
  fb.drawHLine(x + 1, y + 1, w - 2, SHADE_0);
  // Dark outline box
  fb.strokeRect(x, y, w, h, SHADE_3);
}

// ---------------------------------------------------------------------------
// Slappy Bird & Effects
// ---------------------------------------------------------------------------

function getBirdSprite(game, charId = game.characterId) {
  const set = getCharacterSprites(charId);
  if (game.bird.dead) {
    return set.bonk;
  }
  if (game.state === STATES.PLAYING) {
    if (game.bird.slapTimer > 0.08) {
      return set.slapDown;
    }
    if (game.bird.slapTimer > 0 || game.bird.vy < -55) {
      return set.wingsUp;
    }
    if (game.bird.vy > 115) {
      return set.dive;
    }
    return set.glide;
  }
  // Idle bobbing animation on Title / Character Select / Ready
  const cycle = Math.floor(game.bird.wingPhase) % 4;
  if (cycle === 1) return set.slapDown;
  if (cycle === 3) return set.wingsUp;
  return set.glide;
}

function drawBird(fb, game, ox, oy) {
  const bx = Math.floor(game.bird.x) + ox;
  const by = Math.floor(game.bird.y) + oy;

  // Brief slap impact swoosh right under the wing on a fresh slap!
  if (!game.bird.dead && game.bird.slapTimer > 0.09) {
    fb.drawSprite(SLAP_SPARK, bx, by + 12);
  }

  fb.drawSprite(getBirdSprite(game), bx, by);
}

function drawParticles(fb, game, ox, oy) {
  for (const p of game.particles) {
    fb.fillRect(Math.floor(p.x) + ox, Math.floor(p.y) + oy, p.size, p.size, p.shade);
  }
}

function drawFloatTexts(fb, game) {
  for (const ft of game.floatTexts) {
    drawText(fb, ft.text, ft.x, ft.y, {
      shade: SHADE_3,
      shadowShade: SHADE_0,
      align: 'center',
    });
  }
}

// ---------------------------------------------------------------------------
// Screen Renderers
// ---------------------------------------------------------------------------

function renderBoot(fb, game) {
  fb.clear(SHADE_0);
  const progress = Math.min(1, game.bootTimer / 0.56);
  const y = Math.floor(-18 + progress * 76);

  drawText(fb, 'SLAPPY BIRD', SCREEN_WIDTH / 2, y, {
    shade: SHADE_3,
    align: 'center',
    scale: 2,
    spacing: 1,
  });

  // Little classic trademark dot / subtitle once logo lands
  if (game.bootTimer >= 0.56) {
    drawText(fb, 'DMG-SB-01', SCREEN_WIDTH / 2, y + 18, {
      shade: SHADE_2,
      align: 'center',
    });
  }
}

function renderTitle(fb, game) {
  // Top high-score status bar
  fb.fillRect(0, 0, SCREEN_WIDTH, 11, SHADE_3);
  const modeTag = game.mode === MODES.SWAY ? 'SWAY' : 'CLSC';
  drawText(fb, `HI ${String(game.bestScore).padStart(3, '0')}`, 4, 2, { shade: SHADE_0 });
  drawText(fb, modeTag, SCREEN_WIDTH - 4, 2, { shade: SHADE_1, align: 'right' });

  // Title Logo Banner with Game Boy shadow depth
  const bob = Math.round(Math.sin(game.elapsed * 3.5) * 1.2);
  fb.drawWindow(10, 14 + bob, 140, 24, { bg: SHADE_0, border: SHADE_3, inner: SHADE_1, shadow: true });
  drawText(fb, 'SLAPPY BIRD', SCREEN_WIDTH / 2, 19 + bob, {
    shade: SHADE_3,
    shadowShade: SHADE_1,
    align: 'center',
    scale: 2,
    spacing: 1,
  });

  // Animated selected character hovering right between logo and menu
  fb.drawSprite(getBirdSprite(game), 70, Math.floor(game.bird.y));

  // 4-item Menu window (PLAY, CHARACTERS, RECORDS, OPTIONS)
  fb.drawWindow(28, 62, 104, 56, { bg: SHADE_0, border: SHADE_3, inner: SHADE_1, shadow: true });
  for (let i = 0; i < TITLE_MENU_ITEMS.length; i++) {
    const itemY = 67 + i * 12;
    const isSelected = i === game.titleCursor;
    if (isSelected) {
      fb.fillRect(32, itemY - 1, 96, 9, SHADE_1);
      drawText(fb, '\u25B6', 36, itemY, { shade: SHADE_3 });
    }
    drawText(fb, TITLE_MENU_ITEMS[i], 46, itemY, { shade: SHADE_3 });
  }

  // Bottom prompt banner inside ground strip (crisp high-contrast Game Boy pill)
  const blink = Math.floor(game.elapsed * 2.5) % 2 === 0;
  if (blink) {
    fb.fillRect(24, 130, 112, 11, SHADE_3);
    drawText(fb, 'PRESS SPACE OR A', SCREEN_WIDTH / 2, 132, {
      shade: SHADE_0,
      align: 'center',
    });
  }
}

function renderCharSelect(fb, game) {
  const charId = CHARACTER_ORDER[game.charCursor] || 'slappy';
  const info = CHARACTERS[charId] || CHARACTERS.slappy;

  // Main framed Game Boy window
  fb.drawWindow(6, 4, 148, 128, { bg: SHADE_0, border: SHADE_3, inner: SHADE_1, shadow: true });

  // Header bar with roster index
  fb.fillRect(9, 7, 142, 11, SHADE_3);
  drawText(fb, 'SELECT FLIER', 14, 9, { shade: SHADE_0 });
  drawText(fb, `${game.charCursor + 1}/${CHARACTER_ORDER.length}`, 146, 9, {
    shade: SHADE_1,
    align: 'right',
  });

  // Left & Right selector arrow boxes (tappable & D-Pad driven)
  const arrowNudge = Math.floor(game.elapsed * 4) % 2;
  fb.drawWindow(14, 34, 24, 22, { bg: SHADE_0, border: SHADE_3, inner: -1, shadow: false });
  drawText(fb, '<', 26 - arrowNudge, 42, { shade: SHADE_3, align: 'center' });

  fb.drawWindow(122, 34, 24, 22, { bg: SHADE_0, border: SHADE_3, inner: -1, shadow: false });
  drawText(fb, '>', 134 + arrowNudge, 42, { shade: SHADE_3, align: 'center' });

  // Center Spotlight Box with crisp 2x animated character preview (40x32 px!)
  fb.drawWindow(46, 22, 68, 46, { bg: SHADE_0, border: SHADE_3, inner: SHADE_1, shadow: false });
  // Subtle lower horizon line inside spotlight
  fb.fillDitherRect(49, 55, 62, 10, SHADE_0, SHADE_1);
  const floatY = Math.round(Math.sin(game.elapsed * 4.5) * 2);
  const previewSprite = getBirdSprite(game, charId);
  fb.drawSprite(previewSprite, 60, 28 + floatY, { scale: 2 });

  // Character Name & Tagline
  fb.fillRect(14, 71, 132, 10, SHADE_1);
  drawText(fb, info.name, SCREEN_WIDTH / 2, 73, { shade: SHADE_3, align: 'center' });
  drawText(fb, info.tagline, SCREEN_WIDTH / 2, 84, { shade: SHADE_2, align: 'center' });

  // 5-slot Roster Pip Strip
  for (let i = 0; i < CHARACTER_ORDER.length; i++) {
    const px = 16 + i * 26;
    const active = i === game.charCursor;
    fb.fillRect(px, 95, 22, 12, active ? SHADE_3 : SHADE_0);
    fb.strokeRect(px, 95, 22, 12, SHADE_3);
    drawText(fb, String(i + 1), px + 11, 98, {
      shade: active ? SHADE_0 : SHADE_2,
      align: 'center',
    });
  }

  // Bottom Tappable Action Buttons: A:PLAY & B:BACK
  fb.drawWindow(14, 112, 62, 15, { bg: SHADE_0, border: SHADE_3, inner: -1, shadow: false });
  drawText(fb, 'A:PLAY', 45, 116, { shade: SHADE_3, align: 'center' });

  fb.drawWindow(84, 112, 62, 15, { bg: SHADE_0, border: SHADE_3, inner: -1, shadow: false });
  drawText(fb, 'B:BACK', 115, 116, { shade: SHADE_3, align: 'center' });
}

function renderReady(fb, game) {
  renderPlayingHud(fb, game);

  // Classic Game Boy "GET READY!" banner
  fb.drawWindow(26, 26, 108, 22, { bg: SHADE_0, border: SHADE_3, inner: SHADE_1, shadow: true });
  drawText(fb, 'GET READY!', SCREEN_WIDTH / 2, 34, {
    shade: SHADE_3,
    align: 'center',
  });

  // Animated slap prompt icon below center
  const pulse = Math.floor(game.elapsed * 5) % 2;
  fb.drawSprite(READY_TAP_ICON, 73, 66 + pulse);

  fb.fillRect(38, 86, 84, 11, SHADE_3);
  drawText(fb, 'TAP TO SLAP!', SCREEN_WIDTH / 2, 88, {
    shade: SHADE_0,
    align: 'center',
  });
}

function renderPlayingHud(fb, game) {
  const y = game.scorePopTimer > 0.1 ? 6 : 8;
  drawBigScore(fb, game.score, SCREEN_WIDTH / 2, y, {
    fillShade: SHADE_0,
    outlineShade: SHADE_3,
  });

  // Subtle mode badge in top-left if playing SWAY mode
  if (game.mode === MODES.SWAY) {
    fb.fillRect(3, 3, 27, 9, SHADE_3);
    drawText(fb, 'SWAY', 5, 4, { shade: SHADE_0 });
  }
}

function renderPauseOverlay(fb, game) {
  // Subtle dither dim over screen
  fb.fillDitherRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT, SHADE_2, -1);

  fb.drawWindow(32, 34, 96, 66, { bg: SHADE_0, border: SHADE_3, inner: SHADE_1, shadow: true });
  fb.fillRect(35, 37, 90, 11, SHADE_3);
  drawText(fb, 'PAUSED', SCREEN_WIDTH / 2, 39, { shade: SHADE_0, align: 'center' });

  for (let i = 0; i < PAUSE_MENU_ITEMS.length; i++) {
    const itemY = 55 + i * 13;
    if (i === game.pauseCursor) {
      fb.fillRect(38, itemY - 1, 84, 9, SHADE_1);
      drawText(fb, '\u25B6', 42, itemY, { shade: SHADE_3 });
    }
    drawText(fb, PAUSE_MENU_ITEMS[i], 52, itemY, { shade: SHADE_3 });
  }
}

function renderGameOver(fb, game) {
  // Slide-in animation for Game Over box
  const slide = Math.min(1, game.gameOverTimer / 0.24);
  const ease = 1 - Math.pow(1 - slide, 3);
  const offsetY = Math.round((1 - ease) * 44);

  // Header Banner
  fb.drawWindow(22, 10 + offsetY, 116, 20, { bg: SHADE_0, border: SHADE_3, inner: SHADE_1, shadow: true });
  drawText(fb, 'GAME OVER', SCREEN_WIDTH / 2, 17 + offsetY, {
    shade: SHADE_3,
    align: 'center',
  });

  // Main Scoreboard Card
  const cardY = 34 + offsetY;
  fb.drawWindow(12, cardY, 136, 70, { bg: SHADE_0, border: SHADE_3, inner: SHADE_1, shadow: true });

  // Left column: Medal slot
  drawText(fb, 'MEDAL', 36, cardY + 8, { shade: SHADE_2, align: 'center' });
  const medalSprite = game.earnedMedal ? MEDAL_SPRITES[game.earnedMedal.id] : MEDAL_EMPTY;
  fb.drawSprite(medalSprite, 28, cardY + 19);

  if (game.earnedMedal) {
    drawText(fb, game.earnedMedal.name, 36, cardY + 39, { shade: SHADE_3, align: 'center' });
    // Animated twinkle sparkle on earned medals!
    const sparkIdx = Math.floor(game.elapsed * 6) % 4;
    if (sparkIdx < 2) {
      fb.drawSprite(SPARKLE_FRAMES[sparkIdx], 40, cardY + 17);
    } else if (sparkIdx === 2) {
      fb.drawSprite(SPARKLE_FRAMES[0], 26, cardY + 30);
    }
  } else {
    drawText(fb, 'NONE', 36, cardY + 39, { shade: SHADE_2, align: 'center' });
  }

  // Divider line between medal and scores
  fb.drawVLine(66, cardY + 7, 44, SHADE_1);

  // Right column: Score & Best
  drawText(fb, 'SCORE', 74, cardY + 8, { shade: SHADE_2 });
  drawText(fb, String(Math.floor(game.displayedScore)), 140, cardY + 18, {
    shade: SHADE_3,
    align: 'right',
    scale: 1,
  });

  drawText(fb, 'BEST', 74, cardY + 30, { shade: SHADE_2 });
  if (game.isNewBest && game.score > 0 && Math.floor(game.elapsed * 6) % 2 === 0) {
    fb.fillRect(102, cardY + 29, 25, 9, SHADE_3);
    drawText(fb, 'NEW!', 104, cardY + 30, { shade: SHADE_0 });
  }
  drawText(fb, String(game.bestScore), 140, cardY + 40, {
    shade: SHADE_3,
    align: 'right',
  });

  // Footer inside card: Slaps count & Mode
  fb.drawHLine(16, cardY + 53, 128, SHADE_1);
  const modeStr = game.mode === MODES.SWAY ? 'SWAY' : 'CLASSIC';
  drawText(fb, `SLAPS:${game.runSlaps}`, 18, cardY + 57, { shade: SHADE_2 });
  drawText(fb, modeStr, 142, cardY + 57, { shade: SHADE_2, align: 'right' });

  // Action buttons row once input lockout lifts
  if (game.gameOverTimer >= 0.42) {
    fb.drawWindow(12, 111, 64, 17, { bg: SHADE_0, border: SHADE_3, inner: -1, shadow: false });
    drawText(fb, 'A:RETRY', 44, 116, { shade: SHADE_3, align: 'center' });

    fb.drawWindow(84, 111, 64, 17, { bg: SHADE_0, border: SHADE_3, inner: -1, shadow: false });
    drawText(fb, 'B:TITLE', 116, 116, { shade: SHADE_3, align: 'center' });
  }
}

function renderStats(fb, game) {
  fb.drawWindow(6, 6, 148, 126, { bg: SHADE_0, border: SHADE_3, inner: SHADE_1, shadow: true });

  // Title bar
  fb.fillRect(9, 9, 142, 11, SHADE_3);
  drawText(fb, 'PLAYER RECORDS', SCREEN_WIDTH / 2, 11, { shade: SHADE_0, align: 'center' });

  const save = game.storage.data;
  const avg = save.stats.gamesPlayed > 0
    ? (save.stats.totalScore / save.stats.gamesPlayed).toFixed(1)
    : '0.0';

  const rows = [
    ['CLASSIC HI', String(save.bestScores.classic)],
    ['SWAY HI', String(save.bestScores.sway)],
    ['GAMES', String(save.stats.gamesPlayed)],
    ['TOTAL PTS', String(save.stats.totalScore)],
    ['AVG SCORE', String(avg)],
    ['SLAPS', String(save.stats.totalSlaps)],
  ];

  for (let i = 0; i < rows.length; i++) {
    const ry = 25 + i * 11;
    drawText(fb, rows[i][0], 14, ry, { shade: SHADE_2 });
    drawText(fb, rows[i][1], 146, ry, { shade: SHADE_3, align: 'right' });
  }

  // Recent 5 runs strip
  fb.drawHLine(12, 93, 136, SHADE_1);
  drawText(fb, 'LAST 5:', 14, 97, { shade: SHADE_2 });
  const recentStr = save.stats.recentRuns.length > 0
    ? save.stats.recentRuns.map((r) => r.score).join(' ')
    : '--';
  drawText(fb, recentStr, 146, 97, { shade: SHADE_3, align: 'right' });

  // Footer controls / Reset confirm
  fb.drawHLine(12, 110, 136, SHADE_1);
  if (game.statsResetConfirm) {
    fb.fillRect(12, 114, 136, 12, SHADE_3);
    drawText(fb, 'A:CONFIRM  B:NO', SCREEN_WIDTH / 2, 117, {
      shade: SHADE_0,
      align: 'center',
    });
  } else {
    drawText(fb, 'B:BACK', 14, 117, { shade: SHADE_3 });
    drawText(fb, 'SEL:CLEAR', 146, 117, { shade: SHADE_2, align: 'right' });
  }
}

function renderOptions(fb, game) {
  fb.drawWindow(6, 6, 148, 126, { bg: SHADE_0, border: SHADE_3, inner: SHADE_1, shadow: true });

  // Title bar
  fb.fillRect(9, 9, 142, 11, SHADE_3);
  drawText(fb, 'OPTIONS', SCREEN_WIDTH / 2, 11, { shade: SHADE_0, align: 'center' });

  const s = game.settings;
  const paletteName = PALETTES[s.palette]?.name || 'DMG-01';
  const rows = [
    { key: 'mode', label: 'MODE', value: s.mode === MODES.SWAY ? 'SWAY' : 'CLASSIC' },
    { key: 'palette', label: 'COLOR', value: paletteName },
    { key: 'sfx', label: 'SFX', value: s.sfx ? 'ON' : 'OFF' },
    { key: 'bgm', label: 'MUSIC', value: s.bgm ? 'ON' : 'OFF' },
    { key: 'lcdGrid', label: 'LCD GRID', value: s.lcdGrid ? 'ON' : 'OFF' },
    { key: 'bootIntro', label: 'BOOT', value: s.bootIntro ? 'ON' : 'OFF' },
    { key: 'back', label: 'BACK TO TITLE', value: '' },
  ];

  for (let i = 0; i < OPTION_ITEMS.length; i++) {
    const row = rows[i];
    const ry = 27 + i * 13;
    const selected = i === game.optionsCursor;

    if (selected) {
      fb.fillRect(11, ry - 2, 138, 11, SHADE_1);
      drawText(fb, '\u25B6', 14, ry, { shade: SHADE_3 });
    }

    drawText(fb, row.label, 23, ry, { shade: SHADE_3 });
    if (row.value) {
      const displayVal = selected ? `<${row.value}>` : row.value;
      drawText(fb, displayVal, 145, ry, { shade: SHADE_3, align: 'right' });
    }
  }

  // Subtle footer hint
  drawText(fb, 'A/ARROWS:CHANGE', SCREEN_WIDTH / 2, 121, {
    shade: SHADE_2,
    align: 'center',
  });
}
