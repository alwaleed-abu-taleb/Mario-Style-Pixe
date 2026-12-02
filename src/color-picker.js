"use strict";
// ------------------------------------------------------------------ color picker
// Title-screen hero + monster customizer & hero roster switcher (state === TITLE).
// Left column (HERO):    HEAD / HAIR / BODY / LEGS / SHOES
// Right column (MONSTER): BODY / FACE / TRIM / EYES
// Hero switcher button (< LUMA > / < ZEPHYR > / < SAGE >) sits under the left
// hero cameo (x=6, y=241) and clicking the hero cameo or preview hero also cycles.
// Clicking the monster inside the bottom-right preview panel cycles Goomba <-> Koopa.

const PICKER_COLORS = {
  head:  ["#f8c090", "#ffd5b0", "#f8c840", "#c8803a", "#8b4513", "#f0e0c8", "#ffe4b5", "#deb887", "#8d5524", "#4a2512"],
  hair:  ["#1e889a", "#e84550", "#4e4c92", "#1c1a20", "#4a3728", "#8b4513", "#f8d060", "#2ecc71", "#c0c0c0", "#ffffff"],
  body:  ["#f8c43c", "#1f263e", "#b83834", "#f0f0f0", "#3498db", "#e74c3c", "#2ecc71", "#9b59b6", "#1abc9c", "#e67e22"],
  legs:  ["#183a62", "#2c4c80", "#3e466e", "#2c3e50", "#d03028", "#27ae60", "#8e44ad", "#1a252f", "#196f3d", "#6c3483"],
  shoes: ["#d03028", "#22b8c4", "#8e4a26", "#f39c12", "#1c1a20", "#f0f0f0", "#3498db", "#2ecc71", "#9b59b6", "#e67e22"],
};
const MONSTER_PICKER_COLORS = {
  body: ["#a04810", "#30b030", "#e74c3c", "#8e44ad", "#2980b9", "#d35400", "#16a085", "#c0392b", "#f39c12", "#2c3e50"],
  face: ["#ffd9a0", "#f8e080", "#f0e0c8", "#ffeaa7", "#fab1a0", "#81ecec", "#a29bfe", "#dfe6e9", "#fdcb6e", "#55efc4"],
  dark: ["#6c2808", "#146614", "#7f1d1d", "#4a1d6e", "#154360", "#78281f", "#0b5345", "#4a235a", "#7e5109", "#17202a"],
  eyes: ["#0f0f12", "#d03028", "#f8d820", "#48e0ff", "#7ce050", "#ff6ec7", "#ffffff", "#8e44ad", "#ff8c1a", "#1abc9c"],
};

const PART_ORDER = ["head", "hair", "body", "legs", "shoes"];
const PART_LABELS = { head: "HEAD", hair: "HAIR", body: "BODY", legs: "LEGS", shoes: "SHOES" };

const MPART_ORDER = ["body", "face", "dark", "eyes"];
const MPART_LABELS = { body: "BODY", face: "FACE", dark: "TRIM", eyes: "EYES" };

const LS_KEY_PFX = "pixelhero_colors_";
const LS_HERO_KEY = "pixelhero_hero";
const LS_MKEY = "pixelhero_monster_colors";

// ---- layout (internal 480x272 resolution) ------------------------------
// Left column: HERO picker (5 rows, x=4..66, y=52..148), flyout at x=68..104
const CP_PANEL_X = 4, CP_PANEL_Y = 52, CP_PANEL_W = 62, CP_PANEL_H = 96;
const CP_BOX_X = 8, CP_BOX = 12, CP_ROW_PITCH = 16, CP_ROW_Y = 66;
const CP_LABEL_X = 25;
const CP_CELL = 13, CP_CELL_X = 72, CP_CELL_Y = 58, CP_CELL_DX = 16, CP_CELL_DY = 17;

// Right column: MONSTER picker (4 rows, x=414..476, y=52..148), flyout at x=376..412
const MCP_PANEL_X = 414, MCP_PANEL_W = 62;
const MCP_BOX_X = 418, MCP_BOX = 14, MCP_ROW_PITCH = 19, MCP_ROW_Y = 70, MCP_LABEL_X = 438;
const MCP_FLY_X = 376, MCP_CELL_X = 380;

// Hero switcher button below left cameo (sits cleanly on dirt above the y=256 powerup bar)
const HERO_SW_BTN = { x: 6, y: 241, w: 86, h: 13 };

const CP_HIT_PAD = 2;                 // grow boxes + labels into tappable rows

let cpTarget = null;                  // "hero" | "monster" | null
let cpPart = null;                    // currently open part key, or null
let cpHover = null;                   // { side, kind, i }
let cpFlash = 0;                      // apply-feedback pulse, in frames
let cpT = 0;                          // local frame counter
let cpLoopOn = false;

// ---- persistence -------------------------------------------------------
function loadHeroColors(heroKey) {
  const roster = typeof HERO_ROSTER !== "undefined" && HERO_ROSTER[heroKey];
  const base = roster ? roster.defaults : CharacterData.colors;
  Object.assign(CharacterData.colors, base);
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(LS_KEY_PFX + heroKey)); } catch (e) {}
  if (saved && typeof saved === "object") {
    for (const part of PART_ORDER) {
      const v = saved[part];
      if (typeof v === "string" && PICKER_COLORS[part].indexOf(v.toLowerCase()) >= 0)
        CharacterData.colors[part] = v.toLowerCase();
    }
  }
}

function loadColors() {
  try {
    const h = localStorage.getItem(LS_HERO_KEY);
    if (h && typeof HERO_ROSTER !== "undefined" && HERO_ROSTER[h]) CharacterData.hero = h;
  } catch (e) {}
  loadHeroColors(CharacterData.hero);

  let msaved = null;
  try { msaved = JSON.parse(localStorage.getItem(LS_MKEY)); } catch (e) {}
  if (msaved && typeof msaved === "object") {
    let anyM = false;
    for (const part of MPART_ORDER) {
      const v = msaved[part];
      if (typeof v === "string" && MONSTER_PICKER_COLORS[part].indexOf(v.toLowerCase()) >= 0) {
        MonsterData.colors[part] = v.toLowerCase();
        anyM = true;
      }
    }
    if (msaved.type === "koopa" || msaved.type === "goomba") MonsterData.type = msaved.type;
    if (anyM) {
      MonsterData.syncBoth = true;
      applyMonsterData(MonsterData);
    }
  }
}
function saveColors() {
  try {
    localStorage.setItem(LS_HERO_KEY, CharacterData.hero);
    localStorage.setItem(LS_KEY_PFX + CharacterData.hero, JSON.stringify({
      head: CharacterData.colors.head, hair: CharacterData.colors.hair,
      body: CharacterData.colors.body, legs: CharacterData.colors.legs,
      shoes: CharacterData.colors.shoes,
    }));
  } catch (e) {}
}
function saveMonsterColors() {
  try {
    localStorage.setItem(LS_MKEY, JSON.stringify({
      type: MonsterData.type,
      body: MonsterData.colors.body, face: MonsterData.colors.face,
      dark: MonsterData.colors.dark, eyes: MonsterData.colors.eyes,
    }));
  } catch (e) {}
}

// restore saved hero & colors before game.js renders its first title frame
loadColors();
applyCharacterData(CharacterData);

// ---- canvas + input ----------------------------------------------------
const cpCanvas = document.getElementById("game");

function cpRectHit(p, x, y, w, h) {
  return p.x >= x && p.x <= x + w && p.y >= y && p.y <= y + h;
}
function cpRowHit(p, i) {                    // hero row: box + label
  const ry = CP_ROW_Y + i * CP_ROW_PITCH - CP_HIT_PAD;
  return cpRectHit(p, CP_PANEL_X, ry, CP_PANEL_W, CP_BOX + CP_HIT_PAD * 2);
}
function mcpRowHit(p, i) {                   // monster row: box + label
  const ry = MCP_ROW_Y + i * MCP_ROW_PITCH - CP_HIT_PAD;
  return cpRectHit(p, MCP_PANEL_X, ry, MCP_PANEL_W, MCP_BOX + CP_HIT_PAD * 2);
}
function cpCellPos(j, side) {
  const baseX = side === "monster" ? MCP_CELL_X : CP_CELL_X;
  return {
    x: baseX + (j % 2) * CP_CELL_DX,
    y: CP_CELL_Y + Math.floor(j / 2) * CP_CELL_DY,
  };
}
function cpCellHit(p, j, side) {             // palette cell + padding
  const pos = cpCellPos(j, side);
  return cpRectHit(p, pos.x - CP_HIT_PAD, pos.y - CP_HIT_PAD, CP_CELL + CP_HIT_PAD * 2, CP_CELL + CP_HIT_PAD * 2);
}
function cpHeroSwitchHit(p) {
  return cpRectHit(p, HERO_SW_BTN.x - CP_HIT_PAD, HERO_SW_BTN.y - CP_HIT_PAD, HERO_SW_BTN.w + CP_HIT_PAD * 2, HERO_SW_BTN.h + CP_HIT_PAD * 2) ||
         cpRectHit(p, 22, 184, 56, 56) ||
         cpRectHit(p, 342, 155, 66, 100);
}
// Monster sprite box inside the bottom-right preview panel (tappable to toggle Goomba <-> Koopa)
function cpMonsterPreviewHit(p) {
  return cpRectHit(p, 412, 155, 64, 100);
}

function cpCycleHero(dir) {
  if (typeof HERO_ORDER === "undefined") return;
  const idx = HERO_ORDER.indexOf(CharacterData.hero);
  const next = HERO_ORDER[(idx + (dir || 1) + HERO_ORDER.length) % HERO_ORDER.length];
  CharacterData.hero = next;
  loadHeroColors(next);
  applyCharacterData(CharacterData);
  try { localStorage.setItem(LS_HERO_KEY, next); } catch (e) {}
  cpFlash = 26;
  SFX.power();
}

function cpApply(part, color) {
  CharacterData.colors[part] = color;
  applyCharacterData(CharacterData);        // re-bake HERO_SET -> title hero updates live
  saveColors();
  cpFlash = 26;
  SFX.coin();
}
function mcpApply(part, color) {
  MonsterData.colors[part] = color;
  MonsterData.syncBoth = true;
  applyMonsterData(MonsterData);            // re-bake both goomba & koopa sprites live
  saveMonsterColors();
  cpFlash = 26;
  SFX.coin();
}

function cpClick(e) {
  if (window.gameState !== 0) { cpPart = null; cpTarget = null; return; }
  initAudio();
  const p = canvasPoint(e);
  if (window.isPhoneUI) {
    if (window.WebcamAPI && window.WebcamAPI.getState() !== "idle") return;
    if (cpRectHit(p, 108, 148, 96, 114)) {
      cpCycleHero(1);
      if (window.syncPhoneCustomizer) window.syncPhoneCustomizer();
    } else if (cpRectHit(p, 276, 158, 96, 104)) {
      MonsterData.type = MonsterData.type === "koopa" ? "goomba" : "koopa";
      MonsterData.syncBoth = true;
      applyMonsterData(MonsterData);
      saveMonsterColors();
      SFX.pause();
      if (window.syncPhoneCustomizer) window.syncPhoneCustomizer();
    }
    return;
  }
  // Hero roster switcher works in both manual and camera modes
  if (cpHeroSwitchHit(p)) {
    const dir = (cpRectHit(p, HERO_SW_BTN.x, HERO_SW_BTN.y, 18, HERO_SW_BTN.h)) ? -1 : 1;
    cpCycleHero(dir);
    return;
  }
  if (window.gameMode === "camera") { cpPart = null; cpTarget = null; return; }
  if (cpPart && cpTarget) {                 // palette open: cells take priority
    const pal = cpTarget === "monster" ? MONSTER_PICKER_COLORS[cpPart] : PICKER_COLORS[cpPart];
    for (let j = 0; j < 10; j++) {
      if (cpCellHit(p, j, cpTarget)) {
        if (cpTarget === "monster") mcpApply(cpPart, pal[j]);
        else cpApply(cpPart, pal[j]);
        return;
      }
    }
  }
  // Check hero rows
  for (let i = 0; i < PART_ORDER.length; i++) {
    if (cpRowHit(p, i)) {
      const part = PART_ORDER[i];
      if (cpTarget === "hero" && cpPart === part) { cpPart = null; cpTarget = null; }
      else { cpTarget = "hero"; cpPart = part; }
      SFX.pause();
      return;
    }
  }
  // Check monster rows
  for (let i = 0; i < MPART_ORDER.length; i++) {
    if (mcpRowHit(p, i)) {
      const part = MPART_ORDER[i];
      if (cpTarget === "monster" && cpPart === part) { cpPart = null; cpTarget = null; }
      else { cpTarget = "monster"; cpPart = part; }
      SFX.pause();
      return;
    }
  }
  // Clicking the monster inside the preview panel toggles Goomba <-> Koopa preview
  if (cpMonsterPreviewHit(p)) {
    MonsterData.type = MonsterData.type === "koopa" ? "goomba" : "koopa";
    MonsterData.syncBoth = true;
    applyMonsterData(MonsterData);
    saveMonsterColors();
    SFX.pause();
    return;
  }
  cpPart = null; cpTarget = null;           // clicked outside: close
}
cpCanvas.addEventListener("click", cpClick);

function cpMove(e) {
  if (window.gameState !== 0 || window.isPhoneUI) { cpHover = null; return; }
  const p = canvasPoint(e);
  cpHover = null;
  if (cpHeroSwitchHit(p)) {
    cpHover = { side: "hero", kind: "hswitch", i: 0 };
  } else if (window.gameMode !== "camera") {
    if (cpPart && cpTarget) {
      for (let j = 0; j < 10; j++)
        if (cpCellHit(p, j, cpTarget)) { cpHover = { side: cpTarget, kind: "cell", i: j }; break; }
    }
    if (!cpHover) {
      for (let i = 0; i < PART_ORDER.length; i++)
        if (cpRowHit(p, i)) { cpHover = { side: "hero", kind: "swatch", i: i }; break; }
    }
    if (!cpHover) {
      for (let i = 0; i < MPART_ORDER.length; i++)
        if (mcpRowHit(p, i)) { cpHover = { side: "monster", kind: "swatch", i: i }; break; }
    }
    if (!cpHover && cpMonsterPreviewHit(p)) {
      cpHover = { side: "monster", kind: "mtype", i: 0 };
    }
  }
  cpCanvas.style.cursor = cpHover ? "pointer" : "default";
}
cpCanvas.addEventListener("mousemove", cpMove);

// ---- drawing -----------------------------------------------------------
function cpPanel(x, y, w, h) {               // dark translucent backing, keycap-style
  ctx.fillStyle = "rgba(15,15,18,0.55)"; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = "rgba(255,255,255,0.18)"; ctx.fillRect(x, y, w, 1);
  ctx.fillStyle = "rgba(0,0,0,0.45)";   ctx.fillRect(x, y + h - 1, w, 1);
}
function cpOutline(x, y, w, h, col) {        // 1px box outline one pixel out
  ctx.fillStyle = col;
  ctx.fillRect(x - 1, y - 1, w + 2, 1);
  ctx.fillRect(x - 1, y + h, w + 2, 1);
  ctx.fillRect(x - 1, y - 1, 1, h + 2);
  ctx.fillRect(x + w, y - 1, 1, h + 2);
}

function drawHeroSwitcher() {
  const b = HERO_SW_BTN;
  const label = (typeof HERO_ROSTER !== "undefined" && HERO_ROSTER[CharacterData.hero])
    ? HERO_ROSTER[CharacterData.hero].label : "LUMA";
  const txt = "< " + label + " >";
  ctx.fillStyle = PAL.goldD; ctx.fillRect(b.x, b.y, b.w, b.h);
  ctx.fillStyle = PAL.goldL; ctx.fillRect(b.x + 1, b.y + 1, b.w - 2, b.h - 2);
  if (cpHover && cpHover.kind === "hswitch") cpOutline(b.x, b.y, b.w, b.h, PAL.white);
  text(ctx, txt, b.x + Math.floor((b.w - (txt.length * 6 - 1)) / 2), b.y + 3, 1, PAL.black);
}

function drawSwatchColumn(side, panelX, panelW, title, titleX, boxX, boxSz, rowY, rowPitch, labelX, order, labels, colorsObj) {
  cpPanel(panelX, CP_PANEL_Y, panelW, CP_PANEL_H);
  text(ctx, title, titleX, CP_PANEL_Y + 4, 1, PAL.goldL, PAL.black);
  for (let i = 0; i < order.length; i++) {
    const part = order[i];
    const bx = boxX, by = rowY + i * rowPitch;
    text(ctx, labels[part], labelX, by + Math.floor((boxSz - 7) / 2), 1, PAL.white, PAL.black);
    ctx.fillStyle = PAL.black;
    ctx.fillRect(bx - 1, by - 1, boxSz + 2, boxSz + 2);
    ctx.fillStyle = colorsObj[part];
    ctx.fillRect(bx, by, boxSz, boxSz);
    ctx.fillStyle = "rgba(255,255,255,0.3)";
    ctx.fillRect(bx, by, boxSz, 1);
    if (cpTarget === side && cpPart === part) {
      cpOutline(bx, by, boxSz, boxSz, PAL.gold);
      if (cpFlash > 0) {
        ctx.globalAlpha = (cpFlash / 26) * 0.5;
        ctx.fillStyle = PAL.goldL;
        ctx.fillRect(bx - 3, by - 3, boxSz + 6, boxSz + 6);
        ctx.globalAlpha = 1;
      }
    } else if (cpHover && cpHover.side === side && cpHover.kind === "swatch" && cpHover.i === i) {
      cpOutline(bx, by, boxSz, boxSz, PAL.white);
    }
  }
}

function drawColorPicker() {
  if (window.gameState !== 0 || window.isPhoneUI) { cpPart = null; cpTarget = null; window.cpPaletteOpen = false; return; }
  drawHeroSwitcher();
  if (window.gameMode === "camera") { cpPart = null; cpTarget = null; window.cpPaletteOpen = false; return; }
  window.cpPaletteOpen = cpPart !== null;
  cpT++; if (cpFlash > 0) cpFlash--;

  // Left: HERO color picker (5 parts: HEAD, HAIR, BODY, LEGS, SHOES)
  drawSwatchColumn("hero", CP_PANEL_X, CP_PANEL_W, "HERO", 22, CP_BOX_X, CP_BOX, CP_ROW_Y, CP_ROW_PITCH, CP_LABEL_X, PART_ORDER, PART_LABELS, CharacterData.colors);

  // Right: MONSTER color picker (4 parts: BODY, FACE, TRIM, EYES)
  drawSwatchColumn("monster", MCP_PANEL_X, MCP_PANEL_W, "MONSTER", 424, MCP_BOX_X, MCP_BOX, MCP_ROW_Y, MCP_ROW_PITCH, MCP_LABEL_X, MPART_ORDER, MPART_LABELS, MonsterData.colors);

  // 2x5 palette flyout beside the active column
  if (cpPart && cpTarget) {
    const flyX = cpTarget === "monster" ? MCP_FLY_X : 68;
    const pal = cpTarget === "monster" ? MONSTER_PICKER_COLORS[cpPart] : PICKER_COLORS[cpPart];
    const curCol = cpTarget === "monster" ? MonsterData.colors[cpPart] : CharacterData.colors[cpPart];
    cpPanel(flyX, CP_PANEL_Y, 36, CP_PANEL_H);
    for (let j = 0; j < 10; j++) {
      const pos = cpCellPos(j, cpTarget);
      const cx = pos.x, cy = pos.y;
      ctx.fillStyle = PAL.black;
      ctx.fillRect(cx - 1, cy - 1, CP_CELL + 2, CP_CELL + 2);
      ctx.fillStyle = pal[j];
      ctx.fillRect(cx, cy, CP_CELL, CP_CELL);
      ctx.fillStyle = "rgba(255,255,255,0.3)";
      ctx.fillRect(cx, cy, CP_CELL, 1);
      const selected = pal[j] === curCol;
      if (selected) cpOutline(cx, cy, CP_CELL, CP_CELL, PAL.goldL);
      else if (cpHover && cpHover.side === cpTarget && cpHover.kind === "cell" && cpHover.i === j)
        cpOutline(cx, cy, CP_CELL, CP_CELL, PAL.white);
    }
  }
}

function cpFrame() { requestAnimationFrame(cpFrame); drawColorPicker(); }
function cpStart() { if (cpLoopOn) return; cpLoopOn = true; requestAnimationFrame(cpFrame); }
addEventListener("DOMContentLoaded", cpStart);

window.ColorPickerAPI = {
  PICKER_COLORS,
  MONSTER_PICKER_COLORS,
  PART_ORDER,
  PART_LABELS,
  MPART_ORDER,
  MPART_LABELS,
  cycleHero: cpCycleHero,
  applyHero: cpApply,
  applyMonster: mcpApply,
  saveHero: saveColors,
  saveMonster: saveMonsterColors,
};
