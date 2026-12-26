<p align="center"><a href="./README.md">English</a> · <strong>简体中文</strong> · <a href="./README.ja.md">日本語</a></p>

<h1 align="center">
  <a name="nagicode"></a>
  <img src="./assets/readme/nagicode.webp" width="100%" alt="NagiCode" />
</h1>

<p align="center">
  <strong>让喜欢的角色，陪你一起写代码。</strong><br />
  基于 <a href="https://github.com/pingdotgg/t3code">T3 Code</a> 的开源 AI 编程工作台，支持多 Agent 协作和代码审查。
</p>

<p align="center">
  <strong><a href="https://github.com/InternetBugs/NagiCode/releases">下载安装</a></strong> &nbsp; · &nbsp; <a href="#quick-start">快速开始</a> &nbsp; · &nbsp; <a href="./docs/README.zh-CN.md">使用文档</a>
</p>

## 为什么选择 NagiCode？

测试跑到一半，你切到别的窗口查资料。桌面上的伙伴伸出手，提示 Agent 正在等你确认。点回工作台，在 Diff 里给要改的那一行加上评论，出门后再用手机看测试结果。代码和 Agent 都留在运行项目的电脑上。

你可以继续用已经登录的 Codex 或 Claude Code，选一位内置伙伴或[自己创建角色](#create-a-character)。想知道上次为什么这样改，翻开[记忆与日记](#diary)就能回顾当时的讨论。

<p align="center">
  <img src="./assets/readme/chat-companion.png" width="960" alt="NagiCode 主对话界面与伊吕波陪伴立绘" />
</p>

<p align="center">
  <a href="#companion">伙伴</a> · <a href="#diary">日记</a> · <a href="#development">开发</a> · <a href="#mobile">手机配对</a> · <a href="#relay">Relay</a>
</p>

<a name="和-t3-code-有什么不同"></a>

<details>
<summary>和 T3 Code 有什么不同？</summary>

NagiCode 是社区独立维护的非官方 Fork。下表对照的是 [2026 年 12 月 13 日分叉时的 T3 Code](https://github.com/pingdotgg/t3code/commit/96c6ba208955336e6b230b75474db45d8db8ac05)。

| 分叉时的 T3 Code                                              | NagiCode                                             |
| ------------------------------------------------------------- | ---------------------------------------------------- |
| **开发工作流**<br />多 Agent 并行、Worktree、终端、Diff 和 PR | 沿用整套工作流，伙伴也会显示任务状态                 |
| **角色陪伴**<br />工作台内查看 Agent 活动                     | 自定义角色、桌面悬浮伙伴、记忆和日记                 |
| **浏览器**<br />内置浏览器                                    | 内置浏览器，以及 Chrome 和 Edge 的 Nagi Browser 侧栏 |
| **远程访问**<br />直连和托管的 T3 Connect                     | 直连和可选的自托管 Relay，支持加密同步伙伴数据       |
| **产品分析**<br />内置产品遥测                                | 保留本地诊断，移除内置产品遥测                       |

</details>

<a name="quick-start"></a>
<a name="安装"></a>

## 🚀 快速开始

1. **在电脑上启动 NagiCode。** Windows 用户从[发布页](https://github.com/InternetBugs/NagiCode/releases)下载 `.exe` 安装包。macOS、Linux 和 Web 版可按下方步骤从源码启动。
2. **连接 Agent。** 在欢迎页或 **设置 → 智能体提供方** 中登录。已安装 CLI 时，可用 `codex login` 或 `claude auth login`。
3. **打开项目。** 点击 **新建会话**，选好模型，试着问「这个项目在哪里保存用户偏好？」点击立绘就能[切换伙伴](#companion)或[创建角色](#create-a-character)。

**在手机上继续工作。** 下载 [Android APK](https://github.com/InternetBugs/NagiCode/releases) 或[通过 Feather 安装 iOS 版](#feather)，然后[与电脑配对](#mobile)。

界面支持简体中文、日语、英语等 11 种语言。[外观设置](./docs/user/appearance.md)

<details>
<summary>从源码启动 Web 版或桌面端</summary>

要从源码启动主机，请在运行 Agent 的电脑上安装 Git 和 [Vite+](https://viteplus.dev/guide/)，Vite+ 会提供 [package.json](./package.json) 指定的 Node.js 版本。

Windows 用户将下面第一行替换为 `git clone -c core.longpaths=true https://github.com/InternetBugs/NagiCode.git`，以启用长路径支持。

```sh
git clone https://github.com/InternetBugs/NagiCode.git
cd NagiCode
vp i
vp run dev
```

打开终端打印的**完整配对链接**。想启动桌面端，把最后一条命令换成 `vp run dev:desktop`。

</details>

<details>
<summary>打包桌面端和使用 CLI</summary>

未签名的本地桌面构建产物（`NagiCode (Beta)`）会输出到 `release/`。

- **macOS（DMG）** — `vp run dist:desktop:dmg`
- **Linux（AppImage）** — `vp run dist:desktop:linux`
- **Windows（NSIS）** — `vp run dist:desktop:win`

各平台构建依赖（Rust、原生工具链、Linux `libsecret` 开发头文件等）见[开发手册](./docs/operations/00_development.md#desktop-artifacts)。

### CLI 命令名说明

本 Fork 的服务端命令行工具为 **`nagic`**（例如 `nagic`、`nagic serve`、`nagic pair`、`nagic relay`）。为保持兼容，部分内部路径、配置文件和环境变量仍沿用上游命名（如 `~/.t3/userdata`、`t3.json`、`T3CODE_*`）。完整子命令见 [CLI 参考](./docs/user/cli.zh-CN.md)。

</details>

<a name="companion"></a>
<a name="陪伴功能companion"></a>

## 🌸 认识你的伙伴

点击聊天里的立绘，打开角色菜单就能切换伙伴。两位内置角色各有自己的说话方式和开场白。

|                                                                                                                                               枣伊吕波 · Iroha                                                                                                                                                |                                                                                                                小钩晴 · Hare                                                                                                                |
| :-----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------: | :-----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------: |
|                                                                                                        <img src="./apps/web/src/components/companion/iroha/large/idle.webp" width="230" alt="Iroha" />                                                                                                        |                                                                        <img src="./apps/web/src/components/companion/hare/large/idle.webp" width="230" alt="Hare" />                                                                        |
|                                                                                                                            喜欢读书和午睡。平时懒洋洋的，出了问题总能先说清重点。                                                                                                                             |                                                                                    喜欢研究新设备的工程师。说起技术很认真，偶尔会找不到自己的能量饮料。                                                                                     |
|                                                                                                                                   「呼……公文就放那儿吧，老师……再五分钟……」                                                                                                                                    |                                                                                                 「老师，今天想给 Bookshelf 加点什么功能？」                                                                                                 |
| <img src="./apps/web/src/components/companion/iroha/thinking.webp" width="28%" alt="Iroha · 思考" /> <img src="./apps/web/src/components/companion/iroha/happy.webp" width="28%" alt="Iroha · 开心" /> <img src="./apps/web/src/components/companion/iroha/sleeping.webp" width="28%" alt="Iroha · 睡着了" /> | <img src="./assets/readme/hare-thinking.webp" width="28%" alt="Hare · 思考" /> <img src="./assets/readme/hare-happy.webp" width="28%" alt="Hare · 开心" /> <img src="./assets/readme/hare-sleeping.webp" width="28%" alt="Hare · 睡着了" /> |

上面是两位伙伴思考、开心和睡着时的模样。你可以为 12 种状态分别设置立绘。只准备一张待机图也能开始使用。

<details>
<summary>桌面悬浮伙伴和 12 种立绘状态</summary>

在桌面端打开**设置 → 虚拟助手 → 立绘与布局 → 桌面看板娘**。最小化主窗口后，悬浮立绘和任务状态就会出现。可以拖动位置，也可以在设置里调整高度。

<p align="center"><img src="./assets/readme/desktop-companion.png" width="180" alt="伊吕波在桌面上等待回复" /></p>

`idle` · `thinking` · `reading` · `coding` · `searching` · `running` · `waiting` · `success` · `failed` · `happy` · `sleepy` · `sleeping`

</details>

<a name="create-a-character"></a>

### 在对话里生成自己的角色

选择能使用 NagiCode MCP 工具的 Agent，新建会话后可以直接发送这段话。

> 请用 `nagicode-persona` 技能创建并启用一位叫「澪」的夜班图书管理员，称呼我为「馆长」。讲技术时先说结论，再举一个简短例子。为打开 Bookshelf 项目和测试通过各写一句台词。生成并应用一张透明背景的待机立绘，穿蓝色开衫，身边有一盏黄铜台灯和一本摊开的书。

[角色创建技能](./skills/nagicode-persona/SKILL.md)会引导 Agent 设计和保存人设。生成立绘或动画需要相应的图像或视频工具。你也可以提供自己的图片，再让 Agent 单独补一张 `waiting` 状态的立绘。

<details>
<summary>手动编辑人设和上传立绘</summary>

打开**设置 → 虚拟助手 → 新建角色**，填写名字、对你的称呼、性格、说话风格、背景和额外指令，设置开场白与对话反应，再去**立绘与布局**上传素材。

每个动作支持 PNG、JPEG、WebP、GIF、MP4 或 WebM，单个文件上限 16 MiB。可以另配一张不超过 1 MiB 的 PNG、JPEG 或 WebP 封面，也可以导入 2×2 精灵图。

<p align="center">
  <img src="./assets/readme/companion-settings.png" width="900" alt="NagiCode Companion 设置面板，展示人设、立绘与布局、记忆与日记及跨主机同步" />
</p>

</details>

<a name="diary"></a>

## 📖 记忆与日记

「上周为什么要改书签的存储方式？」点击伙伴立绘，打开**记忆与日记**。在这个阅读器示例里，小钩晴记下了同名书要分别保存进度的规则。翻开伊吕波的日记，还能读到两本书一起跳到第 42 页的排查经过。

<p align="center"><img src="./assets/readme/diary.png" width="780" alt="书签故障的示例日记" /></p>

- **让伙伴记住偏好。** 选择「记住」，写下「修 bug 前先写一个能复现问题的测试」。记忆支持按日期和分类查找，可以查看来源、纠正错误、归档和恢复。
- **回顾某一天。** 用日历、作者或收藏筛选日记。在设置里指定写日记的时间，选择要从哪些历史对话中学习，以及伙伴什么时候可以主动开口。
- **保留自己的私人空间。** 开启「私密对话」可以暂停当前会话的回忆、学习和日记记录，也可以排除整个项目。删除某条记忆时，还可以保留相关日记。

自动整理记忆和写日记会消耗[文本生成模型](./docs/user/text-generation.md)的额度。默认每日上限为 **20 次请求、40,000 Token**。将某一项设为 `0` 会取消该项限制。要暂停自动记录，请在「记忆与日记 → 设置」里关闭「自动记忆」。

<details>
<summary>查看记忆编辑和来源管理界面</summary>

![Bookshelf 示例中的个人偏好与工作记忆](./assets/readme/memories.png)

</details>

<a name="development"></a>

## 💻 日常开发工作台

拿上面的书签问题举例。打开一个 Git 项目，给两个 Agent 分配不同的任务，然后在同一个工作台里审查结果。

1. **复现问题。** 让 Codex 给两本同名书分别保存第 42 页和第 7 页，先写一个会失败的测试，再修复读取进度的逻辑。
2. **并行开发。** 新建会话，选择 **New worktree**，让 Claude Code 同时检查页码越界的问题。两个 Agent 各自在独立的工作目录修改文件。[任务委派](./docs/user/subagents.md)
3. **审查改动。** 打开 **Diff**，确认保存和恢复进度都改用了 `book.id`。在对应行留言询问旧书签怎么迁移，用内置终端运行测试，再用内置浏览器打开两本书验证。
4. **提交 PR。** 检查暂存文件、提交并推送分支，连接代码托管平台后就能在工作台创建 PR。[源代码管理](./docs/user/source-control.md)

![两个 Bookshelf 任务及从书名切换到图书 ID 的代码差异](./assets/readme/bookmark-diff.png)

### Agent 与开发工具

在主机上用自己的订阅或 API Key 登录，在 **Settings → Providers** 中添加多个账号。想换另一个 Provider 继续任务，可以[交接对话上下文](./docs/user/portable-handoffs.md)。

[Claude Code](./docs/user/providers-claude.md) · [Codex](./docs/user/providers-codex.md) · [OpenCode](./docs/user/providers-opencode.md) · [Grok Build](./docs/user/providers-grok.md) · [Google Antigravity](./docs/user/providers-antigravity.md) · [Kiro](./docs/user/providers-kiro.md) · [Pi](./docs/user/providers-pi.md) · [Muse Code](./docs/user/providers-muse.md) · [fx](./docs/user/providers-fx.md) · [Oh My Pi / ACP](./docs/user/providers-acp.md)

| 想做什么                        | 从这里开始                                                                                        |
| ------------------------------- | ------------------------------------------------------------------------------------------------- |
| 审查补丁，运行测试              | [Diff](./docs/user/diffs.md) · [终端](./docs/user/terminal.md) · [浏览器](./docs/user/browser.md) |
| 为 Agent 添加工具和可复用的指令 | [MCP / Skills](./docs/user/tools.md) · [权限模式](./docs/user/permission-modes.md)                |
| 定时检查项目，编排多步任务      | [项目设置](./docs/user/project-settings.md) · [Workflows (Labs)](./docs/user/workflows.md)        |
| 查看 Token 消耗和订阅额度       | [用量统计](./docs/user/usage.md)                                                                  |

## 🌐 Nagi Browser

在 Chrome 或 Edge 打开要测试的页面，在侧栏和 Agent 对话。标签页组会显示伙伴名字和任务状态。需要亲自操作时，可以跳到对应标签页，手动接管，完成后再交还控制权。

1. 在桌面端打开**设置 → 浏览器**，开启**外部浏览器访问**，点击**打开扩展目录**。
2. 在 `chrome://extensions` 或 `edge://extensions` 开启开发者模式，选择「加载已解压的扩展程序」，选中包含 `manifest.json` 的文件夹。
3. 点击扩展图标，侧栏会自动连接本机 NagiCode。一次可连接一个浏览器。关闭「外部浏览器访问」即可断开。

<details>
<summary>查看 Chrome 和 Edge 侧栏</summary>

<p align="center">
  <img src="./assets/readme/browser-panel.png" width="246" alt="已连接的侧栏中的伊吕波" />
</p>

</details>

<a name="mobile"></a>

## 📱 随时随地继续工作

让运行 Agent 的电脑保持唤醒。在桌面端打开**设置 → 共享与访问**，开启网络访问，重启后创建配对链接。在同一网络下的手机或另一台电脑上打开链接，即可继续原来的会话、处理审批和查看 Diff。项目只需在主机上克隆一次。

- **出门后**，通过 Tailscale 或[自托管 Relay](#relay) 连接。直连可用时客户端会优先直连。
- **多台主机**，可在 **Settings → Environments** 添加 SSH 主机，或互联多个环境，跨机器委派任务和迁移会话。[远程访问](./docs/user/remote-access.zh-CN.md)
- **iOS 和 Android 原生客户端**，安装后与主机配对。[从源码构建移动端](./apps/mobile/README.md)

<details>
<summary>查看手机上的 Web 界面</summary>

<p align="center">
  <img src="./assets/readme/phone-web.png" width="294" alt="小钩晴在 Bookshelf 中问候你" />
</p>

</details>

<a name="feather"></a>

### 在 iPhone 或 iPad 上安装

在 iPhone 或 iPad 上点下方按钮，将 NagiCode 添加到 Feather。源包含预发布版，安装时需用自己的证书签名。也可以复制[源地址](https://raw.githubusercontent.com/InternetBugs/NagiCode/feather/AltSource.json)手动添加。

<p align="center">
  <a href="https://intradeus.github.io/http-protocol-redirector/?r=feather://source/https://raw.githubusercontent.com/InternetBugs/NagiCode/feather/AltSource.json"><img src="./assets/readme/add_to_feather.png" height="60" alt="添加到 Feather" /></a>
</p>

<a name="relay"></a>
<a name="自托管-relay"></a>

## ☁️ 自托管 Relay

想在外网继续工作，可以让电脑主动连接你部署的 Relay，手机通过中继和电脑配对。无需注册 NagiCode 账号，也无需在家里的路由器上做端口转发。

```mermaid
flowchart LR
    client["手机或浏览器"] <-->|LAN / Tailscale| host["运行 Agent、存放代码的电脑"]
    client <-->|HTTPS| relay["自托管 Relay"]
    relay <-->|隧道| host
    host <--> model["模型服务商"]
```

### Cloudflare Workers

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/InternetBugs/NagiCode/tree/main/deploy/relay-worker)

部署时把 `NAGIC_RELAY_TOKEN` 设为至少 32 个字符的随机密钥。部署后，在 **Settings → Sharing & access → Self-hosted relay** 填入 HTTPS 地址和同一密钥，启用隧道并保存，再为另一台设备创建配对链接。浏览器配对需要主机能提供已打包的 Web 客户端。[Workers 部署指南](./deploy/relay-worker/README.md)

<details>
<summary>使用 Docker Compose、Node.js 单文件或 CLI 部署</summary>

在装有 Docker Compose 的 VPS 上进入仓库根目录，设置 `NAGIC_RELAY_TOKEN` 后启动服务。

```sh
export NAGIC_RELAY_TOKEN="$(openssl rand -hex 32)"
docker compose -f deploy/relay/docker-compose.yml up -d
```

保管好生成的密钥，主机配置时还会用到它。[Compose 文件](./deploy/relay/docker-compose.yml)将服务绑定到 `127.0.0.1:8787`，对外访问时配置支持 WebSocket 的 HTTPS 反向代理。也可以用 `vp run build:relay` 构建 `deploy/relay/dist/nagic-relay.mjs` 单文件，或在已安装 CLI 的机器上运行 `nagic relay`。[反向代理、路由和部署示例](./docs/operations/self-hosted-relay.md)

</details>

### 在多台电脑之间同步伙伴

如果另一台电脑也独立运行 Agent，打开 **Sharing & access → Cross-host companion sync**，在第一台电脑生成同步密钥，再将它填入连接同一 Relay 的另一台电脑。角色资料、自定义立绘、记忆和日记会先在本机加密再上传。同步密钥和 Relay 访问令牌各自独立。

<p align="center">
  <img src="./assets/readme/self-hosted-relay.png" width="900" alt="NagiCode Sharing and access 设置页，展示自托管 Relay 与跨主机 Companion 同步" />
</p>

## ❓ 常见问题

**需要再买一份订阅吗？**

NagiCode 开源免费。模型用量由你使用的订阅或 API Key 结算。自建 Relay 可能产生服务器费用。

**代码会发到哪里？**

Agent 在主机上运行，按需将代码上下文发送给你选择的模型服务商。[本地诊断](./docs/user/telemetry.md)

**为什么检测不到已安装的 Agent？**

确认 CLI 已经在运行服务端的主机上登录。如果服务端的 `PATH` 找不到它，在对应 Provider 设置中填写 **Binary path**。 [更多问题](./docs/user/faq.zh-CN.md)

## 📚 文档

- [用户指南与索引](./docs/user/README.zh-CN.md)
- [安装与首次运行](./docs/user/install.zh-CN.md)
- [远程访问与自托管 Relay](./docs/user/remote-access.zh-CN.md)
- [CLI 参考（`nagic`）](./docs/user/cli.zh-CN.md)
- [常见问题（FAQ）](./docs/user/faq.zh-CN.md)
- [ACP Agent 配置](./docs/user/providers-acp.md)
- [自托管 Relay 运维指南](./docs/operations/self-hosted-relay.md)
- [全部文档](./docs/README.zh-CN.md)

## 🤝 参与贡献

NagiCode 的 Issue 与 Pull Request 请提交至 [InternetBugs/NagiCode](https://github.com/InternetBugs/NagiCode)。

- 提交 PR 前请阅读 [CONTRIBUTING.md](./CONTRIBUTING.md)。
- 本地构建与验证流程见[开发手册](./docs/operations/00_development.md#first-checkout)。
- 服务端、客户端与 Provider 的整体结构见[架构概览](./docs/internals/01_architecture.md)。

## ❤️ 致谢

感谢 [T3 Code](https://github.com/pingdotgg/t3code) 的维护者和贡献者开源了编程工作台、Agent 集成和远程连接能力，让 NagiCode 可以在此基础上继续开发。

## 许可、商标与立绘声明

- **源代码许可：** 本仓库源代码基于 [MIT License](./LICENSE) 开源。
- **商标与非官方 Fork 声明：** NagiCode 是基于 [T3 Code](https://github.com/pingdotgg/t3code) 源代码的非官方 Fork，与 T3 Tools, Inc. 无任何隶属、赞助或维护关系。MIT 许可仅适用于源代码，不授予 T3 Tools, Inc. 的商标、名称、徽标或品牌资产权利。详见 [TRADEMARK.md](./TRADEMARK.md)。
- **伙伴立绘** — 枣伊吕波和小钩晴出自《碧蓝档案》（_Blue Archive_，© NEXON Games Co., Ltd. 及相关权利方）。同人立绘和动画不在 MIT 许可范围内。 [Iroha](./apps/web/src/components/companion/iroha/NOTICE.md) · [Hare](./apps/web/src/components/companion/hare/NOTICE.md)
