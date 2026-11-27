#!/usr/bin/env node
"use strict";
/* title-verify.js — required title-screen checks (A-F).
 *
 * The spec calls for Playwright; playwright isn't installed here (the repo
 * uses puppeteer-core + the system Chrome), so the identical six checks are
 * run with puppeteer-core against the same http://localhost:8080 origin.
 * scan_server.py is booted first so src/ws-controller.js connects silently
 * (otherwise its refused WebSocket surfaces as a console error in check A).
 *
 * Supplementary audit: the preview panel is suppressed for a few frames so
 * the true right-hand extent of each instruction line can be measured, and
 * the #titleUI children are mapped into canvas coordinates, to confirm the
 * canvas drawing stays clear of both.
 */
const puppeteer = require("puppeteer-core");
const { spawn, execSync } = require("child_process");
const http = require("http");
const fs = require("fs");
const path = require("path");
const ROOT = path.resolve(__dirname);
const WEB_PORT = 8080;
const SCAN_ORIGIN = "http://127.0.0.1:5000";

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
].filter(Boolean);
function findChrome() {
  for (const c of CHROME_CANDIDATES) if (fs.existsSync(c)) return c;
  throw new Error("no Chrome/Edge executable found (set CHROME_PATH)");
}

// ------------------------------------------------------------------ static server
const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json",
};
function startStaticServer() {
  const server = http.createServer((req, res) => {
    let p = "";
    try { p = decodeURIComponent(new URL(req.url, "http://localhost").pathname); }
    catch (e) { res.writeHead(400); res.end(); return; }
    if (p === "/") p = "/index.html";
    if (p === "/favicon.ico") {                 // keep the browser's auto request from 404ing
      const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
      res.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "max-age=3600" });
      res.end(png);
      return;
    }
    const file = path.join(ROOT, p.split("/").join(path.sep));
    if (!file.startsWith(ROOT)) { res.writeHead(403); res.end(); return; }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); res.end("not found"); return; }
      res.writeHead(200, { "Content-Type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream" });
      res.end(data);
    });
  });
  return new Promise((resolve, reject) => {
    server.on("error", reject);
    server.listen(WEB_PORT, "127.0.0.1", () => resolve(server));
  });
}

// ------------------------------------------------------------------ scan server
function freePort5000() {
  try {
    execSync(
      'powershell -NoProfile -Command "$c=Get-NetTCPConnection -LocalPort 5000 -State Listen -ErrorAction SilentlyContinue; ' +
      'if ($c) { Stop-Process -Id $c.OwningProcess -Force -ErrorAction SilentlyContinue }"',
      { stdio: "ignore", windowsHide: true });
  } catch (e) { /* best effort */ }
}
function spawnScanServer() {
  const proc = spawn("python", ["scan_server.py"], {
    cwd: ROOT, windowsHide: true,
    env: Object.assign({}, process.env, { PYTHONIOENCODING: "utf-8", PYTHONUTF8: "1" }),
  });
  proc.stderr.on("data", () => {});
  proc.stdout.on("data", () => {});
  return proc;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function waitForServerBoot() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(SCAN_ORIGIN + "/health", { signal: AbortSignal.timeout(3000) });
      const json = await res.json();
      if (res.ok && json && json.status === "ok") return true;
    } catch (e) { /* keep polling */ }
    await sleep(400);
  }
  return false;
}

let pass = 0, fail = 0;
function report(letter, name, ok, detail) {
  console.log(`  [${letter}] ${name}`);
  console.log(`        ${ok ? "PASS" : "FAIL"}${detail ? "  " + detail : ""}`);
  if (ok) pass++; else fail++;
}

(async () => {
  // ---- scan server up so the ESP32 link connects silently (check A)
  freePort5000();
  await sleep(400);
  const srv = spawnScanServer();
  if (!(await waitForServerBoot())) console.log("  (note: scan_server.py did not boot)");

  const server = await startStaticServer();
  const browser = await puppeteer.launch({
    executablePath: findChrome(), headless: true,
    args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "--hide-scrollbars",
      "--disable-background-timer-throttling", "--mute-audio"],
  });
  const page = await browser.newPage();
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on("pageerror", e => errors.push("uncaught: " + e.message));
  page.on("console", m => { if (m.type() === "error") errors.push("console.error: " + m.text() + "  <" + m.location().url + ">"); });
  await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
  await page.goto("http://localhost:" + WEB_PORT + "/index.html", { waitUntil: "networkidle0" });
  await page.waitForFunction("() => !!window.G && window.G.state === 0", { timeout: 15000 });
  await page.waitForFunction("() => window.wsConnected === true", { timeout: 10000 })
    .catch(() => console.log("  (note: ws link did not connect)"));
  await sleep(1200);

  // ============================================================ required checks
  report("A", "No JS errors", errors.length === 0,
    errors.length ? errors.join("\n        ") : "0 console errors");
  const st = await page.evaluate(() => window.G && window.G.state);
  report("B", "Title state (window.G.state === 0)", st === 0, "state = " + st);

  const c = await page.evaluate(() => {
    const p = document.getElementById("game").getContext("2d").getImageData(240, 200, 1, 1).data;
    return [p[0], p[1], p[2]];
  });
  const isSky = c[0] > 80 && c[0] < 140 && c[1] > 120 && c[1] < 180 && c[2] > 200;
  report("C", "Instructions present at (240,200) — not sky-blue", !isSky, "rgb(" + c.join(",") + ")");

  const d = await page.evaluate(() => {
    const p = document.getElementById("game").getContext("2d").getImageData(20, 180, 1, 1).data;
    return [p[0], p[1], p[2]];
  });
  const isTextColor = d[0] < 60 && d[1] < 60 && d[2] < 60;
  report("D", "Picker column clear at (20,180) — no dark text pixel", !isTextColor, "rgb(" + d.join(",") + ")");

  const pe = await page.evaluate(() => {
    const el = document.getElementById("titleUI");
    el.classList.add("hidden");
    const v = window.getComputedStyle(el.firstElementChild).pointerEvents;
    el.classList.remove("hidden");
    return v;
  });
  report("E", "titleUI.hidden kills pointer-events on children", pe === "none", 'pointer-events = "' + pe + '"');

  await page.screenshot({ path: path.join(ROOT, "title-fixed.png") });
  const shot = path.join(ROOT, "title-fixed.png");
  const sz = fs.existsSync(shot) ? fs.statSync(shot).size : 0;
  report("F", "Screenshot saved → title-fixed.png", sz > 5000, sz + " bytes");

  // ============================================ supplementary: overlap audit
  console.log("\n  -- supplementary overlap audit --");

  // #titleUI children boxes in canvas coordinates, and the true right-hand
  // extent of every instruction line. The preview panel is suppressed for a
  // few frames so its field/sprites don't mask the text extents.
  async function audit(pg, label) {
    console.log(`\n  ${label}`);
    const uiGeom = await pg.evaluate(() => {
      const r = document.getElementById("game").getBoundingClientRect();
      const s = r.width / 480;
      const out = {};
      for (const id of ["titleMsg", "nameInput", "startBtn"]) {
        const b = document.getElementById(id).getBoundingClientRect();
        out[id] = {
          x0: Math.round((b.left - r.left) / s), x1: Math.round((b.right - r.left) / s),
          y0: Math.round((b.top - r.top) / s), y1: Math.round((b.bottom - r.top) / s),
        };
      }
      return out;
    });
    const uiBottom = Math.max(...Object.values(uiGeom).map(b => b.y1));
    const uiRight = Math.max(...Object.values(uiGeom).map(b => b.x1));
    const uiLeft = Math.min(...Object.values(uiGeom).map(b => b.x0));
    console.log(`        #titleUI content: canvas x ${uiLeft}..${uiRight}, y up to ${uiBottom}` +
      `  — controls text starts y=176: ${uiBottom < 176 ? "CLEAR" : "OVERLAP"}`);

    const orig = await pg.evaluate(() => {
      if (typeof drawPreviewPanel !== "function") return false;
      window.__ppOrig = drawPreviewPanel;
      drawPreviewPanel = function () {};
      return true;
    });
    await sleep(250);
    const guard = await pg.evaluate(() => {
      const p = document.getElementById("game").getContext("2d").getImageData(400, 200, 1, 1).data;
      return [p[0], p[1], p[2]];   // panel present -> ~(51,41,97); suppressed -> gradient ~(102,82,195)
    });
    const panelGone = guard[0] > 80;
    const extents = await pg.evaluate(() => {
      const g = document.getElementById("game").getContext("2d");
      const d = g.getImageData(0, 170, 480, 62).data;   // rows 170..231
      const FONT = { f8f8f8: 1, "0f0f12": 1, ffefad: 1 };
      const rows = {};
      for (let y = 0; y < 62; y++) {
        let l = -1, r = -1;
        for (let x = 0; x < 480; x++) {
          const i = (y * 480 + x) * 4;
          const k = [d[i], d[i + 1], d[i + 2]].map(v => v.toString(16).padStart(2, "0")).join("");
          if (FONT[k]) { if (l < 0) l = x; r = x; }
        }
        if (l >= 0) rows[170 + y] = [l, r];
      }
      return rows;
    });
    await pg.evaluate(() => { if (window.__ppOrig) { drawPreviewPanel = window.__ppOrig; delete window.__ppOrig; } });
    await sleep(300);   // panel renders again

    const rowKeys = Object.keys(extents).map(Number);
    const lines = [];
    let cur = null;
    for (const y of rowKeys) {
      if (cur && y - cur.last <= 2) { cur.last = y; cur.r = Math.max(cur.r, extents[y][1]); cur.l = Math.min(cur.l, extents[y][0]); }
      else { if (cur) lines.push(cur); cur = { y0: y, last: y, l: extents[y][0], r: extents[y][1] }; }
    }
    if (cur) lines.push(cur);
    const PANEL_L = 340;   // px = VW - PP_W - 4 = 480 - 136 - 4
    let under = 0;
    console.log(`        preview panel suppressed: ${orig && panelGone ? "yes (extents readable)" : "NO — extents unreliable"}`);
    for (const ln of lines) {
      const over = ln.r >= PANEL_L;
      if (over) under++;
      console.log(`        text line y=${ln.y0}..${ln.last}: x ${ln.l}..${ln.r}` +
        (over ? `   -> RUNS UNDER PANEL by ${ln.r - PANEL_L + 1}px` : "   -> clear of panel"));
    }
    return { under, ok: under === 0 && uiBottom < 176 };
  }

  const desktopAudit = await audit(page, "desktop branch — viewport 1280x720 (screenshot above)");

  // touch branch: mq (max-width:1024px) matches below 1024px
  const tpage = await browser.newPage();
  tpage.setDefaultTimeout(20000);
  await tpage.setViewport({ width: 900, height: 600, deviceScaleFactor: 1 });
  await tpage.goto("http://localhost:" + WEB_PORT + "/index.html", { waitUntil: "networkidle0" });
  await tpage.waitForFunction("() => !!window.G && window.G.state === 0", { timeout: 15000 });
  await sleep(1200);
  const touchAudit = await audit(tpage, "touch branch — viewport 900x600");
  await tpage.close();

  const auditOk = desktopAudit.ok && touchAudit.ok;

  await browser.close();
  try { server.close(); } catch (e) {}
  try { srv.kill(); } catch (e) {}
  freePort5000();

  console.log("\n================================================================");
  console.log(` RESULT (required checks): ${pass} passed, ${fail} failed`);
  console.log(` overlap audit (both branches): ${auditOk ? "PASS — no text under panel, clear of #titleUI" : "SEE WARNINGS ABOVE"}`);
  console.log("================================================================");
  process.exit(fail === 0 && auditOk ? 0 : 1);
})().catch(e => { console.error("\n*** probe error: " + (e && e.stack ? e.stack : e)); process.exit(2); });
