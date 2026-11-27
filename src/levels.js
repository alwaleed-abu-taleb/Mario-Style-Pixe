"use strict";
// ------------------------------------------------------------------ levels
// ROWS is the level height in tiles; game.js shares this binding for grid
// building and rendering (levels.js must load before game.js).
const ROWS = 17;

// legend:  . air   # ground  B brick  ? coin-block  M mushroom-block  ! star-block
//          H shield-block   D pipe lip  I pipe body  V pipe lip + piranha
//          o coin  g goomba  k koopa  P start  F flag
function mkLevel(name, w, theme) {
  const rows = Array.from({ length: ROWS }, () => Array(w).fill("."));
  const pits = [];
  const platforms = [];
  const L = {
    name, w, theme: theme || "day", rows, pits, platforms,
    put(x, y, s) { for (let i = 0; i < s.length; i++) if (s[i] !== ".") rows[y][x + i] = s[i]; return L; },
    ground(a, b) { for (let y = 15; y < ROWS; y++) for (let x = a; x <= b; x++) rows[y][x] = "#"; return L; },
    pit(a, b) {
      pits.push([a, b]);
      for (let y = 15; y < ROWS; y++) for (let x = a; x <= b; x++) rows[y][x] = ".";
      return L;
    },
    plat(x, y, pw, dx, dy, range, spd) {
      platforms.push({ x, y, w: pw, dx: dx || 0, dy: dy || 0, range: range || 2, spd: spd || 0.03 });
      return L;
    },
    stairUp(x0, n)   { for (let i = 0; i < n; i++) for (let y = 14; y > 14 - (i + 1); y--) rows[y][x0 + i] = "#"; return L; },
    stairDown(x0, n) { for (let i = 0; i < n; i++) for (let y = 14; y > 14 - (n - i); y--) rows[y][x0 + i] = "#"; return L; },
    pipe(x, h, plant) {
      const lipY = 15 - h;
      rows[lipY][x] = plant ? "V" : "D"; rows[lipY][x + 1] = "D";
      for (let y = lipY + 1; y <= 14; y++) { rows[y][x] = "I"; rows[y][x + 1] = "I"; }
      return L;
    },
  };
  return L;
}

// --- World 1-1 : Overworld Grasslands (day) ---
const LEVEL1 = mkLevel("1-1", 140, "day")
  .ground(0, 139).pit(56, 58).pit(84, 86)
  .put(3, 14, "P")
  .put(16, 12, "oooo").put(116, 12, "oooo")
  .put(48, 10, "ooooo")
  .put(62, 8, "oooo")
  .put(20, 11, "B??B").put(38, 11, "BMBB").put(62, 11, "BBBB").put(90, 11, "?!H")
  .stairUp(74, 4)
  .pipe(30, 2).pipe(110, 2, true)
  .put(26, 14, "g").put(45, 14, "g").put(68, 14, "g").put(96, 14, "g").put(98, 14, "g")
  .put(104, 14, "k")
  .put(134, 14, "F");

// --- World 1-2 : Underground Cavern (underground) ---
const LEVEL2 = mkLevel("1-2", 170, "underground")
  .ground(0, 169).pit(18, 20).pit(40, 51).pit(79, 81).pit(128, 131)
  .put(0, 3, "B".repeat(36)).put(54, 3, "B".repeat(24)).put(92, 3, "B".repeat(34))
  .put(3, 14, "P")
  .put(12, 11, "?").put(14, 11, "?")
  .pipe(26, 3, true)
  .put(43, 12, "BBB").put(48, 10, "BBB")
  .put(43, 10, "ooo").put(48, 8, "ooo")
  .put(60, 11, "M")
  .put(88, 12, "ooooo")
  .put(96, 11, "?!?")
  .pipe(104, 3, true)
  .put(120, 11, "BBBB").put(120, 8, "oooo")
  .put(136, 11, "?H?")
  .stairUp(74, 4).stairDown(82, 4)
  .stairUp(148, 6)
  .put(32, 14, "g").put(36, 14, "k").put(64, 14, "g").put(66, 14, "g")
  .put(70, 14, "k").put(110, 14, "k").put(114, 14, "g").put(116, 14, "g")
  .put(142, 14, "g").put(144, 14, "g")
  .put(162, 14, "F");

// --- World 1-3 : Sunset Sky Bridges (sunset + moving platforms) ---
const LEVEL3 = mkLevel("1-3", 190, "sunset")
  .ground(0, 189).pit(24, 34).pit(74, 86).pit(132, 144)
  .put(3, 14, "P")
  .put(10, 11, "B?MB").put(10, 8, "oooo")
  .plat(26, 12, 3, 2.2, 0, 2.2, 0.032)
  .plat(31, 10, 3, 0, 1.5, 1.5, 0.036)
  .put(27, 9, "oooo")
  .pipe(44, 2, true)
  .put(52, 11, "?H?")
  .put(60, 14, "g").put(63, 14, "k").put(68, 14, "g")
  .plat(76, 12, 3, 2, 0, 2, 0.036)
  .plat(82, 11, 3, -2, 0, 2, 0.036)
  .put(78, 8, "ooooo")
  .pipe(94, 3, true)
  .put(104, 11, "B!BB").put(104, 8, "oooo")
  .put(114, 14, "g").put(117, 14, "k").put(122, 14, "g").put(125, 14, "k")
  .plat(134, 12, 3, 2, 0, 2, 0.04)
  .plat(140, 10, 3, 0, 1.8, 1.8, 0.04)
  .put(136, 7, "oooo")
  .stairUp(156, 5).stairDown(163, 3)
  .put(170, 14, "g").put(174, 14, "k")
  .put(182, 14, "F");

// --- World 1-4 : Bowser's Lava Castle (castle + lava pits + fireballs) ---
const LEVEL4 = mkLevel("1-4", 210, "castle")
  .ground(0, 209).pit(22, 26).pit(52, 60).pit(94, 104).pit(142, 152).pit(174, 180)
  .put(0, 3, "B".repeat(208))
  .put(3, 14, "P")
  .put(10, 11, "B?HB")
  .put(16, 14, "g").put(19, 14, "k")
  .put(23, 12, "BBB").put(23, 9, "ooo")
  .pipe(34, 2, true)
  .put(40, 11, "?M?").put(44, 14, "g").put(48, 14, "k")
  .plat(55, 12, 3, 2.2, 0, 2.2, 0.038)
  .put(55, 8, "oooo")
  .put(68, 11, "B!BB").put(72, 14, "g").put(75, 14, "g").put(80, 14, "k")
  .pipe(86, 3, true)
  .plat(96, 12, 3, 1.8, 0, 1.8, 0.042)
  .put(100, 10, "BBB").put(100, 7, "ooo")
  .put(112, 14, "k").put(116, 14, "g").put(120, 14, "g").put(125, 14, "k")
  .put(128, 11, "?H?")
  .stairUp(134, 4)
  .plat(144, 12, 3, 2, 0, 2, 0.045)
  .plat(149, 11, 2, 0, 1.5, 1.5, 0.045)
  .put(160, 14, "g").put(164, 14, "k").put(168, 14, "g")
  .put(176, 12, "BBB")
  .stairUp(186, 5)
  .put(200, 14, "F");

const LEVELS = [LEVEL1, LEVEL2, LEVEL3, LEVEL4];
