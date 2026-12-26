<p align="center"><a href="./README.md">English</a> · <strong>简体中文</strong> · <a href="./README.ja.md">日本語</a></p>

<h1 align="center">
  <a name="nagicode"></a>
  <img src="./assets/readme/nagicode.webp" width="100%" alt="NagiCode" />
</h1>

<p align="center">
  <strong>让喜欢的角色，陪你一起写代码。</strong><br />
  基于 <a href="https://github.com/pingdotgg/t3code">T3 Code</a> 的开源 AI 编程工作台，在电脑和手机上都能与多个 Agent 协作。
</p>

<p align="center">
  <strong><a href="https://github.com/InternetBugs/NagiCode/releases">下载安装</a></strong> &nbsp; · &nbsp; <a href="#quick-start">快速开始</a> &nbsp; · &nbsp; <a href="./docs/README.zh-CN.md">使用文档</a>
</p>

## 为什么选择 NagiCode？

**陪你聊天的[伙伴](#companion)，也能在你的项目里写代码。** 你决定她怎么称呼你。她还能记住你们的约定，比如「修 bug 前，先写个能复现问题的测试」。

NagiCode 可以接入**任何支持 [ACP 协议](./docs/user/providers-acp.md) 的编程 Agent**。你问「明明读到第 7 页，怎么又跳到了第 42 页？」她可以写测试复现问题，修好同名书共用书签的 bug，再把排查过程写进[日记](#diary)。

离开电脑后，用 **[iOS 或 Android 客户端](#mobile)** 打开同一段对话，查看改动、处理审批，接着问她「旧书签还能用吗？」

<p align="center">
  <a href="#development">开发</a> · <a href="#companion">伙伴</a> · <a href="#diary">日记</a> · <a href="#mobile">手机端</a> · <a href="#relay">Relay</a> · <a href="#faq">常见问题</a>
</p>

<details>
<summary>查看工作台和聊天界面</summary>

<p align="center">
  <img src="./assets/readme/chat-companion.png" width="960" alt="NagiCode 主对话界面与伊吕波陪伴立绘" />
</p>

</details>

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

先在存放项目的电脑上启动 NagiCode。手机和平板通过[配对链接](#mobile)连接这台电脑。

| 设备                    | 安装方式                                                                  |
| ----------------------- | ------------------------------------------------------------------------- |
| **Windows**             | [下载安装包](https://github.com/InternetBugs/NagiCode/releases)（`.exe`） |
| **macOS · Linux · Web** | [从源码启动](./docs/user/install.zh-CN.md#从源码运行)                     |
| **Android**             | [下载 APK](https://github.com/InternetBugs/NagiCode/releases)             |
| **iPhone · iPad**       | [用 Feather 安装](#feather)，需自备签名证书                               |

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

在欢迎页或 **设置 → 智能体提供方** 选择 Agent 并登录。要接入 [ACP Agent](./docs/user/providers-acp.md)，点击 **添加提供方 → 显示更多**，在 ACP 目录里搜索，或选择 **本地 ACP 命令**。

打开项目，点击 **新建会话**，选好模型，试着问问它。

> 这个项目把用户偏好保存在哪里？找出负责读写的代码和对应的测试。

<details>
<summary>打包桌面端、使用 CLI 和切换界面语言</summary>

未签名的本地桌面构建产物（`NagiCode (Beta)`）会输出到 `release/`。

- **macOS（DMG）** — `vp run dist:desktop:dmg`
- **Linux（AppImage）** — `vp run dist:desktop:linux`
- **Windows（NSIS）** — `vp run dist:desktop:win`

各平台构建依赖（Rust、原生工具链、Linux `libsecret` 开发头文件等）见[开发手册](./docs/operations/00_development.md#desktop-artifacts)。

### CLI 命令名说明

本 Fork 的服务端命令行工具为 **`nagic`**（例如 `nagic`、`nagic serve`、`nagic pair`、`nagic relay`）。为保持兼容，部分内部路径、配置文件和环境变量仍沿用上游命名（如 `~/.t3/userdata`、`t3.json`、`T3CODE_*`）。完整子命令见 [CLI 参考](./docs/user/cli.zh-CN.md)。

界面支持简体中文、日语、英语等 11 种语言。[外观设置](./docs/user/appearance.md)

</details>

<a name="development"></a>

## 💻 日常开发工作台

在 Bookshelf 阅读器里，两本同名书都跳到了第 42 页。你可以让一个 Agent 修复书签串页的问题，同时让另一个 Agent 检查页码越界。

![两个 Bookshelf 任务及从书名切换到图书 ID 的代码差异](./assets/readme/bookmark-diff.png)

<details>
<summary>复现、并行开发和提交 PR 的步骤</summary>

1. **复现问题。** 让第一个 Agent 给两本书分别保存第 42 页和第 7 页，写一个会失败的测试，再把书签的查找键改为 `book.id`。
2. **检查边界。** 在另一条会话选择 **新工作树**，让第二个 Agent 检查页码超出书本长度时的行为。[任务委派](./docs/user/subagents.md)
3. **审查改动。** 在 Diff 里确认保存和读取都用了书籍 ID，行内留言问一句「旧书签怎么迁移？」用终端跑测试，在浏览器里重新打开两本书，确认页码正确后[提交 PR](./docs/user/source-control.md)。

</details>

### Agent 与开发工具

用已有的订阅或 API Key 登录。**设置 → 智能体提供方** 支持多个账号，切换服务时可以[交接会话](./docs/user/portable-handoffs.md)。

[Claude Code](./docs/user/providers-claude.md) · [Codex](./docs/user/providers-codex.md) · [OpenCode](./docs/user/providers-opencode.md) · [Grok Build](./docs/user/providers-grok.md) · [Google Antigravity](./docs/user/providers-antigravity.md) · [Kiro](./docs/user/providers-kiro.md) · [Pi](./docs/user/providers-pi.md) · [Muse Code](./docs/user/providers-muse.md) · [fx](./docs/user/providers-fx.md) · [Oh My Pi / ACP](./docs/user/providers-acp.md)

| 想做什么                        | 从这里开始                                                                                        |
| ------------------------------- | ------------------------------------------------------------------------------------------------- |
| 审查补丁，运行测试              | [Diff](./docs/user/diffs.md) · [终端](./docs/user/terminal.md) · [浏览器](./docs/user/browser.md) |
| 为 Agent 添加工具和可复用的指令 | [MCP / Skills](./docs/user/tools.md) · [权限模式](./docs/user/permission-modes.md)                |
| 定时检查项目，编排多步任务      | [项目设置](./docs/user/project-settings.md) · [Workflows (Labs)](./docs/user/workflows.md)        |
| 查看 Token 消耗和订阅额度       | [用量统计](./docs/user/usage.md)                                                                  |

### 🌐 Nagi Browser

在 Chrome 或 Edge 打开要测试的页面，在侧栏和 Agent 对话。标签页组会显示伙伴名字和任务状态。需要亲自操作时，可以跳到对应标签页，手动接管，完成后再交还控制权。

<details>
<summary>安装扩展并查看侧栏</summary>

1. 在桌面端打开**设置 → 浏览器**，开启**外部浏览器访问**，点击**打开扩展目录**。
2. 在 `chrome://extensions` 或 `edge://extensions` 开启开发者模式，选择「加载已解压的扩展程序」，选中包含 `manifest.json` 的文件夹。
3. 点击扩展图标，侧栏会自动连接本机 NagiCode。一次可连接一个浏览器。关闭「外部浏览器访问」即可断开。

<p align="center">
  <img src="./assets/readme/browser-panel.png" width="246" alt="已连接的侧栏中的伊吕波" />
</p>

</details>

<a name="companion"></a>
<a name="陪伴功能companion"></a>

## 🌸 认识你的伙伴

点击聊天里的立绘，选一位伙伴或[创建自己的角色](#create-a-character)。在 **设置 → 虚拟助手 → 人设** 的「我该怎么称呼你？」里填入喜欢的称呼。修改内置角色后，点击 **另存为新角色**。

### 怎么让伙伴分工？

1. **开启协作。** 在 **设置 → 虚拟助手 → 角色关系** 中开启 **让其他角色充当子代理人设**。你也可以在 **专长与模型** 里为每位伙伴设置擅长的工作和偏好的模型。
2. **选主角色，邀请帮手。** 点击会话顶部的伙伴头像，打开 **切换看板娘**。以书签问题为例，把伊吕波 **设为主角色**，再分别点击小钩晴、伊吹和玛丽旁的 **邀请**。
3. **在聊天里交代任务。** 选择支持[任务委派](./docs/user/subagents.md)的 Agent，向主角色发送下面这段话。

> 伊吕波，请查一下为什么两本同名书共用了一条书签。先请伊吹写个能复现问题的测试，再请小钩晴改用书籍 ID 保存和读取进度，最后请玛丽检查升级后旧书签还能不能用。你来跑测试，汇总改动和结果。

主角色会从受邀伙伴中选择帮手。如果你没邀请任何人，她可以从其他所有伙伴中按专长挑选。

> **以下四位伙伴是《碧蓝档案》角色的非官方同人创作，仅作功能演示。** NagiCode 与原作及其版权方无关联。角色版权归 NEXON Games Co., Ltd. 及相关权利方所有。

<table align="center">
  <tr>
    <td width="26%" align="center"><img src="./apps/web/src/components/companion/iroha/laptop.webp" width="104" alt="枣伊吕波 · Iroha" /></td>
    <td width="74%">
      <strong>枣伊吕波 · Iroha</strong><br />
      喜欢读书和午睡，说起问题来总能先抓住重点。<br />
      <strong>排查原因</strong> &nbsp; 找出两本书共用一条书签的原因。
    </td>
  </tr>
  <tr>
    <td width="26%" align="center"><img src="./apps/web/src/components/companion/hare/tablet.webp" width="104" alt="小钩晴 · Hare" /></td>
    <td width="74%">
      <strong>小钩晴 · Hare</strong><br />
      爱研究新设备，喜欢顺着代码把问题弄明白。<br />
      <strong>修改代码</strong> &nbsp; 用书籍 ID 保存和读取进度。
    </td>
  </tr>
  <tr>
    <td width="26%" align="center"><img src="./apps/web/src/components/companion/ibuki/board.webp" width="104" alt="伊吹 · Ibuki" /></td>
    <td width="74%">
      <strong>伊吹 · Ibuki</strong><br />
      喜欢画画，擅长用小例子讲清楚一件事。<br />
      <strong>补回归测试</strong> &nbsp; 分别保存第 7 页和第 42 页，验证两本书的进度互不影响。
    </td>
  </tr>
  <tr>
    <td width="26%" align="center"><img src="./apps/web/src/components/companion/mari/book.webp" width="104" alt="玛丽 · Mari" /></td>
    <td width="74%">
      <strong>玛丽 · Mari</strong><br />
      说话轻柔，总会先替读者想一想。<br />
      <strong>检查兼容性</strong> &nbsp; 确认升级后读者还能找回旧书签。
    </td>
  </tr>
</table>

<details>
<summary>桌面悬浮伙伴和 12 种立绘状态</summary>

从读代码、运行测试到等你确认，伙伴会随任务状态切换动作。你可以为 12 种状态分别设置立绘，先准备一张待机图也能开始。

在桌面端打开**设置 → 虚拟助手 → 立绘与布局 → 桌面看板娘**。最小化主窗口后，悬浮立绘和任务状态就会出现。可以拖动位置，也可以在设置里调整高度。

<p align="center"><img src="./assets/readme/desktop-companion.png" width="180" alt="伊吕波在桌面上等待回复" /></p>

`idle` · `thinking` · `reading` · `coding` · `searching` · `running` · `waiting` · `success` · `failed` · `happy` · `sleepy` · `sleeping`

</details>

<a name="create-a-character"></a>

### 在对话里生成自己的角色

新建会话，选择能使用 NagiCode MCP 工具的 Agent，让它用[角色创建技能](./skills/nagicode-persona/SKILL.md)保存人设。你可以直接试试下面的提示词。

> 请用 `nagicode-persona` 技能创建并启用一位叫「澪」的夜班图书管理员，称呼我为「馆长」。讲技术时先说结论，再举一个简短例子。为打开 Bookshelf 项目和测试通过各写一句台词。生成并应用一张透明背景的待机立绘，穿蓝色开衫，身边有一盏黄铜台灯和一本摊开的书。

生成立绘或动画需要相应的图像或视频工具。也可以上传自己的图片，只用一张待机图就能开始。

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

> 上周为什么要改书签的存储方式？

点击立绘，打开 **记忆与日记**。在 Bookshelf 的例子里，记忆保存了「同名书要分别记录进度」这条规则。日记里还能读到两本书都跳到第 42 页的原因和修复经过。

<p align="center"><img src="./assets/readme/diary.png" width="640" alt="书签故障的示例日记" /></p>

**私密对话** 会暂停当前会话的回忆、学习和日记记录。自动整理记忆和写日记会使用[文本生成模型](./docs/user/text-generation.md)的额度，默认每天最多 **20 次请求、40,000 Token**。

<details>
<summary>管理记忆来源、日记和用量上限</summary>

- **让伙伴记住偏好。** 选择「记住」，写下「修 bug 前先写一个能复现问题的测试」。记忆支持按日期和分类查找，可以查看来源、纠正错误、归档和恢复。
- **回顾某一天。** 用日历、作者或收藏筛选日记。在设置里指定写日记的时间，选择要从哪些历史对话中学习，以及伙伴什么时候可以主动开口。

你可以排除整个项目，也可以删除记忆并保留相关日记。在 **记忆与日记 → 设置** 中把某项上限设为 `0` 可取消该项限制。关闭 **自动记忆** 可暂停自动记录。

![Bookshelf 示例中的个人偏好与工作记忆](./assets/readme/memories.png)

</details>

<a name="mobile"></a>

## 📱 在手机上接着写代码

Android 可以[下载 APK](https://github.com/InternetBugs/NagiCode/releases)，iPhone 和 iPad 可以[用 Feather 安装](#feather)。项目和 Agent 都在电脑上，工作期间请让电脑保持唤醒。

1. 在电脑上打开 **设置 → 共享与访问**，开启 **网络访问**，重启 NagiCode。
2. 点击 **创建配对链接**，用同一网络下的手机扫码或打开链接。
3. 在手机上打开原来的会话，查看代码差异、处理审批，或给伙伴发下一条消息。

手机上也能[给伙伴分工](#companion)。在会话菜单里打开 **伙伴**，点伊吕波的立绘选她当主角色，再点玛丽旁的 **邀请**。回到聊天里告诉伊吕波「请玛丽检查一下，升级后旧书签还能用吗？」

外出时可以用 Tailscale 或[自托管 Relay](#relay)。客户端会优先直连，直连不可用时再通过已配置的中继连接。

<details>
<summary>查看手机网页版、构建客户端或连接多台电脑</summary>

- **多台主机**，可在 **设置 → 环境** 添加 SSH 主机，或互联多个环境，跨机器委派任务和迁移会话。[远程访问](./docs/user/remote-access.zh-CN.md)
- [从源码构建 iOS 和 Android 原生客户端](./apps/mobile/README.md)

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

<details>
<summary>查看直连和中继的连接方式</summary>

```mermaid
flowchart LR
    client["手机或浏览器"] <-->|LAN / Tailscale| host["运行 Agent、存放代码的电脑"]
    client <-->|HTTPS| relay["自托管 Relay"]
    relay <-->|隧道| host
    host <--> model["模型服务商"]
```

</details>

### Cloudflare Workers

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/InternetBugs/NagiCode/tree/main/deploy/relay-worker)

1. 部署时将 `NAGIC_RELAY_TOKEN` 设为至少 32 个字符的随机密钥。
2. 在 **设置 → 共享与访问 → 自建中继（Relay）** 填入 HTTPS 地址和同一密钥，启用隧道并保存。
3. 为另一台设备创建配对链接。浏览器配对需要主机提供已打包的 Web 客户端。[Workers 部署指南](./deploy/relay-worker/README.md)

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

如果另一台电脑也独立运行 Agent，打开 **共享与访问 → 跨主机伙伴同步**，在第一台电脑生成同步密钥，再将它填入连接同一 Relay 的另一台电脑。角色资料、自定义立绘、记忆和日记会先在本机加密再上传。同步密钥和 Relay 访问令牌各自独立。

<details>
<summary>查看中继和跨主机同步设置</summary>

<p align="center">
  <img src="./assets/readme/self-hosted-relay.png" width="900" alt="NagiCode Sharing and access 设置页，展示自托管 Relay 与跨主机 Companion 同步" />
</p>

</details>

<a name="faq"></a>

## ❓ 常见问题

<details>
<summary><strong>需要再买一份订阅吗？</strong></summary>

NagiCode 开源免费。模型用量由你使用的订阅或 API Key 结算。自建 Relay 可能产生服务器费用。

</details>

<details>
<summary><strong>代码会发到哪里？</strong></summary>

Agent 在主机上运行，按需将代码上下文发送给你选择的模型服务商。[本地诊断](./docs/user/telemetry.md)

</details>

<details>
<summary><strong>为什么检测不到已安装的 Agent？</strong></summary>

确认 CLI 已经在运行服务端的主机上登录。如果服务端的 `PATH` 找不到它，在对应 Provider 设置中填写 **Binary path**。 [更多问题](./docs/user/faq.zh-CN.md)

</details>

## 📚 文档

- **入门** &nbsp; [用户指南与索引](./docs/user/README.zh-CN.md) · [安装与首次运行](./docs/user/install.zh-CN.md)
- **工具** &nbsp; [CLI 参考（`nagic`）](./docs/user/cli.zh-CN.md) · [ACP Agent 配置](./docs/user/providers-acp.md)
- **连接** &nbsp; [远程访问与自托管 Relay](./docs/user/remote-access.zh-CN.md) · [自托管 Relay 运维指南](./docs/operations/self-hosted-relay.md)
- **帮助** &nbsp; [常见问题（FAQ）](./docs/user/faq.zh-CN.md) · [全部文档](./docs/README.zh-CN.md)

## 🤝 参与贡献

提交问题或 PR 请前往 [InternetBugs/NagiCode](https://github.com/InternetBugs/NagiCode)。提交 PR 前请阅读[贡献指南](./CONTRIBUTING.md)。

[本地构建和验证](./docs/operations/00_development.md#first-checkout) · [架构概览](./docs/internals/01_architecture.md)

## ❤️ 致谢

感谢 [T3 Code](https://github.com/pingdotgg/t3code) 的维护者和贡献者开源了编程工作台、Agent 集成和远程连接能力，让 NagiCode 可以在此基础上继续开发。

## 许可、商标与立绘声明

- **源代码许可：** 本仓库源代码基于 [MIT License](./LICENSE) 开源。
- **商标与非官方 Fork 声明：** NagiCode 是基于 [T3 Code](https://github.com/pingdotgg/t3code) 源代码的非官方 Fork，与 T3 Tools, Inc. 无任何隶属、赞助或维护关系。MIT 许可仅适用于源代码，不授予 T3 Tools, Inc. 的商标、名称、徽标或品牌资产权利。详见 [TRADEMARK.md](./TRADEMARK.md)。
- **伙伴立绘** — 枣伊吕波、小钩晴、伊吹和玛丽出自《碧蓝档案》（_Blue Archive_，© NEXON Games Co., Ltd. 及相关权利方）。同人立绘和动画不在 MIT 许可范围内。 [Iroha](./apps/web/src/components/companion/iroha/NOTICE.md) · [Hare](./apps/web/src/components/companion/hare/NOTICE.md)

<p align="center">
  <a href="#nagicode">↑ 回到顶部</a>
</p>
