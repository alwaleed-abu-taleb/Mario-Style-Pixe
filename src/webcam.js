"use strict";
// ------------------------------------------------------------------ webcam capture
// Title-screen template scanner (state === TITLE / window.gameState === 0).
// A canvas-drawn "SCAN TEMPLATE" button sits under the color picker; tapping it
// opens a hidden <video> element, asks for the camera (getUserMedia) and shows
// the feed live in a centered 200x150 canvas panel with CAPTURE / CANCEL.
// CAPTURE grabs the current frame at full camera resolution as a base64 PNG,
// stores it in window.lastCapture, stops the camera and dispatches a
// "templateCaptured" event on window for the next phase (vision_scanner.py).
// If the camera is denied / unavailable, "CAMERA DENIED" shows for 2 seconds.
//
// Loads between preview-panel.js and game.js. Everything it needs from
// game.js (ctx, canvasPoint, VW/VH, PAL, text, SFX, window.gameState) is only
// touched at runtime, after game.js has run -- never at load time.
//
// window.gameMode === "manual" (src/mode-switch.js, the default) hides the SCAN
// button and refuses to open the camera; the scanner is CAMERA-mode only.

// ---- layout (internal 480x272 resolution) ------------------------------
const WC_SCAN = { x: 4, y: 132, w: 86, h: 15 };    // left column, above the MODE button in camera mode
const WC_PW = 200, WC_PH = 150;                    // centered modal panel
const WC_BTN_Y = 130, WC_BTN_H = 14, WC_BTN_W = 82;   // panel-relative button bar
const WC_HIT_PAD = 2;                              // grow buttons into tappable areas

let wcState = "idle";        // idle | opening | live
let wcVideo = null;          // hidden <video> receiving the camera stream
let wcStream = null;         // MediaStream, stopped on close
let wcDeniedUntil = 0;       // performance.now() ms the denial text stays up
let wcScanHover = false, wcCapHover = false, wcCanHover = false;
let wcCursorSet = false;     // only reset the cursor when we changed it
let wcLoopOn = false;

const wcCanvas = document.getElementById("game");

// ---- hit testing -------------------------------------------------------
function wcRectHit(p, x, y, w, h) {
  return p.x >= x && p.x <= x + w && p.y >= y && p.y <= y + h;
}
function wcScanHit(p) { return wcRectHit(p, WC_SCAN.x, WC_SCAN.y, WC_SCAN.w, WC_SCAN.h); }
function wcBtnHit(p) {
  const px = Math.floor((VW - WC_PW) / 2), py = Math.floor((VH - WC_PH) / 2);
  const by = py + WC_BTN_Y, bh = WC_BTN_H;
  if (wcRectHit(p, px + 8 - WC_HIT_PAD, by - WC_HIT_PAD, WC_BTN_W + WC_HIT_PAD * 2, bh + WC_HIT_PAD * 2)) return "cap";
  if (wcRectHit(p, px + WC_PW - 8 - WC_BTN_W - WC_HIT_PAD, by - WC_HIT_PAD, WC_BTN_W + WC_HIT_PAD * 2, bh + WC_HIT_PAD * 2)) return "can";
  return null;
}

// ---- title-screen HTML overlay -----------------------------------------
// game.js re-toggles the "hidden" class every frame, so the overlay is dimmed
// with inline styles that win over the class rule while the camera panel is up.
// The children are disabled too: "#titleUI>*{pointer-events:auto}" would
// otherwise keep the invisible START button on top of the CAPTURE / CANCEL
// buttons (z-index 5 beats the canvas) and start the game on a capture tap.
function wcHideTitleUI() {
  const t = document.getElementById("titleUI");
  if (!t) return;
  t.style.opacity = "0"; t.style.pointerEvents = "none";
  for (const c of t.children) c.style.pointerEvents = "none";
}
function wcRestoreTitleUI() {
  const t = document.getElementById("titleUI");
  if (!t) return;
  t.style.opacity = ""; t.style.pointerEvents = "";
  for (const c of t.children) c.style.pointerEvents = "";
}

// ---- camera lifecycle --------------------------------------------------
function wcDeny() {
  wcState = "idle";
  wcDeniedUntil = performance.now() + 2000;
  SFX.bump();
}
function wcCloseTracks() {
  if (wcStream) { for (const t of wcStream.getTracks()) t.stop(); wcStream = null; }
  if (wcVideo) { wcVideo.srcObject = null; wcVideo.remove(); wcVideo = null; }
}
function wcClose() {
  wcState = "idle";
  wcCloseTracks();
  wcRestoreTitleUI();
  wcScanHover = wcCapHover = wcCanHover = false;
  if (wcCursorSet) { wcCanvas.style.cursor = "default"; wcCursorSet = false; }
}

async function wcOpen() {
  wcState = "opening";
  const md = navigator.mediaDevices;
  if (!md || !md.getUserMedia) { wcDeny(); return; }
  const v = document.createElement("video");
  v.autoplay = true; v.playsInline = true; v.muted = true;
  // hidden but still decoding: display:none can stall video frames in browsers
  v.style.cssText = "position:fixed;left:-9999px;top:0;width:2px;height:2px;opacity:0;pointer-events:none";
  document.body.appendChild(v);
  wcVideo = v;
  try {
    const s = await md.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
    if (!wcVideo) { for (const t of s.getTracks()) t.stop(); return; }   // cancelled mid-request
    wcStream = s;
    v.srcObject = s;
    await v.play();
    await Promise.race([               // first frame dimensions, 5s cap
      new Promise(res => {
        if (v.readyState >= 1 && v.videoWidth > 0) res();
        else v.addEventListener("loadedmetadata", res, { once: true });
      }),
      new Promise(res => setTimeout(res, 5000)),
    ]);
    if (!wcVideo) return;              // cancelled while opening
    wcHideTitleUI();
    wcState = "live";
  } catch (e) {
    wcCloseTracks();
    wcDeny();                          // permission denied or no camera
  }
}

function wcCapture() {
  const v = wcVideo;
  if (!v || !v.videoWidth) { SFX.bump(); return; }   // no frame yet
  const tc = document.createElement("canvas");       // full camera resolution
  tc.width = v.videoWidth; tc.height = v.videoHeight;
  tc.getContext("2d").drawImage(v, 0, 0);
  window.lastCapture = { imageData: tc.toDataURL("image/png"), timestamp: Date.now() };
  wcClose();
  window.dispatchEvent(new Event("templateCaptured"));
  SFX.coin();
}

// ---- input (canvas-only, like the color picker) ------------------------
function wcClick(e) {
  if (window.gameState !== 0) return;               // title screen only
  if (window.isPhoneUI) {
    initAudio();
    if (wcState === "live") {
      const hit = wcBtnHit(canvasPoint(e));
      if (hit === "cap") wcCapture();
      else if (hit === "can") { SFX.bump(); wcClose(); }
    }
    return;
  }
  if (window.gameMode === "manual") return;         // manual mode: no scanner
  initAudio();
  if (wcState === "live") {
    const hit = wcBtnHit(canvasPoint(e));
    if (hit === "cap") wcCapture();
    else if (hit === "can") { SFX.bump(); wcClose(); }
    return;
  }
  if (wcState === "idle" && wcScanHit(canvasPoint(e))) { SFX.pause(); wcOpen(); }
}
wcCanvas.addEventListener("click", wcClick);

function wcMove(e) {
  if (window.gameState !== 0 || (!window.isPhoneUI && window.gameMode === "manual") || (window.isPhoneUI && wcState !== "live")) {
    wcScanHover = wcCapHover = wcCanHover = false;
    return;
  }
  const p = canvasPoint(e);
  let over = null;
  if (wcState === "live") over = wcBtnHit(p);
  else if (wcState === "idle" && wcScanHit(p)) over = "scan";
  wcScanHover = over === "scan"; wcCapHover = over === "cap"; wcCanHover = over === "can";
  // don't clobber the color picker's cursor: reset only when we set it
  if (over) { wcCanvas.style.cursor = "pointer"; wcCursorSet = true; }
  else if (wcCursorSet) { wcCanvas.style.cursor = "default"; wcCursorSet = false; }
}
wcCanvas.addEventListener("mousemove", wcMove);

// ---- drawing -----------------------------------------------------------
function wcOutline(x, y, w, h, col) {         // 1px box outline one pixel out
  ctx.fillStyle = col;
  ctx.fillRect(x - 1, y - 1, w + 2, 1);
  ctx.fillRect(x - 1, y + h, w + 2, 1);
  ctx.fillRect(x - 1, y - 1, 1, h + 2);
  ctx.fillRect(x + w, y - 1, 1, h + 2);
}
function wcPanel(x, y, w, h) {                // dark backing + gold border
  ctx.fillStyle = "rgba(0,0,0,0.65)"; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = PAL.goldL;
  ctx.fillRect(x, y, w, 1); ctx.fillRect(x, y + h - 1, w, 1);
  ctx.fillRect(x, y, 1, h); ctx.fillRect(x + w - 1, y, 1, h);
}

function drawScanButton() {                    // same HUD style as the CHG button
  const b = WC_SCAN;
  const pulse = 0.85 + 0.15 * Math.sin(frame / 48);
  const grow = 1 + Math.round(pulse);
  ctx.globalAlpha = 0.15 + 0.35 * pulse * pulse;   // soft pulsing glow
  ctx.fillStyle = PAL.goldL;
  ctx.fillRect(b.x - grow, b.y - grow, b.w + grow * 2, b.h + grow * 2);
  ctx.globalAlpha = 1;
  ctx.fillStyle = PAL.goldD; ctx.fillRect(b.x, b.y, b.w, b.h);
  ctx.fillStyle = PAL.goldL; ctx.fillRect(b.x + 1, b.y + 1, b.w - 2, b.h - 2);
  if (wcScanHover) wcOutline(b.x, b.y, b.w, b.h, PAL.white);
  text(ctx, "SCAN TEMPLATE", b.x + 2, b.y + 4, 1, PAL.black);
}

function wcDrawBtn(bx, by, label, frame, fill, col, hover) {
  ctx.fillStyle = frame; ctx.fillRect(bx, by, WC_BTN_W, WC_BTN_H);
  ctx.fillStyle = fill;  ctx.fillRect(bx + 1, by + 1, WC_BTN_W - 2, WC_BTN_H - 2);
  if (hover) wcOutline(bx, by, WC_BTN_W, WC_BTN_H, PAL.white);
  text(ctx, label, bx + Math.floor((WC_BTN_W - (label.length * 6 - 1)) / 2), by + 4, 1, col);
}

function drawCamPanel() {
  const px = Math.floor((VW - WC_PW) / 2), py = Math.floor((VH - WC_PH) / 2);
  ctx.fillStyle = "rgba(0,0,0,0.6)"; ctx.fillRect(0, 0, VW, VH);   // dim the title scene
  wcPanel(px, py, WC_PW, WC_PH);

  // live feed, cover-fit into the inner viewport
  const vx = px + 6, vy = py + 6, vw = WC_PW - 12, vh = WC_BTN_Y - 12;
  const v = wcVideo;
  if (v && v.videoWidth > 0) {
    const s = Math.max(vw / v.videoWidth, vh / v.videoHeight);
    const dw = v.videoWidth * s, dh = v.videoHeight * s;
    ctx.drawImage(v, vx + (vw - dw) / 2, vy + (vh - dh) / 2, dw, dh);
  } else {
    ctx.fillStyle = PAL.black; ctx.fillRect(vx, vy, vw, vh);
  }

  // framing guide brackets: align the template inside
  const g = 4, L = 9, gc = "rgba(248,248,248,0.85)";
  ctx.fillStyle = gc;
  ctx.fillRect(vx + g, vy + g, L, 2);            ctx.fillRect(vx + g, vy + g, 2, L);
  ctx.fillRect(vx + vw - g - L, vy + g, L, 2);   ctx.fillRect(vx + vw - g - 2, vy + g, 2, L);
  ctx.fillRect(vx + g, vy + vh - g - 2, L, 2);   ctx.fillRect(vx + g, vy + vh - g - L, 2, L);
  ctx.fillRect(vx + vw - g - L, vy + vh - g - 2, L, 2); ctx.fillRect(vx + vw - g - 2, vy + vh - g - L, 2, L);

  // CAPTURE / CANCEL
  const by = py + WC_BTN_Y;
  wcDrawBtn(px + 8, by, "CAPTURE", PAL.goldD, PAL.goldL, PAL.black, wcCapHover);
  wcDrawBtn(px + WC_PW - 8 - WC_BTN_W, by, "CANCEL", PAL.redD, PAL.red, PAL.white, wcCanHover);
}

function drawWebcam() {
  if (window.gameState !== 0) {              // left the title screen mid-capture
    if (wcState !== "idle" || wcDeniedUntil) { wcClose(); wcDeniedUntil = 0; }
    return;
  }
  if (!window.isPhoneUI && window.gameMode === "manual" && wcState !== "idle") wcClose();   // manual mode owns the title screen
  if (wcState === "idle") { if (!window.isPhoneUI && window.gameMode === "camera") drawScanButton(); }
  else if (wcState === "opening") {
    ctx.fillStyle = "rgba(0,0,0,0.5)"; ctx.fillRect(0, 0, VW, VH);
    text(ctx, "OPENING CAMERA...", Math.floor(VW / 2 - 51), 128, 1, PAL.white, PAL.black);
  } else if (wcState === "live") drawCamPanel();

  if (wcDeniedUntil) {                       // "CAMERA DENIED" for 2s (real time)
    if (performance.now() < wcDeniedUntil) {
      ctx.fillStyle = "rgba(0,0,0,0.6)"; ctx.fillRect(0, 0, VW, VH);
      text(ctx, "CAMERA DENIED", Math.floor(VW / 2 - 78), 122, 2, PAL.red, PAL.black);
    } else wcDeniedUntil = 0;
  }

  // scan-bridge (src/scan-bridge.js) states, drawn here on the title scene:
  // "SCANNING..." while the vision request is in flight, then the result popup
  // (game.js drawHUD takes over ticking/drawing it once a game starts).
  if (window.scanLoading) {
    ctx.fillStyle = "rgba(0,0,0,0.6)"; ctx.fillRect(0, 0, VW, VH);
    text(ctx, "SCANNING...", Math.floor(VW / 2 - 59), 122, 2, PAL.goldL, PAL.black);
  } else if (window.scanMessage) {
    const sm = window.scanMessage;
    const w = (sm.text.length - 1) * 12 + 10;          // scale 2 char width
    ctx.fillStyle = "rgba(0,0,0,0.6)"; ctx.fillRect(0, 0, VW, VH);
    text(ctx, sm.text, Math.floor((VW - w) / 2), 122, 2,
         sm.text.charAt(0) === "T" ? PAL.goldL : PAL.red, PAL.black);
  }
}

// own rAF loop, registered from DOMContentLoaded only (never setTimeout(0)):
// a zero timer can fire during a parser yield before game.js registers its
// frameLoop, which would put this loop before the game's clear+render and
// erase the scanner every frame. DOMContentLoaded runs after every script has
// parsed, so this always draws on top of the title scene.
function wcFrame() { requestAnimationFrame(wcFrame); drawWebcam(); }
function wcStart() { if (wcLoopOn) return; wcLoopOn = true; requestAnimationFrame(wcFrame); }
addEventListener("DOMContentLoaded", wcStart);

window.WebcamAPI = {
  getState: () => wcState,
  open: wcOpen,
  capture: wcCapture,
  close: wcClose,
};
