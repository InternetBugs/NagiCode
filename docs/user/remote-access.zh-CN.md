[English](./remote-access.md) · **简体中文** · [日本語](./remote-access.ja.md)

# 远程访问

在宿主电脑或服务器上运行编码 Agent 的同时，用手机、另一台桌面端或浏览器远程控制 NagiCode。工作期间宿主需要保持唤醒与运行。

本 Fork 已移除官方托管的 T3 Connect 账号体系。你可以通过局域网/Tailscale 直连，或部署零账号的[自托管 Relay](../operations/self-hosted-relay.md)。

## 自托管 Relay（远程访问推荐）

自托管 Relay 提供出站 HTTPS + WebSocket 反向隧道，并托管端到端加密的 Companion 同步金库，无需第三方账号或路由器端口转发。

1. 选择一种方式部署 Relay：Cloudflare Workers（一键部署按钮见[运维指南](../operations/self-hosted-relay.md)）、GHCR 镜像 `ghcr.io/internetbugs/nagic-relay:latest`、`vp run build:relay` 单文件或 `nagic relay`。
2. 在宿主上打开 **Settings → Sharing & access → Self-hosted relay**。
3. 填入 **Relay server URL**（如 `https://relay.example.com`）以及可选的 **Access token**（对应 `NAGIC_RELAY_TOKEN` / `--token`），开启隧道并点击 **Save relay settings**。
4. 点击 **Create pairing link**，在手机、平板或浏览器中打开或扫码即可配对。

### 可选 CDN 分流与路径路由

- 默认的单域名路径路由（`/r/rt-<routeId>/`）可直接部署在常规 HTTPS + WebSocket CDN 背后，无需泛域名 DNS。
- 如果远程客户端走 CDN 域名，但你希望宿主直连源站 VPS 保持长连接稳定，可在 **Public CDN URL** 中单独填入 CDN 域名。
- 仅在已配置泛域名 DNS 与 TLS（`*.relay.example.com`）时启用 **Subdomain routing**。

### 跨主机 Companion 同步

在 **Settings → Sharing & access → Cross-host companion sync** 中，于第一台主机生成共享同步密钥，再粘贴到其他主机并保存。角色资料、记忆、日记与自定义立绘在离开主机前均使用 AES-256-GCM（由共享密钥经 HKDF-SHA256 派生）加密；超过 2 MiB 的立绘会自动分片上传以适配 CDN/WAF 请求体限制。

完整部署命令、Caddyfile 示例与 CDN 配置注意项见[自托管 Relay 运维指南](../operations/self-hosted-relay.md)。

## 通过局域网或私网配对

- **桌面端宿主**：在 **Settings → Sharing & access** 中开启 **Network access**（重启生效），然后生成一次性配对链接。
- **CLI 宿主**：运行 `nagic up --lan`（后台服务）或 `nagic serve --lan`（前台），再运行 `nagic pair` 生成二维码与配对链接（`t3code://pair` 可直接在桌面端打开）。
- **会话有效期**：活跃设备会保持登录；超过 30 天未使用的会话需重新配对。

### 路由优先级与多路由回退

同一台主机可同时拥有多条路由（LAN、Tailscale、VPN、公网地址、SSH、自托管 Relay）。客户端会优先尝试局域网直连，其次公网直连，不可达时自动回退到自托管 Relay，回到同一网络后自动切回直连。可在 **Settings → Environments**（**Add route**）手动新增或调整顺序。

通过自托管 Relay 连上后，手机、桌面端和浏览器会在后台尝试与宿主建立 P2P 直连。两端会向国内（小米、哔哩哔哩）和海外（Cloudflare、Google）的 STUN 服务查询公网地址。直连成功后，聊天、终端和项目文件读写走直连。打洞失败时继续使用 Relay，直连中断后自动通过 Relay 重连。请保持 Relay 运行，连接管理和附件上传、下载仍会用到它。

### Tailscale HTTPS

将两台设备加入同一 tailnet 并开启 [MagicDNS 与 HTTPS 证书](https://tailscale.com/docs/how-to/set-up-https-certificates)（Linux 上需授予 [operator 权限](https://tailscale.com/docs/reference/troubleshooting/linux/linux-operator-permission)）。

- **桌面端**：开启 **Settings → Sharing & access → Tailscale HTTPS**。WSL 模式下请在 Windows 端登录 Tailscale 并保持 localhost 转发开启。
- **CLI**：运行 `nagic serve --tailscale-serve` 或 `nagic pair --tailscale`（若 443 端口被占用，可指定 `--tailscale-serve-port`）。

### 多主机负载均衡

在连接了 2 台及以上主机的 Web/桌面端，可在 **Settings → Environments → Load balancing** 按客户端开启自动选机，为每台主机设置 **Prefer**、**Normal**、**Less often** 或 **Manual only**。

## 桌面端托管 SSH

在桌面端打开 **Settings → Environments → Add environment → SSH**，输入主机或 SSH 别名（如 `user@example.com`）。桌面端会自动将服务端运行时部署到 Linux 或 Apple Silicon macOS 的 `~/.t3/runtime`，启动或复用服务端并管理端口转发。

- Provider CLI 需位于非交互登录 Shell 的 `PATH` 上（可用 `ssh user@example.com 'sh -lc "command -v claude codex"'` 检查）。
- 使用 2FA/Duo 的 macOS/Linux 主机可在 `~/.ssh/config` 中启用 `ControlMaster` 并提前建立终端会话。
- 可在 **Settings → Sharing & access** 或通过 `nagic auth session revoke <id>` 吊销不再使用的 SSH 会话。

## 远程环境浏览器

浏览器标签页归属宿主环境，你与 Agent 可在任意设备共享视图。

- **画面推流与本地加载**：Web 与移动端从宿主推流；桌面端打开远程环境标签页时会在本地加载，并通过 **preview tunnel** 将 `localhost` 请求转发到宿主。
- **端口转发（桌面端）**：通过会话的 **Servers** 列表或命令面板的 **Forwarded ports** 将远程端口转发到本地 `localhost`。
- **在本机打开（移动端）**：在推流的 `localhost` 标签页点击 **Open on this device**，或长按会话中的 `localhost` 链接。
- **禁用预览隧道**：在宿主 **Settings → Sharing & access → Preview tunnel**（或[托管策略](./managed-policy.md#other-capabilities)）关闭端口转发与本机打开。
- **Linux 浏览器宿主初始化**：在 Ubuntu 23.10+ 或精简 Linux 容器上执行一次 `sudo nagic browser setup`，安装无头 Chromium 所需的 AppArmor 沙箱配置、依赖库与字体。切勿以 root 运行服务端。

## 互联另一台环境

将两台 NagiCode 主机互连后，一台主机上的 Agent 可在另一台上启动、发消息、委派或管理会话。

1. 打开 **Settings → Environments → Linked environments → Link**，或运行 `nagic environment link <address> --pairing-code <code> --access <mode>`。
2. 链接默认单向（勾选 **Also link … back** 为双向），且不会链式传递。闲置超过 30 天会过期，可在 **Settings → Sharing & access** 或 **Forget** 中吊销。
3. 空闲会话还可通过 **Continue on another machine** 迁移到已互联主机（提交、未提交修改与对话上下文会一并带走；`.env` 等被忽略文件留在原机）。

## 管理或吊销访问权限

在 **Settings → Sharing & access** 或通过 `nagic auth --help` 管理配对链接与活跃客户端会话。

- **细粒度作用域**：在 `nagic pair`、`nagic auth pairing create` 或 `nagic auth session issue` 中可重复传入 `--scope <scope>` 限制权限（例如 `orchestration:read`、`source-control:write`、`filesystem:read`、`filesystem:write`、`terminal:operate`、`relay:configure`）。
- 请把配对 URL、配对码、Relay Token 与 Companion 同步密钥视同密码，切勿粘贴到日志或截图中。

## 仅将桌面端用作遥控客户端

在桌面端关闭 **Settings → Environments → Local environment**，即可不启动本地服务端、WSL 后端或监听端口，专心连接远端主机。

## 故障排查

MCP 连接见[外部 Agent](./outside-agents.md)，`/relay/health` 检查与 CDN 规则见[自托管 Relay 运维指南](../operations/self-hosted-relay.md)。
