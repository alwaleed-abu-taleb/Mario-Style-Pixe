#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""scan_server.py — tiny Flask wrapper around vision_scanner.py.

Routes
------
POST /scan    {"image": "<base64 PNG>"}  ->  the JSON report produced by
              vision_scanner.py, with a hard 10-second timeout (504 on timeout).
GET  /health  ->  {"status": "ok", "version": "1.0"}
WS   /ws      ->  game-controller bridge (see "Two-client architecture" below)
GET  /ws-test ->  {"clients": N} number of currently connected WS clients

Two-client architecture (Phase 4 arcade hardware)
-------------------------------------------------
The same /ws endpoint serves two kinds of peer, and the server treats them
uniformly:

  * ESP32 senders  — the ESP32-CAM (template photos, over plain HTTP /scan)
    and ESP32-Ctrl (buttons) push compact JSON button events and never read.
  * browser receiver — src/ws-controller.js connects on page load, listens,
    and translates the events into the game's `keys` / `jumpEdge` state.

Every valid event received from one client is relayed to all the OTHER
connected clients (the sender is excluded), so a button press on the
controller reaches the browser in one hop. Invalid payloads are dropped
silently; the sender set is guarded by a Lock so the threaded dev server
can add/remove clients concurrently.

CORS is open to localhost only. Runs on port 5000.

The scanner runs as a subprocess (its own process, so a hang or crash in
OpenCV can never take the server down) on a temp file holding the decoded
image; its --out report is parsed and returned verbatim.

Run:  python scan_server.py
"""

from __future__ import annotations

import base64
import io
import json
import os
import re
import subprocess
import sys
import tempfile
from threading import Lock

from flask import Flask, jsonify, request
from flask_cors import CORS
from flask_sock import Sock

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
SCANNER = os.path.join(BASE_DIR, "vision_scanner.py")
SCAN_TIMEOUT = 10                       # seconds -> subprocess timeout on /scan
LOCALHOST_ORIGINS = [                   # CORS: localhost (any port) only
    re.compile(r"^http://localhost(:\d+)?$"),
    re.compile(r"^https?://127\.0\.0\.1(:\d+)?$"),
]

app = Flask(__name__)
CORS(app, resources={r"/*": {"origins": LOCALHOST_ORIGINS, "methods": ["GET", "POST", "OPTIONS"]}})
sock = Sock(app)                     # /ws bridge: ESP32 senders -> browser receiver

# Currently connected /ws clients (ESP32 controllers and browsers alike).
# Guarded by WS_LOCK: the threaded dev server handles each connection in its
# own thread, so add/remove/broadcast must be serialized.
WS_CLIENTS = set()
WS_LOCK = Lock()
WS_VALID_BUTTONS = ("L", "R", "J", "X")   # left / right / jump / release-all


def scanner_error(status, error, http_code):
    """Error body in vision_scanner.py's own report shape."""
    return jsonify({"template_type": None, "colors": {}, "confidence": 0.0,
                    "status": status, "error": error}), http_code


def decode_b64_image(raw_b64):
    """Validate a base64 image (data-URI or bare) and write it to a temp file."""
    s = "".join(raw_b64.split())                       # tolerate stray whitespace
    if s.startswith("data:") and "," in s:
        s = s.split(",", 1)[1]                         # strip the data-URI prefix
    data = base64.b64decode(s, validate=True)          # raises on bad base64
    if not data:
        raise ValueError("empty image payload")
    from PIL import Image
    with Image.open(io.BytesIO(data)) as im:           # is it really an image?
        fmt = (im.format or "PNG").lower()
    fd, path = tempfile.mkstemp(suffix="." + fmt)
    with os.fdopen(fd, "wb") as f:
        f.write(data)
    return path


@app.route("/scan", methods=["POST"])
def scan():
    body = request.get_json(silent=True, force=True)
    if not isinstance(body, dict) or not isinstance(body.get("image"), str):
        return scanner_error("error", "body must be JSON: {\"image\": \"<base64 PNG>\"}", 400)
    try:
        img_path = decode_b64_image(body["image"])
    except Exception as e:                             # noqa: BLE001
        return scanner_error("error", f"cannot decode image: {e}", 400)

    fd, report_path = tempfile.mkstemp(suffix=".json")
    os.close(fd)
    try:
        try:
            subprocess.run(
                [sys.executable, SCANNER, img_path, "--out", report_path, "--allow-no-markers"],
                cwd=BASE_DIR, timeout=SCAN_TIMEOUT,
                capture_output=True, check=False, text=True,
            )
        except subprocess.TimeoutExpired:
            return scanner_error("timeout", f"scan exceeded {SCAN_TIMEOUT} seconds", 504)
        with open(report_path, "rb") as f:
            report = json.load(f)                      # scanner wrote its own JSON
        return jsonify(report)                         # returned verbatim
    except Exception as e:                             # noqa: BLE001
        return scanner_error("error", f"scanner failure: {e}", 500)
    finally:
        for p in (img_path, report_path):
            try:
                os.unlink(p)
            except OSError:
                pass


@app.route("/health", methods=["GET"])
def health():
    return jsonify({"status": "ok", "version": "1.0"})


# --------------------------------------------------------------------------- ws
@sock.route("/ws")
def ws_bridge(conn):
    """Controller bridge: relay valid button events to every OTHER client.

    The ESP32-Ctrl connects as a sender (write-only), the browser connects as
    a receiver (read-only); both hit this same route and are treated the same.
    """
    with WS_LOCK:
        WS_CLIENTS.add(conn)
    try:
        while True:
            raw = conn.receive()
            if raw is None:                     # client disconnected
                break
            try:
                msg = json.loads(raw)
            except (ValueError, TypeError):     # not JSON -> drop silently
                continue
            button = msg.get("b") if isinstance(msg, dict) else None
            if button not in WS_VALID_BUTTONS:  # unknown button -> drop silently
                continue
            payload = json.dumps({"b": button})
            with WS_LOCK:
                others = [c for c in WS_CLIENTS if c is not conn]
            for c in others:                    # send outside the lock
                try:
                    c.send(payload)
                except Exception:               # noqa: BLE001 — peer gone
                    pass
    finally:
        with WS_LOCK:
            WS_CLIENTS.discard(conn)


@app.route("/ws-test", methods=["GET"])
def ws_test():
    with WS_LOCK:
        return jsonify({"clients": len(WS_CLIENTS)})


if __name__ == "__main__":
    print("PIXEL HERO SCAN SERVER — http://localhost:5000")
    app.run(host="127.0.0.1", port=5000, debug=False)
