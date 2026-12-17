# ESP8266 AT 固件 + STM32 方案（旧方案记录）

这是早先在 STM32F103 + ESP8266 AT 固件上验证过的做法，核心与 ESP32 方案一致：

1. **先设置主机名**：`AT+CWHOSTNAME="<hostname>"`，必须在 `CWJAP` 之前。
2. **清掉模块自动重连的旧会话**：`AT+CWQAP`，强制后面的 `CWJAP` 触发一次全新的 DHCP 申请，让 DHCP option 12 带上新主机名。
3. `AT+CWJAP="<ssid>","<password>"` 加入热点并拿到 IP。
4. **网关叩门**：`AT+CIPSTART="TCP","<gateway>",80`，收到 `CONNECT`/`OK` 后 `AT+CIPCLOSE`。

完整 AT 序列示例（尖括号内容替换为你自己的值，不要提交真实密码）：

```text
AT
ATE0
AT+CWMODE=1
AT+CWHOSTNAME="my-esp8266"
AT+CWQAP
AT+CWJAP="YOUR_WIFI_SSID","YOUR_WIFI_PASSWORD"
AT+CIPSTART="TCP","192.168.0.1",80
AT+CIPCLOSE
```

注意：

- 老版本 ESP8266 AT 固件如果不认识 `AT+CWHOSTNAME`，可能只返回 `ERROR`；这不会阻塞后续联网，只是主机名保持默认。
- 模块 flash 可能保存了 Wi-Fi 配置并上电自动重连，从而先用旧主机名完成 DHCP。`AT+CWQAP` 是为了让 `CWJAP` 成为一次新的入网 DHCP 交易。
- `AT+CIPSTART` 等 `CONNECT` 的响应超时可按模块固件调整（旧 STM32 代码给约 6 秒）；无论成功失败，最后都发 `AT+CIPCLOSE` 收尾。
- 网关地址可以用 `AT+CIPSTA?` / `AT+CIFSR` 查到，常见是 `192.168.0.1`；本方案里 LM90 的管理口就是 `192.168.0.1:80`。
