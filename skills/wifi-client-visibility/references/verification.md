# 排查与验证命令

## 1. 证明设备在同一子网/同一 AP

- 宿主 Linux：`ping <device_ip>`、`ip neigh show | grep <device_mac>`、`ip route | grep default`
- Jetson 无线：`iw dev wlan0 link`（查看 BSSID）；PC：`netsh wlan show interfaces`（AP BSSID/SSID/Channel）
- 设备串口日志：`connected host=<hostname> ip=<ip> ...`

## 2. 抓 DHCP option 12（Linux 有 root 时）

可在 AP/主机侧用 tcpdump 或 Python AF_PACKET 抓 UDP 67/68，检查设备 MAC 的 `DISCOVER/REQUEST`：
- option 12 是否为目标 hostname；
- 设备请求的 IP 是否与日志一致；
- 若只有旧名字：检查 ESP32 `setHostname` 顺序或 ESP8266 是否先 `CWQAP`。

## 3. 验证 LM90 管理页接口（需要管理登录，凭据勿落盘）

```bash
curl -u '<admin_user>:<admin_password>' http://192.168.0.1/lan_clients.asp
```

找 `ipmonitor_last` 数组；应包含一行：

```text
["192.168.0.x", "<MAC>", "<hostname>", "0", "0", "0", "<SSID>", "-", "-"]
```

如果 `ipmonitor_last` 没有该设备，但 `ping/ARP/DHCP` 都正常 → 做网关 TCP 叩门。
如果接口已有但浏览器页面还没更新 → 刷新/重登页面（或确认页面缓存/分页）。

## 4. 固件日志验收

- `[esp32csi] connected host=termite-esp32s3 ip=192.168.0.107 ...`（hostname 正确）
- `[esp32csi] gateway_knock=ok gw=192.168.0.1:80`（叩门成功）
- 原有业务日志保持正常（例如 CSI 50 Hz、0 坏 CRC、0 丢序）。

## 5. ESP32-S3 手动烧录附注

如果构建产物镜像头是 DIO（PlatformIO 常见），在 Jetson/Linux 用 esptool 手动刷写时要：

```bash
--flash_mode dio --flash_freq 80m --flash_size 8MB
```

误用 `--flash_mode qio` 会以 `mode:QIO` 启动失败，串口在 115200 不断打印 `ESP-ROM... rst:0x7 (TG0WDT_SYS_RST)`，在 921600 下表现为 `80 80 00...` 噪声。刷写前先 `docker stop` 释放串口，刷完再启动。
