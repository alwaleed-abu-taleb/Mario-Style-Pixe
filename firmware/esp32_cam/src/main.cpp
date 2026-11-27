/*
 * ===========================================================================
 *  PIXEL HERO — ESP32-CAM arcade scanner camera
 * ===========================================================================
 *  Captures a JPEG of a coloured paper template and POSTs it to the pixel-hero
 *  scan server, which extracts the zone colours and feeds them to the game.
 *
 *  Wiring (AI-Thinker ESP32-CAM)
 *  -----------------------------
 *    GPIO 13  push button to GND (INPUT_PULLUP, active LOW = pressed)
 *    GPIO 33  status LED (the on-board red LED, active LOW)
 *    camera   the OV2640 ribbon that came with the board (already wired)
 *
 *  The on-board red LED on GPIO 33 is *active LOW*: drive it LOW to light it.
 *
 *  Before flashing — edit the four #defines below to match your network:
 *    WIFI_SSID / WIFI_PASS  your WiFi (2.4 GHz; the ESP32 has no 5 GHz radio)
 *    SERVER_IP / SERVER_PORT the machine running `python scan_server.py`
 *
 *  Behaviour
 *  ---------
 *    boot        blink the LED fast (100 ms) until WiFi is up, then solid ON
 *    button (13) take one SVGA (800x600) JPEG, quality 12, and POST it as
 *                {"image":"data:image/jpeg;base64,<...>"} to
 *                http://SERVER_IP:5000/scan
 *                - status "success" and confidence >= 0.6 -> 3 fast blinks
 *                - anything else (failure / low confidence)   -> 1 slow 1 s blink
 *                then the LED goes solid again (ready)
 *    debounce    a successful capture locks the button for 2 s
 *
 *  Libraries (declared in platformio.ini)
 *  ------------------
 *    WiFi.h, HTTPClient.h   ESP32 Arduino core
 *    ArduinoJson.h          https://github.com/bblanchon/ArduinoJson
 *    esp_camera.h           ESP32 camera driver (bundled with the core)
 *    base64.hpp             https://github.com/Densaugeo/base64_arduino
 *
 *  Build with PlatformIO:  `pio run`
 * ===========================================================================
 */

#include <Arduino.h>
#include <WiFi.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include "esp_camera.h"
#include <base64.hpp>
#include "esp_heap_caps.h"

// --------------------------------------------------------------------- config
#define WIFI_SSID   "YOUR_WIFI_SSID"
#define WIFI_PASS   "YOUR_WIFI_PASSWORD"
#define SERVER_IP   "192.168.1.10"
#define SERVER_PORT 5000

#define BTN_PIN     13          // active LOW (INPUT_PULLUP)
#define LED_PIN     33          // active LOW

#define CAPTURE_DEBOUNCE_MS 2000
#define SCAN_CONFIDENCE_MIN 0.6f

// ------------------------------------------------------- camera pin map (AI-Thinker)
#define CAM_PIN_D0     5
#define CAM_PIN_D1     18
#define CAM_PIN_D2     19
#define CAM_PIN_D3     21
#define CAM_PIN_D4     36
#define CAM_PIN_D5     39
#define CAM_PIN_D6     34
#define CAM_PIN_D7     35
#define CAM_PIN_XCLK   0
#define CAM_PIN_PCLK   22
#define CAM_PIN_VSYNC  25
#define CAM_PIN_HREF   23
#define CAM_PIN_SIOD   26
#define CAM_PIN_SIOC   27
#define CAM_PIN_PWDN   32
#define CAM_PIN_RESET  -1

static camera_config_t camConfig;

// ------------------------------------------------------------- small helpers
static void ledOn()  { digitalWrite(LED_PIN, LOW); }   // active LOW
static void ledOff() { digitalWrite(LED_PIN, HIGH); }

static void blinkFast(int times) {                    // ~100 ms on/off
  for (int i = 0; i < times; i++) {
    ledOn();  delay(100);
    ledOff(); delay(100);
  }
}

static void blinkSlow(int times) {                    // 1 s blink
  for (int i = 0; i < times; i++) {
    ledOff(); delay(500);
    ledOn();  delay(500);
  }
}

// big buffers go to PSRAM when the board has it, otherwise plain heap
static void* allocMem(size_t n) {
  void* p = heap_caps_malloc(n, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
  if (!p) p = heap_caps_malloc(n, MALLOC_CAP_8BIT);
  return p;
}

static bool cameraInit() {
  memset(&camConfig, 0, sizeof(camConfig));
  camConfig.ledc_channel  = LEDC_CHANNEL_0;
  camConfig.ledc_timer    = LEDC_TIMER_0;
  camConfig.pin_d0        = CAM_PIN_D0;
  camConfig.pin_d1        = CAM_PIN_D1;
  camConfig.pin_d2        = CAM_PIN_D2;
  camConfig.pin_d3        = CAM_PIN_D3;
  camConfig.pin_d4        = CAM_PIN_D4;
  camConfig.pin_d5        = CAM_PIN_D5;
  camConfig.pin_d6        = CAM_PIN_D6;
  camConfig.pin_d7        = CAM_PIN_D7;
  camConfig.pin_xclk      = CAM_PIN_XCLK;
  camConfig.pin_pclk      = CAM_PIN_PCLK;
  camConfig.pin_vsync     = CAM_PIN_VSYNC;
  camConfig.pin_href      = CAM_PIN_HREF;
  camConfig.pin_sccb_sda  = CAM_PIN_SIOD;
  camConfig.pin_sccb_scl  = CAM_PIN_SIOC;
  camConfig.pin_pwdn      = CAM_PIN_PWDN;
  camConfig.pin_reset     = CAM_PIN_RESET;
  camConfig.xclk_freq_hz  = 20000000;
  camConfig.frame_size    = FRAMESIZE_SVGA;           // 800x600
  camConfig.pixel_format  = PIXFORMAT_JPEG;
  camConfig.grab_mode     = CAMERA_GRAB_LATEST;
  camConfig.fb_location   = CAMERA_FB_IN_PSRAM;
  camConfig.jpeg_quality  = 12;
  camConfig.fb_count      = 2;

  esp_err_t err = esp_camera_init(&camConfig);
  if (err != ESP_OK) {
    Serial.printf("[cam] init failed: 0x%x\n", err);
    return false;
  }
  return true;
}

// ------------------------------------------------------------- one scan cycle
static bool captureAndPost() {
  ledOff();                                            // LED off while capturing
  camera_fb_t* fb = esp_camera_fb_get();
  if (!fb || !fb->buf || fb->len == 0) {
    Serial.println("[cam] frame grab failed");
    if (fb) esp_camera_fb_return(fb);
    return false;
  }
  Serial.printf("[cam] got %u bytes\n", (unsigned)fb->len);

  // base64-encode the JPEG into a (PSRAM) buffer
  size_t b64Cap = (size_t)encode_base64_length(fb->len) + 1;
  uint8_t* b64 = (uint8_t*)allocMem(b64Cap);
  if (!b64) {
    esp_camera_fb_return(fb);
    Serial.println("[cam] no memory for base64 buffer");
    return false;
  }
  size_t b64Len = (size_t)encode_base64(fb->buf, (unsigned int)fb->len, b64);
  esp_camera_fb_return(fb);

  // {"image":"data:image/jpeg;base64,<b64>"}
  static const char pre[]  = "{\"image\":\"data:image/jpeg;base64,";
  static const char post[] = "\"}";
  size_t bodyLen = sizeof(pre) - 1 + b64Len + sizeof(post) - 1;
  char* body = (char*)allocMem(bodyLen + 1);
  if (!body) {
    free(b64);
    Serial.println("[cam] no memory for POST body");
    return false;
  }
  size_t pos = 0;
  memcpy(body + pos, pre, sizeof(pre) - 1);  pos += sizeof(pre) - 1;
  memcpy(body + pos, b64, b64Len);           pos += b64Len;
  memcpy(body + pos, post, sizeof(post) - 1); pos += sizeof(post) - 1;
  body[pos] = '\0';
  free(b64);

  // POST it
  String url = "http://"; url += SERVER_IP; url += ":"; url += SERVER_PORT; url += "/scan";
  bool success = false;

  WiFiClient client;
  HTTPClient http;
  http.setConnectTimeout(5000);
  http.setTimeout(10000);
  if (http.begin(client, url)) {
    http.addHeader("Content-Type", "application/json");
    int code = http.POST((uint8_t*)body, bodyLen);
    Serial.printf("[net] POST %s -> %d\n", url.c_str(), code);
    if (code > 0) {
      const String& resp = http.getString();
      Serial.printf("[net] body: %s\n", resp.substring(0, 200).c_str());
      JsonDocument doc;
      DeserializationError err = deserializeJson(doc, resp);
      if (err) {
        Serial.print("[net] JSON parse failed: "); Serial.println(err.c_str());
      } else {
        const char* status = doc["status"] | "";
        float confidence = doc["confidence"] | 0.0f;
        Serial.printf("[net] status=%s confidence=%.3f\n", status, confidence);
        success = (strcmp(status, "success") == 0) && (confidence >= SCAN_CONFIDENCE_MIN);
      }
    }
    http.end();
  } else {
    Serial.println("[net] http.begin failed");
  }
  free(body);
  return success;
}

// --------------------------------------------------------------------- entry
void setup() {
  Serial.begin(115200);
  delay(200);
  Serial.println("\n[cam] pixel-hero esp32-cam booting");

  pinMode(BTN_PIN, INPUT_PULLUP);
  pinMode(LED_PIN, OUTPUT);
  ledOff();

  if (!cameraInit()) {                                 // camera is essential
    Serial.println("[cam] halted: camera init failed");
    while (true) blinkSlow(1);
  }

  Serial.printf("[net] connecting to %s", WIFI_SSID);
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  while (WiFi.status() != WL_CONNECTED) {              // fast blink until linked
    Serial.print(".");
    ledOn();  delay(100);
    ledOff(); delay(100);
  }
  Serial.print("\n[net] IP: "); Serial.println(WiFi.localIP());

  ledOn();                                             // solid ON = ready
  Serial.println("[cam] ready — press the button on GPIO 13 to scan");
}

static unsigned long lastCapture = 0;

void loop() {
  if (digitalRead(BTN_PIN) == LOW) {                   // pressed (active LOW)
    const unsigned long now = millis();
    if (lastCapture == 0 || (now - lastCapture) >= CAPTURE_DEBOUNCE_MS) {
      lastCapture = now;                               // lock 2 s after a capture
      const bool ok = captureAndPost();
      if (ok) blinkFast(3);                            // 3 fast blinks = success
      else    blinkSlow(1);                            // 1 slow blink = failure
      ledOn();                                         // solid ON = ready again
    }
  }
  delay(10);
}
