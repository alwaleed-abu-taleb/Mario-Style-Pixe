"use strict";
// ------------------------------------------------------------------ scan bridge
// Title-screen vision link. Listens for the "templateCaptured" event webcam.js
// dispatches after a CAPTURE, posts the base64 PNG to scan_server.py
// (POST http://localhost:5000/scan) and applies the reported colors:
//   hero            -> applyCharacterData + SFX.power
//   goomba / koopa  -> applyMonsterData   + SFX.shieldUp
// A low-confidence report (or any network/HTTP/parse failure) shows
// "SCAN FAILED - TRY AGAIN" and never touches the palettes.
//
// State shared with the page (read-only here except where noted):
//   window.lastCapture   { imageData, timestamp } set by webcam.js
//   window.scanLoading   true while the request is in flight; webcam.js draws
//                        "SCANNING..." over the title scene while it is set
//   window.scanMessage   { text, life } popup; game.js draws it and ticks life
//                        down in drawHUD (3 seconds at 60fps)
//
// Loads after webcam.js (event source) and character-data.js (appliers); both
// are only touched at runtime, never at load time.

const SCAN_URL = "http://localhost:5000/scan";
const SCAN_CONFIDENCE = 0.6;        // below this the scan counts as a failure
const SCAN_MSG_LIFE = 180;          // frames -> 3 seconds once the HUD ticks it

function scanShow(text) {
  window.scanMessage = { text, life: SCAN_MSG_LIFE };
}

// Failure path: complain loudly, keep the colors exactly as they were.
function scanFail() {
  scanShow("SCAN FAILED - TRY AGAIN");
  SFX.bump();
}

function scanApply(result) {
  const kind = result.template_type;
  // Drop unpainted zones (vision_scanner reports them as null) so the existing
  // color is preserved instead of being overwritten with null.
  const colors = Object.fromEntries(
    Object.entries(result.colors || {}).filter(([, v]) => v !== null)
  );
  if (kind === "hero") {
    // Switch to the dedicated customizable Main Hero and merge the scanned
    // zones so any unpainted zone preserves its current color.
    CharacterData.hero = "hero";
    Object.assign(CharacterData.colors, colors);
    applyCharacterData(CharacterData);
    if (typeof saveColors === "function") saveColors();
    SFX.power();
  } else if (kind === "goomba" || kind === "koopa") {
    MonsterData.type = kind;                     // the last scanned kind stays active
    Object.assign(MonsterData.colors, colors);   // unpainted zones keep their color
    applyMonsterData(MonsterData);
    SFX.shieldUp();
  } else {
    scanFail();                     // recognized-but-unknown template
    return;
  }
  scanShow("TEMPLATE SCANNED!");
}

async function scanTemplate() {
  if (window.scanLoading) return;                     // a scan is already running
  const cap = window.lastCapture;
  if (!cap || !cap.imageData) { scanFail(); return; }
  window.scanLoading = true;
  try {
    const res = await fetch(SCAN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ image: cap.imageData }), // data-URI or bare base64
    });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const result = await res.json();                  // may throw on bad body
    if (!result || (result.confidence || 0) < SCAN_CONFIDENCE) { scanFail(); return; }
    scanApply(result);
  } catch (e) {
    scanFail();                       // server down, CORS, timeout, bad JSON...
  } finally {
    window.scanLoading = false;
  }
}

addEventListener("templateCaptured", scanTemplate);
