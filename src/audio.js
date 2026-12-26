import { STATES } from './constants.js';

// Note frequencies in Hz (equal temperament)
const NOTE = {
  R: 0,
  C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, G3: 196.00, A3: 220.00, B3: 246.94,
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.00, A4: 440.00, B4: 493.88,
  C5: 523.25, D5: 587.33, DS5: 622.25, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.00, B5: 987.77,
  C6: 1046.50, D6: 1174.66, E6: 1318.51,
};

// Cheerful 32-step (2-bar x 2) original Game Boy chiptune loop
const BGM_MELODY = [
  NOTE.E5, NOTE.R, NOTE.G5, NOTE.A5, NOTE.G5, NOTE.R, NOTE.E5, NOTE.C5,
  NOTE.D5, NOTE.R, NOTE.F5, NOTE.E5, NOTE.D5, NOTE.R, NOTE.R,  NOTE.R,
  NOTE.E5, NOTE.R, NOTE.G5, NOTE.C6, NOTE.B5, NOTE.R, NOTE.A5, NOTE.G5,
  NOTE.A5, NOTE.G5, NOTE.E5, NOTE.D5, NOTE.C5, NOTE.R, NOTE.R, NOTE.R,
];

const BGM_BASS = [
  NOTE.C3, NOTE.R, NOTE.G3, NOTE.R, NOTE.C3, NOTE.R, NOTE.G3, NOTE.R,
  NOTE.G3, NOTE.R, NOTE.D3, NOTE.R, NOTE.G3, NOTE.R, NOTE.D3, NOTE.R,
  NOTE.C3, NOTE.R, NOTE.G3, NOTE.R, NOTE.E3, NOTE.R, NOTE.C3, NOTE.R,
  NOTE.F3, NOTE.R, NOTE.G3, NOTE.R, NOTE.C3, NOTE.R, NOTE.G3, NOTE.R,
];

/**
 * Authentic Game Boy DMG-01 style Web Audio synthesizer.
 * Uses pure square waves + LFSR-inspired white noise buffers (zero external assets).
 */
export class GameBoyAudio {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.noiseBuffer = null;
    this.sfxEnabled = true;
    this.bgmEnabled = true;
    this.bgmInterval = null;
    this.bgmStep = 0;
    this.bgmActive = false;
  }

  _ensureContext() {
    if (this.ctx) return this.ctx;
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.24;
    this.masterGain.connect(this.ctx.destination);
    this.noiseBuffer = this._createNoiseBuffer(this.ctx);
    return this.ctx;
  }

  _createNoiseBuffer(ctx) {
    // Stepped 8-bit crunchy LFSR-like noise buffer
    const length = Math.floor(ctx.sampleRate * 0.4);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lfsr = 0x7fff;
    const holdSamples = Math.max(1, Math.floor(ctx.sampleRate / 11000));
    let val = 0;
    for (let i = 0; i < length; i++) {
      if (i % holdSamples === 0) {
        const bit = ((lfsr >> 0) ^ (lfsr >> 1)) & 1;
        lfsr = (lfsr >> 1) | (bit << 14);
        val = (lfsr & 1) ? 0.8 : -0.8;
      }
      data[i] = val;
    }
    return buffer;
  }

  unlock() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  }

  _playTone({
    freq,
    endFreq = null,
    duration = 0.08,
    delay = 0,
    type = 'square',
    volume = 0.35,
  }) {
    const ctx = this._ensureContext();
    if (!ctx || ctx.state !== 'running') return;

    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), start + duration);
    }

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(start);
    osc.stop(start + duration + 0.01);
  }

  _playNoise({ duration = 0.05, delay = 0, volume = 0.25, filterFreq = 2600 }) {
    const ctx = this._ensureContext();
    if (!ctx || ctx.state !== 'running' || !this.noiseBuffer) return;

    const start = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, start);
    filter.Q.value = 0.9;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(start);
    src.stop(start + duration + 0.01);
  }

  // -------------------------------------------------------------------------
  // Game Boy Sound Effects
  // -------------------------------------------------------------------------

  playBootDing() {
    if (!this.sfxEnabled) return;
    this._playTone({ freq: NOTE.B5, duration: 0.09, delay: 0, volume: 0.32 });
    this._playTone({ freq: NOTE.E6, duration: 0.36, delay: 0.085, volume: 0.32 });
  }

  playSlap(characterId = 'slappy') {
    if (!this.sfxEnabled) return;
    if (characterId === 'flushy') {
      // Bubbly toilet lid clack + water splash swoosh!
      this._playNoise({ duration: 0.055, volume: 0.34, filterFreq: 1900 });
      this._playTone({ freq: 180, endFreq: 460, duration: 0.075, volume: 0.25 });
      this._playTone({ freq: 340, endFreq: 680, duration: 0.06, delay: 0.035, volume: 0.18 });
      return;
    }
    if (characterId === 'toasty') {
      // Crispy pop-up toaster spring ping!
      this._playNoise({ duration: 0.024, volume: 0.22, filterFreq: 4200 });
      this._playTone({ freq: 360, endFreq: 760, duration: 0.08, volume: 0.26 });
      return;
    }
    if (characterId === 'chonk') {
      // Cute bouncy high chonk meow-chirp!
      this._playTone({ freq: 440, endFreq: 690, duration: 0.07, volume: 0.24 });
      this._playTone({ freq: 690, endFreq: 560, duration: 0.045, delay: 0.06, volume: 0.16 });
      return;
    }
    if (characterId === 'dmg') {
      // Pure crisp 8-bit Game Boy jump bleep!
      this._playTone({ freq: 294, endFreq: 660, duration: 0.09, volume: 0.26 });
      return;
    }
    // Default SLAPPY: crisp percussive air-slap noise snap + upward square chirp
    this._playNoise({ duration: 0.032, volume: 0.34, filterFreq: 3200 });
    this._playTone({
      freq: 230,
      endFreq: 540,
      duration: 0.085,
      volume: 0.28,
    });
  }

  playScore() {
    if (!this.sfxEnabled) return;
    this._playTone({ freq: NOTE.B5, duration: 0.065, delay: 0, volume: 0.3 });
    this._playTone({ freq: NOTE.E6, duration: 0.14, delay: 0.06, volume: 0.3 });
  }

  playHit() {
    if (!this.sfxEnabled) return;
    this._playNoise({ duration: 0.16, volume: 0.45, filterFreq: 900 });
    this._playTone({ freq: 300, endFreq: 68, duration: 0.18, volume: 0.38 });
  }

  playGameOver() {
    if (!this.sfxEnabled) return;
    this._playTone({ freq: NOTE.E5, duration: 0.14, delay: 0.0, volume: 0.28 });
    this._playTone({ freq: NOTE.DS5, duration: 0.14, delay: 0.14, volume: 0.28 });
    this._playTone({ freq: NOTE.D5, duration: 0.14, delay: 0.28, volume: 0.28 });
    this._playTone({ freq: NOTE.C5, duration: 0.36, delay: 0.42, volume: 0.28 });
  }

  playNewBest() {
    if (!this.sfxEnabled) return;
    const notes = [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6, NOTE.E6];
    notes.forEach((freq, idx) => {
      this._playTone({
        freq,
        duration: idx === notes.length - 1 ? 0.32 : 0.09,
        delay: idx * 0.085,
        volume: 0.3,
      });
    });
  }

  playMenuMove() {
    if (!this.sfxEnabled) return;
    this._playTone({ freq: 660, duration: 0.035, volume: 0.22 });
  }

  playMenuSelect() {
    if (!this.sfxEnabled) return;
    this._playTone({ freq: NOTE.C5, duration: 0.05, delay: 0, volume: 0.24 });
    this._playTone({ freq: NOTE.G5, duration: 0.085, delay: 0.045, volume: 0.24 });
  }

  // -------------------------------------------------------------------------
  // Light Chiptune BGM Sequencer
  // -------------------------------------------------------------------------

  syncBgm(state, settings) {
    this.sfxEnabled = Boolean(settings.sfx);
    this.bgmEnabled = Boolean(settings.bgm);

    const shouldPlay =
      this.bgmEnabled &&
      (state === STATES.TITLE ||
        state === STATES.CHAR_SELECT ||
        state === STATES.READY ||
        state === STATES.PLAYING);

    if (shouldPlay && !this.bgmActive) {
      this._startBgm();
    } else if (!shouldPlay && this.bgmActive) {
      this._stopBgm();
    }
  }

  _startBgm() {
    if (this.bgmActive) return;
    this.bgmActive = true;
    // 16th-note step at ~130 BPM (~155ms per eighth-ish groove step)
    this.bgmInterval = setInterval(() => {
      if (!this.bgmActive || !this.bgmEnabled) return;
      if (!this.ctx || this.ctx.state !== 'running') return;

      const mel = BGM_MELODY[this.bgmStep % BGM_MELODY.length];
      const bass = BGM_BASS[this.bgmStep % BGM_BASS.length];

      if (mel > 0) {
        this._playTone({ freq: mel, duration: 0.12, type: 'square', volume: 0.085 });
      }
      if (bass > 0) {
        this._playTone({ freq: bass, duration: 0.14, type: 'triangle', volume: 0.13 });
      }
      this.bgmStep = (this.bgmStep + 1) % BGM_MELODY.length;
    }, 165);
  }

  _stopBgm() {
    this.bgmActive = false;
    if (this.bgmInterval !== null) {
      clearInterval(this.bgmInterval);
      this.bgmInterval = null;
    }
  }

  destroy() {
    this._stopBgm();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
