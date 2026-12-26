import { PALETTES, SCREEN_HEIGHT, SCREEN_WIDTH, STATES } from './constants.js';
import { GameBoyAudio } from './audio.js';
import { Framebuffer } from './framebuffer.js';
import { SlappyBirdGame } from './game.js';
import { renderGame } from './renderer.js';
import { SaveStorage } from './storage.js';

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d', { alpha: false });
ctx.imageSmoothingEnabled = false;

const lcdWell = document.getElementById('lcd-well');
const shellEl = document.getElementById('gameboy-shell');
const btnPalette = document.getElementById('btn-palette');
const lblPalette = document.getElementById('lbl-palette');
const btnMute = document.getElementById('btn-mute');
const lblAudio = document.getElementById('lbl-audio');
const btnCompact = document.getElementById('btn-compact');
const lblView = document.getElementById('lbl-view');
const btnFullscreen = document.getElementById('btn-fullscreen');
const lblFullscreen = document.getElementById('lbl-fullscreen');
const btnFsExit = document.getElementById('btn-fs-exit');
const btnFsPause = document.getElementById('btn-fs-pause');

const fb = new Framebuffer(SCREEN_WIDTH, SCREEN_HEIGHT);
const imageData = ctx.createImageData(SCREEN_WIDTH, SCREEN_HEIGHT);

const storage = new SaveStorage();
const audio = new GameBoyAudio();

function syncShellUI(settings) {
  const pal = PALETTES[settings.palette] || PALETTES.dmg;
  document.documentElement.style.setProperty('--lcd-bg', pal.css[0]);
  document.documentElement.style.setProperty('--lcd-ink', pal.css[3]);
  lcdWell.classList.toggle('lcd-grid-on', Boolean(settings.lcdGrid));
  shellEl.classList.toggle('is-compact', Boolean(settings.compact));
  lblPalette.textContent = pal.name;
  lblAudio.textContent = settings.sfx || settings.bgm ? 'ON' : 'OFF';
  lblView.textContent = settings.compact ? 'LCD' : 'DMG';
}

const game = new SlappyBirdGame({
  storage,
  audio,
  onSettingsChange: syncShellUI,
});

// ---------------------------------------------------------------------------
// Full Screen Mode (Native Fullscreen API + iOS/Mobile Full-Viewport Fallback)
// ---------------------------------------------------------------------------
let isFullscreenMode = false;

function getNativeFullscreenEl() {
  return document.fullscreenElement || document.webkitFullscreenElement || null;
}

function setFullscreenUI(active) {
  isFullscreenMode = active;
  document.body.classList.toggle('is-fullscreen', active);
  if (lblFullscreen) {
    lblFullscreen.textContent = active ? 'EXIT' : 'FULL';
  }
}

async function enterFullscreen() {
  setFullscreenUI(true);
  const target = document.documentElement;
  const req = target.requestFullscreen || target.webkitRequestFullscreen;
  if (req && !getNativeFullscreenEl()) {
    try {
      await req.call(target);
    } catch {
      // Fall back gracefully to CSS full-viewport mode (e.g. iOS Safari)
    }
  }
}

async function exitFullscreen() {
  setFullscreenUI(false);
  const exit = document.exitFullscreen || document.webkitExitFullscreen;
  if (exit && getNativeFullscreenEl()) {
    try {
      await exit.call(document);
    } catch {
      // Ignore if already exited
    }
  }
}

function toggleFullscreen() {
  if (isFullscreenMode) {
    exitFullscreen();
  } else {
    enterFullscreen();
  }
}

const onNativeFullscreenChange = () => {
  if (!getNativeFullscreenEl() && isFullscreenMode) {
    setFullscreenUI(false);
  }
};
document.addEventListener('fullscreenchange', onNativeFullscreenChange);
document.addEventListener('webkitfullscreenchange', onNativeFullscreenChange);

// ---------------------------------------------------------------------------
// Visual Button Press Highlighting
// ---------------------------------------------------------------------------
const buttonEls = new Map();
document.querySelectorAll('[data-btn]').forEach((el) => {
  buttonEls.set(el.dataset.btn, el);
});

function setButtonVisual(name, pressed) {
  const el = buttonEls.get(name);
  if (el) {
    el.classList.toggle('is-pressed', pressed);
  }
}

function triggerGameButton(name) {
  switch (name) {
    case 'a': game.pressA(); break;
    case 'b': game.pressB(); break;
    case 'start': game.pressStart(); break;
    case 'select': game.pressSelect(); break;
    case 'up': game.pressUp(); break;
    case 'down': game.pressDown(); break;
    case 'left': game.pressLeft(); break;
    case 'right': game.pressRight(); break;
    default: break;
  }
}

// On-screen handheld button bindings
document.querySelectorAll('[data-btn]').forEach((el) => {
  const name = el.dataset.btn;
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    setButtonVisual(name, true);
    triggerGameButton(name);
  });
  const release = () => setButtonVisual(name, false);
  el.addEventListener('pointerup', release);
  el.addEventListener('pointerleave', release);
  el.addEventListener('pointercancel', release);
});

// Direct tap/click on the 160x144 Game Boy LCD screen
canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  canvas.focus({ preventScroll: true });
  const rect = canvas.getBoundingClientRect();
  const x = ((e.clientX - rect.left) / rect.width) * SCREEN_WIDTH;
  const y = ((e.clientY - rect.top) / rect.height) * SCREEN_HEIGHT;
  game.tapAt(x, y);
});

// Utility bar buttons
btnPalette.addEventListener('click', () => {
  audio.unlock();
  game.cyclePalette(1);
  audio.playMenuMove();
});

btnMute.addEventListener('click', () => {
  audio.unlock();
  game.toggleMuteAll();
  if (game.settings.sfx) audio.playMenuMove();
});

btnCompact.addEventListener('click', () => {
  audio.unlock();
  game.toggleCompact();
  audio.playMenuMove();
});

btnFullscreen.addEventListener('click', () => {
  audio.unlock();
  toggleFullscreen();
  audio.playMenuMove();
});

btnFsExit.addEventListener('click', (e) => {
  e.stopPropagation();
  audio.unlock();
  exitFullscreen();
  audio.playMenuMove();
});

btnFsPause.addEventListener('click', (e) => {
  e.stopPropagation();
  audio.unlock();
  game.pressStart();
});

// ---------------------------------------------------------------------------
// Keyboard Input (Instant & Non-Repeating)
// ---------------------------------------------------------------------------
const KEY_TO_BTN = {
  Space: 'a',
  KeyZ: 'a',
  KeyJ: 'a',
  KeyX: 'b',
  KeyK: 'b',
  Escape: 'b',
  Backspace: 'b',
  Enter: 'start',
  KeyP: 'start',
  ShiftLeft: 'select',
  ShiftRight: 'select',
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
};

window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyM' && !e.repeat) {
    e.preventDefault();
    audio.unlock();
    game.toggleMuteAll();
    if (game.settings.sfx) audio.playMenuMove();
    return;
  }

  if (e.code === 'KeyF' && !e.repeat) {
    e.preventDefault();
    audio.unlock();
    toggleFullscreen();
    audio.playMenuMove();
    return;
  }

  // Allow Escape to exit CSS fallback fullscreen cleanly
  if (e.code === 'Escape' && isFullscreenMode && !getNativeFullscreenEl()) {
    e.preventDefault();
    exitFullscreen();
    return;
  }

  const btn = KEY_TO_BTN[e.code];
  if (!btn) return;
  e.preventDefault();
  if (e.repeat) return;

  setButtonVisual(btn, true);
  triggerGameButton(btn);
});

window.addEventListener('keyup', (e) => {
  const btn = KEY_TO_BTN[e.code];
  if (!btn) return;
  setButtonVisual(btn, false);
});

// Auto-pause if player switches tabs mid-flight
document.addEventListener('visibilitychange', () => {
  if (document.hidden && game.state === STATES.PLAYING) {
    game.pressStart();
  }
});

// ---------------------------------------------------------------------------
// Optional Standard Gamepad Support
// ---------------------------------------------------------------------------
const prevGamepadBtns = new Map();

function pollGamepad() {
  if (!navigator.getGamepads) return;
  const pads = navigator.getGamepads();
  if (!pads) return;
  const pad = pads[0];
  if (!pad) return;

  const map = [
    [0, 'a'],      // Cross / A
    [1, 'b'],      // Circle / B
    [9, 'start'],  // Start
    [8, 'select'], // Select
    [12, 'up'],
    [13, 'down'],
    [14, 'left'],
    [15, 'right'],
  ];

  for (const [idx, btnName] of map) {
    const pressed = Boolean(pad.buttons[idx]?.pressed);
    const wasPressed = Boolean(prevGamepadBtns.get(idx));
    if (pressed && !wasPressed) {
      setButtonVisual(btnName, true);
      triggerGameButton(btnName);
    } else if (!pressed && wasPressed) {
      setButtonVisual(btnName, false);
    }
    prevGamepadBtns.set(idx, pressed);
  }
}

// ---------------------------------------------------------------------------
// Main Render & Fixed-Timestep Loop
// ---------------------------------------------------------------------------
let lastTime = performance.now();

function frame(now) {
  const dt = (now - lastTime) / 1000;
  lastTime = now;

  pollGamepad();
  game.update(dt);

  renderGame(fb, game);
  const pal = PALETTES[game.settings.palette] || PALETTES.dmg;
  fb.toRGBA(pal, imageData.data);
  ctx.putImageData(imageData, 0, 0);

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
