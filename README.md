<p align="center">
  <img src="./assets/prod/nagicode.svg" width="80" height="80" alt="NagiCode" />
</p>

<h1 align="center">NagiCode</h1>

<p align="center">An unofficial fork of <a href="https://github.com/pingdotgg/t3code">T3 Code</a> built around a customizable AI companion and a zero-account self-hosted relay. Maintained independently of T3 Tools, Inc.</p>

<p align="center"><strong>English</strong> · <a href="./README.zh-CN.md">简体中文</a> · <a href="./README.ja.md">日本語</a></p>

<p align="center"><a href="#install">Build from source</a> · <a href="./docs/README.md">Documentation</a> · <a href="./docs/operations/self-hosted-relay.md">Self-hosted relay</a></p>

<p align="center">
  <img src="./assets/readme/chat-companion.png" width="960" alt="NagiCode chat view with the Iroha companion" />
</p>

NagiCode runs the coding agents already installed on your machine and gives them one fast interface with a living companion alongside your work. Start a thread at your desk, watch your companion react as the agent works, and continue from your phone or browser through your own relay.

It works with Claude Code, Codex, OpenCode, Grok Build, Google Antigravity, Kiro, Pi, Muse Code, fx, the built-in Oh My Pi ACP preset, and any [ACP](./docs/user/providers-acp.md) agent.

## Companion

NagiCode puts a customizable character right inside your coding workspace instead of hiding agent status behind spinners and logs.

- **Built-in Iroha preset & 12 live states.** The default companion reacts to conversation activity across `idle`, `thinking`, `reading`, `coding`, `searching`, `running`, `waiting`, `success`, `failed`, `happy`, `sleepy`, and `sleeping`. Desktop and web hardware-decode packed-alpha H.264 `.mp4` loops, and mobile plays them natively.
- **Custom personas & voice.** Create and switch between multiple characters in **Settings → Companion**. Each profile defines six fields (`name`, `address`, `personality`, `style`, `background`, `instructions`), six opening lines (`project`, `noProject`, `scratch`, `sleepy`, `sleeping`, `reminder`), and five optional in-chat reaction slots (`working`, `success`, `failed`, `happy`, `idle`) for persona-aware remarks.
- **Memories & diary powered by your active model.** NagiCode extracts and recalls memories and diary entries using the conversation model you already run—no separate model credentials or vector database required. Control automatic capture, quiet hours, break reminders, locked/favorite entries, and daily call/token budgets (defaults: 20 calls / 40,000 tokens; set either to `0` for local-only).
- **Design characters with your agent.** The bundled [`nagicode-persona`](./skills/nagicode-persona/SKILL.md) skill and MCP tools (`nagicode_persona_skill`, `nagicode_persona_create`, `nagicode_portrait_set`) let an agent draft a persona and generate and apply still or animated portraits directly from chat.
- **Bring your own artwork.** Upload PNG, JPEG, WebP, GIF, MP4, or WebM portraits up to 16 MiB per action, add an optional static poster (PNG, JPEG, or WebP up to 1 MiB), or import a `2×2` sprite sheet for lightweight frame animation.
- **Cross-host encrypted sync.** Keep character profiles, memories, diary entries, and custom portraits in sync across computers. Everything is encrypted with AES-256-GCM (HKDF-SHA256 derived from your shared sync key) before leaving each host; portraits over 2 MiB upload in chunks to stay under CDN/WAF limits.

<p align="center">
  <img src="./assets/readme/companion-settings.png" width="900" alt="NagiCode Companion settings panel showing profile, portraits and layout, memories and diary, and cross-host sync" />
</p>

Built-in Natsume Iroha portraits are fan artwork—see [Artwork notices](#license-trademarks-and-artwork-notices) and [NOTICE.md](./apps/web/src/components/companion/iroha/NOTICE.md).

## More than a companion

- **Your subscriptions.** NagiCode does not resell tokens. It drives the agent CLIs and subscriptions already authenticated on your machine.
- **Every agent in one place.** Switch models mid-thread, run ACP agents (including the Oh My Pi preset), and let one agent delegate tasks to another.
- **Desktop, web, and mobile.** One server powers the desktop app, local/hosted web UI, and React Native mobile apps with shared threads and companion playback.
- **Git built in.** Run threads in isolated worktrees, review diffs, commit, push, and open pull requests without leaving the workspace.
- **Local-first, zero hosted accounts.** Hosted T3 Connect sign-in and built-in product analytics have been retired in this fork. Connect directly over LAN/Tailscale or your own relay.
- **11 interface languages.** Localized across English, Simplified Chinese, Japanese, Korean, German, Spanish, French, Polish, Brazilian Portuguese, Russian, and Swedish.

## Self-hosted relay

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/InternetBugs/NagiCode/tree/main/deploy/relay-worker)

Deploy a zero-account relay to reverse-tunnel HTTP/WebSocket traffic and store your end-to-end encrypted companion sync vault:

| Option                 | Best for                      | Details                                                                                                                                         |
| ---------------------- | ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| **Cloudflare Workers** | Serverless one-click setup    | Set `NAGIC_RELAY_TOKEN` (32+ chars) in the deploy form; uses two SQLite-backed Durable Object classes. [Guide](./deploy/relay-worker/README.md) |
| **GHCR Docker image**  | VPS / homelab (recommended)   | Multi-arch `node:22-alpine` image (`ghcr.io/internetbugs/nagic-relay:latest`, zero `node_modules`).                                             |
| **Single-file bundle** | Minimal VPS with Node 22+     | Run `vp run build:relay` to output `deploy/relay/dist/nagic-relay.mjs`.                                                                         |
| **`nagic relay` CLI**  | Hosts already running `nagic` | Built-in subcommand with `--host`, `--port`, `--data-dir`, and `--token`.                                                                       |

Clients prioritize direct LAN connections first, fall back to the self-hosted relay when away, and upgrade back automatically when reachable. Path routing (`/r/rt-<routeId>/`) works behind standard HTTPS + WebSocket CDNs without wildcard DNS. See [Self-hosted relay](./docs/operations/self-hosted-relay.md) for full deployment and CDN notes.

<p align="center">
  <img src="./assets/readme/self-hosted-relay.png" width="900" alt="NagiCode Sharing and access settings showing self-hosted relay and cross-host companion sync" />
</p>

## Install

NagiCode is currently distributed as source code (no official prebuilt installers, npm packages, or app store listings are published yet).

### Prerequisites

- [Vite+](https://viteplus.dev/guide/) (`vp`)
- Node.js `^22.16`, `^23.11`, or `>=24.10`
- At least one installed, signed-in coding agent (for example, `claude auth login` or `codex login`)

### Run from source

```bash
git clone https://github.com/InternetBugs/NagiCode.git
cd NagiCode
vp i
vp run dev
```

On Windows, enable long paths when cloning:

```powershell
git clone -c core.longpaths=true https://github.com/InternetBugs/NagiCode.git
```

Open the pairing URL printed by the dev runner. See [Development runbook](./docs/operations/00_development.md) for dev flags, ports, and `vp run dev:desktop`.

### Local desktop builds

Unsigned local desktop builds (`NagiCode (Beta)`) write to `release/`:

| Platform         | Command                     |
| ---------------- | --------------------------- |
| macOS (DMG)      | `vp run dist:desktop:dmg`   |
| Linux (AppImage) | `vp run dist:desktop:linux` |
| Windows (NSIS)   | `vp run dist:desktop:win`   |

Platform build prerequisites (Rust, native toolchains, and Linux `libsecret` headers) are documented in [Development runbook](./docs/operations/00_development.md#desktop-artifacts).

### CLI naming note

The server CLI command in this fork is **`nagic`** (for example `nagic`, `nagic serve`, `nagic pair`, `nagic relay`). Some internal paths, config files, and environment variables keep upstream names such as `~/.t3/userdata`, `t3.json`, and `T3CODE_*` for compatibility. See [CLI reference](./docs/user/cli.md).

## Documentation

- [User guide & index](./docs/user/README.md)
- [Install and first run](./docs/user/install.md)
- [Remote access & self-hosted relay](./docs/user/remote-access.md)
- [CLI reference (`nagic`)](./docs/user/cli.md)
- [FAQ](./docs/user/faq.md)
- [ACP providers](./docs/user/providers-acp.md)
- [Self-hosted relay operations](./docs/operations/self-hosted-relay.md)
- [All docs](./docs/README.md)

## Contributing

Issues and pull requests for NagiCode belong in [InternetBugs/NagiCode](https://github.com/InternetBugs/NagiCode).

- Read [CONTRIBUTING.md](./CONTRIBUTING.md) before opening a pull request.
- Build and test locally with the [development runbook](./docs/operations/00_development.md#first-checkout).
- Review the [architecture overview](./docs/internals/01_architecture.md) for how the server, clients, and providers fit together.

## License, trademarks, and artwork notices

- **Source code:** Licensed under the [MIT License](./LICENSE).
- **Trademarks & unofficial fork notice:** NagiCode is an unofficial fork based on the [T3 Code](https://github.com/pingdotgg/t3code) source code and is not affiliated with, endorsed by, or maintained by T3 Tools, Inc. The MIT License covers source code only and does not grant rights to T3 Tools, Inc.'s trademarks, names, logos, or branding. See [TRADEMARK.md](./TRADEMARK.md).
- **Built-in companion artwork:** The Natsume Iroha portraits in `apps/web/src/components/companion/iroha/` depict a character from _Blue Archive_ (© NEXON Games Co., Ltd. and respective rights holders). The packed-alpha MP4 animations and WebP stills are AI-generated fan artwork not covered by the MIT License. See [NOTICE.md](./apps/web/src/components/companion/iroha/NOTICE.md).
