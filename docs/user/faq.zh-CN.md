[English](./faq.md) · **简体中文** · [日本語](./faq.ja.md)

# 常见问题（FAQ）

## NagiCode 本身是 Agent Harness 吗？

不是。Harness 负责把 LLM 变成能调用工具、循环执行的 Agent（例如 Claude Code 的 Agent SDK 或 Codex App Server）。NagiCode 是统一控制界面，必须至少配置一个已安装并登录的 Agent 才能开始对话。

支持 Claude Code、Codex、Grok Build、OpenCode、Google Antigravity、Kiro、Pi、Muse Code、fx、Oh My Pi ACP 预设及任意 [ACP Agent](./providers-acp.md)。详见 [Provider 配置](./install.zh-CN.md#配置-provider)。

## NagiCode 与上游 T3 Code 有什么区别？

NagiCode 是基于 [T3 Code](https://github.com/pingdotgg/t3code) 的非官方 Fork，重点包含：

- **可定制 AI 陪伴功能（Companion）**：内置伊吕波预设、12 种实时动画状态、自定义人设、开场白与对话反应、基于当前模型的记忆与日记、自定义立绘/`2×2` 精灵图，以及 `nagicode-persona` 技能。
- **零账号自托管 Relay**：支持 Cloudflare Workers、Docker（`nagic-relay`）、单文件 Bundle 或 `nagic relay` 提供反向 HTTP/WS 隧道与端到端加密同步金库。
- **移除官方托管与遥测**：已下线上游 T3 Connect 登录与内置产品遥测。
- **CLI 命令名**：使用 `nagic` 作为服务端 CLI（内部仍兼容保留 `~/.t3/userdata`、`t3.json`、`T3CODE_*`）。

## NagiCode 收费吗？

不收费。源代码遵循 MIT 许可开源。你只需自备模型/Agent 订阅或 API 额度；如需公网中继，可自建 Relay（Cloudflare Workers 免费版即可满足个人使用）。

## 可以 Fork 或重新分发 NagiCode 吗？

可以，源代码遵守 [MIT License](../../LICENSE)。但 MIT 许可**仅覆盖源代码**：

- 上游 **T3 Code** 名称、徽标与品牌归 T3 Tools, Inc. 所有，详见 [TRADEMARK.md](../../TRADEMARK.md)。
- 内置的**枣伊吕波**立绘属于《碧蓝档案》角色同人素材（© NEXON Games Co., Ltd.），不受 MIT 许可覆盖，详见 [NOTICE.md](../../apps/web/src/components/companion/iroha/NOTICE.md)。

## 陪伴功能（Companion）FAQ

### 可以替换内置的伊吕波角色或立绘吗？

可以。在 **Settings → Companion** 中可切换角色、点击 **New character** 新建人设，或为 12 个动作状态（`idle`、`thinking`、`reading`、`coding`、`searching`、`running`、`waiting`、`success`、`failed`、`happy`、`sleepy`、`sleeping`）分别上传自定义立绘。也可以直接在对话中让 Agent 调用 [`nagicode-persona`](../../skills/nagicode-persona/SKILL.md) 技能来设计人设并生成、应用立绘。

### 内置伊吕波立绘有哪些版权限制？

`apps/web/src/components/companion/iroha/` 中的立绘角色源自《碧蓝档案》（_Blue Archive_，© NEXON Games Co., Ltd. 及相关权利方）。packed-alpha MP4 动画和 WebP 静态图均为 AI 生成同人二创，**不**受 MIT 许可覆盖，详见 [NOTICE.md](../../apps/web/src/components/companion/iroha/NOTICE.md)。

### 自定义立绘支持哪些格式与大小上限？

每个动作支持 PNG、JPEG、WebP、GIF、MP4 或 WebM，单个文件最大 **16 MiB**；可附加静态封面（PNG、JPEG 或 WebP，最大 **1 MiB**）。若不想准备视频，也支持导入四格等分的 `2×2` 精灵图实现轻量动画。

### 记忆和日记是否私密？会额外消耗 Token 吗？

记忆与日记保存在你的宿主环境中，并直接由**当前对话所选模型**提取与召回，不依赖额外 API Key 或第三方向量库。正因如此，人设提示与记忆提取会计入当前模型的正常用量。你可以在 **Settings → Companion → Memories and diary** 设置每日调用与 Token 上限（默认 **20 次 / 40,000 Token**，任一项设为 `0` 即可切为仅本地），也可关闭自动记录或配置勿扰时段。

### 跨主机 Companion 同步密钥如何工作？

在 **Settings → Sharing & access → Cross-host companion sync** 中于一台主机生成共享同步密钥，再将同一密钥填入连接到同一 Relay 的其他主机。角色资料、记忆、日记与自定义立绘在离开主机前均在本地以 **AES-256-GCM**（HKDF-SHA256 派生密钥）加密。Relay 只能看到密文与路由预映像——如果丢失密钥，Relay 也无法解密你的数据。

## 如何远程使用或在手机上使用 NagiCode？

在宿主机器（电脑、服务器或 VPS）上运行 NagiCode，然后通过局域网/Tailscale 或你自建的[自托管 Relay](./remote-access.zh-CN.md)连接。移动端位于 `apps/mobile`（需源码构建），手机端只是遥控界面，宿主机器必须保持在线。

## 我的代码会被发送到第三方 NagiCode 服务器吗？

不会。代码与 Prompt 直接从你的宿主机器发往所选模型服务商；远程访问仅经过局域网/Tailscale 直连或你自己部署的 Relay。本构建不包含内置产品遥测或崩溃上报，详见[本地诊断](./telemetry.md)。

## 可以用 API Key 或 OpenRouter 代替订阅吗？

可以。在 **Settings → Providers** 中添加新的 Provider 实例，配置独立环境变量与端点即可，不会影响已有订阅。详见 [Claude 的 OpenRouter 配置](./providers-claude.md#openrouter-and-local-routers)与 [Provider 配置](./install.zh-CN.md#配置-provider)。

## 同一个 Provider 可以添加多个账号吗？

支持分别配置工作/个人账号（见 [Codex](./providers-codex.md#use-multiple-accounts)、[Claude](./providers-claude.md#multiple-accounts-and-presets)）。若通过外部池（例如 [CLIProxyAPI](https://github.com/router-for-me/CLIProxyAPI)）管理大量账号，用量面板也可显示汇聚额度（见[连接 Hub](./usage.md#connect-a-cliproxyapi-hub)）。

## 支持本地模型吗？

NagiCode 主要面向前沿编码 Agent。Ollama 等 OpenAI 兼容的本地端点可用于标题生成等轻量[文本生成](./text-generation.md)任务。

## Worktree 占用磁盘太大怎么清理？

在 **Settings → Worktrees → Cleanup** 中开启自动清理或点击 **Delete now**。详见[存储清理](./project-settings.md#storage-cleanup)。

## 支持语音输入吗？

支持——iOS、Android 和 macOS 26+ 桌面端支持端侧语音，Web/桌面/移动端也可通过已配对环境转写。详见[语音输入](./voice-input.md)。

## 支持 Windows、macOS 和 Linux 吗？

全部支持从源码运行及本地打包桌面端（`NagiCode (Beta)`）；Windows 用户也可以在 WSL 中运行 Agent。详见[安装指南](./install.zh-CN.md)。

## 为什么检测不到我已安装的 Provider？

通常是因为 CLI 未安装、未登录，或不在**服务端主机**的 `PATH` 中（使用版本管理器时常见）。请先在宿主上完成登录（如 `codex login` 或 `claude auth login`），必要时在 **Settings → Providers** 中指定 **Binary path**。
