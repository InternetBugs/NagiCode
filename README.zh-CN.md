<p align="center"><a href="./README.md">English</a> · <strong>简体中文</strong> · <a href="./README.ja.md">日本語</a></p>

<h1 align="center">
  <a name="nagicode"></a>
  <img src="./assets/readme/nagicode.webp" width="100%" alt="NagiCode" />
</h1>

<p align="center">
  <strong>陪你聊天的伙伴，也能和你一起写代码。</strong><br />
  基于 <a href="https://github.com/pingdotgg/t3code">T3 Code</a> 的开源 AI 编程工作台，支持桌面端、网页端和 <a href="#mobile">iOS / Android</a>。
</p>

<p align="center">
  <strong><a href="https://github.com/InternetBugs/NagiCode/releases">下载安装</a></strong> &nbsp; · &nbsp; <a href="#quick-start">快速开始</a> &nbsp; · &nbsp; <a href="./docs/README.zh-CN.md">使用文档</a>
</p>

<p align="center">
  <a href="#development">开发</a> · <a href="#companion">伙伴</a> · <a href="#diary">日记</a> · <a href="#mobile">手机端</a> · <a href="#relay">Relay</a> · <a href="#faq">常见问题</a>
</p>

<a name="development"></a>

## 💻 开发工作台

任何支持 [ACP 协议](./docs/user/providers-acp.md)的编程 Agent 都能接入。你可以让多个 Agent 在各自的[工作树](./docs/user/thread-sidebar.md)里并行开发。

![开发工作台的任务列表、Agent 对话、测试结果和代码差异](./docs/site/assets/bookshelf-workspace.png)

对照[代码改动](./docs/user/diffs.md)逐行评论，把反馈一起发给 Agent。还可以在[终端](./docs/user/terminal.md)跑测试，在[浏览器](./docs/user/browser.md)预览效果。

![并排对比代码并在选中的行下方填写评论](./docs/site/assets/code-review.webp)

<details>
<summary>接入 Agent 和更多开发工具</summary>

在 **设置 → 智能体提供方 → 添加提供方 → 显示更多** 中搜索 ACP 目录，或选择 **本地 ACP 命令**。

[Claude Code](./docs/user/providers-claude.md) · [Codex](./docs/user/providers-codex.md) · [OpenCode](./docs/user/providers-opencode.md) · [Grok Build](./docs/user/providers-grok.md) · [Google Antigravity](./docs/user/providers-antigravity.md) · [Kiro](./docs/user/providers-kiro.md) · [Pi](./docs/user/providers-pi.md) · [Muse Code](./docs/user/providers-muse.md) · [fx](./docs/user/providers-fx.md) · [Oh My Pi / ACP](./docs/user/providers-acp.md)

[交接会话](./docs/user/portable-handoffs.md) · [任务委派](./docs/user/subagents.md) · [Git 与 PR](./docs/user/source-control.md)

[多仓库项目](./docs/user/multi-repo-projects.md) · [MCP 与 Skills](./docs/user/tools.md) · [权限模式](./docs/user/permission-modes.md) · [定时任务](./docs/user/project-settings.md) · [Workflows (Labs)](./docs/user/workflows.md) · [用量统计](./docs/user/usage.md)

</details>

<details>
<summary>在 Chrome 或 Edge 侧栏使用 Nagi Browser</summary>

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

点击聊天里的立绘，选一位伙伴或[创建自己的角色](#create-a-character)。她怎么称呼你、用什么语气，都由你决定。

- **主角色** 和你聊需求、写代码，协作时负责分配任务、检查结果并向你汇报。
- **子代理（Subagent）** 独立完成主角色交给她的开发、测试或审查任务，再把结果交回主角色。

<p align="center">
  <img src="./docs/site/assets/companion-invite.webp" width="336" align="top" alt="在伙伴菜单中设置主角色并邀请其他伙伴" />
  <img src="./docs/site/assets/companion-tasks.webp" width="336" align="top" alt="查看分工、停止单个子任务或让伙伴完成后离开" />
</p>

<details>
<summary>怎么让伙伴分工？</summary>

1. 在 **设置 → 虚拟助手 → 角色关系** 中开启 **让其他角色充当子代理人设**，按需设置专长和模型。
2. 点击会话顶部的头像，选择 **设为主角色**，再点 **邀请** 选出候选伙伴。
3. 使用支持[任务委派](./docs/user/subagents.md)的 Agent，在聊天里指定分工，或让主角色从受邀伙伴中挑选。没有邀请时，她可以从其他所有伙伴中挑选。

</details>

### 分工示例

> 以下是《碧蓝档案》角色的**非官方同人创作，仅作功能演示**。NagiCode 与原作及其版权方无关联。角色版权归 NEXON Games Co., Ltd. 及相关权利方所有。

<table align="center">
  <tr>
    <td width="50%" align="center">
      <img src="./apps/web/src/components/companion/iroha/laptop.webp" width="96" alt="枣伊吕波 · Iroha" /><br />
      <strong>枣伊吕波 · Iroha</strong><br />
      主角色 · 统筹
    </td>
    <td width="50%" align="center">
      <img src="./apps/web/src/components/companion/hare/tablet.webp" width="96" alt="小钩晴 · Hare" /><br />
      <strong>小钩晴 · Hare</strong><br />
      子代理 · 开发
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="./apps/web/src/components/companion/ibuki/board.webp" width="96" alt="伊吹 · Ibuki" /><br />
      <strong>伊吹 · Ibuki</strong><br />
      子代理 · 测试
    </td>
    <td width="50%" align="center">
      <img src="./apps/web/src/components/companion/mari/book.webp" width="96" alt="玛丽 · Mari" /><br />
      <strong>玛丽 · Mari</strong><br />
      子代理 · 审查
    </td>
  </tr>
</table>

<details>
<summary>查看聊天和桌面悬浮伙伴</summary>

<p align="center">
  <img src="./assets/readme/chat-companion.png" width="960" alt="NagiCode 主对话界面与伊吕波陪伴立绘" />
</p>

在 **设置 → 虚拟助手 → 立绘与布局** 开启 **桌面看板娘**，最小化窗口后也能看到伙伴的动作和任务进度。

<p align="center"><img src="./assets/readme/desktop-companion.png" width="180" alt="伊吕波在桌面上等待回复" /></p>

</details>

<a name="create-a-character"></a>

<details>
<summary>新建角色、设置称呼和立绘</summary>

在 **设置 → 虚拟助手 → 新建角色** 中填写人设和称呼，上传一张待机图就能开始。也可以请能使用 NagiCode MCP 工具的 Agent 在对话里用[角色创建技能](./skills/nagicode-persona/SKILL.md)创建伙伴。修改内置角色后请选择 **另存为新角色**。

<p align="center">
  <img src="./assets/readme/companion-settings.png" width="900" alt="NagiCode Companion 设置面板，展示人设、立绘与布局、记忆与日记及跨主机同步" />
</p>

</details>

<a name="diary"></a>

## 📖 记忆与日记

伙伴可以记住你的开发习惯和项目约定。想回顾某天的进展，翻开日记就能看到当时的讨论和决定。

<p align="center"><img src="./assets/readme/diary.png" width="640" alt="伙伴日记和日历" /></p>

<details>
<summary>管理记忆来源、日记和用量上限</summary>

**私密对话** 会暂停当前会话的回忆、学习和日记记录。自动整理记忆和写日记会使用[文本生成模型](./docs/user/text-generation.md)的额度，默认每天最多 **20 次请求、40,000 Token**。

你可以排除整个项目，也可以删除记忆并保留相关日记。在 **记忆与日记 → 设置** 中把某项上限设为 `0` 可取消该项限制。关闭 **自动记忆** 可暂停自动记录。

![个人偏好和项目记忆](./assets/readme/memories.png)

</details>

<a name="quick-start"></a>
<a name="安装"></a>

## 🚀 快速开始

| 设备                    | 安装方式                                                                  |
| ----------------------- | ------------------------------------------------------------------------- |
| **Windows**             | [下载安装包](https://github.com/InternetBugs/NagiCode/releases)（`.exe`） |
| **macOS · Linux · Web** | [从源码启动](./docs/user/install.zh-CN.md#从源码运行)                     |
| **Android**             | [下载 APK](https://github.com/InternetBugs/NagiCode/releases)             |
| **iPhone · iPad**       | [用 Feather 安装](#feather)，需自备签名证书                               |

在电脑上启动 NagiCode，登录 Agent，打开项目并新建会话。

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

[桌面打包](./docs/operations/00_development.md#desktop-artifacts) · [CLI 参考（`nagic`）](./docs/user/cli.zh-CN.md) · [外观与语言](./docs/user/appearance.md)

</details>

<a name="mobile"></a>

## 📱 在手机上接着写代码

在 [iOS](#feather) 或 [Android](https://github.com/InternetBugs/NagiCode/releases) 上继续电脑里的会话，查看代码改动、处理审批，也能[邀请伙伴分工](#companion)。

<details>
<summary>手机配对和远程访问</summary>

1. 在电脑上打开 **设置 → 共享与访问**，开启 **网络访问**，重启 NagiCode。
2. 点击 **创建配对链接**，用同一网络下的手机扫码或打开链接。

让运行 Agent 的电脑保持唤醒。外出时可以通过 Tailscale 或[自托管 Relay](#relay) 连接。

- **多台主机**，可在 **设置 → 环境** 添加 SSH 主机，或互联多个环境，跨机器委派任务和迁移会话。[远程访问](./docs/user/remote-access.zh-CN.md)
- [从源码构建 iOS 和 Android 原生客户端](./apps/mobile/README.md)

<p align="center">
  <img src="./assets/readme/phone-web.png" width="294" alt="手机网页版的伙伴与会话界面" />
</p>

</details>

<a name="feather"></a>

iPhone 和 iPad 用户可将[订阅源](https://raw.githubusercontent.com/InternetBugs/NagiCode/feather/AltSource.json)添加到 Feather，使用自己的证书签名安装。源内含预发布版。

<p align="center">
  <a href="https://intradeus.github.io/http-protocol-redirector/?r=feather://source/https://raw.githubusercontent.com/InternetBugs/NagiCode/feather/AltSource.json"><img src="./assets/readme/add_to_feather.png" height="60" alt="添加到 Feather" /></a>
</p>

<a name="relay"></a>
<a name="自托管-relay"></a>

## ☁️ 自托管 Relay

通过自己的中继远程连接电脑，还能在多台电脑间加密同步伙伴、记忆和日记。

<details>
<summary>部署 Relay 和连接设备</summary>

[Workers 部署指南](./deploy/relay-worker/README.md) · [Docker Compose](./deploy/relay/docker-compose.yml) · [自托管指南](./docs/operations/self-hosted-relay.md)

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/InternetBugs/NagiCode/tree/main/deploy/relay-worker)

1. 部署时将 `NAGIC_RELAY_TOKEN` 设为至少 32 个字符的随机密钥。
2. 在 **设置 → 共享与访问 → 自建中继（Relay）** 填入 HTTPS 地址和同一密钥，启用隧道并保存。
3. 为另一台设备创建配对链接。浏览器配对需要主机提供已打包的 Web 客户端。[Workers 部署指南](./deploy/relay-worker/README.md)

```mermaid
flowchart LR
    client["手机或浏览器"] <-->|LAN / Tailscale| host["运行 Agent、存放代码的电脑"]
    client <-->|HTTPS| relay["自托管 Relay"]
    relay <-->|隧道| host
    host <--> model["模型服务商"]
```

</details>

<details>
<summary>设置跨主机伙伴同步</summary>

如果另一台电脑也独立运行 Agent，打开 **共享与访问 → 跨主机伙伴同步**，在第一台电脑生成同步密钥，再将它填入连接同一 Relay 的另一台电脑。角色资料、自定义立绘、记忆和日记会先在本机加密再上传。同步密钥和 Relay 访问令牌各自独立。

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

<a name="和-t3-code-有什么不同"></a>

<details>
<summary>和 T3 Code 有什么不同？</summary>

NagiCode 是社区独立维护的[非官方 Fork](https://github.com/pingdotgg/t3code/commit/96c6ba208955336e6b230b75474db45d8db8ac05)，增加了自定义伙伴、记忆与日记、浏览器侧栏和自托管 Relay。

</details>

## 📚 文档与贡献

[用户指南与索引](./docs/user/README.zh-CN.md) · [安装与首次运行](./docs/user/install.zh-CN.md) · [远程访问与自托管 Relay](./docs/user/remote-access.zh-CN.md) · [常见问题（FAQ）](./docs/user/faq.zh-CN.md)

[InternetBugs/NagiCode](https://github.com/InternetBugs/NagiCode) · [贡献指南](./CONTRIBUTING.md) · [本地构建和验证](./docs/operations/00_development.md#first-checkout) · [架构概览](./docs/internals/01_architecture.md)

感谢 [T3 Code](https://github.com/pingdotgg/t3code) 的维护者和贡献者。

<details>
<summary>许可、商标与立绘声明</summary>

- **源代码许可：** 本仓库源代码基于 [MIT License](./LICENSE) 开源。
- **商标与非官方 Fork 声明：** NagiCode 是基于 [T3 Code](https://github.com/pingdotgg/t3code) 源代码的非官方 Fork，与 T3 Tools, Inc. 无任何隶属、赞助或维护关系。MIT 许可仅适用于源代码，不授予 T3 Tools, Inc. 的商标、名称、徽标或品牌资产权利。详见 [TRADEMARK.md](./TRADEMARK.md)。
- **伙伴立绘** — 枣伊吕波、小钩晴、伊吹和玛丽出自《碧蓝档案》（_Blue Archive_，© NEXON Games Co., Ltd. 及相关权利方）。同人立绘和动画不在 MIT 许可范围内。 [Iroha](./apps/web/src/components/companion/iroha/NOTICE.md) · [Hare](./apps/web/src/components/companion/hare/NOTICE.md)

</details>

<p align="center">
  <a href="#nagicode">↑ 回到顶部</a>
</p>
