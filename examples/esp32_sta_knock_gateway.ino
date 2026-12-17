/*
 * LM90 MiFi client-list "gateway knock" minimal example
 * Tested on Arduino-ESP32 2.0.17 / ESP32-S3 DevKitC-1-N8.
 *
 * Why:
 *   Lenovo LM90 (UDX710) admin page only lists clients that have sent
 *   real traffic to the gateway. After joining Wi-Fi and getting an IP,
 *   a short TCP connection to gateway:80 is enough to make the device
 *   show up in "WiFi 终端列表".
 *
 * Notes:
 *   - Set hostname BEFORE WiFi.mode(WIFI_STA) on Arduino-ESP32 2.x.
 *   - Replace the placeholders below with your own credentials locally;
 *     never commit real credentials.
 *   - This sketch is board-agnostic; change Serial baud/board if needed.
 */
#include <Arduino.h>
#include <WiFi.h>
#include <WiFiClient.h>
#include <ESPmDNS.h>

static const char* WIFI_SSID = "YOUR_WIFI_SSID";
static const char* WIFI_PASS = "YOUR_WIFI_PASSWORD";
static const char* HOSTNAME  = "my-esp32";
static const uint16_t KNOCK_PORT = 80;

static bool knockGateway() {
  IPAddress gw = WiFi.gatewayIP();
  if (gw == IPAddress(0, 0, 0, 0)) {
    Serial.println("[knock] no gateway");
    return false;
  }

  WiFiClient client;
  // connect(ip, port, timeout_ms); returns 1 on success, 0 on failure.
  bool ok = (client.connect(gw, KNOCK_PORT, 2000) == 1);
  client.stop();  // Close immediately; no HTTP payload is needed.
  Serial.printf("[knock] %s -> %s:%u\n",
                ok ? "OK" : "FAIL",
                gw.toString().c_str(),
                static_cast<unsigned>(KNOCK_PORT));
  return ok;
}

void setup() {
  Serial.begin(115200);
  delay(300);
  Serial.println("\n[lm90-fix] boot");

  // Critical order: setHostname() before mode(WIFI_STA) on Arduino-ESP32 2.x.
  WiFi.setHostname(HOSTNAME);
  WiFi.mode(WIFI_STA);
  WiFi.setSleep(false);
  WiFi.begin(WIFI_SSID, WIFI_PASS);

  Serial.printf("[wifi] connecting to %s (hostname=%s)...\n", WIFI_SSID, HOSTNAME);
  uint32_t t0 = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - t0 < 25000) {
    delay(250);
    Serial.print('.');
  }
  Serial.println();

  if (WiFi.status() == WL_CONNECTED) {
    Serial.printf("[wifi] connected ip=%s gw=%s\n",
                  WiFi.localIP().toString().c_str(),
                  WiFi.gatewayIP().toString().c_str());
    // Optional: allows ping <HOSTNAME>.local on the LAN.
    if (MDNS.begin(HOSTNAME)) {
      Serial.printf("[wifi] mdns=%s.local\n", HOSTNAME);
    }
    // Required for LM90 admin page terminal list visibility.
    knockGateway();
  } else {
    Serial.println("[wifi] connect failed");
  }
}

void loop() {
  static bool wasConnected = false;
  static uint32_t lastReconnectTry = 0;

  if (WiFi.status() == WL_CONNECTED) {
    if (!wasConnected) {
      wasConnected = true;
      Serial.printf("[wifi] restored ip=%s\n",
                    WiFi.localIP().toString().c_str());
      MDNS.begin(HOSTNAME);
      knockGateway();  // Re-knock after reconnect / router restart.
    }
  } else {
    if (wasConnected) {
      wasConnected = false;
      Serial.println("[wifi] connection lost");
    }
    if (millis() - lastReconnectTry >= 5000) {
      lastReconnectTry = millis();
      WiFi.reconnect();
    }
  }
  delay(50);
}
