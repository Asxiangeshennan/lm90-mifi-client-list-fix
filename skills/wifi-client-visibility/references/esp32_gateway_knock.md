# ESP32 / ESP32-S3 Arduino 最小实现（网关 TCP 叩门）

```cpp
#include <WiFi.h>
#include <WiFiClient.h>
#include <ESPmDNS.h>

static const char* WIFI_SSID = "YOUR_WIFI_SSID";
static const char* WIFI_PASS = "YOUR_WIFI_PASSWORD";
static const char* HOSTNAME  = "my-esp32";

static bool knockGateway() {
  IPAddress gw = WiFi.gatewayIP();
  if (gw == IPAddress(0, 0, 0, 0)) {
    Serial.println("[knock] no gateway");
    return false;
  }
  WiFiClient client;
  bool ok = (client.connect(gw, 80, 2000) == 1);  // TCP 连网关 80，2s 超时
  client.stop();
  Serial.printf("[knock] %s -> %s:80\n", ok ? "OK" : "FAIL", gw.toString().c_str());
  return ok;
}

void setup() {
  Serial.begin(115200);
  delay(300);

  // 关键顺序：必须先 setHostname，再 mode(WIFI_STA)；Arduino-ESP32 2.x
  WiFi.setHostname(HOSTNAME);
  WiFi.mode(WIFI_STA);
  WiFi.setSleep(false);
  WiFi.begin(WIFI_SSID, WIFI_PASS);

  uint32_t t0 = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - t0 < 25000) {
    delay(250);
    Serial.print('.');
  }
  Serial.println();

  if (WiFi.status() == WL_CONNECTED) {
    Serial.printf("[wifi] ip=%s gw=%s\n",
                  WiFi.localIP().toString().c_str(),
                  WiFi.gatewayIP().toString().c_str());
    MDNS.begin(HOSTNAME);   // 可选：ping <HOSTNAME>.local
    knockGateway();         // LM90 终端列表上榜
  }
}

void loop() {
  static bool wasConnected = false;
  if (WiFi.status() == WL_CONNECTED) {
    if (!wasConnected) {
      wasConnected = true;
      MDNS.begin(HOSTNAME);
      knockGateway();       // 断线重连后补叩
    }
  } else {
    wasConnected = false;
  }
  delay(50);
}
```

要点：

- `WiFi.setHostname()` 必须在 `WiFi.mode(WIFI_STA)` 前，否则自定义名字不进入 STA netif。
- 完整业务（如 CSI 采集）里，把 `knockGateway()` 放在拿到 IP 后、CSI 启动前或之后均可，但只做一次短连接，不阻塞主循环。
- 想确认实际 netif 主机名：`esp_netif_get_handle_from_ifkey("WIFI_STA_DEF")` + `esp_netif_get_hostname()`。
- 完整可编译示例与更多说明见 <https://github.com/Asxiangeshennan/lm90-mifi-client-list-fix>。
