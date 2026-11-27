#!/usr/bin/env node
"use strict";
/*
 * verify.js — Phase 4 "Arcade Hardware" automated verification harness.
 *
 * Drives the full ESP32 -> scan_server -> browser path without any hardware:
 *
 *   1. boots scan_server.py (Flask + flask-sock) on port 5000
 *   2. checks the /ws endpoint directly with two raw WebSocket clients
 *      (client counts, relay latency, invalid-message filtering)
 *   3. serves the project and loads index.html in headless Chrome so the real
 *      src/ws-controller.js connects, moves the game's keys/jumpEdge state and
 *      draws the link dot (sampled from the canvas pixels)
 *   4. kills and restarts the server to exercise the auto-reconnect path
 *   5. compiles both PlatformIO firmware projects with `pio run`
 *
 * Stability guard: the full 15-check suite is executed TOTAL_RUNS times in a
 * row inside one process, reusing the same browser page and server. A run only
 * counts as clean at 15/15 with 0 failures, and "PHASE 4 COMPLETE" is printed
 * only when *every* run is clean. If any run fails, the failed check numbers
 * and the run they failed in are reported.
 *
 * The {"b":"J"} edge is observed through the monotonic window.wsJumpCount
 * counter (bumped by ws-controller.js on receipt) instead of the one-shot
 * jumpEdge flag, which the game's rAF loop can consume within the same frame.
 *
 * Run:  node verify.js
 */

const { spawn, execSync } = require("child_process");
const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");
const puppeteer = require("puppeteer-core");

const ROOT = path.resolve(__dirname);
const SCAN_ORIGIN = "http://127.0.0.1:5000";
const WEB_PORT = 8099;
const WEB_ORIGIN = "http://localhost:" + WEB_PORT;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "pixelhero-p4-"));
const FIRMWARE = {
  cam: path.join(ROOT, "firmware", "esp32_cam"),
  ctrl: path.join(ROOT, "firmware", "esp32_ctrl"),
};
const PIO = ["python", ["-m", "platformio", "run", "-d", ""]]; // [cmd, args(dir filled in)]
const TOTAL_RUNS = 3;                                   // stability guard iterations

// ------------------------------------------------------------------ reporting
// Each run gets its own results array + check(), so per-run pass/fail counts
// can be reported independently of the other runs.
function makeCheck(results) {
  return function check(num, name, ok, detail) {
    results.push({ num, name, ok: !!ok });
    const tag = ok ? "PASS" : "FAIL";
    const lines = detail ? String(detail).split("\n") : [""];
    console.log(`  [${num}] ${name}`);
    console.log(`        ${tag}${lines[0] ? "  " + lines[0] : ""}`);
    for (let i = 1; i < lines.length; i++) console.log(`        ${lines[i]}`);
  };
}

// ------------------------------------------------------------------ utils
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, timeoutMs, stepMs = 100) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try { const v = await fn(); if (v) return v; } catch (e) { /* keep polling */ }
    await sleep(stepMs);
  }
  return null;
}
async function getJson(url, opts = {}, timeoutMs = 10000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, Object.assign({ signal: ctrl.signal }, opts));
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch (e) { /* keep null */ }
    return { status: res.status, ok: res.ok, text, json };
  } finally { clearTimeout(t); }
}
function openWs(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    ws.onopen = () => resolve(ws);
    ws.onerror = () => reject(new Error("ws failed: " + url));
    setTimeout(() => reject(new Error("ws timeout: " + url)), 5000);
  });
}

// ------------------------------------------------------------------ scan server
function spawnScanServer() {
  const proc = spawn("python", ["scan_server.py"], {
    cwd: ROOT,
    windowsHide: true,
    env: Object.assign({}, process.env, { PYTHONIOENCODING: "utf-8", PYTHONUTF8: "1" }),
  });
  let stderr = "";
  proc.stderr.on("data", (d) => (stderr += d.toString()));
  proc.stdout.on("data", () => {});
  return { proc, getStderr: () => stderr };
}
async function waitForServerBoot() {
  return waitFor(async () => {
    const r = await getJson(SCAN_ORIGIN + "/health", {}, 3000);
    return r.ok && r.json && r.json.status === "ok";
  }, 30000, 400);
}
// free port 5000 if a previous run (or an old server) is still squatting on it
function freePort5000() {
  try {
    execSync(
      'powershell -NoProfile -Command "$c=Get-NetTCPConnection -LocalPort 5000 -State Listen -ErrorAction SilentlyContinue; ' +
      'if ($c) { Stop-Process -Id $c.OwningProcess -Force -ErrorAction SilentlyContinue }"',
      { stdio: "ignore", windowsHide: true }
    );
  } catch (e) { /* best effort */ }
}

// ------------------------------------------------------------------ static server
const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".png": "image/png", ".json": "application/json",
};
function startStaticServer() {
  const server = http.createServer((req, res) => {
    let p = "";
    try { p = decodeURIComponent(new URL(req.url, WEB_ORIGIN).pathname); }
    catch (e) { res.writeHead(400); res.end(); return; }
    if (p === "/") p = "/index.html";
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

// ------------------------------------------------------------------ chrome
function findChrome() {
  const cands = [
    process.env.CHROME_PATH,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  ].filter(Boolean);
  for (const c of cands) if (fs.existsSync(c)) return c;
  throw new Error("no Chrome/Edge executable found (set CHROME_PATH)");
}

// expose the game's lexical `let` bindings (keys, jumpEdge) to the isolated
// evaluate world — must run as a real <script> in the page's global scope
async function installGameBridge(page) {
  await page.evaluate(() => {
    if (window.__game) return true;
    const s = document.createElement("script");
    s.textContent =
      "window.__game={get keys(){return keys;}," +
      "get jumpEdge(){return jumpEdge;},set jumpEdge(v){jumpEdge=v;}};";
    document.body.appendChild(s);
    return true;
  });
  await waitFor(() => page.evaluate(() => !!window.__game), 5000, 50);
}

// exact opaque-pixel histogram of a canvas region
async function canvasRegion(page, x, y, w, h) {
  return page.evaluate((rx, ry, rw, rh) => {
    const c = document.getElementById("game");
    const g = c.getContext("2d");
    const d = g.getImageData(rx, ry, rw, rh).data;
    const counts = {};
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 255) continue;
      const k = [d[i], d[i + 1], d[i + 2]]
        .map((v) => v.toString(16).padStart(2, "0")).join("");
      counts[k] = (counts[k] || 0) + 1;
    }
    return counts;
  }, x, y, w, h);
}

// ------------------------------------------------------------------ firmware
function pioRun(projectDir, label) {
  return new Promise((resolve) => {
    const args = PIO[1].slice(0, -1).concat(projectDir);
    const proc = spawn(PIO[0], args, {
      windowsHide: true,
      env: Object.assign({}, process.env, { PYTHONIOENCODING: "utf-8", PYTHONUTF8: "1" }),
    });
    let out = "";
    proc.stdout.on("data", (d) => (out += d.toString()));
    proc.stderr.on("data", (d) => (out += d.toString()));
    const done = () => resolve({ out });
    proc.on("close", done);
    proc.on("error", done);
    setTimeout(() => { try { proc.kill(); } catch (e) {} resolve({ out: out + "\n[harness] pio run timed out" }); }, 600000);
  });
}

// ================================================================== environment
// Booted once and reused by every run: the scan server, the static project
// server and the headless browser page all survive across runs so the three
// iterations exercise the same process / browser / server end to end.
async function setupEnv() {
  console.log("\n-- booting scan_server.py (flask + flask-sock) on port 5000 ...");
  freePort5000();
  await sleep(400);
  const env = {
    srv: spawnScanServer(),
    server: null,
    browser: null,
    page: null,
    pageErrors: [],
  };
  await waitForServerBoot();

  console.log("-- launching the browser (reused across all " + TOTAL_RUNS + " runs) ...");
  env.server = await startStaticServer();
  env.browser = await puppeteer.launch({
    executablePath: findChrome(),
    headless: true,
    args: [
      "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "--hide-scrollbars",
      "--disable-background-timer-throttling", "--disable-renderer-backgrounding",
      "--mute-audio", "--auto-accept-camera-and-microphone-permissions",
    ],
    userDataDir: path.join(TMP, "chrome-profile"),
    defaultViewport: { width: 900, height: 600 },
  });
  env.pageErrors = [];
  return env;
}

// ================================================================== one suite run
// The full 15-check suite. `env` is shared across runs; `check` records into
// this run's own results array.
async function runSuite(run, check, env) {
  // The browser is shared across runs, but the page is not: closing the
  // previous page is the only reliable way to drop its /ws client (navigating
  // to about:blank leaves the document in the back/forward cache with its
  // socket open, which would skew the /ws-test client counts).
  if (env.page) {
    try { await env.page.close(); } catch (e) { /* already gone */ }
    env.page = null;
  }
  const page = await env.browser.newPage();
  page.setDefaultTimeout(30000);
  page.on("pageerror", (e) => env.pageErrors.push(String(e.message)));
  env.page = page;

  // The new page is not on the game URL yet, so it holds no /ws client; the
  // server-side client-count checks start from a clean slate.
  const zero = await waitFor(async () => {
    const r = await getJson(SCAN_ORIGIN + "/ws-test", {}, 3000);
    return r.ok && r.json && r.json.clients === 0;
  }, 5000, 100);
  if (!zero) console.log("        (note: /ws-test did not settle at 0 clients)");

  // -------------------------------------------------- check 1: server live
  const booted = await waitForServerBoot();
  const crashed = env.srv.proc.exitCode !== null && env.srv.proc.exitCode !== undefined;
  const srvErr = env.srv.getStderr();
  const wsLive = booted && !crashed && !/Traceback|Address already in use/i.test(srvErr);
  check(1, "scan_server.py starts with WebSocket support (/ws endpoint live)",
    wsLive,
    booted && !crashed
      ? "server up, /health ok" + (srvErr.trim() ? "\n        stderr: " + srvErr.trim() : "")
      : "failed to boot" + (srvErr.trim() ? "\n        stderr: " + srvErr.trim() : ""));

  // -------------------------------------------------- /ws-test counts
  const t0 = await getJson(SCAN_ORIGIN + "/ws-test");
  check(2, 'GET /ws-test returns {"clients": 0} initially',
    t0.status === 200 && t0.json && t0.json.clients === 0,
    "HTTP " + t0.status + "  body: " + (t0.json ? JSON.stringify(t0.json) : t0.text));

  let clientA = null, clientB = null;
  try { clientA = await openWs("ws://127.0.0.1:5000/ws"); } catch (e) { clientA = null; }
  try { clientB = await openWs("ws://127.0.0.1:5000/ws"); } catch (e) { clientB = null; }
  await sleep(200);
  const t2 = await getJson(SCAN_ORIGIN + "/ws-test");
  check(3, "Two WS clients connect -> /ws-test returns {\"clients\": 2}",
    !!clientA && !!clientB && t2.json && t2.json.clients === 2,
    "clients opened: A=" + !!clientA + " B=" + !!clientB +
      "   /ws-test body: " + (t2.json ? JSON.stringify(t2.json) : t2.text));

  // -------------------------------------------------- relay latency (L)
  let latency = null, aEcho = false;
  const recvB = [];
  clientB.onmessage = (e) => recvB.push({ data: e.data, t: performance.now() });
  clientA.onmessage = () => { aEcho = true; };      // sender must NOT get its own msg
  const tSend = performance.now();
  clientA.send(JSON.stringify({ b: "L" }));
  await waitFor(() => recvB.length > 0, 1000, 10);
  if (recvB.length) latency = Math.round(recvB[0].t - tSend);
  await sleep(200);
  check(4, 'Message {"b":"L"} sent from client A -> received by client B within 50ms',
    latency !== null && latency <= 50 && recvB.some((m) => m.data === '{"b": "L"}') && !aEcho,
    latency !== null
      ? `B received ${JSON.stringify(recvB[0].data)} in ${latency} ms (limit 50)   sender echo: ${aEcho}`
      : "B never received the message");

  // -------------------------------------------------- relay X
  recvB.length = 0;
  clientA.send(JSON.stringify({ b: "X" }));
  const gotX = await waitFor(() => recvB.some((m) => m.data === '{"b": "X"}'), 1000, 10);
  check(5, 'Message {"b":"X"} sent -> received correctly',
    !!gotX,
    gotX ? "B received " + JSON.stringify(recvB[0].data) : "B never received {\"b\":\"X\"}");

  // -------------------------------------------------- invalid dropped
  recvB.length = 0;
  clientA.send(JSON.stringify({ b: "Z" }));
  clientA.send("{not even json");
  await sleep(400);
  check(6, 'Invalid message {"b":"Z"} -> NOT broadcast (silently dropped)',
    recvB.length === 0,
    recvB.length === 0
      ? "Z + malformed produced no broadcast to B"
      : "B received " + JSON.stringify(recvB.map((m) => m.data)));

  // -------------------------------------------------- browser side
  await page.goto(WEB_ORIGIN + "/index.html", { waitUntil: "networkidle0" });
  await page.waitForFunction("() => !!window.G && typeof window.wsConnected === 'boolean'", { timeout: 20000 });
  await installGameBridge(page);

  // ws-controller must exist + connect
  const wsFile = path.join(ROOT, "src", "ws-controller.js");
  const exists = fs.existsSync(wsFile);
  const src = exists ? fs.readFileSync(wsFile, "utf8") : "";
  const connected = await waitFor(() => page.evaluate(() => window.wsConnected === true), 10000, 100);
  const tagged = await page.evaluate(() =>
    Array.from(document.scripts).some((s) => (s.src || "").indexOf("ws-controller.js") >= 0));
  check(7, "src/ws-controller.js exists and connects to ws://localhost:5000/ws",
    exists && /ws:\/\/localhost:5000\/ws/.test(src) && tagged && !!connected,
    `file exists: ${exists}   URL constant present: ${/ws:\/\/localhost:5000\/ws/.test(src)}   ` +
      `loaded via <script>: ${tagged}   connected: ${!!connected}`);

  check(8, "window.wsConnected = true after connection",
    !!connected, "window.wsConnected = " + await page.evaluate(() => window.wsConnected));

  // start a real game and pause it so the update loop cannot consume our inputs
  await page.evaluate(() => { window.G.start(); window.G.paused = true; return true; });
  await sleep(300);
  const keyState = () => page.evaluate(() => JSON.stringify({
    L: !!window.__game.keys["ArrowLeft"], R: !!window.__game.keys["ArrowRight"],
    S: !!window.__game.keys[" "], je: !!window.__game.jumpEdge,
  }));
  const resetInputs = () => page.evaluate(() => {
    for (const k of Object.keys(window.__game.keys)) window.__game.keys[k] = false;
    window.__game.jumpEdge = false;
    return true;
  });

  // keyState() yields a JSON string (always truthy), so a raw waitFor() would
  // return on the first poll, before the relayed button event has landed.
  // waitKeys() keeps polling until the state satisfies pred.
  const waitKeys = (pred, timeoutMs = 2000) =>
    waitFor(async () => {
      const st = JSON.parse(await keyState());
      return pred(st) ? st : null;
    }, timeoutMs, 50);

  // L -> ArrowLeft
  await resetInputs();
  clientA.send(JSON.stringify({ b: "L" }));
  const afterL = await waitKeys((st) => st.L === true && st.R === false);
  check(9, 'keys["ArrowLeft"] = true after {"b":"L"} received',
    !!afterL && afterL.L === true && afterL.R === false,
    "keys state: " + (afterL ? JSON.stringify(afterL) : "never settled"));

  // J -> jumpEdge. The game's rAF loop consumes the one-shot jumpEdge flag in
  // the same frame it fires, so reading jumpEdge directly is racy. Instead read
  // the monotonic window.wsJumpCount that ws-controller.js bumps on every
  // {"b":"J"} receipt and assert it advanced by at least one.
  await resetInputs();
  const before = await page.evaluate(() => window.wsJumpCount);
  clientA.send(JSON.stringify({ b: "J" }));
  await sleep(100);
  const after = await page.evaluate(() => window.wsJumpCount);
  const ks = await keyState();
  check(10, 'jumpEdge fired after {"b":"J"} (wsJumpCount incremented)',
    typeof before === "number" && typeof after === "number" && after > before,
    "wsJumpCount: " + before + " -> " + after +
      "  (+ " + ((typeof before === "number" && typeof after === "number") ? after - before : "?") +
      ")   keys state: " + ks);

  // X -> all released
  await resetInputs();
  clientA.send(JSON.stringify({ b: "L" }));        // arm something first
  await waitFor(() => page.evaluate(() => !!window.__game.keys["ArrowLeft"]), 2000, 50);
  clientA.send(JSON.stringify({ b: "X" }));
  const afterX = await waitKeys((st) => st.L === false && st.R === false && st.S === false);
  check(11, 'keys all false after {"b":"X"} received',
    !!afterX && afterX.L === false && afterX.R === false && afterX.S === false,
    "keys state: " + (afterX ? JSON.stringify(afterX) : "never settled"));

  // -------------------------------------------------- connection dot (green)
  await page.evaluate(() => { window.G.paused = false; return true; });
  await sleep(400);
  const greenDot = await canvasRegion(page, 469, 3, 12, 9);
  const greenOk = (greenDot["7ce050"] || 0) > 0;    // PAL.grassL
  check(12, "Connection dot drawn on canvas (pixel check: top-right area)",
    greenOk,
    "top-right region pixels: " + JSON.stringify(greenDot) +
      "\n        #7ce050 (PAL.grassL, connected) px: " + (greenDot["7ce050"] || 0));

  // -------------------------------------------------- auto-reconnect
  console.log("\n-- killing the scan server to test auto-reconnect ...");
  env.srv.proc.kill();
  freePort5000();                                   // make sure 5000 is really free
  await sleep(300);                                 //   before the respawn binds it
  const tKill = Date.now();
  const down = await waitFor(() => page.evaluate(() => window.wsConnected === false), 6000, 50);
  const tDown = Date.now();

  // while the link is down the dot must go red (PAL.red = #d03028)
  await sleep(300);
  const redDot = await canvasRegion(page, 469, 3, 12, 9);
  const redOk = (redDot["d03028"] || 0) > 0;

  // restart the server as fast as possible and let ws-controller reconnect
  const srv2 = spawnScanServer();
  const healthy2 = await waitForServerBoot();
  const tHealthy = Date.now();
  const up = healthy2
    ? await waitFor(() => page.evaluate(() => window.wsConnected === true), 8000, 50)
    : null;
  const tUp = Date.now();

  const dropToReconnect = tDown ? tUp - tDown : null;
  const readyToReconnect = tHealthy ? tUp - tHealthy : null;
  check(13, "Auto-reconnect fires after server closes connection (within 3s)",
    !!down && !!up && dropToReconnect !== null && dropToReconnect <= 3000 && redOk,
    (down ? "link dropped " + (tDown - tKill) + " ms after kill" : "link never dropped") +
      (healthy2 ? "\n        replacement server healthy " + (tHealthy - tKill) + " ms after kill" : "\n        replacement server never booted") +
      (up ? "\n        reconnected " + dropToReconnect + " ms after the drop (" + readyToReconnect +
            " ms after the server was reachable again)" : "\n        never reconnected") +
      "\n        red disconnect dot present while down: " + redOk +
      "  (#d03028 px: " + (redDot["d03028"] || 0) + ")");

  env.srv = srv2;   // track the live server for the next run + final cleanup

  // close the raw clients (the browser + static server stay up for the next run)
  try { clientA.close(); } catch (e) {}
  try { clientB.close(); } catch (e) {}

  // -------------------------------------------------- firmware compiles
  console.log("\n-- compiling firmware with PlatformIO (pio run) ...");
  const cam = await pioRun(FIRMWARE.cam, "esp32_cam");
  const camOk = /\[SUCCESS\]/.test(cam.out) && !/\[FAILED\]/.test(cam.out);
  check(14, "firmware/esp32_cam exists and compiles (pio run)",
    fs.existsSync(path.join(FIRMWARE.cam, "platformio.ini")) &&
      fs.existsSync(path.join(FIRMWARE.cam, "src", "main.cpp")) && camOk,
    cam.out.trim().split("\n").filter((l) => /SUCCESS|FAILED|error:|RAM:|Flash:/i.test(l))
      .map((l) => l.trim()).join("\n        "));

  const ctrl = await pioRun(FIRMWARE.ctrl, "esp32_ctrl");
  const ctrlOk = /\[SUCCESS\]/.test(ctrl.out) && !/\[FAILED\]/.test(ctrl.out);
  check(15, "firmware/esp32_ctrl exists and compiles (pio run)",
    fs.existsSync(path.join(FIRMWARE.ctrl, "platformio.ini")) &&
      fs.existsSync(path.join(FIRMWARE.ctrl, "src", "main.cpp")) && ctrlOk,
    ctrl.out.trim().split("\n").filter((l) => /SUCCESS|FAILED|error:|RAM:|Flash:/i.test(l))
      .map((l) => l.trim()).join("\n        "));
}

// ================================================================== main
async function main() {
  console.log("================================================================");
  console.log(' PIXEL HERO  —  Phase 4 "Arcade Hardware" verification');
  console.log("================================================================");
  console.log(" work dir: " + TMP);

  const env = await setupEnv();

  // -------------------------------------------------- TOTAL_RUNS passes
  const allRuns = [];
  for (let run = 1; run <= TOTAL_RUNS; run++) {
    console.log("\n================================================================");
    console.log(" RUN " + run + "/" + TOTAL_RUNS + "  —  full 15-check suite");
    console.log("================================================================");

    const results = [];
    const check = makeCheck(results);
    const record = { run, results, aborted: false };
    try {
      await runSuite(run, check, env);
    } catch (e) {
      record.aborted = true;
      console.error("\n*** run " + run + " aborted: " + (e && e.stack ? e.stack : e));
    }

    const failed = results.filter((r) => !r.ok);
    console.log("\n-- RUN " + run + " RESULT: " +
      (results.length - failed.length) + "/" + results.length +
      " checks passed, " + failed.length +
      (failed.length === 1 ? " failure" : " failures"));
    if (failed.length) {
      console.log("   failed checks: " + failed.map((r) => "#" + r.num).join(", "));
    }
    if (env.pageErrors.length) {
      console.log("-- page errors during run " + run + ": " + env.pageErrors.length);
      env.pageErrors.forEach((e) => console.log("   " + e));
      env.pageErrors.length = 0;
    }
    allRuns.push(record);
    if (run < TOTAL_RUNS) await sleep(500);
  }

  // -------------------------------------------------- cleanup
  try { env.srv.proc.kill(); } catch (e) {}
  try { await env.browser.close(); } catch (e) {}
  try { env.server.close(); } catch (e) {}
  return finish(allRuns);
}

function finish(allRuns) {
  console.log("\n================================================================");
  console.log(" STABILITY GUARD — " + allRuns.length + " consecutive suite runs");
  console.log("================================================================");
  let allClean = allRuns.length === TOTAL_RUNS;
  allRuns.forEach((rec) => {
    const failed = rec.results.filter((r) => !r.ok);
    const clean = !rec.aborted && rec.results.length === 15 && failed.length === 0;
    if (!clean) allClean = false;
    console.log(" RUN " + rec.run + ": " +
      (rec.results.length - failed.length) + "/" + rec.results.length +
      " checks passed, " + failed.length +
      (failed.length === 1 ? " failure" : " failures") +
      (rec.aborted ? "   (run aborted)" : "") +
      (failed.length
        ? "   failed: " + failed.map((r) => "#" + r.num + " " + r.name).join(" | ")
        : "   — clean"));
  });
  console.log("================================================================");
  if (allClean) {
    console.log(" *** PHASE 4 COMPLETE — " + TOTAL_RUNS + "/" + TOTAL_RUNS +
      " runs clean, 0 failures ***");
  } else {
    console.log(" *** PHASE 4 INCOMPLETE — at least one run failed; see above ***");
  }
  console.log("================================================================");
  process.exit(allClean ? 0 : 1);
}

main().catch((e) => {
  console.error("\n*** harness error: " + (e && e.stack ? e.stack : e));
  process.exit(2);
});
