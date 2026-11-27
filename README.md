# PIXEL HERO — 16-Bit Platformer & Physical Template Arcade

> **"There is no Mario, You are Mario ❤️"**

A lightweight, zero-dependency 16-bit style browser platformer where **you** paint your own Hero and Monsters — either directly inside the title screen customizer, via webcam using a paper template and Computer Vision, or on physical **ESP32 Arcade Hardware**.

![PIXEL HERO Title Screen](title-fixed.png)

---

## ✨ Features

- **Real-Time Hero & Monster Customizer:** Paint your Hero (`HEAD`, `HAIR`, `BODY`, `LEGS`) and Monsters (`BODY`, `FACE`, `TRIM`, `EYES`) directly on the title screen with live preview (`Goomba` & `Koopa`) and automatic `localStorage` persistence.
- **4 Classic Themed Worlds (`1-1` to `1-4`):**
  - **World 1-1 — Overworld Grasslands:** Classic sunny sky, parallax hills, pipes, and coins.
  - **World 1-2 — Underground Cavern:** Dark subterranean cavern with glowing crystals and slate brick platforms.
  - **World 1-3 — Sunset Sky Bridges:** Warm sunset biome featuring moving platforms across wide sky gaps.
  - **World 1-4 — Bowser's Lava Castle:** Volcanic castle finale with bubbling lava pits, moving bridges, and leaping lava fireballs.
- **Responsive Desktop, Mobile & Fullscreen Support:** Crisp `480×272` pixel-art canvas that scales cleanly to any phone, tablet, laptop, or fullscreen window (`F` key on desktop or `FULL` touch button on mobile) while preserving all title screen controls and name input.
- **Procedural 16-Bit Art & Chiptune Audio:** Every sprite, tile, sound effect, and 2-voice chiptune soundtrack is generated in pure JavaScript (`Canvas 2D` + `Web Audio API`) with zero external asset downloads.
- **Computer Vision Template Scanner (`vision_scanner.py` + `scan_server.py`):** Point a webcam at a hand-colored paper template to extract your custom Hero/Goomba/Koopa palette and inject it straight into the game.
- **ESP32 Arcade Hardware (`firmware/`):** Optional hardware bridge supporting an **ESP32-CAM** snapshot scanner and a 3-button **ESP32 WebSocket Gamepad** (`~60Hz` low-latency relay).

---

## 🎮 Controls

| Action | Keyboard | Mobile / Tablet | Arcade ESP32 |
| :--- | :--- | :--- | :--- |
| **Move Left / Right** | `Arrow Keys` or `A` / `D` | On-screen `◀` / `▶` | Left / Right Buttons (`GPIO 32/33`) |
| **Jump** | `Space`, `W`, or `Arrow Up` | `JUMP` Button | Jump Button (`GPIO 25`) |
| **Pause / Resume** | `P` or `Esc` | `PAUSE` Button | — |
| **Mute Music & SFX** | `M` | — | — |
| **Fullscreen** | `F` | `FULL` Button | — |

---

## 🚀 Quick Start

### Play in Browser (Static / GitHub Pages)
Just open `index.html` via any local static server (or deploy directly to **GitHub Pages**):

```bash
python -m http.server 8080
```
Then open `http://localhost:8080` in Chrome, Safari, or mobile browser.

### Optional: Vision Scanner & ESP32 Arcade Server
To enable camera template scanning (`MODE: CAMERA`) and ESP32 controller WebSockets:

```bash
pip install -r requirements.txt
python scan_server.py
```

---

## 🗂️ Project Structure

```text
├── index.html                  # Entry point & script loader
├── style.css                   # Responsive canvas scaling, title overlay & touch UI
├── src/
│   ├── assets.js               # Procedural 16-bit sprites, fonts, biome tiles & backgrounds
│   ├── audio.js                # Web Audio chiptune synthesizer & music loop
│   ├── levels.js               # 4 themed worlds (1-1 Day, 1-2 Cave, 1-3 Sunset, 1-4 Castle)
│   ├── character-data.js       # Bridge between custom palettes/Vision and game sprites
│   ├── color-picker.js         # Hero & Monster title-screen color customizers
│   ├── preview-panel.js        # Live animated Hero + Monster preview panel
│   ├── mode-switch.js          # MANUAL <-> CAMERA mode toggle
│   ├── webcam.js               # Browser camera capture modal
│   ├── scan-bridge.js          # POST /scan bridge applying scanned palettes
│   ├── ws-controller.js        # WebSocket gamepad client (ws://localhost:5000/ws)
│   └── game.js                 # Core 60fps platformer physics, enemies & renderer
├── scan_server.py              # Flask + flask-sock server (/scan, /ws, /health)
├── vision_scanner.py           # OpenCV paper template color extractor
└── firmware/
    ├── esp32_cam/              # ESP32-CAM snapshot capture firmware
    └── esp32_ctrl/             # ESP32 3-button WebSocket arcade controller firmware
```

---

## 🌐 Deploying to GitHub Pages

1. Push this repository to GitHub (`main` branch).
2. Go to **Repository Settings → Pages → Build and deployment**.
3. Set **Source** to `Deploy from a branch`, select `main` and `/ (root)`, then click **Save**.
4. Your portfolio live playable link will be ready at `https://<username>.github.io/<repo-name>/`!
