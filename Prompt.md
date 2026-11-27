Prompt 1 — ربط scan-bridge بـ applyCharacterData
You are working on the pixel-hero project.
The file src/scan-bridge.js already exists and listens for the
"templateCaptured" event dispatched by webcam.js after a camera capture.
It POSTs the base64 image to http://localhost:5000/scan and receives:
{
  "template_type": "hero" | "goomba" | "koopa",
  "colors": { "head": "#f8c090", "hair": "#1c1a20", "body": "#f0f0f0", "legs": "#d03028" },
  "confidence": 0.92,
  "status": "success"
}

The functions applyCharacterData(data) and applyMonsterData(data) already
exist in src/character-data.js and re-bake the sprites live.

Task: verify scan-bridge.js correctly:
1. calls applyCharacterData({ type:"hero", colors }) when template_type === "hero"
2. calls applyMonsterData({ type:"goomba"|"koopa", colors }) for monsters
3. rejects confidence < 0.6 and shows window.scanMessage = { text:"SCAN FAILED - TRY AGAIN", life:180 }
4. shows window.scanMessage = { text:"TEMPLATE SCANNED!", life:180 } on success
5. sets window.scanLoading = true during the fetch and false in finally

Show me the current src/scan-bridge.js content, confirm all 5 points pass,
and fix anything that doesn't. No other files should be touched.
-------------
Prompt 2 — color mapping في vision_scanner
You are working on the pixel-hero project.
vision_scanner.py extracts zone colors for "hero" template using ZONES dict:
  "hero": { "hair", "head", "body", "legs" }

The game's applyCharacterData() expects colors with exactly these keys:
  { head, hair, body, legs }

Task:
1. Confirm the ZONES["hero"] keys in vision_scanner.py match exactly what
   scan-bridge.js forwards to applyCharacterData.
2. If a zone returns None (unpainted area), scan-bridge.js must skip that
   key so the existing color is preserved. Add this null-filtering to
   scan-bridge.js:
     const colors = Object.fromEntries(
       Object.entries(result.colors || {}).filter(([,v]) => v !== null)
     );
3. Do the same null-filter before calling applyMonsterData for goomba/koopa.
   Monster zones are: { body, face, dark } for goomba, { body, face, dark } for koopa.
4. Add ZONES["goomba"] and ZONES["koopa"] to vision_scanner.py:
   goomba: body=(0.0,0.55,0.2,0.8), face=(0.55,0.85,0.25,0.75), dark=(0.85,1.0,0.2,0.8)
   koopa:  body=(0.0,0.6,0.15,0.85), face=(0.0,0.3,0.55,0.95), dark=(0.6,1.0,0.1,0.9)

Only touch src/scan-bridge.js and vision_scanner.py.
----------
Prompt 3 — startGame يطبّق الألوان المحفوظة
You are working on the pixel-hero project.
When the user clicks START GAME, the function startGame() in src/game.js runs.
Currently it calls applyCharacterData(CharacterData) and applyMonsterData(MonsterData).

CharacterData.colors is already updated live on the title screen by either:
  a) the color picker (src/color-picker.js)
  b) scan-bridge.js after a successful scan

Task: confirm that startGame() in src/game.js calls both appliers BEFORE
loadLevel(0), so the custom sprites are baked before the first frame renders.
The current code should already do this — verify and show me lines 1-15 of
startGame(). If the order is wrong, fix it. No new logic needed.
---------------
Prompt 4 — smoke test بدون كاميرا
You are working on the pixel-hero project.
Write a self-contained browser test (a single <script> block) that:

1. Waits for DOMContentLoaded
2. Sets CharacterData.colors = {
     head: "#ff0000", hair: "#00ff00", body: "#0000ff", legs: "#ffff00"
   }
3. Calls applyCharacterData(CharacterData)
4. Waits 200ms
5. Dispatches window.dispatchEvent(new Event("templateCaptured")) with
   window.lastCapture = { imageData: null, timestamp: Date.now() }
   (this simulates a capture but scan-bridge will get a null imageData
    and should show "SCAN FAILED - TRY AGAIN" without crashing)
6. Checks that HERO_SET is not null and logs PASS/FAIL

Paste this as a <script> block at the end of index.html ONLY during testing,
then remove it. Show me the exact script block to add temporarily.