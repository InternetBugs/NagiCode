[English](./README.md) · **简体中文** · [日本語](./README.ja.md)

# NagiCode 文档

NagiCode 是基于 [T3 Code](https://github.com/pingdotgg/t3code) 的非官方 Fork，聚焦可定制 AI 陪伴体验与零账号自托管 Relay。

## 使用 NagiCode

第一次接触 NagiCode？请先阅读 **[用户指南与索引](./user/README.zh-CN.md)**，了解工作原理、前置要求与完整功能文档目录。

### 核心入门

- [安装 NagiCode](./user/install.zh-CN.md) · [欢迎页](./user/welcome-page.md) · [常见问题（FAQ）](./user/faq.zh-CN.md)
- [使用会话](./user/thread-sidebar.md) · [消息与上下文](./user/composer.md) · [权限模式](./user/permission-modes.md)
- [Diff 与工作区文件](./user/diffs.md) · [源代码管理](./user/source-control.md) · [子 Agent 与委派](./user/subagents.md)
- [设置与项目覆盖](./user/project-settings.md) · [项目配置（`t3.json`）](./user/t3-json.md) · [多仓库项目](./user/multi-repo-projects.md)

### 陪伴功能（Companion）

- [Companion 功能总览](../README.zh-CN.md#陪伴功能companion) · [`nagicode-persona` 技能](../skills/nagicode-persona/SKILL.md) · [内置伊吕波立绘声明](../apps/web/src/components/companion/iroha/NOTICE.md)

### 工作区工具与自动化

- [内置浏览器](./user/browser.md)（[导入会话](./user/browser-import.md) · [默认浏览器](./user/default-browser.md)） · [设备](./user/devices.md)
- [终端](./user/terminal.md) · [可视化回复与 MCP 应用](./user/html-renders.md) · [SnapShots](./user/snap-shot.md) · [语音输入](./user/voice-input.md)
- [工作流](./user/workflows.md) · [文本生成模型](./user/text-generation.md) · [Prompt 链接](./user/prompt-links.md) · [MCP 服务器与技能](./user/tools.md)
- [活动日志](./user/activity-log.md) · [外观与主题](./user/appearance.md) · [快捷键](./user/keybindings.md) · [键盘焦点](./user/keyboard-focus.md)

### 远程访问、安全与运维

- [远程访问](./user/remote-access.zh-CN.md) · [自托管 Relay 运维指南](./operations/self-hosted-relay.md) · [Cloudflare Workers Relay 部署](../deploy/relay-worker/README.md)
- [移动端通知](./user/mobile-notifications.md) · [访客链接](./user/guest-links.md)
- [外部 Agent（MCP）](./user/outside-agents.md) · [密钥管理](./user/secrets.md)（[1Password Service Account](./user/secrets-1password-service-account.md) · [1Password Connect](./user/secrets-1password-connect.md)）
- [后台服务](./user/background-service.md) · [更新](./user/updating.md) · [用量与限额](./user/usage.md) · [维护与诊断](./user/diagnostics.md)
- [CLI 参考（`nagic`）](./user/cli.zh-CN.md) · [本地诊断](./user/telemetry.md) · [托管策略](./user/managed-policy.md) · [问题排查](./user/triage.md) · [V1 迁移](./user/thread-migration.md) · [便携交接](./user/portable-handoffs.md) · [提问附件](./user/question-attachments.md) · [开源许可](./user/open-source-licenses.md)

### Provider

[Codex](./user/providers-codex.md) · [Claude](./user/providers-claude.md) · [Grok Build](./user/providers-grok.md) · [Antigravity](./user/providers-antigravity.md) · [OpenCode](./user/providers-opencode.md) · [Kiro](./user/providers-kiro.md) · [Pi](./user/providers-pi.md) · [Muse Code](./user/providers-muse.md) · [fx](./user/providers-fx.md) · [ACP Provider](./user/providers-acp.md)

---

## 参与 NagiCode 开发

请从[开发手册](./operations/00_development.md)、[贡献说明](../CONTRIBUTING.md)与[商标政策](../TRADEMARK.md)开始。

内部文档记录了跨模块的架构决策、信任边界、约定与容易踩坑的约束。新增内容前请遵循[文档规则](../AGENTS.md#documentation)。

### 内部文档（建议按顺序阅读）

- [00 · 术语表](./internals/00_glossary.md)
- [01 · 架构概览](./internals/01_architecture.md)
- [02 · Effect 服务](./internals/02_effect-services.md)
- [03 · Provider](./internals/03_providers.md)
- [04 · 环境鉴权](./internals/04_environment-auth.md)
- [05 · 远程环境](./internals/05_remote.md)
- [07 · 服务端更新](./internals/07_server-updates.md)
- [08 · 产品分析](./internals/08_product-analytics.md)
- [09 · 连接运行时](./internals/09_connection-runtime.md)
- [10 · Web UI](./internals/10_web-ui.md)
- [11 · 移动端布局](./internals/11_mobile-layout.md)
- [12 · 移动端导航](./internals/12_mobile-navigation.md)
- [13 · 移动端开发生命周期](./internals/13_mobile-development.md)
- [14 · 界面翻译（i18n）](./internals/14_i18n.md)
- [15 · 测试](./internals/15_testing.md)
- [16 · 性能回归检查](./internals/16_performance-regressions.md)
- [17 · 脚本说明](./internals/17_scripts.md)

### 运维手册（英文）

- [00 · 开发与本地构建](./operations/00_development.md)
- [01 · Dev container](./operations/01_devcontainer.md)
- [03 · 发布](./operations/03_release.md)
- [04 · 可观测性](./operations/04_observability.md)
- [自托管 Relay 与 Companion 同步](./operations/self-hosted-relay.md)
