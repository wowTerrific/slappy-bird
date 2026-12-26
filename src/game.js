import {
  BIRD_HITBOX,
  BIRD_SPRITE_H,
  BIRD_START_Y,
  BIRD_X,
  CEILING_Y,
  CHARACTERS,
  CHARACTER_ORDER,
  FIRST_PIPE_X,
  FIXED_DT,
  GRAVITY,
  GROUND_Y,
  MAX_FALL_SPEED,
  MODES,
  PALETTE_ORDER,
  PIPE_CAP_HEIGHT,
  PIPE_CAP_WIDTH,
  PIPE_GAP,
  PIPE_MAX_DELTA,
  PIPE_MAX_TOP,
  PIPE_MIN_TOP,
  PIPE_SPACING,
  PIPE_WIDTH,
  SCROLL_SPEED,
  SLAP_VELOCITY,
  STATES,
} from './constants.js';
import { SaveStorage } from './storage.js';

export const TITLE_MENU_ITEMS = ['PLAY', 'CHARACTERS', 'RECORDS', 'OPTIONS'];
export const PAUSE_MENU_ITEMS = ['RESUME', 'RESTART', 'TITLE'];
export const OPTION_ITEMS = [
  'mode',
  'palette',
  'sfx',
  'bgm',
  'lcdGrid',
  'bootIntro',
  'back',
];

const NOOP_AUDIO = {
  unlock() {},
  playBootDing() {},
  playSlap() {},
  playScore() {},
  playHit() {},
  playGameOver() {},
  playNewBest() {},
  playMenuMove() {},
  playMenuSelect() {},
  syncBgm() {},
};

export class SlappyBirdGame {
  constructor({ storage = null, audio = null, rng = Math.random, onSettingsChange = null } = {}) {
    this.storage = storage || new SaveStorage();
    this.audio = audio || NOOP_AUDIO;
    this.rng = rng;
    this.onSettingsChange = onSettingsChange;

    this.accumulator = 0;
    this.tick = 0;
    this.elapsed = 0;

    // Scenery scroll offsets
    this.groundScroll = 0;
    this.hillScroll = 0;
    this.cloudScroll = 0;

    // Menus
    this.titleCursor = 0;
    this.pauseCursor = 0;
    this.optionsCursor = 0;
    this.charCursor = Math.max(0, CHARACTER_ORDER.indexOf(this.storage.data.settings.character));
    this.statsResetConfirm = false;

    // Boot animation
    this.bootTimer = 0;
    this.bootDingPlayed = false;

    // Active run state
    this.bird = {
      x: BIRD_X,
      y: BIRD_START_Y,
      vy: 0,
      slapTimer: 0,
      wingPhase: 0,
      dead: false,
    };

    this.pipes = [];
    this.lastGapTop = 40;
    this.score = 0;
    this.runSlaps = 0;
    this.scorePopTimer = 0;
    this.isNewBest = false;
    this.earnedMedal = null;

    // Effects
    this.particles = [];
    this.floatTexts = [];
    this.flashTimer = 0;
    this.shakeTimer = 0;
    this.freezeTimer = 0;
    this.dyingGroundTimer = 0;
    this.gameOverTimer = 0;
    this.displayedScore = 0;
    this.gameOverJinglePlayed = false;

    this.state = this.storage.data.settings.bootIntro ? STATES.BOOT : STATES.TITLE;
    this._notifySettings();
  }

  get settings() {
    return this.storage.data.settings;
  }

  get mode() {
    return this.settings.mode;
  }

  get characterId() {
    return this.settings.character || 'slappy';
  }

  get character() {
    return CHARACTERS[this.characterId] || CHARACTERS.slappy;
  }

  get bestScore() {
    return this.storage.getBestScore(this.mode);
  }

  _notifySettings() {
    if (this.onSettingsChange) {
      this.onSettingsChange({ ...this.settings });
    }
    this.audio.syncBgm(this.state, this.settings);
  }

  // -------------------------------------------------------------------------
  // State Transitions
  // -------------------------------------------------------------------------

  enterTitle() {
    this.state = STATES.TITLE;
    this.statsResetConfirm = false;
    this.bird.x = BIRD_X;
    this.bird.y = 43;
    this.bird.vy = 0;
    this.bird.dead = false;
    this.bird.slapTimer = 0;
    this.pipes = [];
    this.particles = [];
    this.floatTexts = [];
    this.flashTimer = 0;
    this.shakeTimer = 0;
    this.audio.syncBgm(this.state, this.settings);
  }

  startRun() {
    this.state = STATES.READY;
    this.score = 0;
    this.runSlaps = 0;
    this.displayedScore = 0;
    this.isNewBest = false;
    this.earnedMedal = null;
    this.scorePopTimer = 0;
    this.flashTimer = 0;
    this.shakeTimer = 0;
    this.freezeTimer = 0;
    this.dyingGroundTimer = 0;
    this.gameOverTimer = 0;
    this.gameOverJinglePlayed = false;

    this.bird.x = BIRD_X;
    this.bird.y = BIRD_START_Y;
    this.bird.vy = 0;
    this.bird.slapTimer = 0;
    this.bird.dead = false;

    this.pipes = [];
    this.particles = [];
    this.floatTexts = [];
    this.lastGapTop = Math.floor((PIPE_MIN_TOP + PIPE_MAX_TOP) / 2);

    this.audio.syncBgm(this.state, this.settings);
  }

  performSlap() {
    this.bird.vy = SLAP_VELOCITY;
    this.bird.slapTimer = 0.16;
    this.runSlaps += 1;
    this.audio.playSlap(this.characterId);

    // Spawn character-flavored 4-shade slap particles right below the flier!
    const style = this.character.particleStyle;
    const baseX = this.bird.x + 8;
    const baseY = this.bird.y + 13;
    const count = style === 'splash' ? 6 : 4;
    for (let i = 0; i < count; i++) {
      let shade = i % 2 === 0 ? 3 : 2;
      let size = i === 1 ? 2 : 1;
      let vx = -18 - i * 6 + (this.rng() - 0.5) * 14;
      let vy = 18 + this.rng() * 20;

      if (style === 'splash') {
        // Water droplets spraying out under the flying toilet!
        shade = i % 3 === 0 ? 0 : 3;
        size = i % 2 === 0 ? 2 : 1;
        vx = (i - 2.5) * 12 + (this.rng() - 0.5) * 12;
        vy = 22 + this.rng() * 28;
      } else if (style === 'crumb') {
        // Crispy toast crumbs tumbling downward
        shade = i % 2 === 0 ? 2 : 1;
        size = 2;
      } else if (style === 'fluff') {
        // Soft round cat fluff puffs
        shade = i % 2 === 0 ? 0 : 1;
        size = 2;
      } else if (style === 'pixel') {
        // Crisp 8-bit square pixel sparks
        shade = i % 2 === 0 ? 3 : 0;
        size = 2;
      }

      this.particles.push({
        x: baseX + (i - (count - 1) / 2) * 2.4,
        y: baseY,
        vx,
        vy,
        life: 0.24 + this.rng() * 0.12,
        maxLife: 0.36,
        shade,
        size,
      });
    }
  }

  triggerDeath() {
    if (this.state !== STATES.PLAYING) return;
    this.state = STATES.DYING;
    this.bird.dead = true;
    this.flashTimer = 0.11;
    this.shakeTimer = 0.22;
    this.freezeTimer = 0.08;
    this.dyingGroundTimer = 0;

    // Slight comedic bonk hop if colliding in mid-air
    const hitboxBottom = this.bird.y + BIRD_HITBOX.offsetY + BIRD_HITBOX.height;
    if (hitboxBottom < GROUND_Y - 2) {
      this.bird.vy = -88;
    } else {
      this.bird.vy = 0;
      this.bird.y = GROUND_Y - BIRD_HITBOX.offsetY - BIRD_HITBOX.height;
    }

    this.audio.playHit();
    this.audio.syncBgm(this.state, this.settings);

    // Burst of Game Boy bonk stars / feathers
    const cx = this.bird.x + 8;
    const cy = this.bird.y + 7;
    for (let i = 0; i < 8; i++) {
      const angle = (Math.PI * 2 * i) / 8 + (this.rng() - 0.5) * 0.4;
      const speed = 28 + this.rng() * 44;
      this.particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 18,
        life: 0.38 + this.rng() * 0.2,
        maxLife: 0.58,
        shade: i % 2 === 0 ? 3 : 1,
        size: 2,
      });
    }

    // Persist immediately so high scores are never lost
    const result = this.storage.recordRun({
      score: this.score,
      slaps: this.runSlaps,
      mode: this.mode,
    });
    this.isNewBest = result.isNewBest;
    this.earnedMedal = result.medal;
  }

  // -------------------------------------------------------------------------
  // Pipe Generation & Collision
  // -------------------------------------------------------------------------

  spawnPipe(x) {
    const minTop = Math.max(PIPE_MIN_TOP, this.lastGapTop - PIPE_MAX_DELTA);
    const maxTop = Math.min(PIPE_MAX_TOP, this.lastGapTop + PIPE_MAX_DELTA);
    const span = Math.max(1, maxTop - minTop);
    const gapTop = Math.round(minTop + this.rng() * span);
    this.lastGapTop = gapTop;

    // Optional gentle sway in SWAY mode once score >= 3 (or pipe index >= 3)
    const shouldSway = this.mode === MODES.SWAY && (this.score >= 2 || this.pipes.length >= 2);
    const swayAmp = shouldSway ? 9 : 0;
    const clampedBase = Math.max(
      PIPE_MIN_TOP + swayAmp,
      Math.min(PIPE_MAX_TOP - swayAmp, gapTop),
    );

    this.pipes.push({
      x,
      baseGapTop: clampedBase,
      gapTop: clampedBase,
      swayAmp,
      swayPhase: this.rng() * Math.PI * 2,
      swaySpeed: 1.8 + this.rng() * 0.6,
      scored: false,
    });
  }

  getBirdHitbox() {
    return {
      x: this.bird.x + BIRD_HITBOX.offsetX,
      y: this.bird.y + BIRD_HITBOX.offsetY,
      w: BIRD_HITBOX.width,
      h: BIRD_HITBOX.height,
    };
  }

  checkCollision() {
    const hb = this.getBirdHitbox();

    // Ground collision
    if (hb.y + hb.h >= GROUND_Y) {
      return true;
    }

    // Pipe collision (both shaft and slightly wider lip cap)
    const capOverhang = (PIPE_CAP_WIDTH - PIPE_WIDTH) / 2;
    for (const pipe of this.pipes) {
      const topBottom = pipe.gapTop;
      const bottomTop = pipe.gapTop + PIPE_GAP;

      // Broad phase X check against cap width
      if (hb.x + hb.w <= pipe.x - capOverhang || hb.x >= pipe.x + PIPE_WIDTH + capOverhang) {
        continue;
      }

      // Top pipe shaft (extends above screen so player cannot fly over)
      if (
        rectsOverlap(
          hb.x, hb.y, hb.w, hb.h,
          pipe.x, -64, PIPE_WIDTH, topBottom + 64,
        )
      ) {
        return true;
      }

      // Top pipe cap
      if (
        rectsOverlap(
          hb.x, hb.y, hb.w, hb.h,
          pipe.x - capOverhang, topBottom - PIPE_CAP_HEIGHT, PIPE_CAP_WIDTH, PIPE_CAP_HEIGHT,
        )
      ) {
        return true;
      }

      // Bottom pipe shaft
      if (
        rectsOverlap(
          hb.x, hb.y, hb.w, hb.h,
          pipe.x, bottomTop, PIPE_WIDTH, GROUND_Y - bottomTop,
        )
      ) {
        return true;
      }

      // Bottom pipe cap
      if (
        rectsOverlap(
          hb.x, hb.y, hb.w, hb.h,
          pipe.x - capOverhang, bottomTop, PIPE_CAP_WIDTH, PIPE_CAP_HEIGHT,
        )
      ) {
        return true;
      }
    }

    return false;
  }

  // -------------------------------------------------------------------------
  // Simulation Loop (Fixed Timestep 60Hz)
  // -------------------------------------------------------------------------

  update(realDt) {
    // Clamp frame spikes (e.g. tab backgrounding) to prevent tunneling
    const clamped = Math.min(Math.max(realDt, 0), 0.1);
    this.accumulator += clamped;
    while (this.accumulator >= FIXED_DT) {
      this.step(FIXED_DT);
      this.accumulator -= FIXED_DT;
    }
  }

  step(dt = FIXED_DT) {
    this.tick += 1;
    this.elapsed += dt;

    if (this.flashTimer > 0) this.flashTimer = Math.max(0, this.flashTimer - dt);
    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    if (this.scorePopTimer > 0) this.scorePopTimer = Math.max(0, this.scorePopTimer - dt);

    // Update particles & floating texts in all non-paused states
    if (this.state !== STATES.PAUSED) {
      this._updateParticles(dt);
      this._updateFloatTexts(dt);
    }

    switch (this.state) {
      case STATES.BOOT:
        this._stepBoot(dt);
        break;
      case STATES.TITLE:
      case STATES.CHAR_SELECT:
      case STATES.STATS:
      case STATES.OPTIONS:
        this._scrollScenery(dt, 0.75);
        this.bird.wingPhase += dt * 7;
        this.bird.y = 43 + Math.sin(this.elapsed * 3.8) * 2.5;
        break;
      case STATES.READY:
        this._scrollScenery(dt, 1.0);
        this.bird.wingPhase += dt * 8;
        this.bird.y = BIRD_START_Y + Math.sin(this.elapsed * 5.2) * 3.5;
        break;
      case STATES.PLAYING:
        this._stepPlaying(dt);
        break;
      case STATES.PAUSED:
        // Frozen simulation
        break;
      case STATES.DYING:
        this._stepDying(dt);
        break;
      case STATES.GAMEOVER:
        this._stepGameOver(dt);
        break;
      default:
        break;
    }
  }

  _stepBoot(dt) {
    this.bootTimer += dt;
    if (!this.bootDingPlayed && this.bootTimer >= 0.56) {
      this.bootDingPlayed = true;
      this.audio.playBootDing();
    }
    if (this.bootTimer >= 1.35) {
      this.enterTitle();
    }
  }

  _scrollScenery(dt, speedFactor = 1.0) {
    const move = SCROLL_SPEED * speedFactor * dt;
    this.groundScroll = (this.groundScroll + move) % 16;
    this.hillScroll = (this.hillScroll + move * 0.3) % 160;
    this.cloudScroll = (this.cloudScroll + move * 0.14) % 160;
  }

  _stepPlaying(dt) {
    this._scrollScenery(dt, 1.0);

    // Bird physics
    this.bird.vy = Math.min(MAX_FALL_SPEED, this.bird.vy + GRAVITY * dt);
    this.bird.y += this.bird.vy * dt;
    if (this.bird.y < CEILING_Y) {
      this.bird.y = CEILING_Y;
      if (this.bird.vy < 0) this.bird.vy = 0;
    }

    if (this.bird.slapTimer > 0) {
      this.bird.slapTimer = Math.max(0, this.bird.slapTimer - dt);
    }
    this.bird.wingPhase += dt * 10;

    // Ensure initial and continuous pipes
    if (this.pipes.length === 0) {
      this.spawnPipe(FIRST_PIPE_X);
    }
    const lastPipe = this.pipes[this.pipes.length - 1];
    if (lastPipe && lastPipe.x <= FIRST_PIPE_X - PIPE_SPACING) {
      this.spawnPipe(lastPipe.x + PIPE_SPACING);
    }

    // Move pipes & check scoring
    const birdCenterX = this.bird.x + BIRD_HITBOX.offsetX + BIRD_HITBOX.width / 2;
    for (const pipe of this.pipes) {
      pipe.x -= SCROLL_SPEED * dt;
      if (pipe.swayAmp > 0) {
        pipe.swayPhase += pipe.swaySpeed * dt;
        pipe.gapTop = Math.round(pipe.baseGapTop + Math.sin(pipe.swayPhase) * pipe.swayAmp);
      }
      if (!pipe.scored && pipe.x + PIPE_WIDTH / 2 < birdCenterX) {
        pipe.scored = true;
        this.score += 1;
        this.scorePopTimer = 0.22;
        this.audio.playScore();
        this.floatTexts.push({
          text: '+1',
          x: this.bird.x + 8,
          y: Math.max(14, this.bird.y - 4),
          life: 0.45,
          vy: -22,
        });
      }
    }

    // Cull off-screen pipes
    while (this.pipes.length > 0 && this.pipes[0].x + PIPE_CAP_WIDTH < -4) {
      this.pipes.shift();
    }

    // Collision check
    if (this.checkCollision()) {
      this.triggerDeath();
    }
  }

  _stepDying(dt) {
    if (this.freezeTimer > 0) {
      this.freezeTimer = Math.max(0, this.freezeTimer - dt);
      return;
    }

    const groundStopY = GROUND_Y - BIRD_HITBOX.offsetY - BIRD_HITBOX.height;
    if (this.bird.y < groundStopY) {
      this.bird.vy = Math.min(MAX_FALL_SPEED * 1.25, this.bird.vy + GRAVITY * 1.2 * dt);
      this.bird.y = Math.min(groundStopY, this.bird.y + this.bird.vy * dt);
    } else {
      this.bird.y = groundStopY;
      this.bird.vy = 0;
      this.dyingGroundTimer += dt;
      if (this.dyingGroundTimer >= 0.24) {
        this.state = STATES.GAMEOVER;
        this.gameOverTimer = 0;
        this.displayedScore = 0;
        if (!this.gameOverJinglePlayed) {
          this.gameOverJinglePlayed = true;
          if (this.isNewBest && this.score > 0) {
            this.audio.playNewBest();
          } else {
            this.audio.playGameOver();
          }
        }
      }
    }
  }

  _stepGameOver(dt) {
    this.gameOverTimer += dt;
    // Smooth count-up animation for final score
    if (this.displayedScore < this.score) {
      const rate = Math.max(18, this.score * 2.2);
      this.displayedScore = Math.min(this.score, this.displayedScore + rate * dt);
    }
  }

  _updateParticles(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 90 * dt;
    }
  }

  _updateFloatTexts(dt) {
    for (let i = this.floatTexts.length - 1; i >= 0; i--) {
      const ft = this.floatTexts[i];
      ft.life -= dt;
      if (ft.life <= 0) {
        this.floatTexts.splice(i, 1);
        continue;
      }
      ft.y += ft.vy * dt;
    }
  }

  // -------------------------------------------------------------------------
  // Input Handling (Game Boy Button Mapping)
  // -------------------------------------------------------------------------

  pressA() {
    this.audio.unlock();
    switch (this.state) {
      case STATES.BOOT:
        this.enterTitle();
        break;
      case STATES.TITLE:
        this.audio.playMenuSelect();
        if (this.titleCursor === 0) {
          this.startRun();
        } else if (this.titleCursor === 1) {
          this.charCursor = Math.max(0, CHARACTER_ORDER.indexOf(this.characterId));
          this.state = STATES.CHAR_SELECT;
        } else if (this.titleCursor === 2) {
          this.statsResetConfirm = false;
          this.state = STATES.STATS;
        } else if (this.titleCursor === 3) {
          this.optionsCursor = 0;
          this.state = STATES.OPTIONS;
        }
        break;
      case STATES.CHAR_SELECT:
        this._selectCharacterByIndex(this.charCursor);
        this.audio.playMenuSelect();
        this.startRun();
        break;
      case STATES.READY:
        this.state = STATES.PLAYING;
        this.performSlap();
        break;
      case STATES.PLAYING:
        this.performSlap();
        break;
      case STATES.PAUSED:
        this.audio.playMenuSelect();
        if (this.pauseCursor === 0) {
          this.state = STATES.PLAYING;
          this.audio.syncBgm(this.state, this.settings);
        } else if (this.pauseCursor === 1) {
          this.startRun();
        } else {
          this.enterTitle();
        }
        break;
      case STATES.GAMEOVER:
        if (this.gameOverTimer >= 0.42) {
          this.audio.playMenuSelect();
          this.startRun();
        }
        break;
      case STATES.STATS:
        if (this.statsResetConfirm) {
          this.storage.resetRecords();
          this.statsResetConfirm = false;
          this.audio.playMenuSelect();
        } else {
          this.audio.playMenuMove();
          this.enterTitle();
        }
        break;
      case STATES.OPTIONS:
        this._adjustCurrentOption(1);
        break;
      default:
        break;
    }
  }

  pressB() {
    this.audio.unlock();
    switch (this.state) {
      case STATES.BOOT:
        this.enterTitle();
        break;
      case STATES.READY:
        this.audio.playMenuMove();
        this.enterTitle();
        break;
      case STATES.PAUSED:
        this.audio.playMenuSelect();
        this.state = STATES.PLAYING;
        this.audio.syncBgm(this.state, this.settings);
        break;
      case STATES.GAMEOVER:
        if (this.gameOverTimer >= 0.35) {
          this.audio.playMenuMove();
          this.enterTitle();
        }
        break;
      case STATES.STATS:
        this.audio.playMenuMove();
        if (this.statsResetConfirm) {
          this.statsResetConfirm = false;
        } else {
          this.enterTitle();
        }
        break;
      case STATES.CHAR_SELECT:
      case STATES.OPTIONS:
        this.audio.playMenuMove();
        this.enterTitle();
        break;
      default:
        break;
    }
  }

  pressStart() {
    this.audio.unlock();
    switch (this.state) {
      case STATES.BOOT:
        this.enterTitle();
        break;
      case STATES.TITLE:
        this.audio.playMenuSelect();
        this.startRun();
        break;
      case STATES.READY:
        this.state = STATES.PLAYING;
        this.performSlap();
        break;
      case STATES.PLAYING:
        this.pauseCursor = 0;
        this.state = STATES.PAUSED;
        this.audio.playMenuSelect();
        this.audio.syncBgm(this.state, this.settings);
        break;
      case STATES.PAUSED:
        this.audio.playMenuSelect();
        this.state = STATES.PLAYING;
        this.audio.syncBgm(this.state, this.settings);
        break;
      case STATES.GAMEOVER:
        if (this.gameOverTimer >= 0.42) {
          this.audio.playMenuSelect();
          this.startRun();
        }
        break;
      case STATES.CHAR_SELECT:
        this._selectCharacterByIndex(this.charCursor);
        this.audio.playMenuSelect();
        this.startRun();
        break;
      case STATES.STATS:
      case STATES.OPTIONS:
        this.audio.playMenuMove();
        this.enterTitle();
        break;
      default:
        break;
    }
  }

  pressSelect() {
    this.audio.unlock();
    if (this.state === STATES.BOOT) {
      this.enterTitle();
      return;
    }
    if (this.state === STATES.STATS) {
      this.statsResetConfirm = !this.statsResetConfirm;
      this.audio.playMenuMove();
      return;
    }
    // Quick-cycle Game Boy palettes with SELECT anywhere else!
    this.cyclePalette(1);
    this.audio.playMenuMove();
  }

  pressUp() {
    this.audio.unlock();
    if (this.state === STATES.READY || this.state === STATES.PLAYING) {
      this.pressA();
      return;
    }
    if (this.state === STATES.TITLE) {
      this.titleCursor = (this.titleCursor + TITLE_MENU_ITEMS.length - 1) % TITLE_MENU_ITEMS.length;
      this.audio.playMenuMove();
    } else if (this.state === STATES.PAUSED) {
      this.pauseCursor = (this.pauseCursor + PAUSE_MENU_ITEMS.length - 1) % PAUSE_MENU_ITEMS.length;
      this.audio.playMenuMove();
    } else if (this.state === STATES.OPTIONS) {
      this.optionsCursor = (this.optionsCursor + OPTION_ITEMS.length - 1) % OPTION_ITEMS.length;
      this.audio.playMenuMove();
    }
  }

  pressDown() {
    this.audio.unlock();
    if (this.state === STATES.TITLE) {
      this.titleCursor = (this.titleCursor + 1) % TITLE_MENU_ITEMS.length;
      this.audio.playMenuMove();
    } else if (this.state === STATES.PAUSED) {
      this.pauseCursor = (this.pauseCursor + 1) % PAUSE_MENU_ITEMS.length;
      this.audio.playMenuMove();
    } else if (this.state === STATES.OPTIONS) {
      this.optionsCursor = (this.optionsCursor + 1) % OPTION_ITEMS.length;
      this.audio.playMenuMove();
    }
  }

  pressLeft() {
    this.audio.unlock();
    if (this.state === STATES.CHAR_SELECT) {
      this.cycleCharacter(-1);
      return;
    }
    if (this.state === STATES.OPTIONS) {
      this._adjustCurrentOption(-1);
    }
  }

  pressRight() {
    this.audio.unlock();
    if (this.state === STATES.CHAR_SELECT) {
      this.cycleCharacter(1);
      return;
    }
    if (this.state === STATES.OPTIONS) {
      this._adjustCurrentOption(1);
    }
  }

  cycleCharacter(dir = 1) {
    const next = (this.charCursor + dir + CHARACTER_ORDER.length) % CHARACTER_ORDER.length;
    this._selectCharacterByIndex(next);
    this.audio.playMenuMove();
  }

  _selectCharacterByIndex(idx) {
    const safeIdx = ((idx % CHARACTER_ORDER.length) + CHARACTER_ORDER.length) % CHARACTER_ORDER.length;
    this.charCursor = safeIdx;
    const charId = CHARACTER_ORDER[safeIdx];
    this.storage.updateSetting('character', charId);
    this._notifySettings();
  }

  /**
   * Direct tap/click on the 160x144 Game Boy LCD canvas.
   * Supports direct menu tapping on Title, Pause, Options, Stats, and instant
   * slapping during READY / PLAYING!
   */
  tapAt(x, y) {
    this.audio.unlock();
    if (this.state === STATES.READY || this.state === STATES.PLAYING) {
      this.pressA();
      return;
    }
    if (this.state === STATES.BOOT) {
      this.enterTitle();
      return;
    }
    if (this.state === STATES.TITLE) {
      // Menu items sit around y = 67, 79, 91, 103 inside x = 28..132
      if (x >= 26 && x <= 134 && y >= 64 && y <= 116) {
        const idx = Math.min(TITLE_MENU_ITEMS.length - 1, Math.max(0, Math.floor((y - 65) / 12)));
        this.titleCursor = idx;
        this.pressA();
      } else if (x >= 56 && x <= 104 && y >= 38 && y <= 62) {
        // Tapping the hovering character opens Character Select directly!
        this.titleCursor = 1;
        this.pressA();
      } else {
        this.titleCursor = 0;
        this.pressA();
      }
      return;
    }
    if (this.state === STATES.CHAR_SELECT) {
      // Bottom action bar: A:PLAY (left) vs B:BACK (right)
      if (y >= 112) {
        if (x < 80) {
          this.pressA();
        } else {
          this.pressB();
        }
        return;
      }
      // 5 character pip slots along y = 94..111
      if (y >= 94 && y < 112) {
        const slot = Math.min(
          CHARACTER_ORDER.length - 1,
          Math.max(0, Math.floor(((x - 15) / 130) * CHARACTER_ORDER.length)),
        );
        this._selectCharacterByIndex(slot);
        this.audio.playMenuMove();
        return;
      }
      // Left/Right arrows flanking the character spotlight
      if (x < 52) {
        this.cycleCharacter(-1);
      } else if (x > 108) {
        this.cycleCharacter(1);
      } else {
        // Tapping the character spotlight launches straight into READY!
        this.pressA();
      }
      return;
    }
    if (this.state === STATES.PAUSED) {
      if (y >= 54 && y <= 96) {
        const idx = Math.min(2, Math.max(0, Math.floor((y - 54) / 13)));
        this.pauseCursor = idx;
        this.pressA();
      } else {
        this.pressStart();
      }
      return;
    }
    if (this.state === STATES.OPTIONS) {
      if (y >= 26 && y <= 122) {
        const idx = Math.min(OPTION_ITEMS.length - 1, Math.max(0, Math.floor((y - 26) / 13)));
        this.optionsCursor = idx;
        this.pressA();
      } else {
        this.pressB();
      }
      return;
    }
    if (this.state === STATES.STATS) {
      // Bottom-left reset button area vs back
      if (y >= 116 && x >= 82) {
        if (this.statsResetConfirm) {
          this.pressA();
        } else {
          this.pressSelect();
        }
      } else {
        this.pressB();
      }
      return;
    }
    if (this.state === STATES.GAMEOVER) {
      if (this.gameOverTimer >= 0.42) {
        if (y >= 112 && x >= 82) {
          this.pressB();
        } else {
          this.pressA();
        }
      }
    }
  }

  cyclePalette(dir = 1) {
    const idx = PALETTE_ORDER.indexOf(this.settings.palette);
    const next = PALETTE_ORDER[(idx + dir + PALETTE_ORDER.length) % PALETTE_ORDER.length];
    this.storage.updateSetting('palette', next);
    this._notifySettings();
  }

  toggleMuteAll() {
    const anyOn = this.settings.sfx || this.settings.bgm;
    this.storage.updateSetting('sfx', !anyOn);
    this.storage.updateSetting('bgm', !anyOn);
    this._notifySettings();
  }

  toggleCompact() {
    this.storage.updateSetting('compact', !this.settings.compact);
    this._notifySettings();
  }

  _adjustCurrentOption(dir) {
    const item = OPTION_ITEMS[this.optionsCursor];
    switch (item) {
      case 'mode': {
        const next = this.settings.mode === MODES.CLASSIC ? MODES.SWAY : MODES.CLASSIC;
        this.storage.updateSetting('mode', next);
        this.audio.playMenuSelect();
        break;
      }
      case 'palette':
        this.cyclePalette(dir);
        this.audio.playMenuSelect();
        return; // cyclePalette already calls _notifySettings
      case 'sfx':
        this.storage.updateSetting('sfx', !this.settings.sfx);
        this.audio.playMenuSelect();
        break;
      case 'bgm':
        this.storage.updateSetting('bgm', !this.settings.bgm);
        this.audio.playMenuSelect();
        break;
      case 'lcdGrid':
        this.storage.updateSetting('lcdGrid', !this.settings.lcdGrid);
        this.audio.playMenuSelect();
        break;
      case 'bootIntro':
        this.storage.updateSetting('bootIntro', !this.settings.bootIntro);
        this.audio.playMenuSelect();
        break;
      case 'back':
        this.audio.playMenuMove();
        this.enterTitle();
        return;
      default:
        break;
    }
    this._notifySettings();
  }
}

export function rectsOverlap(ax, ay, aw, ah, bx, by, bw, bh) {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}
