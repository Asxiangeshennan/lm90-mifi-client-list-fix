# LM90 5G MiFi 终端列表不显示客户端？一次 TCP 网关叩门解决

> **TL;DR**：Wi-Fi 连上并拿到 IP 后，对默认网关的 80 端口做一次 TCP 连接并立即关闭。LM90 管理页的“WiFi 终端列表”会立刻把设备列出来。只配置 DHCP hostname、mDNS，或者只收 UDP 包，都不够。

## 下载 / 安装（npm 方式）

本仓库本身就是一个可执行的 npm 包，提供 `lm90-mifi-skill` 安装命令，把 skill 安装到 `~/.agents/skills/wifi-client-visibility`（OpenCode / Codex 通用）。

### 方式 A：npm 直接从 GitHub 下载安装（无需 npm 账号，现在可用）

```bash
# 一键下载并安装 / 更新 skill（npx 会通过 npm 拉取 GitHub 上的包）
npx --yes github:Asxiangeshennan/lm90-mifi-client-list-fix

# 或者装成全局命令再执行
npm install -g github:Asxiangeshennan/lm90-mifi-client-list-fix
lm90-mifi-skill install
```

也可以指定给其他 agent 或自定义目录：

```bash
lm90-mifi-skill install --target claude     # ~/.claude/skills/
lm90-mifi-skill install --target opencode   # ~/.config/opencode/skills/
lm90-mifi-skill install --dir D:\my-skills  # 自定义 skills 根目录
lm90-mifi-skill install --force             # 覆盖非本 skill 的同名目录
```

重复执行会自动更新已安装的 `wifi-client-visibility`。安装完成后，对 AI 说：

```text
用 wifi-client-visibility 排查设备在路由器/MiFi 终端列表不显示的问题
```

### 方式 B：npm registry（npmjs.com）

包已按 `npm publish` 结构准备（`package.json` + `bin/install-skill.js` + `skills/`）。在 npmjs 上可查 `lm90-mifi-client-list-fix`；若所在环境/镜像可以访问 npmjs 上的该包，可这样装：

```bash
npx --yes lm90-mifi-client-list-fix
# 或
npm install -g lm90-mifi-client-list-fix
lm90-mifi-skill install
```

> 说明：当前发布环境没有登录 npm 账号，npmjs 正式发布需作者本机执行以下命令（包内已设 `publishConfig` 指向官方 registry）：
>
> ```bash
> npm login --registry=https://registry.npmjs.org/
> npm publish --access public --registry=https://registry.npmjs.org/
> ```
>
> 发布后 `https://www.npmjs.com/package/lm90-mifi-client-list-fix` 即可访问，上面的方式 B 可直接使用；在发布前请使用方式 A（同样是 npm 下载/安装）。

关键词：`LM90`、`5G MiFi`、`UDX710`、`WiFi 终端列表`、`设备不显示`、`ESP32`、`ESP32-S3`、`ESP8266`、`STM32`、`DHCP hostname`、`mDNS`、`gateway knock`

## 症状

设备（ESP32-S3 / ESP8266 / 其他嵌入式 Wi-Fi 客户端）已经连上 LM90 的 2.4G 热点：

- 能拿到 IP（例如 `192.168.0.107`），局域网内 ping 通；
- PC/Jetson 的 ARP 表里有它的 MAC；
- 路由器 DHCP 抓包能看到它发出的 `DHCP DISCOVER/REQUEST`；
- DHCP option 12 主机名已是自定义名字（例如 `termite-esp32s3`）；
- mDNS `xxx.local` 也能解析。

但是 LM90 管理页 `http://192.168.0.1/` 的 **“网络地图 → WiFi 终端列表”** 仍然只显示原来的几台设备，看不到它；重启 LM90、刷新页面、给它改主机名都不一定有用。

## 根因

实测 LM90 固件 `Lenovo-LM90-AK-UN-3E-V0.5.2511`（展锐 UDX710）：

管理页“WiFi 终端列表”的数据来自 `/lan_clients.asp` 里的 `ipmonitor_last` 数组，而 `ipmonitor` **只收录向网关发过真实流量的客户端**，不是单纯根据 Wi-Fi 关联或 DHCP 租约生成。

如果客户端只是：

- 连上 Wi-Fi、走 DHCP 拿 IP；
- 被动接收服务端/局域网设备发来的 UDP 包（例如 CSI 触发包）；
- 没有主动向网关发起过连接；

那么它会出现在 ARP/DHCP 里，却一直不出现在 `ipmonitor` / 终端列表中，看起来像“路由器不认识这个设备”。

## 解决方法

### 1. ESP32 / ESP32-S3（Arduino framework）

入网拿到 IP 后，对网关 `80` 端口做一次 TCP 连接，然后立刻关闭：

```cpp
#include <WiFi.h>
#include <WiFiClient.h>

static const char* WIFI_SSID = "YOUR_WIFI_SSID";
static const char* WIFI_PASS = "YOUR_WIFI_PASSWORD";
static const char* HOSTNAME  = "my-esp32";

static bool knockGateway() {
  IPAddress gw = WiFi.gatewayIP();
  if (gw == IPAddress(0, 0, 0, 0)) return false;

  WiFiClient client;
  bool ok = client.connect(gw, 80, 2000);  // 2000 ms 超时
  client.stop();                           // 连上就关，不需要收发 HTTP
  Serial.printf("[knock] %s -> %s:80\n", ok ? "OK" : "FAIL", gw.toString().c_str());
  return ok;
}

void setup() {
  Serial.begin(115200);
  delay(200);

  // 关键顺序：先 setHostname，再 mode(WIFI_STA)
  // Arduino-ESP32 2.0.17 中 setHostname 只写静态默认名，
  // mode() 才会把它写进 STA netif；顺序反过来 DHCP 主机名仍是默认名。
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
    knockGateway();   // 关键一步：让 LM90 终端列表“上榜”
  }
}

void loop() {
  // 简单示例：断线重连后可以再补一次 knock，生产代码建议加状态管理
  static bool wasConnected = false;
  if (WiFi.status() == WL_CONNECTED) {
    if (!wasConnected) {
      wasConnected = true;
      knockGateway();
    }
  } else {
    wasConnected = false;
  }
  delay(50);
}
```

完整可编译示例见 [`examples/esp32_sta_knock_gateway.ino`](examples/esp32_sta_knock_gateway.ino)。

成功日志类似：

```text
[esp32csi] connected host=termite-esp32s3 ip=192.168.0.107 rssi=-46 channel=4
[esp32csi] gateway_knock=ok gw=192.168.0.1:80
```

> 提示：网关地址不要写死，直接用 `WiFi.gatewayIP()`；换热点/换网段也能工作。

### 2. ESP8266（AT 固件）+ STM32 老方案

这是更早验证过的方案（STM32F103 + ESP8266 AT 固件）。核心 AT 序列：

```text
AT
ATE0
AT+CWMODE=1

# 必须在 CWJAP 之前设置主机名，让 DHCP 申请带上它
AT+CWHOSTNAME="my-esp8266"

# 关键：先退出可能由模块 flash 自动重连上的旧连接，
# 让 CWJAP 触发一次全新的 DHCP 申请
AT+CWQAP

AT+CWJAP="YOUR_WIFI_SSID","YOUR_WIFI_PASSWORD"

# 入网后向网关 80 端口 TCP 连接并关闭，让热点终端列表上榜
AT+CIPSTART="TCP","192.168.0.1",80
AT+CIPCLOSE
```

细节说明：

- `AT+CWHOSTNAME` 必须在 `CWJAP` 之前；旧固件若不支持该指令只会回 `ERROR`，不影响后续联网。
- 很多 ESP8266 模块 flash 里存了自动重连配置，上电会带着**旧的默认主机名**先连上；已连接状态下 `CWJAP` 不一定再产生新的 DHCP 交易。先 `CWQAP` 断开再 `CWJAP`，新的 DHCP 申请才会带新主机名。
- 网关地址、端口和服务端具体实现参考 [`examples/esp8266_at_knock_sequence.md`](examples/esp8266_at_knock_sequence.md)。
- ESP8266 Arduino framework 也可用同样思路：`WiFi.hostname("my-esp8266")` 放在 `WiFi.begin()` 之前，拿到 IP 后用 `WiFiClient` 连 `WiFi.gatewayIP():80` 再 `stop()`。

### 3. 可选：加 mDNS 便于本地验证

mDNS 不是上榜的必要条件，但设置后可以直接验证设备在线：

```cpp
#include <ESPmDNS.h>
// WiFi 连上之后
MDNS.begin(HOSTNAME);   // 之后可用 ping <HOSTNAME>.local
```

## 如何验证

1. 串口日志应出现 `gateway_knock=ok`（或者你代码里的等价日志）。
2. 刷新 LM90 管理页 `http://192.168.0.1/` 的“WiFi 终端列表”，应能看到设备名（例如 `termite-esp32s3`）、IP、MAC、SSID。
3. 如能登录管理页，可直接查接口核对（示例用 curl，凭据用你自己的，不要提交到仓库）：

   ```bash
   curl -u '<admin_user>:<admin_password>' http://192.168.0.1/lan_clients.asp
   ```

   返回的 `ipmonitor_last` 数组里应多出一项，形如：

   ```text
   ["192.168.0.x", "<设备MAC>", "<hostname>", "0", "0", "0", "<SSID>", "-", "-"]
   ```

4. 抓包验证（可选）：在局域网主机上抓 DHCP，确认客户端的 `DHCP REQUEST` option 12 已经是目标主机名；如果 TCP 叩门后仍不显示，再看是否连到了同一个 BSSID、网关是否就是 `192.168.0.1`。

## 踩坑清单

- **`setHostname()` 必须在 `mode(WIFI_STA)` 之前**（Arduino-ESP32 2.x）。顺序反了：串口/代码里看名字似乎设置了，但实际 STA netif 没应用，DHCP option 12 仍是默认名。
- **必须真的向网关发起连接**：只被动收 UDP、只发 mDNS、只拿 DHCP 租约，都可能不进 `ipmonitor`。
- **入网后立刻做一次**；Wi-Fi 掉线重连后再补一次，否则路由器重启/清表后可能又隐身。
- 不需要读 HTTP 响应，`connect()` 成功或失败后都调用 `stop()`，避免占用 socket。
- 有些固件/模块 `WiFiClient.connect` 失败会阻塞几秒，建议带超时参数；不要放在时间敏感的控制循环里。
- 不要把 Wi-Fi 密码、路由器管理员密码提交进仓库；示例里用占位符。

## 适用范围

- 实测通过：Lenovo LM90 5G MiFi（UDX710，`Lenovo-LM90-AK-UN-3E-V0.5.2511`）+ ESP32-S3（Arduino-ESP32 2.0.17）
- 老方案实测通过：STM32F103 + ESP8266 AT 固件
- 其他“管理页终端列表只显示活跃客户端”的随身 Wi-Fi / 路由器/CPE 也可先试这一招；如果网关 80 端口不通，可以按实际管理端口（如 443、管理后台端口）测试，核心是**让客户端主动向网关发出一次真实流量**。

## English summary

On some Lenovo LM90 (UDX710) 5G MiFi firmware, the admin page's Wi-Fi client list (`ipmonitor`) only includes clients that have actively sent traffic to the gateway. A client that merely associates, obtains a DHCP lease, advertises a hostname via DHCP option 12 / mDNS, or passively receives UDP traffic can stay invisible in the terminal list.

Fix: after the STA gets an IP, make a TCP connection to the default gateway port 80 (e.g. `WiFiClient.connect(WiFi.gatewayIP(), 80, 2000)`) and immediately close it. Also set the hostname before switching to STA mode on Arduino-ESP32 2.x, and repeat the gateway knock after reconnecting.

## Agent Skill（可直接调用）

本仓库同时维护了一个 skill（OpenCode / Codex 兼容）：`skills/wifi-client-visibility/`。

- 本地安装位置：`~/.agents/skills/wifi-client-visibility/`（本机已安装并注册；触发词包含“WiFi 终端列表不显示 / 路由器看不到设备 / LM90 隐身”等）
- 内容：`SKILL.md` 排查流程、ESP32/ESP32-S3 网关 TCP 叩门代码、ESP8266 AT 老方案、验证命令与失败分流

## License

MIT
