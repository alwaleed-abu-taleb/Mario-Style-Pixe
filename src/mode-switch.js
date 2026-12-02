"use strict";
// ------------------------------------------------------------------ mode switch
// Title-screen MANUAL <-> CAMERA toggle (state === TITLE / window.gameState === 0).
//   MANUAL (default): the color picker is shown, the SCAN button is hidden.
//   CAMERA          : the SCAN button is shown, the color picker is hidden.
// A canvas-drawn "MODE: MANUAL" / "MODE: CAMERA" button sits at x=8, y=220,
// in the same gold HUD style as the CHG / SCAN buttons. The choice is stored
// under localStorage key "pixelhero_mode" and published as window.gameMode,
// which color-picker.js and webcam.js read at runtime.
//
// Loads after webcam.js and before scan-bridge.js. Everything it needs from
// game.js (ctx, canvasPoint, PAL, text, SFX, frame, window.gameState) is only
// touched at runtime, after game.js has run -- never at load time.

const MS_KEY = "pixelhero_mode";
const MS_BTN = { x: 4, y: 152, w: 86, h: 14 };    // left column, directly under the color picker
const MS_HIT_PAD = 2;                            // grow the button into a tappable area

let msMode = "manual";
try { const s = localStorage.getItem(MS_KEY); if (s === "camera") msMode = "camera"; } catch (e) {}
window.gameMode = msMode;

let msHover = false;
let msCursorSet = false;                          // only reset the cursor when we changed it
let msLoopOn = false;

const msCanvas = document.getElementById("game");

// ---- hit testing -------------------------------------------------------
function msRectHit(p) {
  return p.x >= MS_BTN.x - MS_HIT_PAD && p.x <= MS_BTN.x + MS_BTN.w + MS_HIT_PAD &&
         p.y >= MS_BTN.y - MS_HIT_PAD && p.y <= MS_BTN.y + MS_BTN.h + MS_HIT_PAD;
}

// ---- toggle -------------------------------------------------------------
function msToggle() {
  msMode = msMode === "camera" ? "manual" : "camera";
  window.gameMode = msMode;
  try { localStorage.setItem(MS_KEY, msMode); } catch (e) {}
  SFX.pause();                                    // ui blip (as on the pause button)
}

// ---- input (canvas-only, like the color picker) ------------------------
msCanvas.addEventListener("click", e => {
  if (window.gameState !== 0 || window.isPhoneUI) return;             // title screen only
  if (msRectHit(canvasPoint(e))) { initAudio(); msToggle(); }
});

msCanvas.addEventListener("mousemove", e => {
  if (window.gameState !== 0 || window.isPhoneUI) {
    msHover = false;
    if (msCursorSet) { msCanvas.style.cursor = "default"; msCursorSet = false; }
    return;
  }
  msHover = msRectHit(canvasPoint(e));
  if (msHover) { msCanvas.style.cursor = "pointer"; msCursorSet = true; }
  else if (msCursorSet) { msCanvas.style.cursor = "default"; msCursorSet = false; }
});

// ---- drawing -----------------------------------------------------------
function msOutline(x, y, w, h, col) {             // 1px box outline one pixel out
  ctx.fillStyle = col;
  ctx.fillRect(x - 1, y - 1, w + 2, 1);
  ctx.fillRect(x - 1, y + h, w + 2, 1);
  ctx.fillRect(x - 1, y - 1, 1, h + 2);
  ctx.fillRect(x + w, y - 1, 1, h + 2);
}

function drawModeButton() {
  if (window.gameState !== 0 || window.isPhoneUI) return;             // title screen only
  const b = MS_BTN;
  const label = "MODE: " + (msMode === "camera" ? "CAMERA" : "MANUAL");
  const pulse = 0.85 + 0.15 * Math.sin(frame / 48);
  const grow = 1 + Math.round(pulse);
  ctx.globalAlpha = 0.15 + 0.35 * pulse * pulse;  // soft pulsing glow (CHG / SCAN style)
  ctx.fillStyle = PAL.goldL;
  ctx.fillRect(b.x - grow, b.y - grow, b.w + grow * 2, b.h + grow * 2);
  ctx.globalAlpha = 1;
  ctx.fillStyle = PAL.goldD; ctx.fillRect(b.x, b.y, b.w, b.h);
  ctx.fillStyle = PAL.goldL; ctx.fillRect(b.x + 1, b.y + 1, b.w - 2, b.h - 2);
  if (msHover) msOutline(b.x, b.y, b.w, b.h, PAL.white);
  text(ctx, label, b.x + Math.floor((b.w - (label.length * 6 - 1)) / 2), b.y + 4, 1, PAL.black);
}

// own rAF loop, registered from DOMContentLoaded only (never setTimeout(0)):
// a zero timer can fire during a parser yield before game.js registers its
// frameLoop, which would put this loop before the game's clear+render and
// erase the button every frame. DOMContentLoaded runs after every script has
// parsed, so this always draws on top of the title scene.
function msFrame() { requestAnimationFrame(msFrame); drawModeButton(); }
function msStart() { if (msLoopOn) return; msLoopOn = true; requestAnimationFrame(msFrame); }
addEventListener("DOMContentLoaded", msStart);
