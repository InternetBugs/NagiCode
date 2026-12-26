**English** · [简体中文](./install.zh-CN.md) · [日本語](./install.ja.md)

# Install NagiCode

Install NagiCode on the machine where your coding agents will run first.

## Requirements

- [Vite+](https://viteplus.dev/guide/) (`vp`)
- Vite+ uses the Node.js version pinned in [package.json](../../package.json).
- At least one installed, authenticated coding agent (provider) before starting a thread

You can launch NagiCode first and configure providers from the [Welcome page](./welcome-page.md) or **Settings → Providers**.

## Run from source

Clone the repository and start the server plus web client in development mode:

```bash
git clone https://github.com/InternetBugs/NagiCode.git
cd NagiCode
vp i
vp run dev
```

On Windows, clone with long paths enabled so `.repos/` checks out cleanly:

```powershell
git clone -c core.longpaths=true https://github.com/InternetBugs/NagiCode.git
```

Open the full pairing URL printed by the dev runner in your browser (the bare origin does not authenticate a new browser).

Other useful dev commands:

| Task                           | Command              |
| ------------------------------ | -------------------- |
| Start server + web client      | `vp run dev`         |
| Start Electron desktop app     | `vp run dev:desktop` |
| Start server only              | `vp run dev:server`  |
| Start web client only          | `vp run dev:web`     |
| Build self-hosted relay bundle | `vp run build:relay` |

See the [development runbook](../operations/00_development.md) for `--home-dir`, `--no-seed`, port offsets, and test setup.

## Local desktop builds

Build unsigned local desktop artifacts (`NagiCode (Beta)`) into `release/`:

| Platform         | Command                     |
| ---------------- | --------------------------- |
| macOS (DMG)      | `vp run dist:desktop:dmg`   |
| Linux (AppImage) | `vp run dist:desktop:linux` |
| Windows (NSIS)   | `vp run dist:desktop:win`   |

For `--arch`, `--signed`, and platform build prerequisites (Rust, Visual Studio Build Tools on Windows, Xcode Command Line Tools on macOS, or `libsecret` headers on Linux), see [Desktop artifacts](../operations/00_development.md#desktop-artifacts).

### Windows Subsystem for Linux

Select a WSL distro in **Settings → Sharing & access** to run agents and projects inside WSL (install provider CLIs inside that distro).

## Command line (`nagic`)

The server CLI binary in this fork is **`nagic`** (`apps/server/dist/bin.mjs`). Internal paths, project config files, and environment variables keep upstream names such as `~/.t3/userdata`, `t3.json`, and `T3CODE_*` for compatibility.

| Task                                      | Command                                                                    |
| ----------------------------------------- | -------------------------------------------------------------------------- |
| Start server and open web app             | `nagic` (or `nagic ./my-project`)                                          |
| Start server without browser              | `nagic serve`                                                              |
| Configure LAN access & background service | `nagic up` ([Remote access](./remote-access.md))                           |
| Generate a pairing link / QR code         | `nagic pair`                                                               |
| Run a self-hosted relay server            | `nagic relay` ([Self-hosted relay](../operations/self-hosted-relay.md))    |
| Manage background service                 | `nagic service install` ([Background service](./background-service.md))    |
| Reclaim database space                    | `nagic doctor` ([Details](./background-service.md#reclaim-database-space)) |

If you are running directly from a source checkout without installing the binary, invoke `node apps/server/src/bin.ts <command>`. See [CLI reference](./cli.md) for all subcommands.

## Mobile app

On your iPhone or iPad, tap [Add to Feather](https://intradeus.github.io/http-protocol-redirector/?r=feather://source/https://raw.githubusercontent.com/InternetBugs/NagiCode/feather/AltSource.json) and confirm the NagiCode source. Select NagiCode, download the IPA, then sign it with your own certificate and install it. Refresh the source in Feather for updates, including pre-releases.

If Feather doesn't open, add this URL manually under **Sources**.

```text
https://raw.githubusercontent.com/InternetBugs/NagiCode/feather/AltSource.json
```

The React Native mobile client lives in `apps/mobile` and connects to any NagiCode host over LAN, Tailscale, or your [self-hosted relay](./remote-access.md). It plays companion portrait animations with native video players while the active chat is visible. See `apps/mobile/README.md` for local build and device setup.

## Providers

Open **Settings → Providers** (web or desktop), select the environment, and enable the providers you use. Installation and sign-in always happen on the **environment's machine**.

| Provider                    | Install and authenticate                                                                                                                | Guide                                     |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| **Codex**                   | **Set up** on the Welcome page installs [Codex CLI](https://developers.openai.com/codex/cli) and signs in, or run `codex login`.        | [Codex](./providers-codex.md)             |
| **Claude**                  | **Set up** on the Welcome page installs [Claude Code](https://claude.com/product/claude-code) and signs in, or run `claude auth login`. | [Claude](./providers-claude.md)           |
| **Grok Build**              | Enable Grok Build and sign in in Settings, or set `CURSOR_API_KEY`.                                                                     | [Grok Build](./providers-grok.md)         |
| **Antigravity**             | **Set up** on the Welcome page installs Google's CLI (or the managed runtime) and signs in with Google.                                 | [Antigravity](./providers-antigravity.md) |
| **OpenCode**                | Install [OpenCode](https://opencode.ai) and run `opencode auth login`.                                                                  | [OpenCode](./providers-opencode.md)       |
| **Kiro**                    | Install [Kiro CLI](https://kiro.dev/docs/cli/) and run `kiro-cli login`.                                                                | [Kiro](./providers-kiro.md)               |
| **Pi**                      | Install [Pi](./providers-pi.md) (Node.js 22.19+) and run `pi` → `/login`.                                                               | [Pi](./providers-pi.md)                   |
| **Muse Code**               | Install [Muse Code](https://dev.meta.ai/docs/muse-code) and run `muse login`.                                                           | [Muse Code](./providers-muse.md)          |
| **fx**                      | Install [fx](https://fx.sh) and run `fx login`.                                                                                         | [fx](./providers-fx.md)                   |
| **ACP Registry / Oh My Pi** | Add Oh My Pi, GitHub Copilot, and other agents in **Settings → Providers → Add provider → Show more**.                                  | [ACP](./providers-acp.md)                 |

- **Binary path**: If a CLI isn't on the server's `PATH` (common with version managers), set **Binary path** in the provider's settings.
- **Multiple instances**: Add extra provider instances for separate accounts, API keys, or custom endpoints (mark secret env vars as sensitive).

### Provider check timeouts

If a working CLI times out during the readiness check, increase its probe deadline (in milliseconds) in the server's environment (or systemd override / `service.env`) and restart:

```bash
T3CODE_CODEX_PROBE_TIMEOUT_MS=60000 T3CODE_CLAUDE_PROBE_TIMEOUT_MS=60000 nagic serve
```

| Provider     | Environment variable                   |
| ------------ | -------------------------------------- |
| Codex        | `T3CODE_CODEX_PROBE_TIMEOUT_MS`        |
| Claude       | `T3CODE_CLAUDE_PROBE_TIMEOUT_MS`       |
| Grok Build   | `T3CODE_CURSOR_PROBE_TIMEOUT_MS`       |
| Antigravity  | `T3CODE_ANTIGRAVITY_PROBE_TIMEOUT_MS`  |
| Kiro         | `T3CODE_KIRO_PROBE_TIMEOUT_MS`         |
| fx           | `T3CODE_FX_PROBE_TIMEOUT_MS`           |
| Pi           | `T3CODE_PI_PROBE_TIMEOUT_MS`           |
| Muse Code    | `T3CODE_MUSE_PROBE_TIMEOUT_MS`         |
| OpenCode     | `T3CODE_OPENCODE_PROBE_TIMEOUT_MS`     |
| ACP Registry | `T3CODE_ACP_REGISTRY_PROBE_TIMEOUT_MS` |

## Next steps

- [User guide index](./README.md) — overview of how NagiCode works.
- [Companion overview](../../README.md#companion) — characters, portraits, memories, and encrypted sync.
- [Remote access](./remote-access.md) — LAN, Tailscale, and self-hosted relay setup.
- [Working with threads](./thread-sidebar.md) — start tasks and organize parallel work.
- [Permission modes](./permission-modes.md) — control when agents ask before acting.
