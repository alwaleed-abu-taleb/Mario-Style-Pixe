"use strict";
// ------------------------------------------------------------------ ws controller
// Phase 4 arcade link. Connects to the scan server's /ws bridge (the same
// endpoint the ESP32-Ctrl gamepad posts to) and translates its button events
// into the game's input state — the very same `keys` object and `jumpEdge`
// flag the keyboard handler in game.js uses, so the rest of the game is
// untouched:
//
//   {"b":"L"}  left    -> keys["ArrowLeft"]=true,  keys["ArrowRight"]=false
//   {"b":"R"}  right   -> keys["ArrowRight"]=true, keys["ArrowLeft"]=false
//   {"b":"J"}  jump    -> keys[" "]=true, jumpEdge=true (one-shot edge)
//   {"b":"X"}  release -> keys["ArrowLeft"]=false, keys["ArrowRight"]=false,
//                         keys[" "]=false
//
// A 6x6 dot in the HUD's top-right corner shows the link state:
// green (PAL.grassL) = connected, red (PAL.red) = disconnected. If the socket
// drops for any reason it is re-opened automatically after 2 seconds.
//
// Loads before game.js, so `keys`, `jumpEdge`, `ctx`, `VW` and `PAL` (all
// declared there or in assets.js) are only ever touched at runtime — never
// while this file is being evaluated.

const WS_URL = "ws://localhost:5000/ws";
const WS_RECONNECT_MS = 2000;

window.wsConnected = false;
window.wsJumpCount = 0;                 // monotonic {"b":"J"} tap counter (never
                                         // consumed by the game loop, unlike the
                                         // one-shot jumpEdge flag it accompanies)
let wsSocket = null;
let wsReconnectTimer = null;

function wsScheduleReconnect() {
  if (wsReconnectTimer) return;                 // one pending retry at a time
  wsReconnectTimer = setTimeout(() => {
    wsReconnectTimer = null;
    wsConnect();
  }, WS_RECONNECT_MS);
}

function wsCleanup() {
  window.wsConnected = false;
  if (wsSocket) {
    wsSocket.onopen = wsSocket.onclose = wsSocket.onerror = wsSocket.onmessage = null;
    wsSocket = null;
  }
}

function wsConnect() {
  // Never stack sockets: ignore a reconnect while one is open or connecting.
  if (wsSocket && (wsSocket.readyState === WebSocket.OPEN ||
                   wsSocket.readyState === WebSocket.CONNECTING)) {
    return;
  }
  try {
    wsSocket = new WebSocket(WS_URL);
  } catch (e) {                                  // bad URL / no stack: retry later
    wsCleanup();
    wsScheduleReconnect();
    return;
  }
  wsSocket.onopen = () => { window.wsConnected = true; };
  wsSocket.onclose = () => { wsCleanup(); wsScheduleReconnect(); };
  wsSocket.onerror = () => { /* onclose follows; nothing to do here */ };
  wsSocket.onmessage = wsHandleMessage;
}

function wsHandleMessage(ev) {
  let msg;
  try { msg = JSON.parse(ev.data); } catch (e) { return; }   // ignore junk
  const b = msg && msg.b;
  if (b === "L") { keys["ArrowLeft"] = true;  keys["ArrowRight"] = false; }
  else if (b === "R") { keys["ArrowRight"] = true; keys["ArrowLeft"] = false; }
  else if (b === "J") { keys[" "] = true; jumpEdge = true; window.wsJumpCount++; }
  else if (b === "X") { keys["ArrowLeft"] = false; keys["ArrowRight"] = false; keys[" "] = false; jumpEdge = false; }
}

// HUD link indicator: 6x6 dot in the top-right corner. Called from drawHUD().
function wsControllerDraw() {
  ctx.fillStyle = window.wsConnected ? PAL.grassL : PAL.red;
  ctx.fillRect(VW - 9, 4, 6, 6);
}

// Connect on DOMContentLoaded (scripts sit at the end of <body>, but guard for
// the case where this file is loaded after the DOM is already ready).
function wsBoot() { wsConnect(); }
if (document.readyState === "loading") addEventListener("DOMContentLoaded", wsBoot);
else wsBoot();
