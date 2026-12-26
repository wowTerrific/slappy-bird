import { PALETTES, SCREEN_HEIGHT, SCREEN_WIDTH, STATES } from './constants.js';
import { RetroAudio } from './audio.js';
import { Framebuffer } from './framebuffer.js';
import { SlappyBirdGame } from './game.js';
import { drawQRCodeToCanvas, generateQRCode } from './qrcode.js';
import { renderGame } from './renderer.js';
import { SaveStorage } from './storage.js';

const FALLBACK_SHARE_URL = 'https://wowterrific.github.io/slappy-bird/';

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d', { alpha: false });
ctx.imageSmoothingEnabled = false;

const lcdWell = document.getElementById('lcd-well');
const shellEl = document.getElementById('handheld-shell');
const btnPalette = document.getElementById('btn-palette');
const lblPalette = document.getElementById('lbl-palette');
const btnMute = document.getElementById('btn-mute');
const lblAudio = document.getElementById('lbl-audio');
const btnCompact = document.getElementById('btn-compact');
const lblView = document.getElementById('lbl-view');
const btnShare = document.getElementById('btn-share');
const btnFullscreen = document.getElementById('btn-fullscreen');
const lblFullscreen = document.getElementById('lbl-fullscreen');
const btnFsShare = document.getElementById('btn-fs-share');
const btnFsExit = document.getElementById('btn-fs-exit');
const btnFsPause = document.getElementById('btn-fs-pause');

// Share QR Modal elements
const qrModal = document.getElementById('qr-modal');
const qrCanvas = document.getElementById('qr-canvas');
const qrUrlEl = document.getElementById('qr-url');
const btnQrCopy = document.getElementById('btn-qr-copy');
const btnQrNative = document.getElementById('btn-qr-native');
const btnQrClose = document.getElementById('btn-qr-close');
const btnQrCloseX = document.getElementById('btn-qr-close-x');

const fb = new Framebuffer(SCREEN_WIDTH, SCREEN_HEIGHT);
const imageData = ctx.createImageData(SCREEN_WIDTH, SCREEN_HEIGHT);

const storage = new SaveStorage();
const audio = new RetroAudio();

function syncShellUI(settings) {
  const pal = PALETTES[settings.palette] || PALETTES.dmg;
  document.documentElement.style.setProperty('--lcd-bg', pal.css[0]);
  document.documentElement.style.setProperty('--lcd-ink', pal.css[3]);
  lcdWell.classList.toggle('lcd-grid-on', Boolean(settings.lcdGrid));
  shellEl.classList.toggle('is-compact', Boolean(settings.compact));
  lblPalette.textContent = pal.name;
  lblAudio.textContent = settings.sfx || settings.bgm ? 'ON' : 'OFF';
  lblView.textContent = settings.compact ? 'LCD' : 'PAD';
}

const game = new SlappyBirdGame({
  storage,
  audio,
  onSettingsChange: syncShellUI,
});

// ---------------------------------------------------------------------------
// Share Nearby QR Code Modal
// ---------------------------------------------------------------------------
let qrRenderedUrl = null;
let copyResetTimer = null;

function getShareUrl() {
  const { protocol, hostname, origin, pathname } = window.location;
  const isLocal =
    protocol === 'file:' ||
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '0.0.0.0';
  if (isLocal || !origin || origin === 'null') {
    return FALLBACK_SHARE_URL;
  }
  const cleanUrl = `${origin}${pathname}`;
  return cleanUrl.length <= 106 ? cleanUrl : FALLBACK_SHARE_URL;
}

function isQrModalOpen() {
  return qrModal && !qrModal.hidden;
}

function openQrModal() {
  if (!qrModal) return;
  // Auto-pause if mid-flight so the player doesn't crash while sharing
  if (game.state === STATES.PLAYING) {
    game.pressStart();
  }

  const url = getShareUrl();
  if (qrRenderedUrl !== url) {
    const qr = generateQRCode(url);
    drawQRCodeToCanvas(qrCanvas, qr, {
      moduleSize: 8,
      quietZone: 4,
      darkColor: '#0f380f',
      lightColor: '#f7fbe8',
    });
    qrUrlEl.textContent = url;
    qrRenderedUrl = url;
  }

  if (btnQrNative) {
    btnQrNative.hidden = typeof navigator.share !== 'function';
  }
  btnQrCopy.textContent = 'COPY LINK';
  qrModal.hidden = false;
  btnQrClose.focus();
}

function closeQrModal() {
  if (!qrModal) return;
  qrModal.hidden = true;
  canvas.focus({ preventScroll: true });
}

btnShare.addEventListener('click', () => {
  audio.unlock();
  audio.playMenuSelect();
  openQrModal();
});

btnFsShare.addEventListener('click', (e) => {
  e.stopPropagation();
  audio.unlock();
  audio.playMenuSelect();
  openQrModal();
});

btnQrClose.addEventListener('click', () => {
  audio.playMenuMove();
  closeQrModal();
});

btnQrCloseX.addEventListener('click', () => {
  audio.playMenuMove();
  closeQrModal();
});

qrModal.addEventListener('click', (e) => {
  if (e.target === qrModal) {
    audio.playMenuMove();
    closeQrModal();
  }
});

btnQrCopy.addEventListener('click', async () => {
  const url = getShareUrl();
  audio.playMenuSelect();
  try {
    await navigator.clipboard.writeText(url);
    btnQrCopy.textContent = 'COPIED!';
  } catch {
    // Fallback selection copy for older browsers
    const ta = document.createElement('textarea');
    ta.value = url;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      btnQrCopy.textContent = 'COPIED!';
    } catch {
      btnQrCopy.textContent = 'COPY FAILED';
    }
    document.body.removeChild(ta);
  }
  clearTimeout(copyResetTimer);
  copyResetTimer = setTimeout(() => {
    btnQrCopy.textContent = 'COPY LINK';
  }, 1800);
});

btnQrNative.addEventListener('click', async () => {
  if (typeof navigator.share !== 'function') return;
  audio.playMenuSelect();
  try {
    await navigator.share({
      title: 'Slappy Bird',
      text: 'Play Slappy Bird — retro pixel arcade flier!',
      url: getShareUrl(),
    });
  } catch {
    // User cancelled share sheet
  }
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
    if (isQrModalOpen()) return;
    setButtonVisual(name, true);
    triggerGameButton(name);
  });
  const release = () => setButtonVisual(name, false);
  el.addEventListener('pointerup', release);
  el.addEventListener('pointerleave', release);
  el.addEventListener('pointercancel', release);
});

// Direct tap/click on the 160x144 retro LCD screen
canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (isQrModalOpen()) return;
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
  // Handle QR Modal Escape / Q toggle cleanly before game keys
  if (isQrModalOpen()) {
    if ((e.code === 'Escape' || e.code === 'KeyQ') && !e.repeat) {
      e.preventDefault();
      audio.playMenuMove();
      closeQrModal();
    }
    return;
  }

  if (e.code === 'KeyQ' && !e.repeat) {
    e.preventDefault();
    audio.unlock();
    audio.playMenuSelect();
    openQrModal();
    return;
  }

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
  if (isQrModalOpen() || !navigator.getGamepads) return;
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
