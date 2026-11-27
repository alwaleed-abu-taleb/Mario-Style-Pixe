"use strict";
// ------------------------------------------------------------------ character data
// Data-driven hero appearance. applyCharacterData() re-bakes the hero sprite
// set from a color table; game.js consumes HERO_SET through this shared
// binding (rebuilt on every startGame). character-data.js must load after
// assets.js (PAL + bakeHeroSet) and before game.js.
const CharacterData = {
  type: "hero",
  colors: {
    head: "#f8c090",
    hair: "#1c1a20",
    body: "#f0f0f0",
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

let HERO_SET = bakeHeroSet(PAL);   // default bake; replaced by applyCharacterData

function applyCharacterData(data) {
  const c = (data && data.colors) || CharacterData.colors;
  const head = c.head || "#f8c090";
  const hair = c.hair || "#1c1a20";
  const body = c.body || "#f0f0f0";
  const legs = c.legs || "#2c3e50";
  const shoes = c.shoes || "#d03028";
  const belt = c.belt || "#fcc000";
  const pal = Object.assign({}, PAL, {
    skin: head,
    skinD: shadeHex(head, 0.82),
    hair: hair,
    hairL: liftHex(hair, 0.24),
    tank: body,
    tankD: shadeHex(body, 0.74),
    tankL: liftHex(body, 0.22),
    red: legs,
    redD: shadeHex(legs, 0.68),
    shoes: shoes,
    shoesD: shadeHex(shoes, 0.68),
    belt: belt,
    beltD: "#2c2420",
  });
  HERO_SET = bakeHeroSet(pal);
  if (typeof HEAD_ICON_MAP !== "undefined") {
    HEAD_ICON = bakeMap(HEAD_ICON_MAP, heroPal(pal));
  }
  return HERO_SET;
}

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
