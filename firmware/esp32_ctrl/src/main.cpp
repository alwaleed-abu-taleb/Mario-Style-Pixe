/*
 * ===========================================================================
 *  PIXEL HERO — ESP32 arcade gamepad controller
 * ===========================================================================
 *  Reads three buttons and ships them as compact JSON over a WebSocket to the
 *  pixel-hero scan server, which relays each press to the browser running the
 *  game (see src/ws-controller.js). The ESP32 is a pure sender: it sends and
 *  never reads from the socket.
 *
 *  Wiring (any ESP32 DevKit)
 *  -------------------------
 *    GPIO 32  LEFT  button to GND  (INPUT_PULLUP, active LOW = pressed)
 *    GPIO 33  RIGHT button to GND  (INPUT_PULLUP, active LOW = pressed)
 *    GPIO 25  JUMP  button to GND  (INPUT_PULLUP, active LOW = pressed)
 *    GPIO  2  STATUS LED (on-board, active HIGH)
 *
 *  Before flashing — edit the four #defines below to match your network:
 *    WIFI_SSID / WIFI_PASS  your WiFi (2.4 GHz; the ESP32 has no 5 GHz radio)
 *    SERVER_IP / SERVER_PORT the machine running `python scan_server.py`
 *
 *  Protocol
 *  --------
 *    {"b":"L"}  LEFT pressed     {"b":"R"}  RIGHT pressed
 *    {"b":"J"}  JUMP pressed     {"b":"X"}  all buttons released
 *  Each message is sent at most once per state change, so holding a button
 *  never floods the link. The buttons are sampled at ~60 Hz (every 16 ms).
 *
 *  LED
 *  ---
 *    solid ON       WebSocket connected (gamepad live)
 *    fast blink     WiFi connecting / WebSocket reconnecting (every ~100 ms)
 *
 *  Libraries (declared in platformio.ini)
 *  --------------------------------------
 *    WiFi.h                ESP32 Arduino core
 *    WebSocketsClient.h    https://github.com/Links2004/arduinoWebSockets
 *
 *  Build with PlatformIO:  `pio run`
 * ===========================================================================
 */

#include <Arduino.h>
#include <WiFi.h>
#include <WebSocketsClient.h>

// --------------------------------------------------------------------- config
#define WIFI_SSID   "YOUR_WIFI_SSID"
#define WIFI_PASS   "YOUR_WIFI_PASSWORD"
#define SERVER_IP   "192.168.1.10"
#define SERVER_PORT 5000
#define WS_PATH     "/ws"

#define BTN_LEFT   32          // active LOW (INPUT_PULLUP)
#define BTN_RIGHT  33
#define BTN_JUMP   25
#define LED_PIN     2          // active HIGH

#define POLL_MS       16       // ~60 Hz button sampling
#define RECONNECT_MS 2000      // WebSocket retry interval

static WebSocketsClient wsClient;
static bool wsReady = false;               // WS open and able to send
static unsigned long lastWsAttempt = 0;
static unsigned long lastPoll = 0;

// bitmask of the three buttons, current and previous
static uint8_t btnState = 0;
static uint8_t btnPrev  = 0;
#define BIT_LEFT  0x01
#define BIT_RIGHT 0x02
#define BIT_JUMP  0x04

static void ledOn()  { digitalWrite(LED_PIN, HIGH); }
static void ledOff() { digitalWrite(LED_PIN, LOW); }

// fast-blink while not linked (called repeatedly from loop)
static void blinkWaiting() {
  static unsigned long t = 0;
  const unsigned long now = millis();
  if (now - t >= 100) {
    t = now;
    digitalWrite(LED_PIN, digitalRead(LED_PIN) == HIGH ? LOW : HIGH);
  }
}

static uint8_t readButtons() {
  uint8_t b = 0;
  if (digitalRead(BTN_LEFT)  == LOW) b |= BIT_LEFT;
  if (digitalRead(BTN_RIGHT) == LOW) b |= BIT_RIGHT;
  if (digitalRead(BTN_JUMP)  == LOW) b |= BIT_JUMP;
  return b;
}

static void sendEvent(char b) {
  const char msg[] = { '{', '"', 'b', '"', ':', '"', b, '"', '}', '\0' };
  wsClient.sendTXT(msg);
  Serial.printf("[pad] %c\n", b);
}

// keep the WebSocket alive (connect + reconnect)
static void wsMaintain() {
  if (wsClient.isConnected()) return;
  wsReady = false;
  const unsigned long now = millis();
  if (now - lastWsAttempt >= RECONNECT_MS) {
    lastWsAttempt = now;
    Serial.println("[ws] connecting...");
    wsClient.begin(SERVER_IP, SERVER_PORT, WS_PATH);
  }
}

void webSocketEvent(WStype_t type, uint8_t* payload, size_t length) {
  switch (type) {
    case WStype_DISCONNECTED:
      wsReady = false;
      Serial.println("[ws] disconnected");
      break;
    case WStype_CONNECTED:
      wsReady = true;
      Serial.printf("[ws] connected to ws://%s:%d%s\n", SERVER_IP, SERVER_PORT, WS_PATH);
      break;
    case WStype_ERROR:
      wsReady = false;
      Serial.println("[ws] error");
      break;
    default:  // we are a sender; incoming traffic is ignored
      break;
  }
  (void)payload;
  (void)length;
}

// --------------------------------------------------------------------- entry
void setup() {
  Serial.begin(115200);
  delay(200);
  Serial.println("\n[pad] pixel-hero esp32-ctrl booting");

  pinMode(BTN_LEFT,  INPUT_PULLUP);
  pinMode(BTN_RIGHT, INPUT_PULLUP);
  pinMode(BTN_JUMP,  INPUT_PULLUP);
  pinMode(LED_PIN,   OUTPUT);
  ledOff();

  Serial.printf("[net] connecting to %s", WIFI_SSID);
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  WiFi.setAutoReconnect(true);
  while (WiFi.status() != WL_CONNECTED) {      // fast blink until linked
    Serial.print(".");
    blinkWaiting();
    delay(10);
  }
  Serial.print("\n[net] IP: "); Serial.println(WiFi.localIP());

  wsClient.begin(SERVER_IP, SERVER_PORT, WS_PATH);
  wsClient.onEvent(webSocketEvent);
  wsClient.setReconnectInterval(RECONNECT_MS);
  lastWsAttempt = millis();

  Serial.println("[pad] ready");
}

void loop() {
  wsClient.loop();                             // drive the WebSocket client
  wsMaintain();                                // reconnect if it dropped

  // ~60 Hz button sampling
  const unsigned long now = millis();
  if (now - lastPoll < POLL_MS) {
    if (!wsReady) blinkWaiting();              // show link state while waiting
    return;
  }
  lastPoll = now;

  if (wsReady) ledOn();                        // solid ON = live
  else        blinkWaiting();

  btnState = readButtons();
  if (btnState == btnPrev) return;             // nothing changed

  // send an event per newly-pressed button
  if ((btnState & BIT_LEFT)  && !(btnPrev & BIT_LEFT))  sendEvent('L');
  if ((btnState & BIT_RIGHT) && !(btnPrev & BIT_RIGHT)) sendEvent('R');
  if ((btnState & BIT_JUMP)  && !(btnPrev & BIT_JUMP))  sendEvent('J');

  // everything released (and something was pressed before) -> release-all
  if (btnState == 0 && btnPrev != 0) sendEvent('X');

  btnPrev = btnState;
}
