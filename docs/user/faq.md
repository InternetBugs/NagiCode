**English** · [简体中文](./faq.zh-CN.md) · [日本語](./faq.ja.md)

# FAQ

## Is NagiCode a harness?

No. A harness turns an LLM into an agent (tools, execution loop, and results)—such as Claude Code's Agent SDK or Codex App Server. NagiCode drives those harnesses through one fast interface; it requires at least one installed and authenticated agent.

Supported agents include Claude Code, Codex, Grok Build, OpenCode, Google Antigravity, Kiro, Pi, Muse Code, fx, the Oh My Pi ACP preset, and any [ACP agent](./providers-acp.md). See [Provider setup](./install.md#providers).

## How is NagiCode different from upstream T3 Code?

NagiCode is an unofficial fork of [T3 Code](https://github.com/pingdotgg/t3code) focused on:

- **Customizable AI companion**: Built-in Iroha preset, 12 live animated states, personas, opening lines, in-chat reactions, model-backed memories and diary, custom portraits/`2×2` sprite sheets, and the `nagicode-persona` agent skill.
- **Zero-account self-hosted relay**: Reverse HTTP/WS tunneling and end-to-end encrypted companion sync via Cloudflare Workers, Docker (`nagic-relay`), single-file bundle, or `nagic relay`.
- **No hosted accounts or telemetry**: Upstream T3 Connect sign-in and built-in product analytics have been retired.
- **CLI name**: Uses `nagic` as the server CLI binary (while retaining `~/.t3/userdata`, `t3.json`, and `T3CODE_*` for compatibility).

## How much does NagiCode cost?

Nothing. NagiCode is free, open-source software (MIT for source code). You only pay your own model/agent providers and any infrastructure if you deploy your own relay (Cloudflare Workers Free plan works for personal relays).

## Can I fork or redistribute NagiCode?

Yes, for the source code under the [MIT License](../../LICENSE). Note that the MIT License covers **source code only**:

- Upstream **T3 Code** names, logos, and branding belong to T3 Tools, Inc.—see [TRADEMARK.md](../../TRADEMARK.md).
- Built-in **Natsume Iroha** portraits are fan artwork depicting a _Blue Archive_ character (© NEXON Games Co., Ltd.) and are not covered by the MIT License—see [NOTICE.md](../../apps/web/src/components/companion/iroha/NOTICE.md).

## Companion FAQ

### Can I replace the built-in Iroha character or artwork?

Yes. Open **Settings → Companion** to switch characters, click **New character** to create your own persona, or upload custom portraits for any of the 12 states (`idle`, `thinking`, `reading`, `coding`, `searching`, `running`, `waiting`, `success`, `failed`, `happy`, `sleepy`, `sleeping`). You can also ask an agent to run the bundled [`nagicode-persona`](../../skills/nagicode-persona/SKILL.md) skill to draft a character and generate portraits for you.

### What copyright rules apply to the built-in Iroha portraits?

The portraits in `apps/web/src/components/companion/iroha/` depict Natsume Iroha from _Blue Archive_ (© NEXON Games Co., Ltd. and respective rights holders). The packed-alpha MP4 animations and WebP stills are AI-generated fan artwork and are **not** licensed under MIT. See [NOTICE.md](../../apps/web/src/components/companion/iroha/NOTICE.md).

### What custom portrait formats and limits are supported?

Each action accepts PNG, JPEG, WebP, GIF, MP4, or WebM up to **16 MiB**, plus an optional static poster (PNG, JPEG, or WebP up to **1 MiB**). For lightweight animation without video, you can import a `2×2` sprite sheet with four equal cells.

### Are companion memories private, and do they consume extra tokens?

Memories and diary entries are stored on your host environment and extracted/recalled using **your active conversation model**—no separate API key or third-party vector service is used. Because profile details and memory extraction use your selected model, they count toward that model's normal usage. You can cap usage in **Settings → Companion → Memories and diary** with daily call and token limits (defaults: **20 calls / 40,000 tokens**; set either to `0` for local-only mode), turn off automatic capture, or configure quiet hours.

### How does the cross-host companion sync key work?

In **Settings → Sharing & access → Cross-host companion sync**, generate a shared sync key on one host and paste the same key into your other hosts connected to the same relay. Profiles, memories, diary entries, and custom portraits are encrypted locally with **AES-256-GCM** (key derived via HKDF-SHA256) before leaving the host. The relay only sees opaque ciphertext and a derived routing preimage—if you lose the key, the relay cannot decrypt your vault.

## How do I use NagiCode remotely or on my phone?

Run NagiCode on your host machine (desktop, server, or VPS) and connect from another device over LAN/Tailscale or your own [self-hosted relay](./remote-access.md). Mobile clients live in `apps/mobile` and are built from source; the phone acts as a remote control, so your host must stay awake.

## Does my code go to third-party NagiCode servers?

No. Code and prompts travel directly from your host machine to your chosen provider. Remote traffic goes only through direct LAN/Tailscale or a relay server you deploy yourself. This build has no built-in product analytics or crash reporting—see [Local diagnostics](./telemetry.md).

## Can I use an API key or OpenRouter instead of a subscription?

Yes. Add another provider instance in **Settings → Providers** with its own environment variables and endpoint (your subscription setup stays untouched). See [OpenRouter for Claude](./providers-claude.md#openrouter-and-local-routers) and [Providers](./install.md#providers).

## Can I add multiple accounts for one provider?

Adding separate work/personal accounts is supported ([Codex](./providers-codex.md#use-multiple-accounts), [Claude](./providers-claude.md#multiple-accounts-and-presets)). For larger external pools (e.g. via [CLIProxyAPI](https://github.com/router-for-me/CLIProxyAPI)), Usage can display pooled limits ([Connect a hub](./usage.md#connect-a-cliproxyapi-hub)).

## Does NagiCode support local models?

NagiCode focuses on frontier coding agents. OpenAI-compatible local endpoints (such as Ollama) can be used for lightweight [text generation](./text-generation.md) such as thread titles.

## Worktrees are eating my disk. How do I clean them up?

Enable automatic cleanup or run **Delete now** in **Settings → Worktrees → Cleanup**. See [Storage cleanup](./project-settings.md#storage-cleanup).

## Is there voice input?

Yes—on-device speech on iOS, Android, and macOS 26+ desktop, or via a paired environment on web/desktop/mobile. See [Voice input](./voice-input.md).

## Does it work on Windows, macOS, and Linux?

Yes, all three can run from source and build local desktop artifacts (`NagiCode (Beta)`). Windows users can also run agents inside WSL. See [Install](./install.md).

## Why is my provider not showing up?

Usually the provider CLI is not installed, not signed in, or not on the `PATH` of the **server machine** (common with version managers). Authenticate on the host machine first (e.g. `codex login` or `claude auth login`) and set **Binary path** in **Settings → Providers** if needed.
