[English](./README.md) · **简体中文** · [日本語](./README.ja.md)

# NagiCode 用户指南

欢迎使用 NagiCode——这是基于 [T3 Code](https://github.com/pingdotgg/t3code) 的非官方 Fork，聚焦可定制 AI 陪伴体验与零账号自托管 Relay。本文介绍 NagiCode 的核心概念、前置条件与完整文档导航。

## NagiCode 如何工作

NagiCode 是面向编码 Agent 的开源控制界面。它把你电脑（或服务器）上已安装的编码 Agent 汇总到一个高速工作台里，同时支持**桌面端**、**Web 端**（本地或由你的自托管 Relay 提供）以及**移动端**（iOS / Android，源码构建）。

![桌面、Web 与手机客户端连接到宿主机器上的服务端，由服务端驱动本机安装的 Agent，Agent 直接与所选模型服务通信](./images/how-it-works.svg)

### 核心概念

- **宿主（环境）与客户端**：NagiCode **服务端**运行在存放代码和 Agent CLI 的机器上（笔记本、台式机、工作站或 VPS）。桌面端、浏览器和手机都是连接到一个或多个环境的**客户端**。
- **它本身不是 Agent Harness**：NagiCode 驱动你已安装的 Claude Code、Codex、Grok Build、Google Antigravity、OpenCode、Kiro、Pi、Muse Code、fx、Oh My Pi ACP 预设，以及任意 [ACP](./providers-acp.md) Agent。支持在同一会话中切换模型或委派任务给其他 Agent。
- **Companion（陪伴角色）**：可定制角色（伊吕波、小钩晴或自建角色）会随会话状态实时反应，使用配置的文本生成模型整理记忆和撰写日记，支持自定义立绘和 `2×2` 精灵图，并可通过自托管 Relay 进行端到端加密的跨主机同步。详见 [Companion 功能总览](../../README.zh-CN.md#陪伴功能companion)。
- **项目（Project）**：指向环境上的某个目录（单 Git 仓库、[多仓库目录](./multi-repo-projects.md)或普通文件夹），也可以[不绑定项目直接开临时会话](./thread-sidebar.md#start-without-a-project)。
- **会话与 Worktree**：每个任务对应一条**会话**。可直接在主工作目录执行，或选择 **New worktree** 创建隔离的 Git 分支与目录，方便多个 Agent 并行协作。
- **权限模式**：可按会话控制 Agent 在操作前是否需要确认（**Supervised**、**Auto-accept edits**、**Auto**、**Full access**）。

## 前置要求与预期

- **自带订阅或 API Key**：NagiCode 不转售 Token。开始会话前，宿主机器上至少需要**一个已安装并完成登录的 Provider**。
- **代码留在你的机器上**：代码与 Prompt 从宿主机器直接发往你选择的模型服务商。本 Fork 已移除官方托管的 T3 Connect 登录与内置产品遥测。
- **宿主需要保持在线**：手机和远程浏览器只是遥控端。宿主休眠或关机时，Agent 会暂停，直到宿主唤醒。常驻服务器建议配置[后台服务](./background-service.md)。
- **Git 解锁完整体验**：分支切换、隔离 Worktree、逐轮 Diff 与 Pull Request 需要 Git 仓库（以及宿主上已登录的 CLI 或 Token）。
- **面向前沿编码 Agent**：主要面向前沿编码模型（Ollama 等 OpenAI 兼容本地端点可用于标题生成等轻量[文本生成](./text-generation.md)任务）。
- **设备设置与环境设置**：外观、快捷键和 PR 视图保存在本地设备；Provider 配置、Companion 角色与记忆、会话规则、Worktree 清理和定时任务保存在各服务端环境中。

## 快速开始

1. 在运行 Agent 的机器上**构建并启动 NagiCode**（见[安装指南](./install.zh-CN.md)）。
2. 在[欢迎页](./welcome-page.md)或 **Settings → Providers** 中**配置至少一个 Agent**（例如 `claude auth login` 或 `codex login`）。
3. 在 **Settings → Companion** 中**自定义陪伴角色**，或在对话里让 Agent 使用 [`nagicode-persona`](../../skills/nagicode-persona/SKILL.md) 技能生成人设与立绘。
4. **打开项目并开始会话**（见[使用会话](./thread-sidebar.md)）。
5. **可选——连接其他设备**：通过局域网/Tailscale 配对，或接入你自己的[自托管 Relay](./remote-access.zh-CN.md)。

---

## 文档索引

以下标注为中文的页面已完成三语同步；其余专项指南当前为英文版。

### 入门

- [安装 NagiCode](./install.zh-CN.md) — 源码运行、本地桌面端打包、`nagic` CLI 与 Provider 配置。
- [欢迎页](./welcome-page.md) — 首次启动与导入已有 Claude、Codex、Pi 会话。
- [常见问题（FAQ）](./faq.zh-CN.md) — 关于 NagiCode、Companion、隐私、自托管 Relay 与排查的常见问答。
- [旧版会话迁移](./thread-migration.md) — V1 → V2 数据库迁移与备份恢复。

### 日常工作流

- [使用会话](./thread-sidebar.md) — 新建会话、临时会话、置顶、完结、延后、归档与侧边对话。
- [消息与上下文](./composer.md) — 输入框格式、附件、队列/引导、`@` 引用、`#` PR、`/goal`、暂存与回退。
- [权限模式](./permission-modes.md) — Supervised、Auto-accept edits、Auto、Full access 与不同 Provider 的差异。
- [Diff 与工作区文件](./diffs.md) — 逐轮 Diff、分支对比、提交视图、文件编辑器与行内评审评论。
- [源代码管理](./source-control.md) — GitHub、GitLab、Forgejo/Gitea、Bitbucket、Azure DevOps、GitCafe、Cursor Origin、Linear/Jira 与 PR 工作流。
- [活动日志](./activity-log.md) — 工具调用记录、专注模式与读屏播报。
- [子 Agent 与委派](./subagents.md) — 并行委派与 Provider 原生子 Agent。
- [便携交接](./portable-handoffs.md) — 切换 Provider 或分叉会话时如何转移上下文。
- [提问附件](./question-attachments.md) — 回答 Agent 提问时附带文件或图片。
- [终端](./terminal.md) — 集成终端、回滚缓冲与自定义 Shell。

### 工作区工具与媒体

- [内置浏览器](./browser.md) — 预览标签页、Profile、视口、元素拾取、标注、录制与 Agent 操作浏览器。
- [导入浏览器会话](./browser-import.md) — 从 Chrome、Safari、Firefox、Zen、Helium 导入 Cookie。
- [设为默认浏览器](./default-browser.md) — 在 macOS 上直接打开链接与 HTML 文件。
- [设备](./devices.md) — iOS 模拟器、Android 模拟器、真机、SSH 设备宿主与 Simlock 池。
- [可视化回复与 MCP 应用](./html-renders.md) — 内联 HTML 图表/原型与交互式 MCP Apps。
- [SnapShots](./snap-shot.md) — 桌面窗口截图并附带可访问性文本到草稿。
- [语音输入](./voice-input.md) — 端侧、环境与云端语音听写及整理。
- [Prompt 链接](./prompt-links.md) — 可分享的预填草稿与会话链接。

### 项目、自动化与自定义

- [设置与项目覆盖](./project-settings.md) — 作用域继承、项目置顶/归档、Worktree 清理、定时任务与 Webhook。
- [项目配置（`t3.json`）](./t3-json.md) — 仓库内配置、启动/清理脚本与 Schema 参考。
- [多仓库项目](./multi-repo-projects.md) — 多仓库文件夹、外部目录、子模块与自定义 Worktree 布局。
- [工作流](./workflows.md) — 可持久化的多阶段 TypeScript 工作流（Labs）。
- [文本生成模型](./text-generation.md) — 用于标题、提交信息、PR 描述和语音整理的轻量模型。
- [MCP 服务器与技能](./tools.md) — 在 `settings.json` 中挂载 MCP 服务器或隐藏技能。
- [外观与主题](./appearance.md) — 内置主题、自定义配色/CSS、背景图、LaTeX 与环境主题。
- [桌面端自定义前端](./custom-frontends.md) — 在已有桌面端热重载 Worktree 前端构建。
- [快捷键](./keybindings.md) — 快捷方式、`keybindings.json` 语法与 `when` 条件。
- [键盘焦点](./keyboard-focus.md) — 全键盘工作区导航。

### Provider

- [Codex](./providers-codex.md) · [Claude](./providers-claude.md) · [Grok Build](./providers-grok.md) · [Antigravity](./providers-antigravity.md) · [OpenCode](./providers-opencode.md) · [Kiro](./providers-kiro.md) · [Pi](./providers-pi.md) · [Muse Code](./providers-muse.md) · [fx](./providers-fx.md) · [ACP Provider](./providers-acp.md)

### 远程访问、移动端与集成

- [远程访问](./remote-access.zh-CN.md) — 自托管 Relay、局域网/Tailscale 配对、桌面 SSH、多路由故障切换、负载均衡与互联环境。
- [自托管 Relay 运维指南](../operations/self-hosted-relay.md) — Cloudflare Workers、GHCR Docker、单文件 `nagic-relay.mjs`、CDN 与 E2EE Companion 同步。
- [移动端通知](./mobile-notifications.md) — 推送提醒、iOS Live Activities / 小组件与 Android Live Updates。
- [访客链接](./guest-links.md) — 免账号在浏览器中分享实时会话。
- [外部 Agent（MCP）](./outside-agents.md) — 让 Claude Code、Codex、ChatGPT 或机器人通过 MCP 接入，以及 `nagic thread` 脚本接口。
- [密钥管理](./secrets.md) — 1Password CLI 引用与会话内私密凭证卡片（[Service Account](./secrets-1password-service-account.md) · [Connect](./secrets-1password-connect.md)）。

### 运维、监控与管理

- [后台服务](./background-service.md) — 用户级后台服务、`service.env`、Linux OOM 保护与 `nagic doctor`。
- [更新](./updating.md) — 更新桌面端、服务端与 Provider。
- [用量与限额](./usage.md) — Token/费用统计、自定义单价、订阅池配额、CLIProxyAPI 与 HTTP 配额源。
- [维护与诊断](./diagnostics.md) — 后台活动策略、防休眠、诊断界面与 `nagic trace`。
- [CLI 参考（`nagic`）](./cli.zh-CN.md) — `nagic` 子命令速查。
- [本地诊断](./telemetry.md) — 启动崩溃、已保存反馈与 OTLP 导出。
- [问题排查](./triage.md) — 让 Agent 协助排查缺陷并起草 Issue。
- [托管策略](./managed-policy.md) — 通过 JSON、macOS 描述文件与 Windows GPO/注册表下发策略。
- [开源许可](./open-source-licenses.md) — 在应用内查看第三方开源许可声明。
