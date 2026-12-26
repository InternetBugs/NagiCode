[English](./install.md) · **简体中文** · [日本語](./install.ja.md)

# 安装 NagiCode

请先在运行编码 Agent 的宿主机器上安装 NagiCode。

## 环境要求

- [Vite+](https://viteplus.dev/guide/)（`vp`）
- Vite+ 会使用 [package.json](../../package.json) 指定的 Node.js 版本。
- 开始会话前，至少准备一个已安装并登录的编码 Agent（Provider）

也可以先启动 NagiCode，再通过[欢迎页](./welcome-page.md)或 **Settings → Providers** 配置 Provider。

## 从源码运行

克隆仓库并以开发模式启动服务端与 Web 客户端：

```bash
git clone https://github.com/InternetBugs/NagiCode.git
cd NagiCode
vp i
vp run dev
```

Windows 克隆时请开启长路径支持，以免 `.repos/` 检出失败：

```powershell
git clone -c core.longpaths=true https://github.com/InternetBugs/NagiCode.git
```

在浏览器中打开开发脚本打印的完整配对链接（裸地址不会为新浏览器建立鉴权）。

常用开发命令：

| 任务                    | 命令                 |
| ----------------------- | -------------------- |
| 启动服务端 + Web 客户端 | `vp run dev`         |
| 启动 Electron 桌面端    | `vp run dev:desktop` |
| 仅启动服务端            | `vp run dev:server`  |
| 仅启动 Web 客户端       | `vp run dev:web`     |
| 构建自托管 Relay 单文件 | `vp run build:relay` |

`--home-dir`、`--no-seed`、端口偏移与测试配置见[开发手册](../operations/00_development.md)。

## 本地打包桌面端

在本地生成未签名的桌面端构建产物（`NagiCode (Beta)`），输出到 `release/`：

| 平台              | 命令                        |
| ----------------- | --------------------------- |
| macOS（DMG）      | `vp run dist:desktop:dmg`   |
| Linux（AppImage） | `vp run dist:desktop:linux` |
| Windows（NSIS）   | `vp run dist:desktop:win`   |

`--arch`、`--signed` 及各平台编译依赖（Rust、Windows Visual Studio Build Tools、macOS Xcode Command Line Tools、Linux `libsecret` 开发头文件）见[桌面端产物构建说明](../operations/00_development.md#desktop-artifacts)。

### Windows Subsystem for Linux（WSL）

在 **Settings → Sharing & access** 中选择 WSL 发行版即可在 WSL 内运行 Agent 与项目（请在对应发行版内安装 Provider CLI）。

## 命令行（`nagic`）

本 Fork 的服务端 CLI 命令名为 **`nagic`**（`apps/server/dist/bin.mjs`）。为保持兼容，部分内部路径、项目配置文件与环境变量仍沿用上游命名（如 `~/.t3/userdata`、`t3.json`、`T3CODE_*`）。

| 任务                         | 命令                                                                           |
| ---------------------------- | ------------------------------------------------------------------------------ |
| 启动服务端并打开浏览器       | `nagic`（或 `nagic ./my-project`）                                             |
| 仅启动服务端（不打开浏览器） | `nagic serve`                                                                  |
| 配置局域网访问与后台服务     | `nagic up`（见[远程访问](./remote-access.zh-CN.md)）                           |
| 生成配对链接 / 二维码        | `nagic pair`                                                                   |
| 启动自托管 Relay 服务端      | `nagic relay`（见[自托管 Relay 运维指南](../operations/self-hosted-relay.md)） |
| 管理后台服务                 | `nagic service install`（见[后台服务](./background-service.md)）               |
| 清理并回收数据库空间         | `nagic doctor`（见[详情](./background-service.md#reclaim-database-space)）     |

如果直接在源码目录运行而未单独安装二进制，可用 `node apps/server/src/bin.ts <command>` 调用。完整子命令见 [CLI 参考](./cli.zh-CN.md)。

## 移动端

在 iPhone 或 iPad 上点[添加到 Feather](https://intradeus.github.io/http-protocol-redirector/?r=feather://source/https://raw.githubusercontent.com/InternetBugs/NagiCode/feather/AltSource.json)，确认添加 NagiCode 源。选择 NagiCode，下载 IPA，用自己的证书签名并安装。此源包含预发布版，后续可在 Feather 中刷新源获取更新。

如果按钮没有打开 Feather，在「软件源」中手动添加以下地址。

```text
https://raw.githubusercontent.com/InternetBugs/NagiCode/feather/AltSource.json
```

React Native 移动端源码位于 `apps/mobile`，可通过局域网、Tailscale 或你的[自托管 Relay](./remote-access.zh-CN.md)连接到任意 NagiCode 主机，并在当前会话可见时使用原生视频播放器播放 Companion 动态立绘。本地构建与设备调试方式见 `apps/mobile/README.md`。

## 配置 Provider

打开 **Settings → Providers**（Web 或桌面端），选择目标环境并启用需要使用的 Provider。安装与登录始终在**环境所在主机**上完成。

| Provider                    | 安装与认证                                                                                                              | 指南                                      |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| **Codex**                   | 在欢迎页点击 **Set up** 安装 [Codex CLI](https://developers.openai.com/codex/cli) 并登录，或运行 `codex login`。        | [Codex](./providers-codex.md)             |
| **Claude**                  | 在欢迎页点击 **Set up** 安装 [Claude Code](https://claude.com/product/claude-code) 并登录，或运行 `claude auth login`。 | [Claude](./providers-claude.md)           |
| **Grok Build**              | 在设置中启用 Grok Build 并登录，或设置 `CURSOR_API_KEY`。                                                               | [Grok Build](./providers-grok.md)         |
| **Antigravity**             | 在欢迎页点击 **Set up** 安装 Google CLI（或托管运行时）并登录 Google 账号。                                             | [Antigravity](./providers-antigravity.md) |
| **OpenCode**                | 安装 [OpenCode](https://opencode.ai) 并运行 `opencode auth login`。                                                     | [OpenCode](./providers-opencode.md)       |
| **Kiro**                    | 安装 [Kiro CLI](https://kiro.dev/docs/cli/) 并运行 `kiro-cli login`。                                                   | [Kiro](./providers-kiro.md)               |
| **Pi**                      | 安装 [Pi](./providers-pi.md)（Node.js 22.19+）并运行 `pi` → `/login`。                                                  | [Pi](./providers-pi.md)                   |
| **Muse Code**               | 安装 [Muse Code](https://dev.meta.ai/docs/muse-code) 并运行 `muse login`。                                              | [Muse Code](./providers-muse.md)          |
| **fx**                      | 安装 [fx](https://fx.sh) 并运行 `fx login`。                                                                            | [fx](./providers-fx.md)                   |
| **ACP Registry / Oh My Pi** | 在 **Settings → Providers → Add provider → Show more** 中添加 Oh My Pi、GitHub Copilot 及其他 Agent。                   | [ACP](./providers-acp.md)                 |

- **Binary path**：若 CLI 不在服务端 `PATH` 上（使用版本管理器时常见），可在对应 Provider 设置中填写 **Binary path**。
- **多实例**：可添加多个 Provider 实例用于区分账号、API Key 或自定义端点（敏感环境变量请标记为 sensitive）。

### Provider 就绪检查超时

如果正常可用的 CLI 在启动探测时超时，可在服务端环境变量（或 systemd override / `service.env`）中调大超时时间（毫秒）后重启：

```bash
T3CODE_CODEX_PROBE_TIMEOUT_MS=60000 T3CODE_CLAUDE_PROBE_TIMEOUT_MS=60000 nagic serve
```

| Provider     | 环境变量                               |
| ------------ | -------------------------------------- |
| Codex        | `T3CODE_CODEX_PROBE_TIMEOUT_MS`        |
| Claude       | `T3CODE_CLAUDE_PROBE_TIMEOUT_MS`       |
| Grok Build   | `T3CODE_CURSOR_PROBE_TIMEOUT_MS`       |
| Antigravity  | `T3CODE_ANTIGRAVITY_PROBE_TIMEOUT_MS`  |
| Kiro         | `T3CODE_KIRO_PROBE_TIMEOUT_MS`         |
| fx           | `T3CODE_FX_PROBE_TIMEOUT_MS`           |
| Pi           | `T3CODE_PI_PROBE_TIMEOUT_MS`           |
| Muse Code    | `T3CODE_MUSE_PROBE_TIMEOUT_MS`         |
| OpenCode     | `T3CODE_OPENCODE_PROBE_TIMEOUT_MS`     |
| ACP Registry | `T3CODE_ACP_REGISTRY_PROBE_TIMEOUT_MS` |

## 下一步

- [用户指南索引](./README.zh-CN.md) — 了解 NagiCode 整体工作原理。
- [Companion 功能总览](../../README.zh-CN.md#陪伴功能companion) — 角色、立绘、记忆与加密同步。
- [远程访问](./remote-access.zh-CN.md) — 局域网、Tailscale 与自托管 Relay 配置。
- [使用会话](./thread-sidebar.md) — 启动任务并组织并行工作。
- [权限模式](./permission-modes.md) — 控制 Agent 在执行操作前的确认策略。
