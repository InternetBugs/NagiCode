<p align="center">
  <a href="./README.md">English</a> · <strong>简体中文</strong> · <a href="./README.ja.md">日本語</a>
</p>

<h1 align="center">
  <a name="nagicode"></a>
  <img src="./assets/readme/nagicode.webp" width="100%" alt="NagiCode" />
</h1>

<p align="center">
  <strong>陪你聊天的伙伴，也能和你一起写代码。</strong><br />
  面向桌面端、网页端、iOS 与 Android 的开源 AI 编程工作台。<br />
  基于 <a href="https://github.com/pingdotgg/t3code">T3 Code</a> 的社区非官方独立分支，新增可定制伙伴、记忆与日记、浏览器侧栏和零账号自托管 Relay。
</p>

<p align="center">
  <a href="https://github.com/InternetBugs/NagiCode/releases"><img src="https://img.shields.io/github/v/release/InternetBugs/NagiCode?include_prereleases&style=flat-square&label=release&color=2563eb" alt="最新版本" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/github/license/InternetBugs/NagiCode?style=flat-square&color=0f766e" alt="MIT License" /></a>
  <a href="https://internetbugs.github.io/NagiCode/"><img src="https://img.shields.io/badge/website-nagicode-0ea5e9?style=flat-square" alt="官网" /></a>
</p>

<p align="center">
  <a href="https://internetbugs.github.io/NagiCode/"><strong>官网</strong></a> ·
  <a href="https://github.com/InternetBugs/NagiCode/releases"><strong>下载安装</strong></a> ·
  <a href="#quick-start">快速开始</a> ·
  <a href="./docs/README.zh-CN.md">使用文档</a>
</p>

<p align="center">
  <img src="./assets/readme/hero-devices.webp" width="100%" alt="NagiCode 桌面端（伊吕波协助排查书签问题）与手机端（小钩晴陪伴界面）多平台展示" />
</p>

NagiCode 直接驱动你电脑上已安装的编程 Agent，把它们统一进同一个流畅的工作台，并让可定制的伙伴陪在会话旁边。在电脑前开工、审代码，出门也能在手机上接着聊。

## 核心亮点

- **用你自己的订阅和 Agent。** 支持 Claude Code、Codex、OpenCode、Grok Build、Google Antigravity、Kiro、Pi、Muse Code、fx 以及任何兼容 [ACP 协议](./docs/user/providers-acp.md) 的 Agent，不转售 Token。
- **陪你写代码的伙伴。** 可选内置伙伴，也能[创建自己的角色](#create-a-character)，自由设定人设、立绘和称呼，并支持主角色统筹与子代理分工协作。
- **记忆与日记。** 伙伴会记住你的习惯和项目约定，并在日记里记录当天的开发进展（支持私密对话模式和每日用量上限）。
- **面向真实开发的工作流。** 支持隔离的 [Git 工作树](./docs/user/thread-sidebar.md)、[代码改动逐行评论](./docs/user/diffs.md)、集成[终端](./docs/user/terminal.md)、内置[预览浏览器](./docs/user/browser.md)以及 Chrome / Edge 侧栏（Nagi Browser）。
- **多端同步，随时接力。** 一台主机运行服务端，桌面端、网页端、iOS 和 Android 客户端实时同步同一套会话、审批与伙伴分工。
- **零账号自托管 Relay。** 支持局域网、Tailscale 或自建中继远程连接，并可在多台电脑间端到端加密同步伙伴资料、立绘、记忆与日记。

<a name="companion"></a>
<a name="陪伴功能companion"></a>
<a name="create-a-character"></a>
<a name="diary"></a>

## 伙伴、记忆与日记

在 **设置 → 虚拟助手** 中新建或编辑角色（也可以让支持 MCP 的 Agent 直接调用 [`nagicode-persona`](./skills/nagicode-persona/SKILL.md) 技能），自定义性格、称呼与聊天/桌面悬浮立绘。搭配支持[任务委派](./docs/user/subagents.md)的 Agent 时，可以指定**主角色**并邀请其他伙伴作为**子代理**分担开发、测试与审查。

自动记忆与每日日记使用你配置的[文本生成模型](./docs/user/text-generation.md)，可按会话开启**私密对话**、排除特定项目或自由调整每日上限。

<p align="center">
  <img src="./assets/readme/diary.png" width="760" alt="伙伴日记与日历界面，回顾当天排查书签问题的经过" />
</p>

<a name="mobile"></a>
<a name="relay"></a>
<a name="self-hosted-relay"></a>
<a name="自托管-relay"></a>

## 手机端与自托管 Relay

在电脑端打开 **设置 → 共享与访问** 即可生成配对链接，用手机或浏览器通过局域网 / Tailscale 接入，也可添加 SSH 主机或互联多台电脑跨机委派任务。详见[远程访问指南](./docs/user/remote-access.zh-CN.md)。

需要在外网访问或跨电脑同步伙伴时，可使用 [Cloudflare Workers](./deploy/relay-worker/README.md)（[一键部署](https://deploy.workers.cloudflare.com/?url=https://github.com/InternetBugs/NagiCode/tree/main/deploy/relay-worker)）或 [Docker Compose](./deploy/relay/docker-compose.yml) 部署自己的 Relay。跨主机伙伴同步会在本机加密后再上传。详见[自托管 Relay 指南](./docs/operations/self-hosted-relay.md)。

<a name="quick-start"></a>
<a name="install"></a>
<a name="安装"></a>
<a name="feather"></a>

## 快速开始

| 平台                         | 安装方式                                                                                                                                                                                                       |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Windows**（`x64`）         | [下载安装包（`.exe`）](https://github.com/InternetBugs/NagiCode/releases)                                                                                                                                      |
| **macOS**（`Apple Silicon`） | [下载应用（`.zip`）](https://github.com/InternetBugs/NagiCode/releases)                                                                                                                                        |
| **Linux**（`x64 CLI`）       | [下载压缩包（`.tar.gz`）](https://github.com/InternetBugs/NagiCode/releases) 或[从源码运行](./docs/user/install.zh-CN.md#从源码运行)                                                                           |
| **Android**（`ARM64`）       | [下载 APK](https://github.com/InternetBugs/NagiCode/releases)                                                                                                                                                  |
| **iOS / iPadOS**             | [未签名 `.ipa`](https://github.com/InternetBugs/NagiCode/releases)，或添加 [Feather 订阅源](https://raw.githubusercontent.com/InternetBugs/NagiCode/feather/AltSource.json) 用自己的证书签名安装（含预发布版） |

<p align="center">
  <a href="https://intradeus.github.io/http-protocol-redirector/?r=feather://source/https://raw.githubusercontent.com/InternetBugs/NagiCode/feather/AltSource.json"><img src="./assets/readme/add_to_feather.png" height="44" alt="添加到 Feather" /></a>
</p>

在存放代码的电脑上启动 NagiCode，登录至少一个编程 Agent（例如 Claude Code 或 Codex），打开项目并新建会话即可开始。

<details>
<summary>从源码启动 Web 版或桌面端</summary>

请先安装 Git 和 [Vite+](https://viteplus.dev/guide/)（会自动提供 [package.json](./package.json) 指定的 Node.js 版本）。Windows 用户请将第一行替换为 `git clone -c core.longpaths=true https://github.com/InternetBugs/NagiCode.git`。

```sh
git clone https://github.com/InternetBugs/NagiCode.git
cd NagiCode
vp i
vp run dev
```

打开终端输出的**完整配对链接**；启动桌面端可将最后一条命令换成 `vp run dev:desktop`。更多说明：[安装指南](./docs/user/install.zh-CN.md) · [CLI 参考（`nagic`）](./docs/user/cli.zh-CN.md) · [从源码构建移动端](./apps/mobile/README.md)。

</details>

## 文档与贡献

- [用户指南与索引](./docs/user/README.zh-CN.md) · [安装与首次运行](./docs/user/install.zh-CN.md) · [ACP 与智能体接入](./docs/user/providers-acp.md) · [远程访问](./docs/user/remote-access.zh-CN.md) · [常见问题](./docs/user/faq.zh-CN.md)
- [贡献指南](./CONTRIBUTING.md) · [本地构建与验证](./docs/operations/00_development.md#first-checkout) · [架构概览](./docs/internals/01_architecture.md)

感谢 [T3 Code](https://github.com/pingdotgg/t3code) 的维护者和贡献者。

## 许可、商标与立绘声明

- **源代码许可：** 本仓库源代码基于 [MIT License](./LICENSE) 开源。
- **商标与非官方 Fork 声明：** NagiCode 是社区独立维护的[非官方 Fork](https://github.com/pingdotgg/t3code/commit/96c6ba208955336e6b230b75474db45d8db8ac05)，基于 [T3 Code](https://github.com/pingdotgg/t3code) 源代码开发，与 T3 Tools, Inc. 无任何隶属、赞助或维护关系。MIT 许可仅适用于源代码，不授予 T3 Tools, Inc. 的商标、名称、徽标或品牌资产权利。详见 [TRADEMARK.md](./TRADEMARK.md)。
- **伙伴立绘声明：** 内置示例角色枣伊吕波、小钩晴、伊吹与玛丽为《碧蓝档案》（_Blue Archive_，© NEXON Games Co., Ltd. 及相关权利方）的非官方同人创作，仅作功能演示，与原作及版权方无关联；同人立绘与动画不在 MIT 许可范围内。[Iroha 声明](./apps/web/src/components/companion/iroha/NOTICE.md) · [Hare 声明](./apps/web/src/components/companion/hare/NOTICE.md)
