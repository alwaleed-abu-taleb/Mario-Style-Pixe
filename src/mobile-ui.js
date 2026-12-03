"use strict";
// ------------------------------------------------------------------ mobile UI
// Pocket Arcade interface strictly for phones / touch-first mobile viewports.
// Sets html.phone-mode + window.isPhoneUI; desktop/laptop viewports stay 100%
// untouched. Handles responsive canvas sizing, portrait/landscape switching,
// virtual-keyboard guard, slide-capable multi-touch D-pad + jump pad,
// tabbed Hero/Monster/Camera customizer, top utility bar, and state overlays.

(function () {
  const docEl = document.documentElement;
  const cvs = document.getElementById("game");
  const desktopNameInput = document.getElementById("nameInput");

  const topBar = document.getElementById("phoneTopBar");
  const titleDeck = document.getElementById("phoneTitleDeck");
  const controlsEl = document.getElementById("phoneControls");
  const stateBar = document.getElementById("phoneStateBar");
  const camBar = document.getElementById("phoneCamBar");

  const mNameInput = document.getElementById("mNameInput");
  const mStartBtn = document.getElementById("mStartBtn");
  const mHighScore = document.getElementById("mHighScore");
  const mTitleMute = document.getElementById("mTitleMute");

  const btnHome = document.getElementById("mBtnHome");
  const btnName = document.getElementById("mBtnName");
  const btnMute = document.getElementById("mBtnMute");
  const btnFull = document.getElementById("mBtnFull");
  const btnPause = document.getElementById("mBtnPause");

  const dpadEl = document.getElementById("phoneDpad");
  const btnLeft = document.getElementById("mBtnLeft");
  const btnRight = document.getElementById("mBtnRight");
  const btnJump = document.getElementById("mBtnJump");

  const tabBtns = Array.from(document.querySelectorAll("#mCustomizer .m-tab"));
  const paneHero = document.getElementById("mPaneHero");
  const paneMonster = document.getElementById("mPaneMonster");
  const paneCamera = document.getElementById("mPaneCamera");

  const mHeroPrev = document.getElementById("mHeroPrev");
  const mHeroNext = document.getElementById("mHeroNext");
  const mHeroLabel = document.getElementById("mHeroLabel");
  const mHeroParts = document.getElementById("mHeroParts");
  const mHeroSwatches = document.getElementById("mHeroSwatches");

  const mMonPrev = document.getElementById("mMonPrev");
  const mMonNext = document.getElementById("mMonNext");
  const mMonLabel = document.getElementById("mMonLabel");
  const mMonParts = document.getElementById("mMonParts");
  const mMonSwatches = document.getElementById("mMonSwatches");

  const mScanBtn = document.getElementById("mScanBtn");
  const mCamCap = document.getElementById("mCamCap");
  const mCamCan = document.getElementById("mCamCan");

  const VW = 480, VH = 272;
  const mqCoarse = matchMedia("(pointer: coarse)");

  // ---- 8-bit pixel-art SVG icon engine (replaces all chat emojis) ---------
  const SVG_NS = "http://www.w3.org/2000/svg";
  const PX_ICONS = {
    heart: {
      accent: "#ffd1e3",
      rows: [
        ".##...##.",
        "#A##.####",
        "#A#######",
        "#########",
        ".#######.",
        "..#####..",
        "...###...",
        "....#....",
      ],
    },
    home: {
      rows: [
        "....#....",
        "...###...",
        "..#####..",
        ".#######.",
        "#########",
        ".#######.",
        ".##...##.",
        ".##...##.",
      ],
    },
    pencil: {
      accent: "#ffefad",
      rows: [
        "......#.",
        ".....#A#",
        "....#A#.",
        "...###..",
        "..###...",
        ".###....",
        ".##.....",
        "#.......",
      ],
    },
    soundOn: {
      rows: [
        "....#...#.",
        "...##.#..#",
        "#####..#.#",
        "#####..#.#",
        "#####..#.#",
        "#####..#.#",
        "...##.#..#",
        "....#...#.",
      ],
    },
    soundOff: {
      accent: "#ff6a5c",
      rows: [
        "....#......",
        "...##.A...A",
        "#####..A.A.",
        "#####...A..",
        "#####..A.A.",
        "#####.A...A",
        "...##......",
        "....#......",
      ],
    },
    full: {
      rows: [
        "###..###",
        "#......#",
        "#......#",
        "........",
        "........",
        "#......#",
        "#......#",
        "###..###",
      ],
    },
    pause: {
      rows: [
        "##...##",
        "##...##",
        "##...##",
        "##...##",
        "##...##",
        "##...##",
        "##...##",
        "##...##",
      ],
    },
    play: {
      rows: [
        "##....",
        "###...",
        "####..",
        "#####.",
        "####..",
        "###...",
        "##....",
      ],
    },
    arrowLeft: {
      rows: [
        "....##",
        "...###",
        "..####",
        ".#####",
        "######",
        ".#####",
        "..####",
        "...###",
        "....##",
      ],
    },
    arrowRight: {
      rows: [
        "##....",
        "###...",
        "####..",
        "#####.",
        "######",
        "#####.",
        "####..",
        "###...",
        "##....",
      ],
    },
    camera: {
      accent: "#48e0ff",
      rows: [
        "...####...",
        "##########",
        "##......A#",
        "##..AA..##",
        "##..AA..##",
        "##......##",
        "##########",
      ],
    },
    retry: {
      rows: [
        "..####..",
        ".##..###",
        "##....##",
        "##...###",
        "##......",
        "##....##",
        ".##..##.",
        "..####..",
      ],
    },
  };

  function pxIcon(name, sizePx) {
    const def = PX_ICONS[name];
    if (!def) return document.createTextNode("");
    const rows = def.rows;
    const h = rows.length;
    const w = rows[0].length;
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("class", "m-px-svg");
    svg.setAttribute("viewBox", "0 0 " + w + " " + h);
    svg.setAttribute("height", String(sizePx || 14));
    svg.setAttribute("width", String(Math.max(1, Math.round((sizePx || 14) * (w / h)))));
    svg.setAttribute("shape-rendering", "crispEdges");
    svg.setAttribute("aria-hidden", "true");
    for (let y = 0; y < h; y++) {
      const row = rows[y];
      let x = 0;
      while (x < w) {
        const ch = row[x];
        if (ch === ".") { x++; continue; }
        let x2 = x + 1;
        while (x2 < w && row[x2] === ch) x2++;
        const r = document.createElementNS(SVG_NS, "rect");
        r.setAttribute("x", String(x));
        r.setAttribute("y", String(y));
        r.setAttribute("width", String(x2 - x));
        r.setAttribute("height", "1");
        r.setAttribute("fill", ch === "A" && def.accent ? def.accent : "currentColor");
        svg.appendChild(r);
        x = x2;
      }
    }
    return svg;
  }

  function setIconSlot(el, name, sizePx) {
    if (!el) return;
    el.innerHTML = "";
    el.appendChild(pxIcon(name, sizePx));
  }

  function hydratePxIcons() {
    const slots = document.querySelectorAll(".m-px-slot[data-icon]");
    for (const slot of slots) {
      const name = slot.getAttribute("data-icon");
      const sz = parseInt(slot.getAttribute("data-size") || "14", 10) || 14;
      setIconSlot(slot, name, sz);
    }
  }
  hydratePxIcons();

  // Hide fullscreen button automatically where Fullscreen API is unsupported (e.g. iOS Safari)
  const canFullscreen = !!(docEl.requestFullscreen || docEl.webkitRequestFullscreen);
  if (!canFullscreen && btnFull) btnFull.style.display = "none";

  let activeTab = "hero";
  let activeHeroPart = "body";
  let activeMonPart = "body";

  // Cached render-loop state to prevent per-frame DOM mutations
  let lastPhone = null;
  let lastLandscape = null;
  let lastLandBar = null;
  let lastKb = null;
  let lastIsTitle = null;
  let lastState = null;
  let lastPaused = null;
  let lastCanNext = null;
  let lastMuted = null;
  let lastWcState = null;
  let lastHighScore = null;
  let lastPlayerName = null;
  let lastScanLoading = null;

  // ---- viewport & phone detection ------------------------------------------
  function detectPhoneMode() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const coarse = mqCoarse.matches;
    const ae = document.activeElement;
    const kbFocused = !!(ae && (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA"));
    const screenLand = (screen && screen.width && screen.height)
      ? (screen.width > screen.height && Math.min(screen.width, screen.height) <= 540)
      : false;
    const phone =
      w <= 600 ||
      (h <= 500 && w <= 1024) ||
      (coarse && w <= 1100 && (h <= 540 || h > w));
    if (!phone) return { phone: false, portrait: false, landscape: false, landBar: false, kbFocused: false };
    // Never flip portrait -> landscape just because virtual keyboard shrank innerHeight
    const landscape = (w > h) && !(kbFocused && w <= 540 && !screenLand);
    const landBar = landscape && (w / Math.max(1, h) < 2.02);
    return { phone: true, portrait: !landscape, landscape, landBar, kbFocused };
  }

  function applyRootClasses(det) {
    const g = window.G;
    const isTitle = !g || g.state === 0;
    const changed =
      det.phone !== lastPhone ||
      det.landscape !== lastLandscape ||
      det.landBar !== lastLandBar ||
      det.kbFocused !== lastKb ||
      isTitle !== lastIsTitle;

    window.isPhoneUI = det.phone;

    if (!det.phone) {
      if (lastPhone !== false) {
        docEl.classList.remove("phone-mode", "phone-portrait", "phone-landscape",
          "phone-land-bar", "phone-land-rail",
          "phone-state-title", "phone-state-play", "phone-kb-open");
        if (topBar) topBar.setAttribute("aria-hidden", "true");
        if (titleDeck) titleDeck.setAttribute("aria-hidden", "true");
        if (controlsEl) controlsEl.setAttribute("aria-hidden", "true");
      }
      lastPhone = false;
      lastLandscape = false;
      lastLandBar = false;
      lastKb = false;
      lastIsTitle = isTitle;
      return changed;
    }

    docEl.classList.add("phone-mode");
    docEl.classList.toggle("phone-portrait", det.portrait);
    docEl.classList.toggle("phone-landscape", det.landscape);
    docEl.classList.toggle("phone-land-bar", det.landscape && det.landBar);
    docEl.classList.toggle("phone-land-rail", det.landscape && !det.landBar);
    docEl.classList.toggle("phone-state-title", isTitle);
    docEl.classList.toggle("phone-state-play", !isTitle);
    docEl.classList.toggle("phone-kb-open", det.kbFocused);

    if (topBar) topBar.setAttribute("aria-hidden", isTitle ? "true" : "false");
    if (titleDeck) titleDeck.setAttribute("aria-hidden", isTitle ? "false" : "true");
    if (controlsEl) controlsEl.setAttribute("aria-hidden", isTitle ? "true" : "false");

    lastPhone = true;
    lastLandscape = det.landscape;
    lastLandBar = det.landBar;
    lastKb = det.kbFocused;
    lastIsTitle = isTitle;
    return changed;
  }

  // Called at the top of fitScreen() in game.js. Returns true if it handled sizing.
  window.fitPhoneScreen = function () {
    const det = detectPhoneMode();
    applyRootClasses(det);
    if (!det.phone) return false;

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const g = window.G;
    const isTitle = !g || g.state === 0;
    let maxW, maxH;

    if (det.portrait) {
      if (isTitle) {
        maxW = Math.min(vw - 16, 520);
        maxH = vh < 600 ? Math.min(vh * 0.28, 170) : Math.min(vh * 0.32, 232);
      } else {
        maxW = Math.min(vw, 600);
        // Reserve clean vertical room for top utility bar + handheld controller deck
        const reserve = vh < 620 ? 196 : 214;
        maxH = Math.max(150, vh - reserve);
      }
    } else {
      if (isTitle) {
        maxW = Math.max(180, Math.floor(vw * 0.48) - 16);
        maxH = Math.max(120, vh - 24);
      } else {
        maxW = vw;
        // On 16:9 phones (e.g. 667x375), reserve a 36px top strip so top bar stays clear of HUD
        maxH = det.landBar ? Math.max(140, vh - 36) : vh;
      }
    }

    const s = Math.max(0.25, Math.min(maxW / VW, maxH / VH));
    cvs.style.width = Math.round(VW * s) + "px";
    cvs.style.height = Math.round(VH * s) + "px";
    docEl.style.setProperty("--cs", String(s));
    return true;
  };

  // ---- soft haptic helper ---------------------------------------------------
  function tapBuzz(ms) {
    try { if (navigator.vibrate) navigator.vibrate(ms || 6); } catch (e) {}
  }

  // ---- title name sync ------------------------------------------------------
  function syncNameInputValue() {
    if (!mNameInput || !window.G) return;
    const pn = window.G.playerName;
    if (pn !== lastPlayerName) {
      lastPlayerName = pn;
      const val = pn === "PLAYER" ? "" : pn;
      if (document.activeElement !== mNameInput) mNameInput.value = val;
      if (desktopNameInput && document.activeElement !== desktopNameInput) desktopNameInput.value = val;
    }
  }

  if (mNameInput) {
    mNameInput.value = desktopNameInput ? desktopNameInput.value : "";
    mNameInput.addEventListener("input", () => {
      if (desktopNameInput) desktopNameInput.value = mNameInput.value;
    });
    mNameInput.addEventListener("keydown", e => {
      e.stopPropagation();
      if (e.key === "Enter") {
        e.preventDefault();
        if (desktopNameInput) desktopNameInput.value = mNameInput.value;
        if (window.G) window.G.beginFromTitle();
      }
    });
    mNameInput.addEventListener("keyup", e => e.stopPropagation());
  }

  if (mStartBtn) {
    mStartBtn.addEventListener("click", () => {
      tapBuzz(10);
      if (desktopNameInput && mNameInput) desktopNameInput.value = mNameInput.value;
      if (window.G) window.G.beginFromTitle();
    });
  }

  // ---- customizer tabs, steppers, parts, swatches ---------------------------
  function renderPartButtons(container, order, labels, activeKey, colorsObj, onPick) {
    if (!container) return;
    container.innerHTML = "";
    for (const part of order) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "m-part-btn" + (part === activeKey ? " active" : "");
      const dot = document.createElement("span");
      dot.className = "m-pdot";
      dot.style.backgroundColor = colorsObj[part] || "#ffffff";
      const lbl = document.createElement("span");
      lbl.textContent = labels[part] || part.toUpperCase();
      btn.appendChild(dot);
      btn.appendChild(lbl);
      btn.addEventListener("click", () => {
        if (typeof initAudio === "function") initAudio();
        if (typeof SFX !== "undefined") SFX.pause();
        onPick(part);
      });
      container.appendChild(btn);
    }
  }

  function renderSwatches(container, palette, currentHex, onColor) {
    if (!container) return;
    container.innerHTML = "";
    const cur = (currentHex || "").toLowerCase();
    for (const hex of palette) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "m-swatch" + (hex.toLowerCase() === cur ? " selected" : "");
      btn.style.backgroundColor = hex;
      btn.setAttribute("aria-label", "Color " + hex);
      btn.addEventListener("click", () => {
        tapBuzz(5);
        if (typeof initAudio === "function") initAudio();
        onColor(hex);
      });
      container.appendChild(btn);
    }
  }

  function renderHeroTab() {
    const api = window.ColorPickerAPI;
    if (!api || typeof CharacterData === "undefined") return;
    if (mHeroLabel) {
      const lbl = (typeof HERO_ROSTER !== "undefined" && HERO_ROSTER[CharacterData.hero])
        ? HERO_ROSTER[CharacterData.hero].label
        : "HERO";
      mHeroLabel.textContent = lbl;
    }
    renderPartButtons(
      mHeroParts,
      api.PART_ORDER,
      api.PART_LABELS,
      activeHeroPart,
      CharacterData.colors,
      part => { activeHeroPart = part; renderHeroTab(); }
    );
    renderSwatches(
      mHeroSwatches,
      api.PICKER_COLORS[activeHeroPart] || [],
      CharacterData.colors[activeHeroPart],
      hex => { api.applyHero(activeHeroPart, hex); renderHeroTab(); }
    );
  }

  function renderMonsterTab() {
    const api = window.ColorPickerAPI;
    if (!api || typeof MonsterData === "undefined") return;
    if (mMonLabel) {
      mMonLabel.textContent = MonsterData.type === "koopa" ? "KOOPA" : "GOOMBA";
    }
    renderPartButtons(
      mMonParts,
      api.MPART_ORDER,
      api.MPART_LABELS,
      activeMonPart,
      MonsterData.colors,
      part => { activeMonPart = part; renderMonsterTab(); }
    );
    renderSwatches(
      mMonSwatches,
      api.MONSTER_PICKER_COLORS[activeMonPart] || [],
      MonsterData.colors[activeMonPart],
      hex => { api.applyMonster(activeMonPart, hex); renderMonsterTab(); }
    );
  }

  function syncPhoneCustomizer() {
    renderHeroTab();
    renderMonsterTab();
  }
  window.syncPhoneCustomizer = syncPhoneCustomizer;

  for (const btn of tabBtns) {
    btn.addEventListener("click", () => {
      const tab = btn.getAttribute("data-tab");
      if (!tab || tab === activeTab) return;
      activeTab = tab;
      if (typeof initAudio === "function") initAudio();
      if (typeof SFX !== "undefined") SFX.pause();
      for (const b of tabBtns) {
        const on = b.getAttribute("data-tab") === tab;
        b.classList.toggle("active", on);
        b.setAttribute("aria-selected", on ? "true" : "false");
      }
      if (paneHero) paneHero.classList.toggle("active", tab === "hero");
      if (paneMonster) paneMonster.classList.toggle("active", tab === "monster");
      if (paneCamera) paneCamera.classList.toggle("active", tab === "camera");
      if (tab !== "camera" && window.WebcamAPI && window.WebcamAPI.getState() === "live") {
        window.WebcamAPI.close();
      }
    });
  }

  function stepHero(dir) {
    if (!window.ColorPickerAPI) return;
    tapBuzz(6);
    if (typeof initAudio === "function") initAudio();
    window.ColorPickerAPI.cycleHero(dir);
    renderHeroTab();
  }
  if (mHeroPrev) mHeroPrev.addEventListener("click", () => stepHero(-1));
  if (mHeroNext) mHeroNext.addEventListener("click", () => stepHero(1));

  function toggleMonsterKind() {
    if (typeof MonsterData === "undefined" || typeof applyMonsterData !== "function") return;
    tapBuzz(6);
    if (typeof initAudio === "function") initAudio();
    MonsterData.type = MonsterData.type === "koopa" ? "goomba" : "koopa";
    MonsterData.syncBoth = true;
    applyMonsterData(MonsterData);
    if (window.ColorPickerAPI) window.ColorPickerAPI.saveMonster();
    if (typeof SFX !== "undefined") SFX.pause();
    renderMonsterTab();
  }
  if (mMonPrev) mMonPrev.addEventListener("click", toggleMonsterKind);
  if (mMonNext) mMonNext.addEventListener("click", toggleMonsterKind);

  if (mScanBtn) {
    mScanBtn.addEventListener("click", () => {
      tapBuzz(8);
      if (typeof initAudio === "function") initAudio();
      window.gameMode = "camera";
      if (typeof SFX !== "undefined") SFX.pause();
      if (window.WebcamAPI) window.WebcamAPI.open();
    });
  }
  if (mCamCap) {
    mCamCap.addEventListener("click", () => {
      tapBuzz(8);
      if (window.WebcamAPI) window.WebcamAPI.capture();
    });
  }
  if (mCamCan) {
    mCamCan.addEventListener("click", () => {
      if (typeof SFX !== "undefined") SFX.bump();
      if (window.WebcamAPI) window.WebcamAPI.close();
    });
  }

  // ---- top utility bar & mute sync ------------------------------------------
  function syncMuteUI(muted) {
    const iconName = muted ? "soundOff" : "soundOn";
    if (btnMute) {
      setIconSlot(btnMute.querySelector(".m-ic"), iconName, 15);
      btnMute.classList.toggle("muted", !!muted);
    }
    if (mTitleMute) {
      mTitleMute.innerHTML = "";
      mTitleMute.appendChild(pxIcon(iconName, 13));
      const sp = document.createElement("span");
      sp.textContent = muted ? "SOUND OFF" : "SOUND ON";
      mTitleMute.appendChild(sp);
      mTitleMute.classList.toggle("muted", !!muted);
    }
  }

  if (btnHome) btnHome.addEventListener("click", () => { tapBuzz(6); if (window.G) window.G.goTitle(); });
  if (btnName) btnName.addEventListener("click", () => { tapBuzz(6); if (window.G) window.G.openNamePopup(); });
  if (btnMute) btnMute.addEventListener("click", () => { tapBuzz(6); if (window.G) window.G.toggleMute(); });
  if (mTitleMute) mTitleMute.addEventListener("click", () => { tapBuzz(6); if (window.G) window.G.toggleMute(); });
  if (btnFull) btnFull.addEventListener("click", () => { tapBuzz(6); if (window.G) window.G.toggleFullscreen(); });
  if (btnPause) btnPause.addEventListener("click", () => { tapBuzz(6); if (window.G) window.G.touchTogglePause(); });

  // ---- multi-touch slide D-pad & jump pad -----------------------------------
  let dpadPid = null;
  let dpadDir = null;
  let jumpPid = null;

  function setDpadDir(dir) {
    const g = window.G;
    if (dir !== dpadDir) {
      if (dir) tapBuzz(5);
      dpadDir = dir;
    }
    if (g) {
      g.keys["ArrowLeft"] = dir === "left";
      g.keys["ArrowRight"] = dir === "right";
    }
    if (btnLeft) btnLeft.classList.toggle("pressed", dir === "left");
    if (btnRight) btnRight.classList.toggle("pressed", dir === "right");
  }

  function clearAllTouchInputs() {
    dpadPid = null;
    jumpPid = null;
    setDpadDir(null);
    if (window.G) window.G.keys[" "] = false;
    if (btnJump) btnJump.classList.remove("pressed");
  }

  function dpadDirFromEvent(e) {
    if (!dpadEl) return null;
    const r = dpadEl.getBoundingClientRect();
    if (!r.width || (e.clientX === 0 && e.clientY === 0)) {
      if (e.target === btnLeft) return "left";
      if (e.target === btnRight) return "right";
      return null;
    }
    return e.clientX < r.left + r.width / 2 ? "left" : "right";
  }

  if (dpadEl) {
    dpadEl.addEventListener("pointerdown", e => {
      if (!window.isPhoneUI) return;
      e.preventDefault();
      if (typeof initAudio === "function") initAudio();
      if (window.G && window.G.namePopupOpen) return;
      dpadPid = e.pointerId;
      try { dpadEl.setPointerCapture(e.pointerId); } catch (err) {}
      setDpadDir(dpadDirFromEvent(e));
    });
    dpadEl.addEventListener("pointermove", e => {
      if (e.pointerId !== dpadPid) return;
      e.preventDefault();
      setDpadDir(dpadDirFromEvent(e));
    });
    const endDpad = e => {
      if (e && e.pointerId !== undefined && e.pointerId !== dpadPid) return;
      if (e && e.cancelable) e.preventDefault();
      dpadPid = null;
      setDpadDir(null);
    };
    dpadEl.addEventListener("pointerup", endDpad);
    dpadEl.addEventListener("pointercancel", endDpad);
    dpadEl.addEventListener("lostpointercapture", endDpad);
  }

  if (btnJump) {
    btnJump.addEventListener("pointerdown", e => {
      if (!window.isPhoneUI) return;
      e.preventDefault();
      if (typeof initAudio === "function") initAudio();
      const g = window.G;
      if (!g || g.namePopupOpen) return;
      tapBuzz(8);
      jumpPid = e.pointerId;
      try { btnJump.setPointerCapture(e.pointerId); } catch (err) {}
      btnJump.classList.add("pressed");
      if (g.state === 1 && !g.paused) {
        g.keys[" "] = true;
        g.jumpEdge = true;
      } else if (g.state === 5 || g.state === 6 || (g.state === 3 && g.stateT > 40)) {
        g.onEnter();
      }
    });
    const endJump = e => {
      if (e && e.pointerId !== undefined && e.pointerId !== jumpPid) return;
      if (e && e.cancelable) e.preventDefault();
      jumpPid = null;
      btnJump.classList.remove("pressed");
      if (window.G) window.G.keys[" "] = false;
    };
    btnJump.addEventListener("pointerup", endJump);
    btnJump.addEventListener("pointercancel", endJump);
    btnJump.addEventListener("lostpointercapture", endJump);
  }

  // Safety nets: never let a held touch button stick across gesture interruptions
  addEventListener("pointerup", e => {
    if (e.pointerId === dpadPid) { dpadPid = null; setDpadDir(null); }
    if (e.pointerId === jumpPid) {
      jumpPid = null;
      if (btnJump) btnJump.classList.remove("pressed");
      if (window.G) window.G.keys[" "] = false;
    }
  });
  addEventListener("pointercancel", e => {
    if (e.pointerId === dpadPid) { dpadPid = null; setDpadDir(null); }
    if (e.pointerId === jumpPid) {
      jumpPid = null;
      if (btnJump) btnJump.classList.remove("pressed");
      if (window.G) window.G.keys[" "] = false;
    }
  });
  addEventListener("blur", clearAllTouchInputs);

  for (const el of [controlsEl, topBar, cvs]) {
    if (el) el.addEventListener("contextmenu", e => { if (window.isPhoneUI) e.preventDefault(); });
  }

  // Prevent browser double-tap zoom, pinch zoom, and gesture zoom on mobile controls
  if (controlsEl) {
    const stopControlTouch = e => {
      if (window.isPhoneUI && e.cancelable) e.preventDefault();
    };
    controlsEl.addEventListener("touchstart", stopControlTouch, { passive: false });
    controlsEl.addEventListener("touchmove", stopControlTouch, { passive: false });
    controlsEl.addEventListener("touchend", stopControlTouch, { passive: false });
    controlsEl.addEventListener("touchcancel", stopControlTouch, { passive: false });
  }
  for (const ev of ["gesturestart", "gesturechange", "gestureend"]) {
    document.addEventListener(ev, e => {
      if (window.isPhoneUI && e.cancelable) e.preventDefault();
    }, { passive: false });
  }
  document.addEventListener("touchstart", e => {
    if (window.isPhoneUI && e.touches.length > 1 && e.cancelable) e.preventDefault();
  }, { passive: false });
  document.addEventListener("touchmove", e => {
    if (window.isPhoneUI && e.touches.length > 1 && e.cancelable) e.preventDefault();
  }, { passive: false });
  document.addEventListener("dblclick", e => {
    if (!window.isPhoneUI) return;
    const tag = e.target && e.target.tagName;
    if (tag !== "INPUT" && tag !== "TEXTAREA" && e.cancelable) e.preventDefault();
  }, { passive: false });

  // ---- contextual pause / complete / over / win action bar ------------------
  function buildStateButtons(state, paused, canNext, muted) {
    if (!stateBar) return;
    stateBar.innerHTML = "";
    const addBtn = (iconName, label, cls, fn) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "m-state-btn " + cls;
      if (iconName) b.appendChild(pxIcon(iconName, 12));
      const sp = document.createElement("span");
      sp.textContent = label;
      b.appendChild(sp);
      b.addEventListener("click", () => { tapBuzz(8); fn(); });
      stateBar.appendChild(b);
    };

    if (state === 1 && paused) {
      addBtn("play", "RESUME", "m-sb-gold", () => { if (window.G) window.G.touchTogglePause(); });
      addBtn(muted ? "soundOff" : "soundOn", muted ? "MUSIC OFF" : "MUSIC ON", "m-sb-blue", () => { if (window.G) window.G.toggleMute(); });
      addBtn("home", "TITLE", "m-sb-dark", () => { if (window.G) window.G.goTitle(); });
    } else if (state === 3 && canNext) {
      addBtn("play", "NEXT LEVEL", "m-sb-gold", () => { if (window.G) window.G.onEnter(); });
    } else if (state === 5 || state === 6) {
      addBtn(state === 5 ? "retry" : "play", state === 5 ? "TRY AGAIN" : "PLAY AGAIN", "m-sb-gold", () => { if (window.G) window.G.onEnter(); });
      addBtn("home", "TITLE", "m-sb-dark", () => { if (window.G) window.G.goTitle(); });
    }
    const has = stateBar.childElementCount > 0;
    stateBar.classList.toggle("show", has);
    stateBar.setAttribute("aria-hidden", has ? "false" : "true");
  }

  // ---- per-frame dirty-checked sync ----------------------------------------
  window.syncPhoneFrame = function () {
    const det = detectPhoneMode();
    const layoutChanged = applyRootClasses(det);
    const g = window.G;
    if (!g) return;

    if (layoutChanged) {
      g.fitScreen();
      if (!det.phone || g.state !== 1 || g.paused) clearAllTouchInputs();
    }
    if (!det.phone) {
      if (stateBar && stateBar.classList.contains("show")) {
        stateBar.classList.remove("show");
        stateBar.setAttribute("aria-hidden", "true");
      }
      if (camBar && camBar.classList.contains("show")) {
        camBar.classList.remove("show");
        camBar.setAttribute("aria-hidden", "true");
      }
      return;
    }

    const st = g.state;
    const paused = !!g.paused;
    const canNext = st === 3 && g.stateT > 40;
    const muted = !!g.muted;
    const wcState = window.WebcamAPI ? window.WebcamAPI.getState() : "idle";
    const hs = g.highScore || 0;
    const scanBusy = !!window.scanLoading;

    if (st === 0) syncNameInputValue();

    if (hs !== lastHighScore) {
      lastHighScore = hs;
      if (mHighScore) mHighScore.textContent = "HIGH SCORE " + String(hs).padStart(6, "0");
    }

    if (muted !== lastMuted) {
      lastMuted = muted;
      syncMuteUI(muted);
    }

    if (wcState !== lastWcState) {
      lastWcState = wcState;
      const showCam = st === 0 && wcState === "live";
      if (camBar) {
        camBar.classList.toggle("show", showCam);
        camBar.setAttribute("aria-hidden", showCam ? "false" : "true");
      }
    }

    if (scanBusy !== lastScanLoading) {
      lastScanLoading = scanBusy;
      if (!scanBusy && st === 0) syncPhoneCustomizer();
    }

    if (st !== lastState || paused !== lastPaused || canNext !== lastCanNext || muted !== lastMuted || layoutChanged) {
      // Clear held movement buttons whenever play stops or pauses
      if (st !== 1 || paused) clearAllTouchInputs();
      if (btnPause) {
        setIconSlot(btnPause.querySelector(".m-ic"), paused ? "play" : "pause", 13);
        const lbl = btnPause.querySelector(".m-lbl");
        if (lbl) lbl.textContent = paused ? "PLAY" : "PAUSE";
      }
      buildStateButtons(st, paused, canNext, muted);
      lastState = st;
      lastPaused = paused;
      lastCanNext = canNext;
    }
  };

  // ---- listeners for orientation, visualViewport, and soft keyboard ---------
  function handleViewportChange() {
    if (window.G) window.G.fitScreen();
  }
  addEventListener("resize", handleViewportChange);
  addEventListener("orientationchange", () => setTimeout(handleViewportChange, 80));
  if (window.visualViewport) window.visualViewport.addEventListener("resize", handleViewportChange);
  document.addEventListener("focusin", handleViewportChange);
  document.addEventListener("focusout", () => setTimeout(handleViewportChange, 60));

  // Initial sync once all scripts are loaded
  syncPhoneCustomizer();
  window.syncPhoneFrame();
  if (window.G) window.G.fitScreen();
})();
