Phase 4: Arcade Hardware — خطة كاملة
ESP32-CAM  ──WiFi──→  scan_server /scan        → الألوان للعبة
ESP32-Ctrl ──WiFi──→  scan_server /ws (WebSocket) → أزرار اللعب
                              ↓
                         Browser ← WebSocket → يحرك اللعبة
Prompt 1 — WebSocket endpoint في scan_server.py
You are working on the pixel-hero project.
scan_server.py is a Flask app running on port 5000.
Add a WebSocket endpoint to it using flask-sock (pip install flask-sock).

The endpoint: ws://localhost:5000/ws

Protocol (ESP32 → server → browser):
  ESP32 sends compact JSON: {"b":"L"} | {"b":"R"} | {"b":"J"} | {"b":"X"}
    L = left, R = right, J = jump, X = release-all
  Server broadcasts it to ALL connected browser clients instantly.

Requirements:
1. Add flask-sock to requirements.txt
2. Add @sock.route('/ws') handler that:
   - keeps a set of connected browser clients (thread-safe with a Lock)
   - on message: parse JSON, validate "b" key is one of L/R/J/X,
     broadcast {"b": value} to all OTHER connected clients
   - on disconnect: remove client from the set cleanly
3. The ESP32 connects as a sender (it sends only, never receives)
4. The browser connects as a receiver (it receives only)
5. Both connect to the same /ws endpoint — server treats them uniformly
   (broadcast to all except sender)
6. Add GET /ws-test that returns {"clients": N} — number of connected WS clients
7. Keep all existing routes (/scan, /health) exactly as they are
8. Add a short comment block at the top of scan_server.py explaining
   the two-client architecture (ESP32 sender + browser receiver)

Only touch scan_server.py and requirements.txt.
Test: run the server, open two ws connections, send {"b":"L"} from one,
confirm the other receives it within 50ms.
---------
Prompt 2 — Browser يستقبل WebSocket ويحرك اللعبة
You are working on the pixel-hero project.
The game runs in the browser. Player input is currently handled in
src/game.js via the `keys` object and `jumpEdge` flag:
  keys["ArrowLeft"] = true/false
  keys["ArrowRight"] = true/false
  keys[" "] = true/false   (space = jump hold)
  jumpEdge = true           (one-shot jump trigger)

Create a new file: src/ws-controller.js

It must:
1. Connect to ws://localhost:5000/ws on DOMContentLoaded
2. Reconnect automatically after 2 seconds if the connection drops
3. On message {"b":"L"}: set keys["ArrowLeft"]=true, keys["ArrowRight"]=false
4. On message {"b":"R"}: set keys["ArrowRight"]=true, keys["ArrowLeft"]=false
5. On message {"b":"J"}: set keys[" "]=true, jumpEdge=true
6. On message {"b":"X"}: set keys["ArrowLeft"]=false,
                              keys["ArrowRight"]=false,
                              keys[" "]=false
7. Show a small connection indicator on the canvas:
   - top-right corner, 6x6 px dot
   - green (PAL.grassL = "#7ce050") when connected
   - red (PAL.red = "#d03028") when disconnected
   Draw it from a wsControllerDraw() function called at the END of
   drawHUD() in src/game.js (add one line there only)
8. Expose window.wsConnected = true/false for the verify harness

Add src/ws-controller.js to index.html BEFORE src/game.js.
Add the wsControllerDraw() call at the end of drawHUD() in src/game.js.

Only touch: src/ws-controller.js (new), index.html, src/game.js (1 line).
--------
Prompt 3 — ESP32-CAM firmware (Arduino)
You are working on the pixel-hero project.
Write complete Arduino firmware for an ESP32-CAM (AI Thinker board)
that captures a photo and POSTs it to the scan server.

File: firmware/esp32_cam/esp32_cam.ino

Hardware:
- AI Thinker ESP32-CAM
- One push button on GPIO 13 (INPUT_PULLUP, active LOW)
- One LED on GPIO 33 (built-in, active LOW) for status

Behavior:
1. On boot: connect to WiFi (SSID/PASS as #define at top of file)
   LED blinks fast (100ms) until connected, then solid ON
2. Main loop: wait for button press on GPIO 13
3. On button press:
   a. LED OFF (taking photo)
   b. Capture JPEG at FRAMESIZE_SVGA (800x600), quality 12
   c. Base64-encode the JPEG
   d. POST to http://<SERVER_IP>:5000/scan
      Content-Type: application/json
      Body: {"image":"data:image/jpeg;base64,<b64>"}
   e. Parse response JSON:
      - if status=="success" and confidence>=0.6: LED blink 3x fast (success)
      - else: LED blink 1x slow 1s (failure / low confidence)
   f. LED back to solid ON (ready)
4. Debounce: ignore button for 2s after a successful capture

#defines at top:
  WIFI_SSID, WIFI_PASS, SERVER_IP, SERVER_PORT (5000)

Libraries needed (list in a comment):
  - WiFi.h, HTTPClient.h, ArduinoJson.h
  - esp_camera.h (built into ESP32 Arduino core)
  - Base64.h (Arduino "base64" library by Densaugeo)

Include the full camera pin definitions for AI Thinker board.
Add a README comment block at the top explaining wiring and
how to set the #defines before flashing.
--------
Prompt 4 — ESP32 Controller firmware (Arduino)
You are working on the pixel-hero project.
Write complete Arduino firmware for an ESP32 (standard, not CAM)
that reads buttons and sends WebSocket messages to the game server.

File: firmware/esp32_ctrl/esp32_ctrl.ino

Hardware:
- ESP32 DevKit (any variant)
- LEFT button:  GPIO 32 (INPUT_PULLUP, active LOW)
- RIGHT button: GPIO 33 (INPUT_PULLUP, active LOW)
- JUMP button:  GPIO 25 (INPUT_PULLUP, active LOW)
- STATUS LED:   GPIO 2  (built-in, active HIGH)

Behavior:
1. On boot: connect to WiFi, then connect to ws://SERVER_IP:5000/ws
   LED blinks 500ms until WS connected, then solid ON
2. Button reading loop (runs every 16ms = ~60Hz):
   - Read all 3 buttons
   - If LEFT pressed (and not already sent): send {"b":"L"}
   - If RIGHT pressed (and not already sent): send {"b":"R"}
   - If JUMP pressed (and not already sent): send {"b":"J"}
   - If ALL released AND last state had any pressed: send {"b":"X"}
   - Track lastState to avoid flooding identical messages
3. Auto-reconnect WebSocket if connection drops (retry every 2s)
4. LED: solid ON = connected, fast blink = reconnecting

#defines at top:
  WIFI_SSID, WIFI_PASS, SERVER_IP, SERVER_PORT (5000)

Libraries:
  - WiFi.h
  - WebSocketsClient.h (arduinoWebSockets by Links2004)

Full working code with setup() and loop().
Add README comment block at top explaining wiring.
----------
Prompt 5 — Verify Phase 4
You are working on the pixel-hero project.
Phase 4 "Arcade Hardware" is complete when ALL pass:

[ ] scan_server.py starts with WebSocket support (/ws endpoint live)
[ ] GET /ws-test returns {"clients": 0} initially
[ ] Two WS clients connect → /ws-test returns {"clients": 2}
[ ] Message {"b":"L"} sent from client A → received by client B within 50ms
[ ] Message {"b":"X"} sent → received correctly
[ ] Invalid message {"b":"Z"} → NOT broadcast (silently dropped)
[ ] src/ws-controller.js exists and connects to ws://localhost:5000/ws
[ ] window.wsConnected = true after connection
[ ] keys["ArrowLeft"] = true after {"b":"L"} received
[ ] jumpEdge = true after {"b":"J"} received
[ ] keys all false after {"b":"X"} received
[ ] Connection dot drawn on canvas (pixel check: top-right area)
[ ] Auto-reconnect fires after server closes connection (within 3s)
[ ] firmware/esp32_cam/esp32_cam.ino exists and compiles (arduino-cli check)
[ ] firmware/esp32_ctrl/esp32_ctrl.ino exists and compiles (arduino-cli check)

Run verify.js and report full output. Target: 0 failures.