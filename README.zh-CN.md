<p align="center">
  <img src="./assets/prod/nagicode.svg" width="80" height="80" alt="NagiCode" />
</p>

<h1 align="center">NagiCode</h1>

<p align="center">基于 <a href="https://github.com/pingdotgg/t3code">T3 Code</a> 的非官方 Fork，聚焦可定制 AI 陪伴体验与零账号自托管 Relay。由社区独立维护，与 T3 Tools, Inc. 无关联。</p>

<p align="center"><a href="./README.md">English</a> · <strong>简体中文</strong> · <a href="./README.ja.md">日本語</a></p>

<p align="center"><a href="#安装">源码构建</a> · <a href="./docs/README.zh-CN.md">文档</a> · <a href="./docs/operations/self-hosted-relay.md">自托管 Relay</a></p>

<p align="center">
  <img src="./assets/readme/chat-companion.png" width="960" alt="NagiCode 主对话界面与伊吕波陪伴立绘" />
</p>

NagiCode 直接驱动你本机已安装的编码 Agent，把它们放进同一个高速界面，并在工作台里放进一位会随对话状态互动的陪伴角色。在电脑前开启会话、看着角色实时做出反应，外出时再通过自建 Relay 用手机或浏览器继续接管。

支持 Claude Code、Codex、OpenCode、Grok Build、Google Antigravity、Kiro、Pi、Muse Code、fx、内置的 Oh My Pi ACP 预设，以及任意 [ACP](./docs/user/providers-acp.md) Agent。

## 陪伴功能（Companion）

NagiCode 不只用转圈和日志展示 Agent 状态，而是让可定制角色直接陪在你身边一起写代码。

- **内置伊吕波预设与 12 种实时状态。** 默认角色会跟随会话状态切换 `idle`、`thinking`、`reading`、`coding`、`searching`、`running`、`waiting`、`success`、`failed`、`happy`、`sleepy`、`sleeping`。桌面端与 Web 端硬件解码 packed-alpha H.264 `.mp4` 循环动画，移动端使用原生播放器解码。
- **自定义人设与口吻。** 在 **Settings → Companion** 中创建并切换多个角色。每人设包含 6 个文本字段（`name`、`address`、`personality`、`style`、`background`、`instructions`）、6 条开场白（`project`、`noProject`、`scratch`、`sleepy`、`sleeping`、`reminder`）以及 5 个可选对话反应槽位（`working`、`success`、`failed`、`happy`、`idle`），用于生成贴合人设的即时评语。
- **基于当前模型的记忆与日记。** NagiCode 直接使用当前对话所选模型提取并召回记忆与日记，无需额外配置 API Key 或向量数据库。支持自动记录开关、勿扰时段、休息提醒、锁定/收藏条目，以及每日调用次数与 Token 上限（默认每日 20 次 / 40,000 Token，任一设为 `0` 即为仅本地）。
- **让 Agent 帮你捏人画图。** 内置 [`nagicode-persona`](./skills/nagicode-persona/SKILL.md) 技能与 MCP 工具（`nagicode_persona_skill`、`nagicode_persona_create`、`nagicode_portrait_set`），可以在对话里直接让 Agent 设计人设，并生成、应用静态或动态立绘。
- **自定义立绘上传。** 每个动作支持上传最高 16 MiB 的 PNG、JPEG、WebP、GIF、MP4 或 WebM，可搭配可选静态封面（PNG/JPEG/WebP，最高 1 MiB），也支持 `2×2` 精灵图动画。
- **跨设备端到端加密同步。** 在多台主机之间同步角色资料、记忆、日记和自定义立绘。数据离开主机前使用 AES-256-GCM（由共享同步密钥经 HKDF-SHA256 派生）加密；超过 2 MiB 的立绘会自动分片上传以适配 CDN/WAF 请求体限制。

<p align="center">
  <img src="./assets/readme/companion-settings.png" width="900" alt="NagiCode Companion 设置面板，展示人设、立绘与布局、记忆与日记及跨主机同步" />
</p>

内置的枣伊吕波立绘属于同人二创素材，详见[版权与声明](#许可商标与立绘声明)及 [NOTICE.md](./apps/web/src/components/companion/iroha/NOTICE.md)。

## 不只是陪伴

- **使用你自己的订阅。** NagiCode 不转售 Token，直接调用你电脑上已登录的 Agent CLI 与订阅。
- **所有 Agent 汇总一处。** 可在同一会话中中途切换模型、接入 ACP Agent（含 Oh My Pi 预设），也可让一个 Agent 把任务委派给另一个 Agent。
- **桌面、Web 与移动端统一。** 一台服务端同时驱动桌面端、本地/托管 Web 端及 React Native 移动端，会话与陪伴状态保持一致。
- **内置 Git 工作流。** 每个会话可使用独立 Worktree，在工作台内直接审阅 Diff、提交、推送并创建 Pull Request。
- **本地优先，零托管账号。** 本 Fork 已移除上游 T3 Connect 托管登录与内置产品遥测；可通过局域网/Tailscale 直连或自建 Relay 远程访问。
- **11 种界面语言。** 已内置英文、简体中文、日语、韩语、德语、西班牙语、法语、波兰语、巴西葡萄牙语、俄语和瑞典语。

## 自托管 Relay

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/InternetBugs/NagiCode/tree/main/deploy/relay-worker)

部署零账号 Relay，用于反向穿透 HTTP/WebSocket 流量，并托管端到端加密的 Companion 同步金库：

| 方式                   | 适用场景                   | 说明                                                                                                                                |
| ---------------------- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| **Cloudflare Workers** | Serverless 一键部署        | 部署表单中设置 `NAGIC_RELAY_TOKEN`（32 位以上），自动创建两个 SQLite Durable Object 类。[部署指南](./deploy/relay-worker/README.md) |
| **GHCR Docker 镜像**   | VPS / 家庭服务器（推荐）   | 多架构 `node:22-alpine` 镜像（`ghcr.io/internetbugs/nagic-relay:latest`，零 `node_modules`）。                                      |
| **单文件 Bundle**      | 仅装有 Node 22+ 的轻量主机 | 运行 `vp run build:relay` 生成 `deploy/relay/dist/nagic-relay.mjs`。                                                                |
| **`nagic relay` CLI**  | 已安装 `nagic` 的主机      | 内置子命令，支持 `--host`、`--port`、`--data-dir`、`--token`。                                                                      |

客户端优先走局域网直连，不可达时自动回退到自托管 Relay，回到同一网络后自动切回直连。路径路由（`/r/rt-<routeId>/`）可直接置于常规 HTTPS + WebSocket CDN 之后，无需泛域名 DNS。完整部署与 CDN 说明见[自托管 Relay 运维文档](./docs/operations/self-hosted-relay.md)。

<p align="center">
  <img src="./assets/readme/self-hosted-relay.png" width="900" alt="NagiCode Sharing and access 设置页，展示自托管 Relay 与跨主机 Companion 同步" />
</p>

## 安装

NagiCode 目前以源码构建方式提供，暂未发布官方预编译安装包、npm 包或应用商店版本。

### 环境要求

- [Vite+](https://viteplus.dev/guide/)（`vp`）
- Node.js `^22.16`、`^23.11` 或 `>=24.10`
- 至少一个已安装并登录的编码 Agent（例如 `claude auth login` 或 `codex login`）

### 从源码运行

```bash
git clone https://github.com/InternetBugs/NagiCode.git
cd NagiCode
vp i
vp run dev
```

Windows 克隆时建议开启长路径支持：

```powershell
git clone -c core.longpaths=true https://github.com/InternetBugs/NagiCode.git
```

在浏览器打开开发脚本打印的配对链接即可使用。更多启动参数、端口与 `vp run dev:desktop` 说明见[开发手册](./docs/operations/00_development.md)。

### 本地打包桌面端

未签名的本地桌面构建产物（`NagiCode (Beta)`）会输出到 `release/`：

| 平台              | 命令                        |
| ----------------- | --------------------------- |
| macOS（DMG）      | `vp run dist:desktop:dmg`   |
| Linux（AppImage） | `vp run dist:desktop:linux` |
| Windows（NSIS）   | `vp run dist:desktop:win`   |

各平台构建依赖（Rust、原生工具链、Linux `libsecret` 开发头文件等）见[开发手册](./docs/operations/00_development.md#desktop-artifacts)。

### CLI 命令名说明

本 Fork 的服务端命令行工具为 **`nagic`**（例如 `nagic`、`nagic serve`、`nagic pair`、`nagic relay`）。为保持兼容，部分内部路径、配置文件和环境变量仍沿用上游命名（如 `~/.t3/userdata`、`t3.json`、`T3CODE_*`）。完整子命令见 [CLI 参考](./docs/user/cli.zh-CN.md)。

## 文档

- [用户指南与索引](./docs/user/README.zh-CN.md)
- [安装与首次运行](./docs/user/install.zh-CN.md)
- [远程访问与自托管 Relay](./docs/user/remote-access.zh-CN.md)
- [CLI 参考（`nagic`）](./docs/user/cli.zh-CN.md)
- [常见问题（FAQ）](./docs/user/faq.zh-CN.md)
- [ACP Agent 配置](./docs/user/providers-acp.md)
- [自托管 Relay 运维指南](./docs/operations/self-hosted-relay.md)
- [全部文档](./docs/README.zh-CN.md)

## 参与贡献

NagiCode 的 Issue 与 Pull Request 请提交至 [InternetBugs/NagiCode](https://github.com/InternetBugs/NagiCode)。

- 提交 PR 前请阅读 [CONTRIBUTING.md](./CONTRIBUTING.md)。
- 本地构建与验证流程见[开发手册](./docs/operations/00_development.md#first-checkout)。
- 服务端、客户端与 Provider 的整体结构见[架构概览](./docs/internals/01_architecture.md)。

## 许可、商标与立绘声明

- **源代码许可：** 本仓库源代码基于 [MIT License](./LICENSE) 开源。
- **商标与非官方 Fork 声明：** NagiCode 是基于 [T3 Code](https://github.com/pingdotgg/t3code) 源代码的非官方 Fork，与 T3 Tools, Inc. 无任何隶属、赞助或维护关系。MIT 许可仅适用于源代码，不授予 T3 Tools, Inc. 的商标、名称、徽标或品牌资产权利。详见 [TRADEMARK.md](./TRADEMARK.md)。
- **内置陪伴立绘声明：** `apps/web/src/components/companion/iroha/` 中的枣伊吕波立绘角色源自《碧蓝档案》（_Blue Archive_，© NEXON Games Co., Ltd. 及相关权利方）。其中 packed-alpha MP4 动画与 WebP 静态图为 AI 生成同人素材，不受 MIT 许可覆盖。详见 [NOTICE.md](./apps/web/src/components/companion/iroha/NOTICE.md)。
