# ESP8266 AT 固件 / STM32 老方案

STM32F103 + ESP8266 AT 固件已经验证过同一招：

```text
AT
ATE0
AT+CWMODE=1
AT+CWHOSTNAME="<hostname>"
AT+CWQAP
AT+CWJAP="<ssid>","<password>"
AT+CIPSTART="TCP","<gateway>",80
AT+CIPCLOSE
```

细节：

- `AT+CWHOSTNAME` 在 `AT+CWJAP` **之前**；旧 ESP8266 AT 固件如果不支持会回 `ERROR`，不阻塞后续联网。
- 模块 flash 里存有 Wi-Fi 配置时，上电可能先用旧默认主机名自动重连；`AT+CWQAP` 让后面的 `AT+CWJAP` 触发全新的 DHCP 申请。
- 主机名不生效时，先抓 DHCP `DISCOVER/REQUEST` 的 option 12 验证。
- `AT+CIPSTART` 等 `CONNECT`/`OK`，超时可按模块固件给 3–6 秒；之后一定 `AT+CIPCLOSE` 收尾。
- 网关 IP 用 `AT+CIPSTA?`/`AT+CIFSR` 或模块网关查询获取，常见为 `192.168.0.1`。
- ESP8266 Arduino framework 等价写法：`WiFi.hostname("...")` 放 `WiFi.begin()` 之前；拿到 IP 后用 `WiFiClient` 连 `WiFi.gatewayIP():80` 再 `stop()`。
