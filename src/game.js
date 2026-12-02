"use strict";
/* =========================================================================
   PIXEL DASH — a complete 16-bit style platformer in one file, no deps.
   Art, levels, sound and music are all generated in code.
   ========================================================================= */

// ------------------------------------------------------------------ setup
const cvs = document.getElementById("game");
const ctx = cvs.getContext("2d");
ctx.imageSmoothingEnabled = false;

const VW = 480, VH = 272;          // internal resolution
const T = 16;                        // tile size (ROWS lives in levels.js)
const STEP = 1 / 60;               // fixed physics step

function fitScreen() {
  if (window.fitPhoneScreen && window.fitPhoneScreen()) return;
  const s = Math.min(innerWidth / VW, innerHeight / VH);
  cvs.style.width = Math.round(VW * s) + "px";
  cvs.style.height = Math.round(VH * s) + "px";
  document.documentElement.style.setProperty("--cs", String(s));
}
addEventListener("resize", fitScreen);
document.addEventListener("fullscreenchange", fitScreen);
document.addEventListener("webkitfullscreenchange", fitScreen);
fitScreen();

function toggleFullscreen() {
  const doc = document, el = doc.documentElement;
  if (doc.fullscreenElement || doc.webkitFullscreenElement) {
    if (doc.exitFullscreen) doc.exitFullscreen().catch(() => {});
    else if (doc.webkitExitFullscreen) doc.webkitExitFullscreen();
  } else {
    if (el.requestFullscreen) el.requestFullscreen().catch(() => {});
    else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
  }
}

// ------------------------------------------------------------------ player name (title screen)
let playerName = "PLAYER";
try { playerName = (localStorage.getItem("pixeldash_name") || "PLAYER").toUpperCase(); } catch (e) {}
const titleUI = document.getElementById("titleUI");
const nameInput = document.getElementById("nameInput");
const startBtn = document.getElementById("startBtn");
nameInput.value = playerName === "PLAYER" ? "" : playerName;
function beginFromTitle() {
  initAudio();
  const n = (nameInput.value || "").trim().toUpperCase().slice(0, 12);
  playerName = n || "PLAYER";
  try { localStorage.setItem("pixeldash_name", playerName); } catch (e) {}
  nameInput.blur();
  startBtn.blur();
  for (const k of Object.keys(keys)) keys[k] = false;   // no stuck keys from typing
  jumpEdge = false;
  startGame();
  try { window.focus(); cvs.focus(); } catch (e) {}
}
startBtn.addEventListener("click", beginFromTitle);
nameInput.addEventListener("keydown", e => {
  if (e.key === "Enter") { e.stopPropagation(); beginFromTitle(); }
});

// ---- CHG button (in-HUD name change) ----
const CHG = { x: 368, y: 7, w: 20, h: 15 };
const nameModal = document.getElementById("nameModal");
const nameModalInput = document.getElementById("nameModalInput");
let namePopupOpen = false;
let nameFlash = 0;
function openNamePopup() {
  if (state !== PLAY || paused || namePopupOpen) return;
  namePopupOpen = true;
  nameModalInput.value = playerName === "PLAYER" ? "" : playerName;
  nameModal.classList.remove("hidden");
  SFX.pause();
  setTimeout(() => nameModalInput.focus(), 60);
}
function closeNamePopup(save) {
  if (!namePopupOpen) return;
  if (save) {
    const n = (nameModalInput.value || "").trim().toUpperCase().slice(0, 12);
    if (n && n !== playerName) {
      playerName = n;
      try { localStorage.setItem("pixeldash_name", n); } catch (e) {}
      nameFlash = 50;
      SFX.power();
    } else SFX.bump();
  } else SFX.bump();
  namePopupOpen = false;
  nameModal.classList.add("hidden");
  nameModalInput.blur();
  for (const k of Object.keys(keys)) keys[k] = false;
  jumpEdge = false;
  try { window.focus(); cvs.focus(); } catch (e) {}
}
document.getElementById("nameSave").addEventListener("click", () => closeNamePopup(true));
document.getElementById("nameCancel").addEventListener("click", () => closeNamePopup(false));
nameModalInput.addEventListener("keydown", e => {
  e.stopPropagation();
  if (e.key === "Enter") closeNamePopup(true);
  if (e.key === "Escape") closeNamePopup(false);
});
function canvasPoint(e) {
  const r = cvs.getBoundingClientRect();
  return { x: (e.clientX - r.left) / r.width * VW, y: (e.clientY - r.top) / r.height * VH };
}
cvs.addEventListener("pointerdown", () => {
  try { window.focus(); cvs.focus(); } catch (e) {}
});
cvs.addEventListener("click", e => {
  const p = canvasPoint(e);
  if (state === PLAY && paused && !namePopupOpen) {
    initAudio();
    paused = false;
    SFX.pause();
    musicReset();
    return;
  }
  if (state === PLAY && !paused && !namePopupOpen &&
      p.x >= CHG.x && p.x <= CHG.x + CHG.w && p.y >= CHG.y && p.y <= CHG.y + CHG.h) {
    initAudio();
    openNamePopup();
  } else if (state === OVER || state === WIN || (state === COMPLETE && stateT > 40)) {
    initAudio();
    onEnter();
  }
});
cvs.addEventListener("mousemove", e => {
  if (state !== PLAY) return;
  const p = canvasPoint(e);
  const over = !paused && !namePopupOpen &&
    p.x >= CHG.x && p.x <= CHG.x + CHG.w && p.y >= CHG.y && p.y <= CHG.y + CHG.h;
  cvs.style.cursor = over ? "pointer" : "default";
});

// ------------------------------------------------------------------ world state
const TL_EMPTY = 0, TL_GROUND = 1, TL_BRICK = 2, TL_QCOIN = 3, TL_QMUSH = 4, TL_QSTAR = 5,
      TL_USED = 6, TL_QSHIELD = 7, TL_PIPE_LIP = 8, TL_PIPE_BODY = 9;
const SOLID = t => t >= 1 && t <= 9;

let grid = [], level = null, levelW = 0;
let coins = [], enemies = [], items = [], popups = [], parts = [], bumps = [], plants = [];
let platforms = [], podoboos = [];
let flag = null, spawn = { x: 40, y: 200 };
let score = 0, lives = 3, coinCount = 0, worldIx = 0, timeLeft = 300, timeTick = 0;
let camX = 0, shake = 0, frame = 0, state = 0, stateT = 0;
let flagAnim = null, hintT = 0;
let highScore = 0;
try { highScore = parseInt(localStorage.getItem("pixeldash_hs") || "0", 10) || 0; } catch (e) {}

const TITLE = 0, PLAY = 1, FLAGSEQ = 2, COMPLETE = 3, DEAD = 4, OVER = 5, WIN = 6;
let paused = false;
let muted = false;

const player = {
  x: 0, y: 0, vx: 0, vy: 0, w: 10, h: 22, face: 1,
  grounded: false, coyote: 0, jbuf: 0, animT: 0,
  dead: false, star: 0, shield: false, iFrames: 0,
};

function loadLevel(ix) {
  worldIx = ix;
  level = LEVELS[ix];
  levelW = level.w * T;
  grid = [];
  coins = []; enemies = []; items = []; popups = []; parts = []; bumps = []; plants = [];
  platforms = (level.platforms || []).map(p => ({
    x: p.x * T, y: p.y * T, baseX: p.x * T, baseY: p.y * T,
    w: p.w * T, h: 8, dx: p.dx || 0, dy: p.dy || 0,
    range: (p.range || 3) * T, spd: p.spd || 0.03, t: 0, vx: 0, vy: 0,
  }));
  podoboos = level.theme === "castle"
    ? (level.pits || []).map(([a, b]) => ({
      x: ((a + b + 1) * T) / 2 - 6,
      y: VH + 16,
      vy: 0,
      wait: 40 + (a * 17) % 60,
    }))
    : [];
  flagAnim = null;
  timeLeft = 300; timeTick = 0; hintT = 0; coinCount = 0;
  for (let y = 0; y < ROWS; y++) {
    const src = level.rows[y] || "";
    grid[y] = [];
    for (let x = 0; x < level.w; x++) {
      const ch = src[x] || ".";
      let t = TL_EMPTY;
      if (ch === "#") t = TL_GROUND;
      else if (ch === "B") t = TL_BRICK;
      else if (ch === "?") t = TL_QCOIN;
      else if (ch === "M") t = TL_QMUSH;
      else if (ch === "!") t = TL_QSTAR;
      else if (ch === "H") t = TL_QSHIELD;
      else if (ch === "D") t = TL_PIPE_LIP;
      else if (ch === "V") { t = TL_PIPE_LIP; plants.push(mkPlant(x, y)); }
      else if (ch === "I") t = TL_PIPE_BODY;
      else if (ch === "o") coins.push({ x: x * T + 3, y: y * T + 2, taken: false });
      else if (ch === "g") enemies.push(mkGoomba(x * T + 2, (y + 1) * T - 12));
      else if (ch === "k") enemies.push(mkKoopa(x * T + 2, (y + 1) * T - 16));
      else if (ch === "P") spawn = { x: x * T + 3, y: (y + 1) * T - player.h };
      else if (ch === "F") flag = { x: x * T + 7, y: (y + 1) * T, flagY: (y + 1) * T - 9 * T + 4, grabbed: false };
      grid[y][x] = t;
    }
  }
  respawnPlayer();
  camX = 0;
}
function respawnPlayer() {
  player.x = spawn.x; player.y = spawn.y;
  player.vx = 0; player.vy = 0; player.face = 1;
  player.grounded = true; player.dead = false; player.star = 0;
  player.shield = false; player.iFrames = 0;
  player.coyote = 0; player.jbuf = 0; player.animT = 0;
}
// enemies get a level-based speed scale + per-enemy variance
function enemySpeed(base) { return base * (0.95 + Math.random() * 0.4) * (1 + worldIx * 0.2); }
function mkGoomba(x, y) { const s = enemySpeed(0.5); return { kind: "goomba", x, y, w: 12, h: 12, vx: -s, spd: s, vy: 0, active: false, dead: false, squashT: 0, animT: 0, hesitate: 0, mode: "patrol", aiCd: 0, ledgeLock: 0, alertT: 0 }; }
function mkKoopa(x, y)  { const s = enemySpeed(0.6); return { kind: "koopa",  x, y, w: 12, h: 16, vx: -s, spd: s, vy: 0, active: false, dead: false, squashT: 0, animT: 0, hesitate: 0, turnTo: 1, mode: "patrol", aiCd: 0, ledgeLock: 0, alertT: 0 }; }
function mkPlant(x, y)  { return { x: x * T + 9, topY: y * T, h: 0, state: 0, t: 90 + Math.random() * 80, dead: false, gone: false }; }

function startGame() {
  score = 0; lives = 3; coinCount = 0;
  applyCharacterData(CharacterData);
  MonsterData.syncBoth = true;
  applyMonsterData(MonsterData);
  loadLevel(0);
  state = PLAY; paused = false;
  musicReset();
}
function tileAt(tx, ty) {
  if (tx < 0 || tx >= level.w) return TL_GROUND; // level side walls
  if (ty < 0 || ty >= ROWS) return TL_EMPTY;
  return grid[ty][tx];
}
function solidAtPx(px, py) { return SOLID(tileAt(Math.floor(px / T), Math.floor(py / T))); }

// ------------------------------------------------------------------ input
const keys = {};
let jumpEdge = false;
const CODE_MAP = {
  KeyA: "ArrowLeft", ArrowLeft: "ArrowLeft",
  KeyD: "ArrowRight", ArrowRight: "ArrowRight",
  KeyW: "ArrowUp", ArrowUp: "ArrowUp",
  Space: " ",
  KeyP: "p",
  KeyM: "m",
  KeyF: "f",
  Enter: "Enter", NumpadEnter: "Enter",
  Escape: "Escape",
};
function normKey(e) {
  if (e.code && CODE_MAP[e.code]) return CODE_MAP[e.code];
  return e.key.length === 1 ? e.key.toLowerCase() : e.key;
}
addEventListener("keydown", e => {
  initAudio();
  if (e.target === nameInput || e.target === nameModalInput) return; // typing a name, not playing
  const k = normKey(e);
  if (namePopupOpen) {                 // modal owns the keyboard
    if (k === "Escape") closeNamePopup(false);
    return;
  }
  if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " "].includes(k) ||
      ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " "].includes(e.key)) e.preventDefault();
  if (!e.repeat) {
    if (state === PLAY && paused && (k === " " || k === "Enter")) {
      paused = false; SFX.pause(); musicReset(); return;
    }
    if (k === "ArrowUp" || k === "w" || k === " ") jumpEdge = true;
    if (k === "Enter") onEnter();
    if (k === "p" || k === "Escape") {
      if (state === PLAY) { paused = !paused; SFX.pause(); if (!paused) musicReset(); }
    }
    if (k === "m") muted = !muted;
    if (k === "f") toggleFullscreen();
  }
  keys[k] = true;
});
addEventListener("keyup", e => {
  keys[normKey(e)] = false;
});
addEventListener("blur", () => {
  if (state === PLAY && !namePopupOpen) paused = true;
  for (const k of Object.keys(keys)) keys[k] = false;   // no stuck keys on focus loss
  jumpEdge = false;
});

// ------------------------------------------------------------------ touch controls (mobile / tablet)
// On-screen buttons feed the very same keys/jumpEdge the keyboard uses, so the
// game logic is untouched. Physical keyboard keeps working in parallel (hybrid).
const mqTouch = matchMedia("(max-width:1024px)");        // tablet + phones show buttons
let touchUIOn = mqTouch.matches;
function onMqTouch(e) { touchUIOn = e.matches; }
if (mqTouch.addEventListener) mqTouch.addEventListener("change", onMqTouch);
else if (mqTouch.addListener) mqTouch.addListener(onMqTouch);  // older Safari

const touchUI = document.getElementById("touchUI");
const tBtns = [
  { el: document.getElementById("btnLeft"),  hold: "ArrowLeft" },
  { el: document.getElementById("btnRight"), hold: "ArrowRight" },
  { el: document.getElementById("btnJump"),  hold: " ", jump: true },   // " " = Space (hold = higher jump)
  { el: document.getElementById("btnPause"), pause: true },
  { el: document.getElementById("btnFull"),  full: true },
];
function touchTogglePause() {
  if (state === PLAY) {
    paused = !paused;
    SFX.pause();
    if (!paused) musicReset();
  } else onEnter();   // doubles as the confirm key on end screens (no keyboard on mobile)
}
for (const b of tBtns) {
  const el = b.el;
  if (!el) continue;
  el.addEventListener("pointerdown", e => {
    e.preventDefault();                        // block scroll / double-tap zoom
    initAudio();
    if (namePopupOpen) return;                 // name modal owns input
    try { el.setPointerCapture(e.pointerId); } catch (err) {}   // multi-touch: each button keeps its own pointer
    el.classList.add("pressed");
    if (b.hold) keys[b.hold] = true;
    if (b.jump) jumpEdge = true;               // one tap = one jump (edge, like Space)
    if (b.pause) touchTogglePause();
    if (b.full) toggleFullscreen();
    b.active = true;
    b.pointerId = e.pointerId;
  });
  const release = e => {
    if (e && e.cancelable) e.preventDefault();
    el.classList.remove("pressed");
    if (b.hold) keys[b.hold] = false;
    b.active = false;
  };
  el.addEventListener("pointerup", release);
  el.addEventListener("pointercancel", release);
  el.addEventListener("lostpointercapture", release);
}
// show the bar only on touch-sized screens and never on the title screen;
// also releases any touch-held key if the bar vanishes mid-press
function syncTouchUI() {
  const show = touchUIOn && state !== TITLE && !window.isPhoneUI;
  touchUI.classList.toggle("show", show);
  touchUI.setAttribute("aria-hidden", show ? "false" : "true");
  if (!show) for (const b of tBtns)
    if (b.active) { if (b.hold) keys[b.hold] = false; b.active = false; b.el.classList.remove("pressed"); }
}
// safety net: if a pointerup/pointercancel is ever missed by a button (browser
// gesture takeover, app switch, ...), clear any held touch key so it can't stick
addEventListener("pointerup", e => {
  for (const b of tBtns)
    if (b.active && b.pointerId === e.pointerId) { if (b.hold) keys[b.hold] = false; b.active = false; b.el.classList.remove("pressed"); }
});
addEventListener("pointercancel", e => {
  for (const b of tBtns)
    if (b.active && b.pointerId === e.pointerId) { if (b.hold) keys[b.hold] = false; b.active = false; b.el.classList.remove("pressed"); }
});

function onEnter() {
  if (state === TITLE) beginFromTitle();
  else if (state === OVER || state === WIN) { loadLevel(0); state = TITLE; }
  else if (state === COMPLETE && stateT > 40) nextLevel();
  else if (state === PLAY && paused) { paused = false; musicReset(); }
}
function nextLevel() {
  if (worldIx + 1 >= LEVELS.length) { state = WIN; stateT = 0; SFX.win(); saveHigh(); }
  else { loadLevel(worldIx + 1); state = PLAY; musicReset(); }
}
function saveHigh() {
  if (score > highScore) {
    highScore = score;
    try { localStorage.setItem("pixeldash_hs", String(highScore)); } catch (e) {}
  }
}

// ------------------------------------------------------------------ physics helpers
function moveEntX(e) {
  e.x += e.vx;
  e.hitWall = 0;
  const top = Math.floor(e.y / T), bot = Math.floor((e.y + e.h - 0.05) / T);
  if (e.vx > 0) {
    const tx = Math.floor((e.x + e.w) / T);
    for (let ty = top; ty <= bot; ty++) if (SOLID(tileAt(tx, ty))) { e.x = tx * T - e.w - 0.01; e.hitWall = 1; break; }
  } else if (e.vx < 0) {
    const tx = Math.floor(e.x / T);
    for (let ty = top; ty <= bot; ty++) if (SOLID(tileAt(tx, ty))) { e.x = (tx + 1) * T + 0.01; e.hitWall = -1; break; }
  }
}
function moveEntY(e, isPlayer) {
  e.y += e.vy;
  e.grounded = false;
  const left = Math.floor((e.x + 0.05) / T), right = Math.floor((e.x + e.w - 0.05) / T);
  if (e.vy > 0) {
    const ty = Math.floor((e.y + e.h) / T);
    for (let tx = left; tx <= right; tx++) if (SOLID(tileAt(tx, ty))) {
      e.y = ty * T - e.h; e.vy = 0; e.grounded = true; break;
    }
  } else if (e.vy < 0) {
    const ty = Math.floor(e.y / T);
    let bumped = -1, best = -1;
    for (let tx = left; tx <= right; tx++) if (SOLID(tileAt(tx, ty))) {
      if (!isPlayer) { e.y = (ty + 1) * T + 0.01; e.vy = 0; return; }
      const ov = Math.min(e.x + e.w, (tx + 1) * T) - Math.max(e.x, tx * T);
      if (ov > best) { best = ov; bumped = tx; }
    }
    if (isPlayer && bumped >= 0) {
      e.y = (ty + 1) * T + 0.01; e.vy = 0;
      hitBlock(bumped, ty);
    }
  }
}

function hitBlock(tx, ty) {
  const t = grid[ty][tx];
  if (t === TL_QCOIN) {
    grid[ty][tx] = TL_USED;
    bumps.push({ x: tx, y: ty, t: 0 });
    coinCount++; addScore(100, tx * T + 8, ty * T - 8);
    SFX.coin();
    checkCoinLife();
  } else if (t === TL_QMUSH || t === TL_QSTAR || t === TL_QSHIELD) {
    grid[ty][tx] = TL_USED;
    bumps.push({ x: tx, y: ty, t: 0 });
    const kind = t === TL_QMUSH ? "mush" : t === TL_QSTAR ? "star" : "shield";
    items.push({ kind, x: tx * T + 3, y: ty * T - 4, vx: kind === "mush" ? 0.6 : 0, vy: 0, w: 10, h: 12, rise: 20, grounded: false, hesitate: 0 });
    SFX.power();
  } else if (t === TL_BRICK) {
    bumps.push({ x: tx, y: ty, t: 0 });
    SFX.brick();
    shake = Math.max(shake, 2);
  } else {
    SFX.bump();
  }
  for (const en of enemies) {         // bump an enemy standing on the block
    if (!en.dead && en.active && Math.abs((en.y + en.h) - ty * T) < 4 &&
        en.x + en.w > tx * T && en.x < (tx + 1) * T) killEnemy(en);
  }
}
function addScore(n, x, y) {
  score += n;
  popups.push({ x, y, text: "+" + n, life: 50 });
}
function gainLife(x, y, label) {
  if (lives < 9) {
    lives++; SFX.oneup();
    popups.push({ x, y, text: label || "1UP!", life: 70 });
  } else {
    score += 500;
    popups.push({ x, y, text: "+500", life: 70 });
  }
}
function checkCoinLife() {
  if (coinCount > 0 && coinCount % 100 === 0) gainLife(player.x + 5, player.y - 10);
}
function killEnemy(en) {
  if (en.dead) return;
  en.dead = true;
  en.squashT = en.kind === "goomba" ? 26 : 9999;
  en.vy = -4; en.vx = 0;
  shake = Math.max(shake, 5);
  SFX.stomp();
  addScore(200, en.x + en.w / 2, en.y - 8);
  for (let i = 0; i < 6; i++)
    parts.push({ x: en.x + 6, y: en.y + 6, vx: (Math.random() - 0.5) * 2.4, vy: -Math.random() * 2 - 0.5, g: 0.12, life: 24, col: PAL.white, size: 2 });
}
function hurtPlayer() {
  const p = player;
  if (p.dead || p.star > 0 || p.iFrames > 0) return;
  if (p.shield) {                    // shield absorbs one hit (halved damage)
    p.shield = false; p.iFrames = 60;
    p.vy = -4.5; p.vx = -p.face * 1.6;
    SFX.shieldHit();
    popups.push({ x: p.x + 5, y: p.y - 10, text: "SHIELD!", life: 55 });
    burst(p.x + 5, p.y + 8, PAL.shC, 8);
    return;
  }
  p.dead = true;
  p.vy = -6.2; p.vx = 0;
  state = DEAD; stateT = 0;
  SFX.die();
}
function burst(x, y, col, n) {
  for (let i = 0; i < n; i++)
    parts.push({ x, y, vx: (Math.random() - 0.5) * 3, vy: -Math.random() * 2.5, g: 0.14, life: 26, col, size: 2 });
}

// ------------------------------------------------------------------ update
function update() {
  frame++;
  window.gamePaused = paused;
  window.gameNamePopupOpen = namePopupOpen;
  window.gameState = state;
  window.gameMuted = muted;
  if (state === PLAY && namePopupOpen) return;   // frozen while the name modal is up
  if (state === PLAY) updatePlay();
  else if (state === DEAD) updateDead();
  else if (state === FLAGSEQ) updateFlag();
  else if (state === COMPLETE) { stateT++; if (stateT > 420) nextLevel(); }
  else stateT++;
  for (let i = popups.length - 1; i >= 0; i--) { const p = popups[i]; p.y -= 0.5; if (--p.life <= 0) popups.splice(i, 1); }
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i]; p.x += p.vx; p.y += p.vy; p.vy += p.g || 0;
    if (--p.life <= 0) parts.splice(i, 1);
  }
  for (let i = bumps.length - 1; i >= 0; i--) if (++bumps[i].t > 12) bumps.splice(i, 1);
  shake *= 0.86; if (shake < 0.3) shake = 0;
  if (state === WIN && frame % 30 === 0)
    burst(60 + Math.random() * 360, 50 + Math.random() * 90,
      [PAL.red, PAL.gold, PAL.grassL, PAL.pipeL][Math.floor(Math.random() * 4)], 14);
  if (state !== PLAY) jumpEdge = false;
}

function updatePlay() {
  if (paused) return;
  hintT++;
  if (++timeTick >= 25) {
    timeTick = 0;
    if (--timeLeft <= 0) { timeLeft = 0; hurtPlayer(); return; }
  }
  const p = player;
  if (p.dead) return;
  if (p.iFrames > 0) p.iFrames--;

  // ---- horizontal motion
  const left = keys["ArrowLeft"] || keys["a"], right = keys["ArrowRight"] || keys["d"];
  const jumpHeld = keys["ArrowUp"] || keys["w"] || keys[" "];
  const acc = p.grounded ? 0.28 : 0.2;
  if (left && !right) { p.vx -= acc; p.face = -1; }
  else if (right && !left) { p.vx += acc; p.face = 1; }
  else if (p.grounded) { p.vx *= 0.8; if (Math.abs(p.vx) < 0.05) p.vx = 0; }
  else p.vx *= 0.98;
  p.vx = Math.max(-1.9, Math.min(1.9, p.vx));

  // ---- jumping: coyote time + input buffer + variable height (jump cut)
  p.coyote = p.grounded ? 6 : p.coyote - 1;
  if (jumpEdge) { p.jbuf = 7; jumpEdge = false; }
  else if (p.jbuf > 0) p.jbuf--;
  if (p.jbuf > 0 && p.coyote > 0) {
    p.vy = -7.3; p.grounded = false; p.coyote = 0; p.jbuf = 0;
    SFX.jump();
  }
  if (!jumpHeld && p.vy < -3) p.vy = -3;
  p.vy += (p.vy < 0 && jumpHeld) ? 0.27 : 0.4;   // gravity ~9.8 m/s² scaled to px
  if (p.vy > 7.5) p.vy = 7.5;

  const wasGrounded = p.grounded;
  const fallV = p.vy;
  moveEntX(p);
  moveEntY(p, true);

  // ---- moving platforms (ride + land from above)
  for (const pl of platforms) {
    const ox = pl.x, oy = pl.y;
    pl.t += pl.spd;
    const s = Math.sin(pl.t);
    pl.x = pl.baseX + pl.dx * T * s;
    pl.y = pl.baseY + pl.dy * T * s;
    pl.vx = pl.x - ox;
    pl.vy = pl.y - oy;
    if (p.vy >= 0 && p.x + p.w > pl.x + 1 && p.x < pl.x + pl.w - 1 &&
        p.y + p.h - p.vy <= oy + 4 && p.y + p.h >= pl.y - 1) {
      p.y = pl.y - p.h;
      p.vy = 0;
      p.grounded = true;
      p.x += pl.vx;
    }
  }

  // ---- castle lava fireballs (podoboos)
  for (const fb of podoboos) {
    if (fb.wait > 0) {
      if (--fb.wait === 0) { fb.y = VH + 8; fb.vy = -6.8; }
      continue;
    }
    fb.vy += 0.18;
    fb.y += fb.vy;
    if (fb.y > VH + 16 && fb.vy > 0) {
      fb.wait = 75;
      continue;
    }
    if (p.star === 0 && p.x < fb.x + 10 && p.x + p.w > fb.x + 2 && p.y < fb.y + 10 && p.y + p.h > fb.y + 2) {
      hurtPlayer();
    }
  }
  if (!wasGrounded && p.grounded) {                  // landing puffs (bigger after long falls)
    const hard = fallV > 5.5;
    const n = hard ? 8 : 3;
    for (let i = 0; i < n; i++)
      parts.push({
        x: p.x + 2 + Math.random() * (p.w - 4), y: p.y + p.h - 2,
        vx: (Math.random() - 0.5) * (hard ? 2.4 : 1), vy: -Math.random() * (hard ? 1.5 : 0.6),
        g: 0.05, life: hard ? 20 : 14, col: hard ? PAL.white : PAL.cloudSh, size: hard ? 2 : 1,
      });
  }
  // dust while running / skidding
  if (p.grounded && Math.abs(p.vx) > 1.2 && frame % 5 === 0)
    parts.push({ x: p.x + (p.vx > 0 ? 1 : p.w - 1), y: p.y + p.h - 2, vx: -p.vx * 0.3, vy: -0.5 - Math.random() * 0.2, g: 0.04, life: 14, col: PAL.cloudSh, size: Math.random() < 0.3 ? 2 : 1 });
  if (p.grounded && ((left && p.vx > 0.9) || (right && p.vx < -0.9)) && frame % 3 === 0)
    parts.push({ x: p.x + p.w / 2, y: p.y + p.h - 2, vx: (Math.random() - 0.5) * 0.8, vy: -0.9, g: 0.05, life: 14, col: PAL.white, size: 1 });
  if (Math.abs(p.vx) > 0.25) p.animT++;

  if (p.star > 0) p.star--;

  // ---- coins
  for (const c of coins) {
    if (!c.taken && p.x < c.x + 10 && p.x + p.w > c.x && p.y < c.y + 12 && p.y + p.h > c.y) {
      c.taken = true; coinCount++;
      addScore(100, c.x + 5, c.y - 6);
      SFX.coin(); burst(c.x + 5, c.y + 6, PAL.gold, 5);
      checkCoinLife();
    }
  }

  // ---- items
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    if (it.rise > 0) { it.y -= 0.5; it.rise--; continue; }
    if (it.kind !== "shield") {                    // shield floats where it spawns
      it.vy += (it.kind === "star") ? 0.3 : 0.35;
      if (it.vy > 5) it.vy = 5;
      moveEntX(it);
      if (it.hitWall) it.vx = -it.vx;
      moveEntY(it);
      if (it.grounded && it.kind === "star") it.vy = -4.4;
    }
    if (it.y > VH + 40) { items.splice(i, 1); continue; }
    if (p.x < it.x + it.w && p.x + p.w > it.x && p.y < it.y + it.h && p.y + p.h > it.y) {
      items.splice(i, 1);
      if (it.kind === "mush") { gainLife(it.x, it.y - 8); }
      else if (it.kind === "star") {
        p.star = 180; SFX.power();
        popups.push({ x: it.x, y: it.y - 8, text: "INVINCIBLE!", life: 70 });
      } else {
        p.shield = true; SFX.shieldUp();
        popups.push({ x: it.x, y: it.y - 8, text: "SHIELD!", life: 70 });
        burst(it.x + 5, it.y + 6, PAL.shC, 6);
      }
    }
  }

  // ---- enemies
  for (const en of enemies) {
    if (!en.active) { if (en.x < camX + VW + 32) en.active = true; else continue; }
    if (en.dead) {
      en.vy += 0.3; en.y += en.vy;
      if (en.kind === "goomba" && en.squashT > 0) en.squashT--;
      continue;
    }
    if (en.aiCd > 0) en.aiCd--;
    if (en.ledgeLock > 0) en.ledgeLock--;
    if (en.alertT > 0) en.alertT--;

    if (en.hesitate > 0) {
      en.vx = 0;
      if (--en.hesitate === 0) en.vx = en.spd * (en.turnTo || 1);
    } else if (en.grounded && en.ledgeLock === 0 && !p.dead) {
      // Pac-Man-inspired modes: FRIGHTENED (Star power), CHASE (Blinky/Pinky), PATROL
      const dx = (p.x + p.w / 2) - (en.x + en.w / 2);
      const dy = Math.abs(p.y - en.y);
      if (p.star > 0 && Math.abs(dx) < 150 && dy < 72) {
        const wantDir = dx >= 0 ? -1 : 1;
        const canStep = solidAtPx(wantDir > 0 ? en.x + en.w + 4 : en.x - 4, en.y + en.h + 2);
        if ((en.mode !== "flee" || en.aiCd === 0) && canStep) {
          en.vx = wantDir * en.spd * 1.25;
          en.aiCd = 14;
        }
        en.mode = "flee";
      } else if (Math.abs(dx) < 120 && dy < 56) {
        const tx = en.kind === "koopa" ? (p.x + p.face * 28) : p.x;
        const tdx = (tx + p.w / 2) - (en.x + en.w / 2);
        if (en.mode === "patrol") en.alertT = 24;
        en.mode = "chase";
        if (en.aiCd === 0 && Math.abs(tdx) > 8) {
          const wantDir = tdx > 0 ? 1 : -1;
          if (solidAtPx(wantDir > 0 ? en.x + en.w + 4 : en.x - 4, en.y + en.h + 2)) {
            en.vx = wantDir * en.spd * (en.kind === "koopa" ? 1.4 : 1.3);
          }
          en.aiCd = 16;
        }
      } else {
        en.mode = "patrol";
        en.vx = (en.vx >= 0 ? 1 : -1) * en.spd;
      }
    } else if (Math.abs(en.vx) < 0.1) {
      en.vx = -en.spd;
    }
    en.vy += 0.35; if (en.vy > 7) en.vy = 7;
    moveEntX(en);
    if (en.hitWall) {
      en.vx = -en.hitWall * en.spd;
      en.turnTo = -en.hitWall;
      en.aiCd = 28;
    }
    moveEntY(en);
    // Ledge guard for ALL ground monsters (neither Goomba nor Koopa should walk into pits)
    if (en.grounded && en.hesitate === 0 && en.vx !== 0) {
      const dir = en.vx > 0 ? 1 : -1;
      const aheadX = dir > 0 ? en.x + en.w + 2 : en.x - 2;
      if (!solidAtPx(aheadX, en.y + en.h + 2)) {
        en.x -= dir * 2;
        en.ledgeLock = 32;
        if (en.kind === "koopa") {
          en.hesitate = 18;
          en.turnTo = -dir;
          en.vx = 0;
        } else {
          en.vx = -dir * en.spd;
        }
      }
    }
    if (en.y > VH + 60) { en.dead = true; en.squashT = 0; continue; }
    en.animT += (en.mode === "chase" || en.mode === "flee") ? 1.5 : 1;
    if (p.x < en.x + en.w && p.x + p.w > en.x && p.y < en.y + en.h && p.y + p.h > en.y) {
      if (p.star > 0) { killEnemy(en); continue; }
      const falling = p.vy > 0;
      const above = (p.y + p.h) - p.vy <= en.y + 6;
      if (falling && above) {
        killEnemy(en);
        p.vy = jumpHeld ? -7.2 : -5;
        p.y = en.y - p.h;
      } else hurtPlayer();
    }
  }
  enemies = enemies.filter(e => !(e.dead && ((e.kind === "goomba" && e.squashT <= 0) || e.y > VH + 80)));
  // enemies bounce off each other safely without pushing each other into pits
  for (let i = 0; i < enemies.length; i++) for (let j = i + 1; j < enemies.length; j++) {
    const a = enemies[i], b = enemies[j];
    if (a.dead || b.dead || !a.active || !b.active) continue;
    if (a.x < b.x + b.w && a.x + a.w > b.x && Math.abs(a.y - b.y) < 12) {
      a.hesitate = 0; b.hesitate = 0;
      if (a.x < b.x) {
        a.vx = -a.spd; b.vx = b.spd;
        const mid = (a.x + b.x) / 2;
        a.x = mid - a.w - 0.5; b.x = mid + 0.5;
      } else {
        a.vx = a.spd; b.vx = -b.spd;
        const mid = (a.x + b.x) / 2;
        b.x = mid - b.w - 0.5; a.x = mid + 0.5;
      }
    }
  }

  // ---- piranha plants
  updatePlants(p);

  // ---- fell into a pit
  if (p.y > VH + 24 && !p.dead) {
    p.dead = true; state = DEAD; stateT = 0; SFX.die();
  }

  // ---- flagpole
  if (flag && !flag.grabbed && p.x + p.w > flag.x - 2 && p.x < flag.x + 6) {
    flag.grabbed = true;
    state = FLAGSEQ; stateT = 0;
    flagAnim = { phase: 0, t: 0, bonus: 500 + timeLeft * 5, timeBonus: timeLeft * 5 };
    score += flagAnim.bonus;
    SFX.flag();
    p.x = flag.x - 10; p.vx = 0; p.vy = 0;
  }

  // ---- camera (smooth follow with slight lag)
  const target = Math.max(0, Math.min(levelW - VW, p.x - 190));
  camX += (target - camX) * 0.15;
  if (Math.abs(target - camX) < 0.4) camX = target;
}

function updatePlants(p) {
  for (const pl of plants) {
    if (pl.dead) { pl.h -= 1.2; if (pl.h <= 0) pl.gone = true; continue; }
    const near = Math.abs((p.x + p.w / 2) - (pl.x + 7)) < 44;
    if (pl.state === 0) {                  // hidden in pipe
      if (--pl.t <= 0 && !near) pl.state = 1;
    } else if (pl.state === 1) {           // rising
      pl.h += 0.5;
      if (pl.h >= 26) { pl.h = 26; pl.state = 2; pl.t = 70; }
    } else if (pl.state === 2) {           // out, then sink
      if (--pl.t <= 0) pl.state = 3;
    } else {                               // sinking
      pl.h -= 0.5;
      if (pl.h <= 0) { pl.h = 0; pl.state = 0; pl.t = 80 + Math.random() * 70; }
    }
    // contact damage (cannot be stomped — classic piranha rule)
    if (pl.h > 10 && !pl.dead) {
      const bx = pl.x + 1, by = pl.topY + 2 - pl.h, bw = 12, bh = pl.h;
      if (p.x < bx + bw && p.x + p.w > bx && p.y < by + bh && p.y + p.h > by) {
        if (p.star > 0) {
          pl.dead = true;
          addScore(200, pl.x + 7, pl.topY - 12);
          SFX.stomp(); shake = Math.max(shake, 5);
        } else hurtPlayer();
      }
    }
  }
  plants = plants.filter(pl => !pl.gone);
}

function updateDead() {
  stateT++;
  if (stateT >= 12) { player.vy += 0.35; player.y += player.vy; }
  if (stateT === 70) {
    lives--;
    if (lives <= 0) { state = OVER; stateT = 0; saveHigh(); SFX.over(); }
    else { loadLevel(worldIx); state = PLAY; musicReset(); }
  }
}

function updateFlag() {
  stateT++; flagAnim.t++;
  const p = player;
  if (flagAnim.phase === 0) {                        // slide down the pole
    p.y += 2.4;
    const groundY = flag.y - p.h;
    if (p.y >= groundY) { p.y = groundY; flagAnim.phase = 1; flagAnim.t = 0; }
  } else if (flagAnim.phase === 1) {                 // hop off and walk right
    if (flagAnim.t === 1) { p.vy = -3; p.face = 1; }
    p.vy += 0.4; p.x += 1.1;
    moveEntX(p); moveEntY(p);
    p.animT++;
    if (flagAnim.t > 80) { flagAnim.phase = 2; state = COMPLETE; stateT = 0; saveHigh(); SFX.clear(); }
  }
  camX += (Math.max(0, Math.min(levelW - VW, p.x - 190)) - camX) * 0.15;
}

// ------------------------------------------------------------------ render
function drawTiledBG() {
  const theme = (level && level.theme) || "day";
  const gx = 15 * T;

  if (theme === "underground") {
    const g = ctx.createLinearGradient(0, 0, 0, VH);
    g.addColorStop(0, "#0b0e26"); g.addColorStop(1, "#18244a");
    ctx.fillStyle = g; ctx.fillRect(0, 0, VW, VH);
    // cavern pillars + glowing crystals
    for (let i = 0; i < 12; i++) {
      const px = Math.floor(((i * 110 - camX * 0.35) % (VW + 120) + (VW + 120)) % (VW + 120) - 60);
      ctx.fillStyle = "#121b38";
      ctx.fillRect(px, 0, 26, gx);
      ctx.fillStyle = i % 2 === 0 ? "#48e0ff" : "#9b59b6";
      ctx.fillRect(px + 10, 62 + (i % 3) * 28, 3, 5);
    }
    ctx.fillStyle = "#243b64";
    ctx.fillRect(0, 0, VW, 12);
    return;
  }

  if (theme === "castle") {
    const g = ctx.createLinearGradient(0, 0, 0, VH);
    g.addColorStop(0, "#18070b"); g.addColorStop(1, "#3d1116");
    ctx.fillStyle = g; ctx.fillRect(0, 0, VW, VH);
    // stone pillars & battlements
    for (let i = 0; i < 10; i++) {
      const px = Math.floor(((i * 120 - camX * 0.4) % (VW + 120) + (VW + 120)) % (VW + 120) - 60);
      ctx.fillStyle = "#2b1318";
      ctx.fillRect(px, 32, 32, gx - 32);
      ctx.fillStyle = "#482228";
      ctx.fillRect(px, 32, 32, 4);
      ctx.fillStyle = "#ff5a1f";
      ctx.fillRect(px + 12, 76, 8, 12);
      ctx.fillStyle = "#ffefad";
      ctx.fillRect(px + 14, 78, 4, 5);
    }
    // glowing lava in every pit
    for (const [a, b] of (level.pits || [])) {
      const lx = Math.floor(a * T - camX), lw = (b - a + 1) * T;
      if (lx + lw < 0 || lx > VW) continue;
      ctx.fillStyle = "#ff3800";
      ctx.fillRect(lx, gx + 10, lw, VH - gx);
      ctx.fillStyle = "#ffaa00";
      ctx.fillRect(lx, gx + 10, lw, 4);
      for (let x = 0; x < lw; x += 8) {
        const wave = Math.sin(frame / 10 + (a * T + x) * 0.15) > 0 ? 1 : 0;
        ctx.fillStyle = "#ffefad";
        ctx.fillRect(lx + x + wave * 2, gx + 10 + wave, 4, 2);
      }
    }
    return;
  }

  if (theme === "sunset") {
    const g = ctx.createLinearGradient(0, 0, 0, VH);
    g.addColorStop(0, "#ff7b42"); g.addColorStop(0.55, "#c94b76"); g.addColorStop(1, "#4a2466");
    ctx.fillStyle = g; ctx.fillRect(0, 0, VW, VH);
  } else {
    ctx.fillStyle = PAL.sky; ctx.fillRect(0, 0, VW, VH);
  }

  const cloudSpr = theme === "sunset" ? CLOUD_SUNSET : CLOUD;
  const hillS = theme === "sunset" ? HILL_SUNSET_SMALL : HILL_SMALL;
  const hillB = theme === "sunset" ? HILL_SUNSET_BIG : HILL_BIG;
  const bushSpr = theme === "sunset" ? BUSH_SUNSET : BUSH;

  for (let i = 0; i < 8; i++) {                      // clouds, parallax 0.35
    const sx = (i * 155 + (i % 4) * 37) - camX * 0.35;
    const x = ((sx % 1240) + 1240) % 1240 - 120;
    ctx.drawImage(cloudSpr, Math.floor(x), 18 + (i * 41) % 80);
  }
  for (let i = 0; i < 10; i++) {                     // hills, parallax 0.65
    const span = VW + 200;
    const hx = ((i * 230 + (i % 2) * 90) - camX * 0.65) % span + span;
    const x = hx % span - 100;
    const img = i % 2 ? hillS : hillB;
    ctx.drawImage(img, Math.floor(x), gx - img.height);
  }
  for (let i = 0; i < 30; i++) {                     // bushes, in-world layer
    const bx = i * 230 + 80 - camX;
    if (bx > -60 && bx < VW) ctx.drawImage(bushSpr, Math.floor(bx), gx - 15);
  }
}

function drawTiles() {
  const TT = (typeof THEME_TILES !== "undefined" && level && THEME_TILES[level.theme]) || TILES;
  const x0 = Math.max(0, Math.floor(camX / T)), x1 = Math.min(level.w - 1, Math.ceil((camX + VW) / T));
  for (let ty = 0; ty < ROWS; ty++) for (let tx = x0; tx <= x1; tx++) {
    const t = grid[ty][tx];
    if (!t) continue;
    let dy = 0;
    for (const b of bumps) if (b.x === tx && b.y === ty) dy = -Math.round(4 * Math.sin(Math.PI * b.t / 12));
    const px = Math.floor(tx * T - camX), py = ty * T + dy;
    let img = null;
    if (t === TL_GROUND) img = tileAt(tx, ty - 1) === TL_GROUND ? TT.groundFill : TT.groundTop;
    else if (t === TL_BRICK) img = TT.brick;
    else if (t === TL_QCOIN || t === TL_QMUSH || t === TL_QSTAR || t === TL_QSHIELD) img = TILES.q;
    else if (t === TL_USED) img = TILES.used;
    else if (t === TL_PIPE_LIP) img = tileAt(tx - 1, ty) === TL_PIPE_LIP ? TILES.pipeLR : TILES.pipeLL;
    else if (t === TL_PIPE_BODY) img = tileAt(tx - 1, ty) === TL_PIPE_BODY ? TILES.pipeBR : TILES.pipeBL;
    if (img) ctx.drawImage(img, px, py);
  }
}

function drawSpriteC(img, x, y, flip) {
  x = Math.floor(x - camX); y = Math.floor(y);
  if (x + img.width < 0 || x > VW) return;
  if (flip) { ctx.save(); ctx.translate(x + img.width, y); ctx.scale(-1, 1); ctx.drawImage(img, 0, 0); ctx.restore(); }
  else ctx.drawImage(img, x, y);
}

function heroFrame() {
  const p = player;
  const set = (p.star > 0 && Math.floor(frame / 3) % 2 === 0) ? HERO_G : HERO_SET;
  if (p.dead) return set.jump;
  if (state === FLAGSEQ && flagAnim && flagAnim.phase === 0) return set.jump;
  if (!p.grounded && state !== FLAGSEQ) return p.vy > 1.5 ? set.fall : set.jump;
  if (Math.abs(p.vx) > 0.25) {
    const cyc = [set.run1, set.run2, set.run3, set.run2];
    return cyc[Math.floor(p.animT / 5) % 4];
  }
  return set.idle;
}

function render() {
  titleUI.classList.toggle("hidden", state !== TITLE || !!window.isPhoneUI);
  syncTouchUI();
  if (window.syncPhoneFrame) window.syncPhoneFrame();
  ctx.clearRect(0, 0, VW, VH);
  if (state === TITLE) { renderTitle(); return; }

  const sx = shake ? Math.round((Math.random() - 0.5) * shake) : 0;
  const sy = shake ? Math.round((Math.random() - 0.5) * shake) : 0;
  ctx.save(); ctx.translate(sx, sy);

  drawTiledBG();

  // piranha plants (drawn before tiles so pipes mask them)
  for (const pl of plants) {
    if (pl.h <= 0) continue;
    const px = Math.floor(pl.x - camX), py = Math.floor(pl.topY + 2 - pl.h);
    const vis = Math.min(26, Math.ceil(pl.h));
    ctx.drawImage(PIRANHA, 0, 0, 14, vis, px, py, 14, vis);
  }

  drawTiles();

  // moving platforms
  for (const pl of platforms) {
    const px = Math.floor(pl.x - camX), py = Math.floor(pl.y);
    if (px + pl.w < 0 || px > VW) continue;
    for (let x = 0; x < pl.w; x += T) ctx.drawImage(PLATFORM_TILE, px + x, py);
  }

  // castle lava fireballs (flip vertically when falling)
  for (const fb of podoboos) {
    if (fb.wait > 0) continue;
    const fx = Math.floor(fb.x - camX), fy = Math.floor(fb.y);
    if (fx + 12 < 0 || fx > VW) continue;
    if (fb.vy > 0) {
      ctx.save(); ctx.translate(fx, fy + 12); ctx.scale(1, -1); ctx.drawImage(FIREBALL_SPR, 0, 0); ctx.restore();
    } else ctx.drawImage(FIREBALL_SPR, fx, fy);
  }

  if (flag) {                                        // flagpole + hero-colored golden star banner
    const px = Math.floor(flag.x - camX);
    ctx.fillStyle = PAL.pole;
    ctx.fillRect(px, flag.y - 9 * T, 2, 9 * T);
    ctx.fillStyle = PAL.gold; ctx.fillRect(px - 1, flag.y - 9 * T - 4, 4, 4);
    const fy = Math.floor((state === FLAGSEQ || state === COMPLETE) && flagAnim
      ? Math.min(flag.y - 14, flag.flagY + flagAnim.t * 3) : flag.flagY);
    const hc = (typeof CharacterData !== "undefined" && CharacterData.colors) || {};
    const bodyCol = hc.body || PAL.red;
    const trimCol = hc.hair || PAL.gold;
    const darkCol = typeof shadeHex === "function" ? shadeHex(bodyCol, 0.58) : PAL.black;
    const STAR = [
      "....O....",
      "...OGO...",
      "..OGHGO..",
      "OOGGHGGOO",
      "OGGHHHGGO",
      ".OGGGGGO.",
      ".OGOGOGO.",
      "OGO...OGO",
      ".O.....O.",
    ];
    for (let col = 0; col < 21; col++) {
      const wy = col < 7 ? Math.round(Math.sin(frame / 9)) : col < 14 ? Math.round(Math.sin(frame / 9 + 0.9)) : 0;
      const bx = px - 21 + col, by = fy + wy;
      if (col === 0) {
        ctx.fillStyle = darkCol; ctx.fillRect(bx, by, 1, 13);
      } else {
        ctx.fillStyle = darkCol; ctx.fillRect(bx, by, 1, 1); ctx.fillRect(bx, by + 12, 1, 1);
        ctx.fillStyle = trimCol; ctx.fillRect(bx, by + 1, 1, 1); ctx.fillRect(bx, by + 11, 1, 1);
        ctx.fillStyle = bodyCol; ctx.fillRect(bx, by + 2, 1, 9);
      }
      const sx = col - 6;
      if (sx >= 0 && sx < 9) {
        for (let sy = 0; sy < 9; sy++) {
          const ch = STAR[sy][sx];
          if (ch === ".") continue;
          ctx.fillStyle = ch === "O" ? "#181624" : ch === "H" ? "#fff4b0" : PAL.gold;
          ctx.fillRect(bx, by + 2 + sy, 1, 1);
        }
      }
    }
  }

  const cf = COIN_F[Math.floor(frame / 7) % 4];
  for (const c of coins) if (!c.taken)
    drawSpriteC(cf, c.x, c.y + Math.sin((frame + c.x) / 22) * 1.5, false);

  // items with a pulsing "glow"
  for (const it of items) {
    const glowCol = it.kind === "star" ? "#fff0a0" : it.kind === "shield" ? "#a8d8ff" : "#ffd8a0";
    ctx.globalAlpha = 0.14 + 0.09 * Math.sin(frame / 5 + it.x);
    ctx.fillStyle = glowCol;
    const gx = Math.floor(it.x - camX) - 5, gy = Math.floor(it.y) - 7;
    ctx.fillRect(gx - 2, gy + 3, 24, 18); ctx.fillRect(gx + 4, gy - 3, 12, 30);
    ctx.globalAlpha = 1;
    if (it.kind === "mush") drawSpriteC(SHROOM, it.x - 3, it.y - 4, false);
    else if (it.kind === "star") drawSpriteC(STAR, it.x - 3, it.y - 2, false);
    else drawSpriteC(SHIELD, it.x - 1, it.y - 1, false);
  }

  for (const en of enemies) {
    if (!en.active) continue;
    if (en.kind === "goomba") {
      const g = MONSTER_SPRITES.goomba;          // custom colors if applied, else defaults
      if (en.dead && en.squashT > 0) drawSpriteC(g ? g.sq : GOOMBA_SQ, en.x - 2, en.y + en.h - 6, false);
      else if (!en.dead) drawSpriteC((g ? g.walk : GOOMBA_F)[Math.floor(en.animT / 12) % 2], en.x - 2, en.y + en.h - 16, false);
    } else {
      const k = MONSTER_SPRITES.koopa;
      drawSpriteC((k ? k.walk : KOOPA_F)[Math.floor(en.animT / 10) % 2], en.x - 2, en.y + en.h - 20, en.dead || en.vx > 0);
    }
    if (!en.dead) {
      if (en.mode === "flee" && frame % 12 < 6) {
        text(ctx, "!", Math.floor(en.x + 4 - camX), Math.floor(en.y - 12), 1, "#48e0ff", PAL.black);
      } else if (en.hesitate > 0 || en.alertT > 0) {
        const col = en.alertT > 0 ? PAL.red : PAL.goldL;
        text(ctx, "!", Math.floor(en.x + 4 - camX), Math.floor(en.y - 12), 1, col, PAL.black);
      }
    }
  }

  if (!((player.star > 0 || player.iFrames > 0) && frame % 6 < 2)) {
    const img = heroFrame();
    drawSpriteC(img, player.x + (player.w - img.width) / 2, player.y + player.h - img.height, player.face < 0 && !player.dead);
  }

  for (const pt of parts) { ctx.fillStyle = pt.col; ctx.fillRect(Math.floor(pt.x - camX), Math.floor(pt.y), pt.size, pt.size); }
  for (const pp of popups)
    text(ctx, pp.text, Math.floor(pp.x - camX - pp.text.length * 3), Math.floor(pp.y), 1, PAL.white, PAL.black);

  ctx.restore();
  drawHUD();
  if (state === PLAY && paused) drawPause();
  if (state === COMPLETE) drawComplete();
  if (state === OVER) drawOver();
  if (state === WIN) drawWin();
  if (state === PLAY && !paused && worldIx === 0 && hintT < 480 && !touchUIOn && !window.isPhoneUI) drawKeyHints();
}

function drawHUD() {
  ctx.fillStyle = "rgba(0,0,0,0.25)"; ctx.fillRect(0, 0, VW, 30);
  // player name: gold, drawn twice for a slightly bolder look, with change animation
  const nameStr = "PLAYER: " + playerName.slice(0, 12);
  const nameCol = nameFlash > 0 && Math.floor(nameFlash / 4) % 2 === 0 ? PAL.white : PAL.goldL;
  text(ctx, nameStr, 8, 4, 1, nameCol, PAL.black);
  text(ctx, nameStr, 8, 5, 1, nameCol);
  ctx.fillStyle = "rgba(255,239,173,0.35)";                 // separator under the name
  ctx.fillRect(8, 14, nameStr.length * 6 - 1, 1);
  if (nameFlash > 0) {                                      // gold sweep on change
    ctx.fillStyle = PAL.goldL;
    ctx.fillRect(8, 14, Math.max(1, Math.round((nameFlash / 50) * nameStr.length * 6)), 1);
    nameFlash--;
  }
  text(ctx, "SCORE " + String(score).padStart(6, "0"), 8, 17, 1, PAL.white, PAL.black);
  ctx.drawImage(COIN_F[Math.floor(frame / 7) % 4], 100, 15);
  text(ctx, "X" + String(coinCount).padStart(2, "0"), 112, 17, 1, PAL.goldL, PAL.black);
  text(ctx, "WORLD " + level.name, 150, 17, 1, PAL.white, PAL.black);
  const hurry = timeLeft < 60 && Math.floor(frame / 16) % 2 === 0;
  text(ctx, "TIME " + String(timeLeft).padStart(3, "0"), 232, 17, 1, hurry ? PAL.red : PAL.white, PAL.black);
  ctx.drawImage(HEAD_ICON, 320, 16);
  text(ctx, "X" + lives, 330, 17, 1, PAL.white, PAL.black);
  if (player.shield) ctx.drawImage(MINI_SHIELD, 346, 16);
  if (player.star > 0 && frame % 8 < 5) ctx.drawImage(MINI_STAR, 358, 16);
  // CHG button (opens the name-change popup) with a soft pulsing glow
  const pulse = 0.85 + 0.15 * Math.sin(frame / 48);         // 0.8s cycle
  const grow = 1 + Math.round(pulse);
  ctx.globalAlpha = 0.15 + 0.35 * pulse * pulse;
  ctx.fillStyle = PAL.goldL;
  ctx.fillRect(CHG.x - grow, CHG.y - grow, CHG.w + grow * 2, CHG.h + grow * 2);
  ctx.globalAlpha = 1;
  ctx.fillStyle = PAL.goldD; ctx.fillRect(CHG.x, CHG.y, CHG.w, CHG.h);
  ctx.fillStyle = PAL.goldL; ctx.fillRect(CHG.x + 1, CHG.y + 1, CHG.w - 2, CHG.h - 2);
  text(ctx, "CHG", CHG.x + 2, CHG.y + 4, 1, PAL.black);
  // scan-bridge popup (src/scan-bridge.js): "TEMPLATE SCANNED!" or the failure
  // text, centered under the bar; life ticks down here, 3s at 60fps.
  const sm = window.scanMessage;
  if (sm) {
    const w = sm.text.length * 6 - 1;
    const x = Math.floor((VW - w) / 2), y = 34;
    ctx.fillStyle = "rgba(0,0,0,0.55)"; ctx.fillRect(x - 3, y - 2, w + 6, 11);
    const col = sm.text.charAt(0) === "T" ? PAL.goldL : PAL.red;   // success vs failure
    text(ctx, sm.text, x, y, 1, col, PAL.black);
    if (--sm.life <= 0) window.scanMessage = null;
  }
  wsControllerDraw();   // src/ws-controller.js: ESP32 link dot, top-right
}

function keycap(x, y, w, label, arrow) {
  ctx.fillStyle = "rgba(15,15,18,0.55)"; ctx.fillRect(x, y, w, 15);
  ctx.fillStyle = "rgba(248,248,248,0.75)"; ctx.fillRect(x + 1, y + 1, w - 2, 13);
  ctx.fillStyle = "rgba(15,15,18,0.8)";
  if (arrow) {
    const cx = x + w / 2, cy = y + 7;
    for (let i = 0; i < 3; i++) {
      if (arrow === "L") ctx.fillRect(cx - 3 + i, cy - (3 - i), 1, (3 - i) * 2 + 1);
      if (arrow === "R") ctx.fillRect(cx + 3 - i, cy - (3 - i), 1, (3 - i) * 2 + 1);
      if (arrow === "U") ctx.fillRect(cx - (3 - i), cy - 3 + i, (3 - i) * 2 + 1, 1);
      if (arrow === "D") ctx.fillRect(cx - (3 - i), cy + 3 - i, (3 - i) * 2 + 1, 1);
    }
  } else text(ctx, label, x + Math.floor((w - label.length * 6) / 2) + 1, y + 4, 1, "rgba(15,15,18,0.8)");
}
function drawKeyHints() {
  const a = hintT > 400 ? 1 - (hintT - 400) / 80 : 1;
  ctx.globalAlpha = Math.max(0, a);
  keycap(10, VH - 26, 15, "", "L"); keycap(27, VH - 26, 15, "", "R");
  text(ctx, "MOVE", 46, VH - 21, 1, PAL.white, PAL.black);
  keycap(92, VH - 26, 42, "SPACE");
  text(ctx, "JUMP", 138, VH - 21, 1, PAL.white, PAL.black);
  keycap(176, VH - 26, 15, "P");
  text(ctx, "PAUSE", 195, VH - 21, 1, PAL.white, PAL.black);
  keycap(248, VH - 26, 15, "F");
  text(ctx, "FULLSCREEN", 267, VH - 21, 1, PAL.white, PAL.black);
  ctx.globalAlpha = 1;
}

function drawPause() {
  if (window.isPhoneUI) {
    ctx.fillStyle = "rgba(0,0,0,0.55)"; ctx.fillRect(0, 0, VW, VH);
    text(ctx, "PAUSED", Math.floor(VW / 2 - (6 * 6 - 1) * 3 / 2), 68, 3, PAL.white, PAL.black);
    const mLbl = "MUSIC: " + (muted ? "OFF" : "ON");
    text(ctx, mLbl, Math.floor(VW / 2 - (mLbl.length * 6 - 1) / 2), 112, 1, PAL.white, PAL.black);
    const rLbl = "TAP TO RESUME";
    text(ctx, rLbl, Math.floor(VW / 2 - (rLbl.length * 6 - 1) / 2), 138, 1, PAL.goldL, PAL.black);
    return;
  }
  ctx.fillStyle = "rgba(0,0,0,0.55)"; ctx.fillRect(0, 0, VW, VH);
  text(ctx, "PAUSED", VW / 2 - 21, 84, 3, PAL.white, PAL.black);
  text(ctx, "ARROWS / WASD - MOVE   SPACE - JUMP", VW / 2 - 118, 126, 1, PAL.white);
  text(ctx, "P / ESC - RESUME   M - MUSIC " + (muted ? "OFF" : "ON"), VW / 2 - 118, 138, 1, PAL.white);
  text(ctx, "F - FULLSCREEN", VW / 2 - 45, 150, 1, PAL.white);
  text(ctx, "PRESS P TO RESUME", VW / 2 - 57, 172, 1, PAL.goldL, PAL.black);
}

// --- mini preview of the next level, shown on the complete panel ---
const previewCache = {};
function levelPreview(ix) {
  if (previewCache[ix]) return previewCache[ix];
  const lv = LEVELS[ix];
  const c = document.createElement("canvas");
  c.width = lv.w * 2; c.height = 34;
  const g = c.getContext("2d");
  const th = lv.theme || "day";
  g.fillStyle = th === "underground" ? "#0b0e26" : th === "castle" ? "#18070b" : th === "sunset" ? "#c94b76" : PAL.sky;
  g.fillRect(0, 0, c.width, c.height);
  const grCol = th === "underground" ? "#3878a0" : th === "castle" ? "#707884" : th === "sunset" ? "#d87828" : PAL.grass;
  const brCol = th === "underground" ? "#386088" : th === "castle" ? "#585e68" : th === "sunset" ? "#c85820" : PAL.brick;
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < lv.w; x++) {
    const ch = (lv.rows[y] || "")[x] || ".";
    let col = null;
    if (ch === "#") col = grCol;
    else if (ch === "B") col = brCol;
    else if (ch === "?" || ch === "M" || ch === "!" || ch === "H") col = PAL.gold;
    else if (ch === "D" || ch === "I" || ch === "V") col = PAL.pipe;
    else if (ch === "o") col = PAL.goldD;
    else if (ch === "F") col = PAL.red;
    else if (ch === "P") col = PAL.white;
    else if (ch === "g") col = PAL.goomba;
    else if (ch === "k") col = PAL.cream;
    if (col) { g.fillStyle = col; g.fillRect(x * 2, y * 2, 2, 2); }
  }
  previewCache[ix] = c;
  return c;
}

function drawComplete() {
  ctx.fillStyle = "rgba(0,0,0,0.6)"; ctx.fillRect(0, 48, VW, 172);
  text(ctx, "LEVEL COMPLETE!", VW / 2 - 108, 56, 2, PAL.goldL, PAL.black);
  const congrats = "CONGRATULATIONS " + playerName + "!";
  text(ctx, congrats, Math.floor(VW / 2 - congrats.length * 3), 80, 1, PAL.white, PAL.black);
  text(ctx, "WORLD " + level.name + " CLEARED", VW / 2 - 76, 94, 1, PAL.white, PAL.black);
  text(ctx, "CLEAR BONUS +500", VW / 2 - 52, 108, 1, PAL.white, PAL.black);
  text(ctx, "TIME BONUS +" + flagAnim.timeBonus, VW / 2 - 52, 120, 1, PAL.white, PAL.black);
  text(ctx, "SCORE " + String(score).padStart(6, "0"), VW / 2 - 45, 134, 1, PAL.goldL, PAL.black);
  if (worldIx + 1 < LEVELS.length) {
    text(ctx, "NEXT: WORLD " + LEVELS[worldIx + 1].name, VW / 2 - 46, 148, 1, PAL.white, PAL.black);
    const pv = levelPreview(worldIx + 1);
    ctx.fillStyle = PAL.black;
    ctx.fillRect(VW / 2 - pv.width / 2 - 2, 158, pv.width + 4, 38);
    ctx.drawImage(pv, Math.floor(VW / 2 - pv.width / 2), 160);
  } else {
    text(ctx, "GET READY FOR THE FINALE!", VW / 2 - 85, 160, 1, PAL.goldL, PAL.black);
  }
  if (stateT > 40 && Math.floor(stateT / 20) % 2 === 0) {
    if (window.isPhoneUI) {
      const msg = worldIx + 1 < LEVELS.length ? "TAP FOR NEXT LEVEL" : "TAP FOR THE FINALE";
      text(ctx, msg, Math.floor(VW / 2 - (msg.length * 6 - 1) / 2), 204, 1, PAL.white, PAL.black);
    } else {
      text(ctx, worldIx + 1 < LEVELS.length ? "PRESS ENTER FOR NEXT LEVEL" : "PRESS ENTER FOR THE FINALE",
        VW / 2 - 96, 204, 1, PAL.white, PAL.black);
    }
  }
}
function drawOver() {
  ctx.fillStyle = "rgba(0,0,0,0.65)"; ctx.fillRect(0, 0, VW, VH);
  const big = playerName + " - GAME OVER";
  text(ctx, big, Math.floor(VW / 2 - big.length * 6), 66, 2, PAL.red, PAL.black);
  text(ctx, "SCORE " + String(score).padStart(6, "0"), VW / 2 - 45, 120, 1, PAL.white, PAL.black);
  text(ctx, "HIGH SCORE " + String(highScore).padStart(6, "0"), VW / 2 - 53, 134, 1, PAL.goldL, PAL.black);
  if (window.isPhoneUI) {
    if (Math.floor(stateT / 24) % 2 === 0) {
      const msg = "TAP TO TRY AGAIN";
      text(ctx, msg, Math.floor(VW / 2 - (msg.length * 6 - 1) / 2), 166, 1, PAL.white, PAL.black);
    }
    return;
  }
  text(ctx, "TIP: PRESS THE CHG BUTTON TO CHANGE YOUR NAME", VW / 2 - 152, 152, 1, "rgba(248,248,248,0.7)");
  if (Math.floor(stateT / 24) % 2 === 0) text(ctx, "PRESS ENTER TO TRY AGAIN", VW / 2 - 84, 176, 1, PAL.white, PAL.black);
}
function drawWin() {
  ctx.fillStyle = "rgba(0,0,0,0.6)"; ctx.fillRect(0, 0, VW, VH);
  for (const pt of parts) { ctx.fillStyle = pt.col; ctx.fillRect(Math.floor(pt.x), Math.floor(pt.y), pt.size, pt.size); }
  text(ctx, "YOU WIN!", VW / 2 - 55, 62, 3, PAL.goldL, PAL.black);
  text(ctx, playerName + " SAVED THE KINGDOM!", VW / 2 - 87, 102, 1, PAL.white, PAL.black);
  text(ctx, "FINAL SCORE " + String(score).padStart(6, "0"), VW / 2 - 52, 126, 1, PAL.white, PAL.black);
  text(ctx, "HIGH SCORE " + String(highScore).padStart(6, "0"), VW / 2 - 53, 140, 1, PAL.goldL, PAL.black);
  if (Math.floor(stateT / 24) % 2 === 0) {
    if (window.isPhoneUI) {
      const msg = "TAP FOR TITLE";
      text(ctx, msg, Math.floor(VW / 2 - (msg.length * 6 - 1) / 2), 172, 1, PAL.white, PAL.black);
    } else {
      text(ctx, "PRESS ENTER FOR TITLE", VW / 2 - 72, 172, 1, PAL.white, PAL.black);
    }
  }
}

function renderTitle() {
  // sky-blue -> purple gradient
  const grad = ctx.createLinearGradient(0, 0, 0, VH);
  grad.addColorStop(0, "#5c94fc");
  grad.addColorStop(0.55, "#7a6ce8");
  grad.addColorStop(1, "#4a2d8f");
  ctx.fillStyle = grad; ctx.fillRect(0, 0, VW, VH);

  // twinkling stars
  for (let i = 0; i < 46; i++) {
    const sx = (i * 97 + (i * i * 31) % 53) % VW;
    const sy = (i * 41 + (i % 7) * 13) % 150;
    const a = 0.25 + 0.75 * Math.abs(Math.sin(frame / 18 + i * 1.7));
    ctx.globalAlpha = a;
    ctx.fillStyle = i % 5 === 0 ? "#ffe9a0" : "#ffffff";
    const sz = i % 8 === 0 ? 2 : 1;
    ctx.fillRect(sx, sy, sz, sz);
  }
  ctx.globalAlpha = 1;

  const gx = 15 * T;
  for (let i = 0; i < 6; i++) {                    // parallax hills + clouds
    const img = i % 2 ? HILL_SMALL : HILL_BIG;
    ctx.drawImage(img, 20 + i * 120 - Math.floor(frame * 0.1) % 120, gx - img.height);
  }
  for (let i = 0; i < 5; i++)
    ctx.drawImage(CLOUD, ((i * 140 + 20 - Math.floor(frame * 0.15)) % 700 + 700) % 700 - 40, 120 + (i % 3) * 26);
  for (let i = 0; i < 7; i++) ctx.drawImage(BUSH, i * 100 - 30, gx - 15);
  for (let x = 0; x < VW; x += T) {
    ctx.drawImage(TILES.groundTop, x, gx);
    ctx.drawImage(TILES.groundFill, x, gx + T);
  }

  // giant bouncing logo, letter by letter
  const logo = "PIXEL HERO";
  for (let i = 0; i < logo.length; i++) {
    const ly = 10 + Math.round(Math.sin(frame / 13 + i * 0.55) * 3);
    text(ctx, logo[i], 96 + i * 30, ly, 5, PAL.goldL, "#2a1050");
  }
  text(ctx, "A 16-BIT PLATFORMER", VW / 2 - 57, 53, 1, PAL.white, PAL.black);

  if (window.isPhoneUI) {
    const hImg = HERO_SET.idle;
    const hH = 78;
    const hW = Math.round(hImg.width * (hH / hImg.height));
    const hX = Math.round(156 - hW / 2);
    const hY = Math.floor(gx - hH + Math.sin(frame / 30) * 2);
    ctx.fillStyle = "rgba(0,0,0,0.32)";
    ctx.fillRect(hX + 4, gx - 2, Math.max(12, hW - 8), 3);
    ctx.drawImage(hImg, hX, hY, hW, hH);
    const heroLbl = (typeof HERO_ROSTER !== "undefined" && HERO_ROSTER[CharacterData.hero])
      ? HERO_ROSTER[CharacterData.hero].label : "HERO";
    text(ctx, heroLbl, Math.round(156 - (heroLbl.length * 6 - 1) / 2), gx + 8, 1, PAL.goldL, PAL.black);

    const mType = MonsterData.type === "koopa" ? "koopa" : "goomba";
    const mSet = MONSTER_SPRITES[mType] || MONSTER_SPRITES.goomba || {};
    const mWalk = mSet.walk || GOOMBA_F;
    const mImg = mWalk[Math.floor(frame / 12) % mWalk.length];
    const mH = mType === "koopa" ? 66 : 56;
    const mW = Math.round(mImg.width * (mH / mImg.height));
    const mX = Math.round(324 - mW / 2);
    const mY = Math.floor(gx - mH + Math.sin(frame / 30 + Math.PI) * 2);
    ctx.fillStyle = "rgba(0,0,0,0.32)";
    ctx.fillRect(mX + 6, gx - 2, Math.max(12, mW - 12), 3);
    ctx.drawImage(mImg, mX, mY, mW, mH);
    const monLbl = mType === "koopa" ? "KOOPA" : "GOOMBA";
    text(ctx, monLbl, Math.round(324 - (monLbl.length * 6 - 1) / 2), gx + 8, 1, PAL.goldL, PAL.black);

    text(ctx, "TAP TO SWAP", 208, gx + 20, 1, "rgba(255,255,255,0.65)", PAL.black);
    return;
  }

  const bob = Math.sin(frame / 30) * 2;            // hero cameo (left ground, below MODE button)
  const cameo = HERO_SET.idle;
  const cameoH = 54;
  const cameoW = Math.round(cameo.width * (cameoH / cameo.height));
  ctx.drawImage(cameo, Math.round(50 - cameoW / 2), Math.floor(gx - cameoH + bob), cameoW, cameoH);

  if (touchUIOn) {
    const tapA = 0.55 + 0.45 * Math.abs(Math.sin(frame / 22));
    ctx.globalAlpha = tapA;
    text(ctx, "TAP TO PLAY", 182, 176, 1, PAL.goldL, PAL.black);
    ctx.globalAlpha = 1;
    text(ctx, "ON-SCREEN: MOVE + JUMP + PAUSE", 125, 188, 1, PAL.white, PAL.black);
    text(ctx, "STOMP +200  COIN +100  TIME +500", 100, 200, 1, PAL.white, PAL.black);
    text(ctx, "HIGH SCORE " + String(highScore).padStart(6, "0"), 164, 214, 1, PAL.goldL, PAL.black);
  } else {
    text(ctx, "CONTROLS", 191, 176, 1, PAL.goldL, PAL.black);
    text(ctx, "ARROWS/WASD: MOVE   SPACE: JUMP", 122, 188, 1, PAL.white, PAL.black);
    text(ctx, "STOMP +200  COIN +100  TIME +500", 100, 200, 1, PAL.white, PAL.black);
    text(ctx, "P: PAUSE  M: MUSIC  F: FULLSCREEN", 100, 210, 1, PAL.white, PAL.black);
    text(ctx, "HIGH SCORE " + String(highScore).padStart(6, "0"), 164, 222, 1, PAL.goldL, PAL.black);
  }
  ctx.fillStyle = "rgba(0,0,0,0.35)"; ctx.fillRect(0, VH - 16, VW, 16);
  text(ctx, "MUSHROOM: 1UP   STAR: INVINCIBLE   SHIELD: BLOCKS A HIT", VW / 2 - 165, VH - 11, 1, PAL.white, PAL.black);

  drawPreviewPanel();   // live hero + monster preview (bottom-right, above powerup bar)
}

// ------------------------------------------------------------------ main loop
// tiny console/testing handle
window.G = {
  get player() { return player; }, get state() { return state; }, set state(v) { state = v; },
  get paused() { return paused; }, set paused(v) { paused = v; },
  get muted() { return muted; }, set muted(v) { muted = !!v; },
  get lives() { return lives; }, set lives(v) { lives = v; },
  get score() { return score; }, get highScore() { return highScore; },
  get coins() { return coinCount; },
  get timeLeft() { return timeLeft; }, set timeLeft(v) { timeLeft = v; },
  get stateT() { return stateT; },
  get camX() { return camX; },
  get enemies() { return enemies; }, get items() { return items; }, get plants() { return plants; },
  get platforms() { return platforms; }, get podoboos() { return podoboos; },
  get grid() { return grid; }, get keys() { return keys; }, get flag() { return flag; },
  get level() { return level; }, get jumpEdge() { return jumpEdge; }, set jumpEdge(v) { jumpEdge = v; },
  get playerName() { return playerName; }, set playerName(v) { playerName = v; },
  get namePopupOpen() { return namePopupOpen; },
  start: startGame, load: loadLevel,
  beginFromTitle, openNamePopup, toggleFullscreen, touchTogglePause, onEnter, fitScreen,
  goTitle() {
    paused = false;
    namePopupOpen = false;
    nameModal.classList.add("hidden");
    for (const k of Object.keys(keys)) keys[k] = false;
    jumpEdge = false;
    loadLevel(0);
    state = TITLE;
    stateT = 0;
    SFX.pause();
  },
  toggleMute() {
    initAudio();
    muted = !muted;
    if (!muted) { SFX.pause(); musicReset(); }
  },
};
let last = 0, accum = 0;
function frameLoop(t) {
  requestAnimationFrame(frameLoop);
  if (!last) last = t;
  let dt = (t - last) / 1000; last = t;
  if (dt > 0.1) dt = 0.1;
  accum += dt;
  while (accum >= STEP) { update(); accum -= STEP; }
  render();
}
loadLevel(0);
state = TITLE;
requestAnimationFrame(frameLoop);
