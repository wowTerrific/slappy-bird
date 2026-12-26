# SLAPPY BIRD (Retro Pocket Edition)

A mobile-first browser Flappy Bird clone built with authentic **1989 8-bit monochrome handheld** aesthetics, zero external dependencies, pure Web Audio chiptune sound effects & music, offline QR code sharing, and browser-local `localStorage` persistence — hosted on **GitHub Pages**.

**Play live:** https://wowterrific.github.io/slappy-bird/

## Features

- **Authentic 160×144 Retro Pixel Engine**: Custom 2-bit indexed framebuffer (`src/framebuffer.js`), custom 5×7 pixel bitmap font (`src/font.js`), hand-crafted 4-shade pixel art sprites (`src/sprites.js`), parallax clouds & city skyline, and crisp integer-pixel scaling.
- **Mobile-First Handheld & Full Screen Mode**: Fills the phone screen edge-to-edge in portrait (and automatically switches to a horizontal handheld layout in phone landscape!), includes a **VIEW: LCD** screen-focused mode, and a **FULL** screen button (using the native Fullscreen API with full-viewport fallback for iOS Safari).
- **Offline QR Code Sharing**: Tap **`QR`** (or press `Q`) to open a crisp, scannable QR code generated 100% locally in-browser (`src/qrcode.js`) so nearby players can scan and jump straight into the game, plus one-tap **Copy Link** and native mobile share sheet support.
- **Classic Monochrome Palettes**: Switch live between **CLASSIC** (olive green), **POCKET**, **TEAL LCD**, and **AMBER** via Options or the `SELECT` (`Shift`) button.
- **Pure Web Audio Chiptune APU**: Synthesized 8-bit square-wave melodies, percussive LFSR-style noise slaps, classic boot `ba-DING!`, score chimes, hit crunches, and victory fanfares — zero external audio files required.
- **Character Select (5 Playable Fliers)**: Pick from **SLAPPY** (goofy big-eye/small-eye bird with tongue sticking out), **FLUSHY** (a flying porcelain toilet with flapping lid and splash propulsion), **TOASTY** (flying buttered toast), **CHONK** (round loaf cat with tiny angel wings), and **POCKET** (a flying retro handheld with an animated face on its screen) — each with 5 custom animation frames, character-flavored particles, and unique slap SFX, saved automatically in `localStorage`.
- **Two Modes & Medals**: Play faithful **CLASSIC** mode or **SWAY** mode (gently bobbing pipes), earning **Bronze (10+)**, **Silver (20+)**, **Gold (30+)**, and **Platinum (40+)** pixel medals.
- **Browser Persistence (`localStorage`)**: Saves separate high scores and best medals per mode, total games played, total slaps, average score, last 5 runs, selected character, and all visual/audio preferences locally in the player's browser (with graceful fallback if storage is blocked).

## Controls

| Action | Keyboard | Mouse / Touch | Handheld Shell |
| --- | --- | --- | --- |
| **Slap / Confirm** | `Space`, `W`, `↑`, `Z`, `J` | Tap / Click LCD screen | **A** button |
| **Back / Cancel** | `Esc`, `Backspace`, `X`, `K` | Tap Back option | **B** button |
| **Start / Pause** | `Enter`, `P` | — | **START** button |
| **Menu Navigation** | `Arrow Keys`, `WASD` | Tap menu rows directly | **D-Pad** |
| **Cycle Palette** | `Shift` | Top `CLR` button | **SELECT** button |
| **Mute / Unmute** | `M` | Top `SFX` button | Options menu |
| **Share QR Code** | `Q` | Top `QR` button | Fullscreen `QR` pill |
| **Full Screen** | `F` | Top `FULL` button | Floating `EXIT` pill |

Standard HTML5 Gamepads are also supported automatically.

## Running Locally

Because the game uses standard ES Modules with no build step, serve the repository root over HTTP:

```bash
npm run serve
# Open http://localhost:8080
```

## Running Tests

Requires Node.js 20+:

```bash
npm test
```

## Deploying to GitHub Pages

1. Push this repository to GitHub.
2. Open **Settings → Pages**.
3. Under **Build and deployment**, set **Source** to **Deploy from a branch**, select your default branch (`main`), and set the folder to **`/ (root)`**.
4. Save — GitHub Pages serves `index.html` directly (`.nojekyll` is already included).
