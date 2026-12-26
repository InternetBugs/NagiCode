<p align="center">
  <strong>English</strong> · <a href="./README.zh-CN.md">简体中文</a> · <a href="./README.ja.md">日本語</a>
</p>

<h1 align="center">
  <a name="nagicode"></a>
  <img src="./assets/readme/nagicode.webp" width="100%" alt="NagiCode" />
</h1>

<p align="center">
  <strong>Chat with your companion and write code together.</strong><br />
  An open-source AI coding workspace for desktop, web, iOS, and Android.<br />
  Community-maintained unofficial fork of <a href="https://github.com/pingdotgg/t3code">T3 Code</a> adding customizable companions, memories &amp; diaries, a browser side panel, and a zero-account self-hosted relay.
</p>

<p align="center">
  <a href="https://github.com/InternetBugs/NagiCode/releases"><img src="https://img.shields.io/github/v/release/InternetBugs/NagiCode?include_prereleases&style=flat-square&label=release&color=2563eb" alt="Latest release" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/github/license/InternetBugs/NagiCode?style=flat-square&color=0f766e" alt="MIT License" /></a>
  <a href="https://internetbugs.github.io/NagiCode/"><img src="https://img.shields.io/badge/website-nagicode-0ea5e9?style=flat-square" alt="Website" /></a>
</p>

<p align="center">
  <a href="https://internetbugs.github.io/NagiCode/"><strong>Website</strong></a> ·
  <a href="https://github.com/InternetBugs/NagiCode/releases"><strong>Download</strong></a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="./docs/README.md">Docs</a>
</p>

<p align="center">
  <img src="./assets/readme/hero-devices.webp" width="100%" alt="NagiCode on desktop with Iroha fixing a bug alongside the mobile client with Hare" />
</p>

NagiCode runs the coding agents already installed on your machine and gives them one fast interface—with a customizable companion right beside your threads. Start a task at your desk, review diffs, and keep going from your phone.

## What you get

- **Your agents, your subscriptions.** Drives Claude Code, Codex, OpenCode, Grok Build, Google Antigravity, Kiro, Pi, Muse Code, fx, and any [ACP](./docs/user/providers-acp.md) agent you are already signed in to. No token reselling.
- **Companions that work beside you.** Pick a built-in companion or [create your own](#create-a-character) with custom personality, portraits, and form of address—plus optional lead and subagent role delegation.
- **Memories and diaries.** Your companion remembers project conventions and preferences, and keeps daily work diaries you can browse anytime (with Private conversation mode and configurable daily limits).
- **Real engineering workflow.** Isolated [Git worktrees](./docs/user/thread-sidebar.md), inline [diff comments](./docs/user/diffs.md), integrated [terminal](./docs/user/terminal.md), built-in [preview browser](./docs/user/browser.md), and a Chrome/Edge side panel (Nagi Browser).
- **Desktop, web, iOS, and Android.** One server on your host machine; every client stays in sync on the same threads, approvals, and companion team.
- **Zero-account self-hosted relay.** Reach your computer over LAN, Tailscale, or your own relay, and sync encrypted companion profiles, portraits, memories, and diaries across hosts.

<a name="companion"></a>
<a name="create-a-character"></a>
<a name="diary"></a>

## Companions & diaries

Open **Settings → Companion** (or run the [`nagicode-persona`](./skills/nagicode-persona/SKILL.md) skill in chat) to customize how your companion speaks, addresses you, and appears on desktop or in chat. When using an agent that supports [delegation](./docs/user/subagents.md), you can designate a **lead companion** and invite **subagents** to split implementation, testing, and review.

Automatic memories and daily diaries run on your chosen [text generation model](./docs/user/text-generation.md), with per-thread **Private conversation**, project exclusions, and adjustable daily caps.

<p align="center">
  <img src="./assets/readme/diary.png" width="760" alt="Companion diary and calendar showing a recap of the day's bookmark fix" />
</p>

<a name="mobile"></a>
<a name="relay"></a>
<a name="self-hosted-relay"></a>

## Mobile & self-hosted relay

Pair your phone or another browser over LAN or Tailscale from **Settings → Sharing & access**, or link multiple machines over SSH to delegate work across environments. See the [Remote access guide](./docs/user/remote-access.md).

Away from your local network—or running agents on more than one computer—deploy your own relay with [Cloudflare Workers](./deploy/relay-worker/README.md) ([one-click deploy](https://deploy.workers.cloudflare.com/?url=https://github.com/InternetBugs/NagiCode/tree/main/deploy/relay-worker)) or [Docker Compose](./deploy/relay/docker-compose.yml). Cross-host companion sync encrypts profiles, custom portraits, memories, and diaries on your device before upload. See the [Self-hosted relay guide](./docs/operations/self-hosted-relay.md).

<a name="quick-start"></a>
<a name="install"></a>
<a name="feather"></a>

## Quick start

| Platform                    | Installation                                                                                                                                                                                                                            |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Windows** (`x64`)         | [Download installer (`.exe`)](https://github.com/InternetBugs/NagiCode/releases)                                                                                                                                                        |
| **macOS** (`Apple Silicon`) | [Download app (`.zip`)](https://github.com/InternetBugs/NagiCode/releases)                                                                                                                                                              |
| **Linux** (`x64 CLI`)       | [Download archive (`.tar.gz`)](https://github.com/InternetBugs/NagiCode/releases) or [run from source](./docs/user/install.md#run-from-source)                                                                                          |
| **Android** (`ARM64`)       | [Download APK](https://github.com/InternetBugs/NagiCode/releases)                                                                                                                                                                       |
| **iOS / iPadOS**            | [Unsigned `.ipa`](https://github.com/InternetBugs/NagiCode/releases) or add the [Feather source](https://raw.githubusercontent.com/InternetBugs/NagiCode/feather/AltSource.json) and sign with your certificate (includes pre-releases) |

<p align="center">
  <a href="https://intradeus.github.io/http-protocol-redirector/?r=feather://source/https://raw.githubusercontent.com/InternetBugs/NagiCode/feather/AltSource.json"><img src="./assets/readme/add_to_feather.png" height="44" alt="Add to Feather" /></a>
</p>

Launch NagiCode on the computer with your repositories, sign in to at least one coding agent (such as Claude Code or Codex), open a project, and start a thread.

<details>
<summary>Run web or desktop from source</summary>

Install Git and [Vite+](https://viteplus.dev/guide/) (provides the Node.js version pinned in [package.json](./package.json)). On Windows, replace the first line with `git clone -c core.longpaths=true https://github.com/InternetBugs/NagiCode.git`.

```sh
git clone https://github.com/InternetBugs/NagiCode.git
cd NagiCode
vp i
vp run dev
```

Open the **full pairing URL** printed in the terminal. For the desktop app, run `vp run dev:desktop` instead of `vp run dev`. See also: [Install guide](./docs/user/install.md) · [CLI reference (`nagic`)](./docs/user/cli.md) · [Build mobile apps from source](./apps/mobile/README.md).

</details>

## Documentation & contributing

- [User guide & full index](./docs/user/README.md) · [Install & first run](./docs/user/install.md) · [ACP & providers](./docs/user/providers-acp.md) · [Remote access](./docs/user/remote-access.md) · [FAQ](./docs/user/faq.md)
- [Contributing guide](./CONTRIBUTING.md) · [Local development & builds](./docs/operations/00_development.md#first-checkout) · [Architecture overview](./docs/internals/01_architecture.md)

Thanks to the maintainers and contributors of [T3 Code](https://github.com/pingdotgg/t3code).

## License, trademarks & artwork

- **Source code:** Licensed under the [MIT License](./LICENSE).
- **Trademarks & unofficial fork:** NagiCode is a community-maintained [unofficial fork](https://github.com/pingdotgg/t3code/commit/96c6ba208955336e6b230b75474db45d8db8ac05) based on the [T3 Code](https://github.com/pingdotgg/t3code) source code and is not affiliated with, endorsed by, or maintained by T3 Tools, Inc. The MIT License covers source code only and grants no rights to T3 Tools, Inc.'s trademarks, names, logos, or branding. See [TRADEMARK.md](./TRADEMARK.md).
- **Companion artwork:** Built-in depictions of Natsume Iroha, Omagari Hare, Ibuki, and Mari are unofficial fan depictions of _Blue Archive_ characters (© NEXON Games Co., Ltd. and respective rights holders) for demonstration only. NagiCode is unaffiliated with the rights holders, and these fan-made portraits and animations are outside the MIT License. [Iroha notice](./apps/web/src/components/companion/iroha/NOTICE.md) · [Hare notice](./apps/web/src/components/companion/hare/NOTICE.md)
