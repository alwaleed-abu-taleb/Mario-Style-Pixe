# PIXEL HERO — 16-Bit Platformer & Physical Template Arcade

[![Play Live Demo](https://img.shields.io/badge/Play_Live-GitHub_Pages-f59e0b?style=for-the-badge&logo=gamepad&logoColor=white)](https://alwaleed-abu-taleb.github.io/Mario-Style-Pixe/)
![JavaScript](https://img.shields.io/badge/JavaScript-Canvas_2D_%26_WebAudio-f7df1e?style=for-the-badge&logo=javascript&logoColor=black)
![Python OpenCV](https://img.shields.io/badge/Python-OpenCV_Vision-3776ab?style=for-the-badge&logo=python&logoColor=white)
![ESP32](https://img.shields.io/badge/ESP32-Arcade_Hardware-e7352c?style=for-the-badge&logo=espressif&logoColor=white)
[![License: MIT](https://img.shields.io/badge/License-MIT-22c55e?style=for-the-badge)](LICENSE)

> **"There is no Mario, You are Mario ❤️"**

A lightweight, zero-dependency 16-bit style browser platformer where **you** paint and bring your own Hero and Monsters to life — directly inside the title screen customizer, on any iPhone or Android phone via a dedicated Pocket Arcade interface, via webcam using a printable paper template and Python OpenCV vision, or on physical **ESP32 Arcade Hardware**.

![PIXEL HERO Title Screen](docs/images/title-screen.png)

---

## Key Features

- **4 Playable 16-Bit Heroes (`HERO`, `LUMA`, `ZEPHYR`, `SAGE`):** Play as your customizable **Main Hero** (`HERO`) or switch between 3 distinct preset adventurers (`LUMA`, `ZEPHYR`, `SAGE`) — each with full 6-frame animations (`idle`, `run1..3`, `jump`, `fall`) and real-time 5-part palette customization (`HEAD`, `HAIR`, `BODY`, `LEGS`, `SHOES`).
- **Real-Time Hero & Monster Customizer:** Recolor every hero part and monster palette (`BODY`, `FACE`, `TRIM`, `EYES`) directly on the title screen with live dual preview (`Hero` + `Goomba` / `Koopa`) and per-hero `localStorage` persistence.
- **Dedicated Mobile Pocket Arcade UI (`iPhone` & `Android`):** Purpose-built mobile layout (`src/mobile-ui.js`) that adapts cleanly to portrait and landscape across phone sizes (`320px` SE up to Pro Max) while leaving the desktop experience 100% unchanged — featuring tabbed `HERO` / `MONSTER` / `CAMERA` customization, slide-capable multi-touch controls, zoom prevention, safe-area support, and custom **8-bit SVG pixel-art icons**.
- **Physical Paper Template & OpenCV Scanner:** Print [`templates/hero_template_printable.png`](templates/hero_template_printable.png), color it with markers or pencils, and hold it up to your webcam (`MODE: CAMERA`) so Python OpenCV extracts all 5 zones onto your Main Hero automatically.
- **4 Classic Themed Worlds (`1-1` to `1-4`):** Hand-crafted progression from Overworld Grasslands to Underground Caverns, Sunset Sky Bridges, and Bowser's Lava Castle.
- **Pac-Man-Inspired Enemy AI:** Ground monsters switch dynamically between `PATROL`, `CHASE` (Goomba direct pursuit + Koopa ambush prediction), and `FRIGHTENED` flee mode when you collect a Star — with ledge guards so monsters never wander into pits.
- **Dynamic Hero-Colored Goal Flag:** Every level ends with a waving 16-bit golden star banner whose colors automatically adapt to your active hero's custom palette.
- **100% Procedural Graphics & Chiptune Audio:** Every sprite, tile, sound effect, and 2-voice chiptune soundtrack is generated in pure JavaScript (`Canvas 2D` + `Web Audio API`) with zero external asset downloads.
- **ESP32 Arcade Hardware (`firmware/`):** Optional hardware bridge for **ESP32-CAM** snapshot scanning and a 3-button **ESP32 WebSocket Gamepad** — see the [Arcade Hardware Guide](docs/arcade-hardware.md).

---

## Mobile Pocket Arcade UI

![Mobile Pocket Arcade UI](docs/images/mobile-showcase.png)

When opened on iPhone or Android (portrait or landscape), the game switches to a scoped mobile shell (`html.phone-mode`) without changing desktop rendering:

- **Portrait Handheld Mode:** Slim top utility bar (`TITLE`, `NAME`, `SOUND`, `FULLSCREEN`, `PAUSE`), unobstructed full-width `480×272` pixel canvas, and a lower handheld controller deck with a unified **slide-capable Left/Right D-pad** and circular multi-touch **`JUMP`** button.
- **Landscape Widescreen Mode:** Full-height gameplay with translucent corner touch controls and HUD-clear top bar or side rails (adapting automatically between 16:9 and 19.5:9+ screens, including notch/Dynamic Island safe areas).
- **Touch Title Studio:** Uncluttered animated Hero vs. Monster showcase stage paired with a `16px` no-zoom player name input and tabbed **HERO / MONSTER / CAMERA** color swatch pickers.
- **Mobile Polish & 8-Bit Icons:** Blocks accidental double-tap and two-finger pinch zoom during gameplay (`touch-action: none` + touch/gesture guards), keeps portrait layout stable when the soft keyboard opens, auto-hides unsupported fullscreen controls on iOS Safari, and renders crisp **8-bit SVG pixel-art icons** across all mobile UI elements instead of system chat emojis.

---

## Playable Heroes & Animations

Click `< HERO >` (or click the hero cameo / preview card on the title screen) to cycle through all 4 characters, or customize any of their 5 palette zones:

![Playable Heroes & 16-Bit Animation Sheet](docs/images/heroes-roster.png)

| Character | Role | Default Focus | Customization |
| :--- | :--- | :--- | :--- |
| **HERO** | Main Hero (Default) | Classic Adventurer (`Blue` tunic, `Brown` cap) | Full manual customizer + **Camera Paper Template** target |
| **LUMA** | Explorer | Agile Nomad (`Teal` explorer hat, `Gold` tunic) | Per-hero 5-part color customizer |
| **ZEPHYR** | Striker | Swift Runner (`Crimson` spiky hair, flowing cyan scarf) | Per-hero 5-part color customizer |
| **SAGE** | Mage | Arcane Traveler (`Violet` pointed wizard hat, `Red` cloak) | Per-hero 5-part color customizer |

---

## Camera Template Scanner (Paper-to-Game Pipeline)

![Paper Template to Live Gameplay Pipeline](docs/images/camera-template-flow.png)

1. **Print the Template:** Open and print [`templates/hero_template_printable.png`](templates/hero_template_printable.png) (includes 4 black corner fiducial markers and 5 non-overlapping zones: `HAIR`, `HEAD`, `BODY`, `LEGS`, `SHOES`). You can also regenerate it via `python generate_templates.py`.
2. **Color & Capture:** Color the 5 zones with solid markers/crayons, switch the title button to `MODE: CAMERA` (or open the `CAMERA` tab on mobile), and snap a photo of the sheet.
3. **OpenCV Extraction:** `vision_scanner.py` detects the 4 corner markers, perspective-warps the sheet into canonical coordinates, extracts the 5 dominant zone colors (`96.7%` confidence in synthetic camera tests), and switches your in-game **Main Hero** to wear your palette immediately.

```bash
# Optional CLI checks / custom template training
python vision_scanner.py --selftest
python vision_scanner.py templates/hero_template_printable.png --learn hero
```

---

## 4 Classic Themed Worlds

![4 Classic Themed Worlds](docs/images/worlds-showcase.png)

- **World 1-1 — Overworld Grasslands:** Classic bright sky, parallax hills, warp pipes, and ?-blocks.
- **World 1-2 — Underground Cavern:** Dark cave biome with glowing wall crystals and slate brickwork.
- **World 1-3 — Sunset Sky Bridges:** Dusk skyline featuring moving horizontal platforms across wide sky gaps.
- **World 1-4 — Lava Castle:** Volcanic castle finale with bubbling lava pits, moving bridges, and leaping lava fireballs (`podoboos`).

---

## Controls

| Action | Keyboard | Mobile / Tablet | Arcade ESP32 |
| :--- | :--- | :--- | :--- |
| **Move Left / Right** | `Arrow Keys` or `A` / `D` | Slide-capable D-pad (`Left` / `Right`) | Left / Right Buttons (`GPIO 32/33`) |
| **Jump** | `Space`, `W`, or `Arrow Up` | Multi-touch `JUMP` button (hold for higher jump) | Jump Button (`GPIO 25`) |
| **Pause / Resume** | `P` or `Esc` | `PAUSE` button + contextual overlay bar | — |
| **Mute Music & SFX** | `M` | `SOUND` 8-bit icon button | — |
| **Change Name / Title** | `CHG` HUD button | `NAME` & `TITLE` top-bar buttons | — |
| **Fullscreen** | `F` | `FULLSCREEN` button (when supported by browser) | — |

---

## Quick Start

### Play in Browser (Static / GitHub Pages)
Serve the root folder with any static HTTP server:

```bash
python -m http.server 8080
```

Then open `http://localhost:8080` in Chrome, Safari, or a mobile browser.

### Optional: Vision Scanner & ESP32 Arcade Server
To enable camera template scanning (`MODE: CAMERA`) and ESP32 controller WebSockets:

```bash
pip install -r requirements.txt
python scan_server.py
```

---

## Project Structure

```text
├── index.html                  # Entry point, mobile Pocket Arcade markup & script loader
├── style.css                   # Desktop layout & scoped html.phone-mode Pocket Arcade styles
├── src/
│   ├── assets.js               # Procedural 16-bit sprites, fonts, biome tiles & backgrounds
│   ├── hero-sprites.js         # 4-hero roster frames (Hero, Luma, Zephyr, Sage)
│   ├── audio.js                # Web Audio chiptune synthesizer & music loop
│   ├── levels.js               # 4 themed worlds (1-1 Day, 1-2 Cave, 1-3 Sunset, 1-4 Castle)
│   ├── character-data.js       # Bridge between custom palettes/Vision and game sprites
│   ├── color-picker.js         # Hero & Monster title-screen customizers & switcher
│   ├── preview-panel.js        # Live animated Hero + Monster preview panel
│   ├── mode-switch.js          # MANUAL <-> CAMERA mode toggle
│   ├── webcam.js               # Browser camera capture modal
│   ├── scan-bridge.js          # POST /scan bridge applying scanned palettes to Main Hero
│   ├── ws-controller.js        # WebSocket gamepad client (ws://localhost:5000/ws)
│   ├── game.js                 # Core 60fps platformer physics, enemies & renderer
│   └── mobile-ui.js            # Phone detection, portrait/landscape shell, slide D-pad, customizer & 8-bit SVG icons
├── templates/
│   ├── hero_template_printable.png  # Printable paper coloring template with fiducials
│   └── hero.png                     # Pre-learned OpenCV silhouette reference
├── docs/
│   ├── arcade-hardware.md      # ESP32 wiring & hardware setup guide
│   └── images/                 # README showcase screenshots & mobile/sprite/world collages
├── generate_templates.py       # Printable template generator
├── scan_server.py              # Flask + flask-sock server (/scan, /ws, /health)
├── vision_scanner.py           # OpenCV 5-zone paper template color extractor
└── firmware/
    ├── esp32_cam/              # ESP32-CAM snapshot capture firmware
    └── esp32_ctrl/             # ESP32 3-button WebSocket arcade controller firmware
```

---

## Deployment

### Static Frontend (GitHub Pages — 100% Free)
The playable game (`index.html`, `style.css`, and `src/*.js`) requires zero build steps and runs statically on **GitHub Pages**:

1. Push this repository to GitHub (`main` branch).
2. Open **Settings → Pages → Build and deployment**.
3. Set **Source** to `Deploy from a branch`, select `main` and `/ (root)`, then click **Save**.
4. Play live at **[https://alwaleed-abu-taleb.github.io/Mario-Style-Pixe/](https://alwaleed-abu-taleb.github.io/Mario-Style-Pixe/)**.

### Optional Camera & Arcade Backend (`scan_server.py`)
- **Local:** Run `pip install -r requirements.txt && python scan_server.py` alongside `python -m http.server 8080` to enable `MODE: CAMERA` and ESP32 WebSocket input on `localhost:5000`.
- **Cloud (Optional):** Deploy `scan_server.py` + `vision_scanner.py` to any free Python host (**Render** or **Hugging Face Spaces**) to serve OpenCV scanning over HTTPS/WSS.
