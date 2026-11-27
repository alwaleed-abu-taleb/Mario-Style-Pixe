"use strict";
// ------------------------------------------------------------------ character data
// Data-driven hero appearance supporting multiple roster heroes (Luma, Zephyr, Sage).
// applyCharacterData() re-bakes HERO_SET, HERO_G (star flash), and HEAD_ICON
// from CharacterData.hero + CharacterData.colors; character-data.js loads after
// assets.js & hero-sprites.js and before color-picker.js & game.js.
const CharacterData = {
  type: "hero",
  hero: "hero",
  colors: {
    head: "#f8c090",
    hair: "#4a3728",
    body: "#3498db",
    legs: "#2c3e50",
    belt: "#fcc000",
    shoes: "#d03028"
  }
};

// Auto-shading helpers so every user-chosen or camera-scanned color gets
// harmonious shadow and highlight tones automatically.
function parseHex(hex) {
  const m = typeof hex === "string" ? hex.replace("#", "") : "";
  if (m.length !== 6) return [128, 128, 128];
  return [parseInt(m.slice(0, 2), 16), parseInt(m.slice(2, 4), 16), parseInt(m.slice(4, 6), 16)];
}
function toHex(r, g, b) {
  const c = v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
  return "#" + c(r) + c(g) + c(b);
}
function shadeHex(hex, factor) {
  const [r, g, b] = parseHex(hex);
  return toHex(r * factor, g * factor, b * factor);
}
function liftHex(hex, amount) {
  const [r, g, b] = parseHex(hex);
  return toHex(r + (255 - r) * amount, g + (255 - g) * amount, b + (255 - b) * amount);
}

function buildRosterPal(c) {
  return {
    O: "#181624",
    Z: "#f8f8f8",
    S: c.head, s: shadeHex(c.head, 0.80),
    H: c.hair, h: shadeHex(c.hair, 0.72), u: liftHex(c.hair, 0.28),
    W: c.body, w: shadeHex(c.body, 0.72), L: liftHex(c.body, 0.28),
    R: c.legs, r: shadeHex(c.legs, 0.70),
    F: c.shoes, f: shadeHex(c.shoes, 0.70), g: liftHex(c.shoes, 0.26),
    Y: c.belt || "#fcc000", y: "#d88628",
  };
}

let HERO_SET = null;

function applyCharacterData(data) {
  const d = data || CharacterData;
  const heroKey = (d.hero && typeof HERO_ROSTER !== "undefined" && HERO_ROSTER[d.hero]) ? d.hero : "hero";
  const roster = typeof HERO_ROSTER !== "undefined" ? HERO_ROSTER[heroKey] : null;
  const c = Object.assign({}, roster ? roster.defaults : {}, d.colors || {});

  if (roster) {
    const pal = buildRosterPal(c);
    const fr = roster.frames;
    HERO_SET = {
      idle: bakeMap(fr.idle, pal),
      run1: bakeMap(fr.run1, pal),
      run2: bakeMap(fr.run2, pal),
      run3: bakeMap(fr.run3, pal),
      jump: bakeMap(fr.jump, pal),
      fall: bakeMap(fr.fall, pal),
    };
    const starPal = buildRosterPal({
      head: "#fff0c0", hair: "#f8d020", body: "#fff8b0", legs: "#e0a800", shoes: "#ffffff", belt: "#ffffff",
    });
    HERO_G = {
      idle: bakeMap(fr.idle, starPal),
      run1: bakeMap(fr.run1, starPal),
      run2: bakeMap(fr.run2, starPal),
      run3: bakeMap(fr.run3, starPal),
      jump: bakeMap(fr.jump, starPal),
      fall: bakeMap(fr.fall, starPal),
    };
    // Update HUD mini head icon from the top portion of the active hero's idle sprite
    HEAD_ICON = bake(9, 9, ctx => {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(HERO_SET.idle, 0, 0, HERO_SET.idle.width, Math.min(18, HERO_SET.idle.height), 0, 0, 9, 9);
    });
  } else {
    const pal = Object.assign({}, PAL, {
      skin: c.head, hair: c.hair, tank: c.body, red: c.legs, shoes: c.shoes,
    });
    HERO_SET = bakeHeroSet(pal);
    HERO_G = bakeHeroSet(PAL_GOLD);
  }
  return HERO_SET;
}
applyCharacterData(CharacterData);

// ------------------------------------------------------------------ monster data
// Data-driven enemy appearance, mirroring the hero interface above. Each kind
// keeps its own color state; applyMonsterData() re-bakes that kind's frames
// into MONSTER_SPRITES. Kinds absent from MONSTER_SPRITES fall back to the
// default sprites in game.js.
const MonsterData = {
  type: "goomba",                    // "goomba" | "koopa"
  colors: { body: PAL.goomba, face: PAL.face, dark: PAL.goombaD, eyes: PAL.black },
};

// current color state per kind, seeded from PAL (applyMonsterData merges into it)
let MONSTER_PALETTES = {
  goomba: { body: PAL.goomba, face: PAL.face,  dark: PAL.goombaD, eyes: PAL.black },
  koopa:  { body: PAL.koopa,  face: PAL.cream, dark: PAL.koopaD,  eyes: PAL.black },
};

// baked frames per kind: goomba { walk:[2], sq }, koopa { walk:[2] }
let MONSTER_SPRITES = {};

function bakeMonsterKind(kind) {
  const c = MONSTER_PALETTES[kind];
  if (kind === "goomba") {
    const pal = { B: c.body, C: c.face, D: c.dark, K: c.eyes, W: PAL.white };
    MONSTER_SPRITES.goomba = {
      walk: GOOMBA_WALK.map(m => bakeMap(m, pal)),
      sq:   bakeMap(GOOMBA_SQ_MAP, pal),
    };
  } else {
    const pal = { Y: c.face, G: c.body, g: c.dark, K: c.eyes, C: PAL.rim, W: PAL.white };
    MONSTER_SPRITES.koopa = {
      walk: [ bakeMap(KOOPA_TOP.concat(KOOPA_LEGS[0]), pal),
              bakeMap(KOOPA_TOP.concat(KOOPA_LEGS[1]), pal) ],
    };
  }
}

function applyMonsterData(data) {
  const type = data && data.type === "koopa" ? "koopa" : "goomba";
  const incoming = (data && data.colors) || {};
  Object.assign(MONSTER_PALETTES[type], incoming);
  bakeMonsterKind(type);
  if (data && data.syncBoth) {
    const other = type === "goomba" ? "koopa" : "goomba";
    Object.assign(MONSTER_PALETTES[other], incoming);
    bakeMonsterKind(other);
  }
  return MONSTER_SPRITES[type];
}
applyMonsterData(MonsterData);   // goomba live with default colors; koopa stays on defaults
