---
name: wifi-client-visibility
description: 当设备已连上 Wi-Fi、能拿 IP/ping 通，但在路由器或随身 Wi-Fi（如联想 LM90 5G MiFi）管理页的“WiFi 终端列表/已连接设备”中看不到时使用；涵盖网关 TCP 叩门上榜、ESP32/ESP32-S3 DHCP hostname 设置顺序、ESP8266 AT+CWHOSTNAME/CWQAP、mDNS 与 DHCP 抓包验证。
---

# Wi-Fi 客户端在路由器 / MiFi 管理页不可见

## 适用场景

- ESP32 / ESP32-S3 / ESP8266 / STM32+AT 模块已经连上热点、拿到 IP、能 ping 通，但管理页终端列表没有它。
- 管理页显示设备名空白、显示 `--`、或干脆只有原来几台设备。
- 给了 Wi-Fi 改了自定义主机名，但路由器里仍是默认名或看不到。
- 联想 LM90 5G MiFi（展锐 UDX710，固件 `Lenovo-LM90-AK-UN-3E-V0.5.2511` 实测）及类似“只统计来过流量客户端”的随身 Wi-Fi / CPE。

## 核心结论（先看这一条）

LM90 管理页 `/lan_clients.asp` 的 `ipmonitor_last` **只收录向网关发过真实流量的客户端**；仅 DHCP 租约、仅关联 Wi-Fi、仅 mDNS、仅被动收 UDP 都可能一直“隐身”。

**修复动作**：Wi-Fi 拿到 IP 后，对默认网关的 80 端口做一次 TCP 连接并立刻关闭；掉线重连后再补一次。

```cpp
WiFiClient client;
bool ok = client.connect(WiFi.gatewayIP(), 80, 2000); // 2000ms timeout
client.stop();
```

同时注意第二个常见坑：Arduino-ESP32 2.x 中 **`WiFi.setHostname()` 必须在 `WiFi.mode(WIFI_STA)` 之前调用**，否则 STA netif 仍用默认主机名（DHCP option 12 不对）。

## 必要输入

- 设备类型和联网方式（ESP32/ESP32-S3 Arduino、ESP8266 AT、STM32 等）。
- 热点/路由器管理地址（LM90 默认 `http://192.168.0.1/`）。
- 若需要查管理接口：管理登录信息（**只在本次操作使用，不写入仓库、文档或日志**）。
- 设备当前 IP / MAC / 主机名（可从串口日志或 DHCP 抓包获得）。

## 执行步骤

1. **先证明设备真的连上了**（不要先怀疑管理页）：
   - 设备能 ping 通网关和局域网主机；同网段 ARP 有它 MAC。
   - 确认设备和管理页查看主机连的是**同一个 BSSID**（`iw dev wlan0 link` / PC `netsh wlan show interfaces`）。
   - 若主机名不对：抓 DHCP `DISCOVER/REQUEST` 的 option 12，确认携带目标 hostname。
2. **定位是“主机名问题”还是“页面隐身”**：
   - 主机名为空/默认：按下面第 3、4 步修 hostname 顺序。
   - 主机名正确、ping/ARP 都正常但管理页不列：直接做第 5 步 TCP 叩门。
3. **ESP32 / ESP32-S3（Arduino）** 设置主机名顺序：
   ```cpp
   WiFi.setHostname(HOSTNAME);   // 必须在 mode 之前
   WiFi.mode(WIFI_STA);
   WiFi.begin(WIFI_SSID, WIFI_PASS);
   ```
   需要确认实际 netif 名字时，可读：`esp_netif_get_hostname(esp_netif_get_handle_from_ifkey("WIFI_STA_DEF"), &h)`。
4. **ESP8266 AT 固件** 设置主机名顺序：
   ```text
   AT+CWMODE=1
   AT+CWHOSTNAME="<hostname>"     # 必须在 CWJAP 之前
   AT+CWQAP                        # 清掉模块 flash 自动重连的旧 DHCP 会话
   AT+CWJAP="<ssid>","<password>"
   ```
5. **入网拿到 IP 后做网关叩门（关键步骤）**：
   - ESP32/ESP32-S3 使用上面的 `WiFiClient.connect(WiFi.gatewayIP(), 80, 2000); client.stop();`。
   - 放在 `WiFi.status()==WL_CONNECTED` 确认之后；建议串口打印 `gateway_knock=ok/fail gw=...`。
   - 不要放在高频控制循环里；只在首次入网和断线重连后各执行一次。
   - ESP8266 AT：`AT+CIPSTART="TCP","<网关IP>",80` 等 `CONNECT` 后 `AT+CIPCLOSE`。
   - 网关地址用 `WiFi.gatewayIP()` / 运行时获取，不要写死。
6. **可选 mDNS**：`MDNS.begin(HOSTNAME)`，之后可 `ping <hostname>.local`；它可用于确认在线，但**不是**上榜的必要条件。
7. **验证**：
   - 串口日志出现 `connected host=... ip=...` 和 `gateway_knock=ok gw=192.168.0.1:80`。
   - 刷新 `http://192.168.0.1/` 的“网络地图 → WiFi 终端列表”，应出现设备名/IP/MAC/SSID。
   - 有管理登录时可查接口核对：`GET /lan_clients.asp` 返回的 `ipmonitor_last` 中出现设备项，例如
     `["192.168.0.x", "<MAC>", "<hostname>", "0", "0", "0", "<SSID>", "-", "-"]`。
   - 同时确认原有串口/UDP/CSI 等业务没有被叩门阻塞（CSI 实测仍 50 Hz、0 坏 CRC、0 丢序）。

## 失败分流

- `not-associated`：设备连不上热点/不同 BSSID/没拿到 IP → 先查 Wi-Fi 凭据、信号、AP BSSID、DHCP。
- `dhcp-hostname-stale`：hostname 没进 DHCP → 检查 ESP32 `setHostname` 是否在 `mode` 前；ESP8266 是否在 `CWJAP` 前发了 `CWHOSTNAME` 且先 `CWQAP`；可用 DHCP 抓包确认 option 12。
- `knock-failed`：TCP 连网关失败 → 网关 IP 是否 `WiFi.gatewayIP()`；80 端口是否开放（可尝试实际管理端口）；是否局域网隔离/AP 禁止互访。
- `ui-cache-or-ui-bug`：抓包/接口确认已上榜但页面不显示 → 刷新/重新登录管理页、查 `/lan_clients.asp`；仍不显示属于管理页缓存/页面问题，不是客户端问题。
- `boot-loop-after-flash`（ESP32-S3 附带坑）：PlatformIO/Arduino 镜像头是 DIO 时，手动 esptool 必须 `--flash_mode dio`；误用 `--flash_mode qio` 会 `mode:QIO` 启动后 `TG0WDT_SYS_RST` 复位循环、串口读到 `80 80 00...` 噪声。

## 安全约束

- Wi-Fi 密码、路由器管理员密码、设备登录密码只允许本次操作使用；**绝不写入仓库、文档、脚本或日志**。
- 示例代码使用 `YOUR_WIFI_SSID` / `YOUR_WIFI_PASSWORD` 占位符；`.gitignore` 忽略 `wifi_secrets.h`、`.env` 等。

## 参考

- 完整说明与可编译示例：<https://github.com/Asxiangeshennan/lm90-mifi-client-list-fix>
- 详细代码：[references/esp32_gateway_knock.md](references/esp32_gateway_knock.md)
- ESP8266 AT / STM32 老方案：[references/esp8266_at_stm32.md](references/esp8266_at_stm32.md)
- 排查与验证命令：[references/verification.md](references/verification.md)
