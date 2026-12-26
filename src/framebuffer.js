import { SCREEN_WIDTH, SCREEN_HEIGHT, SHADE_0, TRANSPARENT } from './constants.js';

/**
 * 160x144 2-bit indexed pixel framebuffer mimicking a classic 8-bit handheld PPU.
 * Every pixel stores a shade index 0..3, ensuring zero anti-aliasing blur,
 * instant palette swaps, and 100% deterministic rendering in browser or Node.
 */
export class Framebuffer {
  constructor(width = SCREEN_WIDTH, height = SCREEN_HEIGHT) {
    this.width = width;
    this.height = height;
    this.pixels = new Uint8Array(width * height);
  }

  clear(shade = SHADE_0) {
    this.pixels.fill(shade & 3);
  }

  setPixel(x, y, shade) {
    if (shade === TRANSPARENT) return;
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (ix < 0 || ix >= this.width || iy < 0 || iy >= this.height) return;
    this.pixels[iy * this.width + ix] = shade & 3;
  }

  getPixel(x, y) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (ix < 0 || ix >= this.width || iy < 0 || iy >= this.height) return 0;
    return this.pixels[iy * this.width + ix];
  }

  fillRect(x, y, w, h, shade) {
    if (shade === TRANSPARENT) return;
    const s = shade & 3;
    const x0 = Math.max(0, Math.floor(x));
    const y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(this.width, Math.floor(x + w));
    const y1 = Math.min(this.height, Math.floor(y + h));
    for (let py = y0; py < y1; py++) {
      const row = py * this.width;
      for (let px = x0; px < x1; px++) {
        this.pixels[row + px] = s;
      }
    }
  }

  /**
   * Draw a 2x2 Bayer checkerboard dithered rectangle using two shades.
   */
  fillDitherRect(x, y, w, h, shadeA, shadeB) {
    const x0 = Math.max(0, Math.floor(x));
    const y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(this.width, Math.floor(x + w));
    const y1 = Math.min(this.height, Math.floor(y + h));
    for (let py = y0; py < y1; py++) {
      const row = py * this.width;
      for (let px = x0; px < x1; px++) {
        const shade = ((px + py) & 1) === 0 ? shadeA : shadeB;
        if (shade !== TRANSPARENT) {
          this.pixels[row + px] = shade & 3;
        }
      }
    }
  }

  strokeRect(x, y, w, h, shade) {
    if (w <= 0 || h <= 0) return;
    this.fillRect(x, y, w, 1, shade);
    this.fillRect(x, y + h - 1, w, 1, shade);
    this.fillRect(x, y, 1, h, shade);
    this.fillRect(x + w - 1, y, 1, h, shade);
  }

  /**
   * Classic 8-bit RPG/UI double-lined window box with optional drop shadow.
   */
  drawWindow(x, y, w, h, { bg = 0, border = 3, inner = 1, shadow = true } = {}) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (shadow) {
      this.fillRect(ix + 2, iy + 2, w, h, 2);
    }
    this.fillRect(ix, iy, w, h, bg);
    // Outer dark border with 1px rounded corners
    this.fillRect(ix + 1, iy, w - 2, 1, border);
    this.fillRect(ix + 1, iy + h - 1, w - 2, 1, border);
    this.fillRect(ix, iy + 1, 1, h - 2, border);
    this.fillRect(ix + w - 1, iy + 1, 1, h - 2, border);
    // Subtle inner bevel line
    if (inner !== TRANSPARENT && w > 4 && h > 4) {
      this.strokeRect(ix + 2, iy + 2, w - 4, h - 4, inner);
    }
  }

  drawHLine(x, y, len, shade) {
    this.fillRect(x, y, len, 1, shade);
  }

  drawVLine(x, y, len, shade) {
    this.fillRect(x, y, 1, len, shade);
  }

  /**
   * Draw an ASCII-encoded sprite grid where:
   * '.' = transparent, '0'..'3' = shade 0..3.
   */
  drawSprite(sprite, x, y, { flipX = false, flipY = false, remap = null, scale = 1 } = {}) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const h = sprite.length;
    if (h === 0) return;
    const w = sprite[0].length;
    for (let row = 0; row < h; row++) {
      const srcRow = flipY ? h - 1 - row : row;
      const line = sprite[srcRow];
      for (let col = 0; col < w; col++) {
        const srcCol = flipX ? w - 1 - col : col;
        const ch = line[srcCol];
        if (ch === '.' || ch === ' ') continue;
        let shade = ch.charCodeAt(0) - 48; // '0' -> 0
        if (remap) {
          shade = remap[shade];
          if (shade === TRANSPARENT) continue;
        }
        if (scale === 1) {
          const py = iy + row;
          const px = ix + col;
          if (py >= 0 && py < this.height && px >= 0 && px < this.width) {
            this.pixels[py * this.width + px] = shade & 3;
          }
        } else {
          this.fillRect(ix + col * scale, iy + row * scale, scale, scale, shade & 3);
        }
      }
    }
  }

  /**
   * Invert all pixels briefly (classic retro LCD hit-flash effect).
   */
  invert() {
    for (let i = 0; i < this.pixels.length; i++) {
      this.pixels[i] = 3 - this.pixels[i];
    }
  }

  /**
   * Convert the 2-bit framebuffer to RGBA bytes using the given 4-shade palette.
   */
  toRGBA(palette, targetBuffer = null) {
    const out = targetBuffer || new Uint8ClampedArray(this.width * this.height * 4);
    const shades = palette.shades;
    const len = this.pixels.length;
    for (let i = 0; i < len; i++) {
      const rgb = shades[this.pixels[i]];
      const o = i * 4;
      out[o] = rgb[0];
      out[o + 1] = rgb[1];
      out[o + 2] = rgb[2];
      out[o + 3] = 255;
    }
    return out;
  }
}
