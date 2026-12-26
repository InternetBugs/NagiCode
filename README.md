<p align="center"><strong>English</strong> · <a href="./README.zh-CN.md">简体中文</a> · <a href="./README.ja.md">日本語</a></p>

<h1 align="center">
  <a name="nagicode"></a>
  <img src="./assets/readme/nagicode.webp" width="100%" alt="NagiCode" />
</h1>

<p align="center">
  <strong>Code with your favorite character.</strong><br />
  NagiCode is an open-source AI coding workspace built on <a href="https://github.com/pingdotgg/t3code">T3 Code</a>.
</p>

<p align="center">
  <strong><a href="https://github.com/InternetBugs/NagiCode/releases">Download</a></strong> &nbsp; · &nbsp; <a href="#quick-start">Quick start</a> &nbsp; · &nbsp; <a href="./docs/README.md">Docs</a>
</p>

## Why NagiCode?

When an agent asks you to review a change, your companion reaches out from the corner of the desktop. Open the diff, leave a comment on the line that needs work, then take your phone with you while the tests run. The agent and the repository stay on your computer.

Use an agent you already have, like Codex or Claude Code. Choose a built-in companion or [create your own](#create-a-character), then revisit past decisions in the [shared diary](#diary).

<p align="center">
  <img src="./assets/readme/chat-companion.png" width="960" alt="NagiCode chat view with the Iroha companion" />
</p>

<p align="center">
  <a href="#companion">Companions</a> · <a href="#diary">Diary</a> · <a href="#development">Tools</a> · <a href="#mobile">Mobile</a> · <a href="#relay">Relay</a>
</p>

<a name="what-changed-from-t3-code"></a>

<details>
<summary>What changed from T3 Code?</summary>

NagiCode is an independently maintained fork. This comparison uses [the upstream revision we forked](https://github.com/pingdotgg/t3code/commit/96c6ba208955336e6b230b75474db45d8db8ac05) from December 13, 2026.

| T3 Code at the fork                                                      | NagiCode                                                                               |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| **Development**<br />Parallel agents, worktrees, terminal, diffs and PRs | The same workflow, with task status on your companion                                  |
| **Companions**<br />Agent activity in the workspace                      | Custom characters, desktop portraits, memories and diaries                             |
| **Browser**<br />Built-in browser                                        | Built-in browser and the Nagi Browser side panel in Chrome and Edge                    |
| **Remote access**<br />Direct connections and hosted T3 Connect          | Direct connections and an optional self-hosted relay with an encrypted companion vault |
| **Product analytics**<br />Built-in analytics                            | Local diagnostics, with built-in product analytics removed                             |

</details>

<a name="quick-start"></a>
<a name="install"></a>

## 🚀 Quick start

1. **Start the host.** On Windows, download the `.exe` from [Releases](https://github.com/InternetBugs/NagiCode/releases). For macOS, Linux or the web app, use the source instructions below.
2. **Connect an agent.** Sign in on the welcome page or in **Settings → Providers**. Already have the CLI? Run `codex login` or `claude auth login`.
3. **Open a project.** Pick a model in **New thread** and ask “Where does this project save user preferences?” Select the portrait to [switch companions](#companion) or [create your own](#create-a-character).

**On mobile**, install the [Android APK](https://github.com/InternetBugs/NagiCode/releases) or [use Feather on iOS](#feather), then [pair with your computer](#mobile).

The interface supports 11 languages, including English, Simplified Chinese and Japanese. [Appearance settings](./docs/user/appearance.md)

<details>
<summary>Run the web or desktop app from source</summary>

Build from source on the computer that will run your agents. Install Git and [Vite+](https://viteplus.dev/guide/) first. Vite+ provides the Node.js version pinned in [package.json](./package.json).

On Windows, replace the first command with `git clone -c core.longpaths=true https://github.com/InternetBugs/NagiCode.git`.

```sh
git clone https://github.com/InternetBugs/NagiCode.git
cd NagiCode
vp i
vp run dev
```

Open the **full pairing URL** printed in the terminal. For the desktop app, start with `vp run dev:desktop` in place of `vp run dev`.

</details>

<details>
<summary>Build desktop installers and use the CLI</summary>

Unsigned local desktop builds (`NagiCode (Beta)`) write to `release/`.

- **macOS (DMG)** — `vp run dist:desktop:dmg`
- **Linux (AppImage)** — `vp run dist:desktop:linux`
- **Windows (NSIS)** — `vp run dist:desktop:win`

Platform build prerequisites (Rust, native toolchains, and Linux `libsecret` headers) are documented in [Development runbook](./docs/operations/00_development.md#desktop-artifacts).

### CLI naming note

The server CLI command in this fork is **`nagic`** (for example `nagic`, `nagic serve`, `nagic pair`, `nagic relay`). Some internal paths, config files, and environment variables keep upstream names such as `~/.t3/userdata`, `t3.json`, and `T3CODE_*` for compatibility. See [CLI reference](./docs/user/cli.md).

</details>

<a name="companion"></a>

## 🌸 Meet your companions

Select the portrait in chat and open the character menu to switch companions. Both presets have their own greetings and speaking styles.

|                                                                                                                                                    Natsume Iroha                                                                                                                                                     |                                                                                                                    Omagari Hare                                                                                                                    |
| :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------: | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------: |
|                                                                                                           <img src="./apps/web/src/components/companion/iroha/large/idle.webp" width="230" alt="Iroha" />                                                                                                            |                                                                           <img src="./apps/web/src/components/companion/hare/large/idle.webp" width="230" alt="Hare" />                                                                            |
|                                                                                                                    A bookworm who loves naps. When a build fails, she gets straight to the point.                                                                                                                    |                                                                             A soft-spoken engineer who enjoys new gadgets and occasionally misplaces her energy drink.                                                                             |
|                                                                                                                             “Five more minutes, Sensei… Just leave the paperwork there.”                                                                                                                             |                                                                                                  “Sensei, what should we add to Bookshelf today?”                                                                                                  |
| <img src="./apps/web/src/components/companion/iroha/thinking.webp" width="28%" alt="Iroha · Thinking" /> <img src="./apps/web/src/components/companion/iroha/happy.webp" width="28%" alt="Iroha · Happy" /> <img src="./apps/web/src/components/companion/iroha/sleeping.webp" width="28%" alt="Iroha · Sleeping" /> | <img src="./assets/readme/hare-thinking.webp" width="28%" alt="Hare · Thinking" /> <img src="./assets/readme/hare-happy.webp" width="28%" alt="Hare · Happy" /> <img src="./assets/readme/hare-sleeping.webp" width="28%" alt="Hare · Sleeping" /> |

The portraits above show both companions thinking, celebrating and falling asleep. You can assign portraits to 12 states, with the idle portrait filling in for missing poses.

<details>
<summary>Desktop companion and the 12 portrait slots</summary>

In the desktop app, enable **Settings → Companion → Portraits and layout → Desktop companion**. Minimize the main window to see the floating portrait and task status. Drag it to a convenient spot or adjust its height in settings.

<p align="center"><img src="./assets/readme/desktop-companion.png" width="180" alt="Iroha waiting for input on the desktop" /></p>

`idle` · `thinking` · `reading` · `coding` · `searching` · `running` · `waiting` · `success` · `failed` · `happy` · `sleepy` · `sleeping`

</details>

<a name="create-a-character"></a>

### Generate your own character in chat

With an agent that can use NagiCode’s MCP tools, try this prompt in a new thread.

> Use the `nagicode-persona` skill to create and activate Mio, a night-shift librarian who calls me “Captain”. Give me the conclusion first, then one short example. Write a greeting for opening Bookshelf and a line for when tests pass. Generate and apply a transparent idle portrait with a blue cardigan, a brass reading lamp and an open book.

The [persona skill](./skills/nagicode-persona/SKILL.md) helps the agent write and save a profile. Artwork generation needs an image or video tool. You can also supply your own file. Try asking for a second pose just for `waiting`.

<details>
<summary>Edit a profile or upload your own artwork</summary>

In **Settings → Companion → New character**, set a name, how the character addresses you, personality, speaking style, background and instructions. Add greetings and reactions, then open **Portraits and layout**.

Each pose accepts PNG, JPEG, WebP, GIF, MP4 or WebM up to 16 MiB. You can add a PNG, JPEG or WebP poster up to 1 MiB or import a 2×2 sprite sheet.

<p align="center">
  <img src="./assets/readme/companion-settings.png" width="900" alt="NagiCode Companion settings panel showing profile, portraits and layout, memories and diary, and cross-host sync" />
</p>

</details>

<a name="diary"></a>

## 📖 Memories and diaries

“Why did we change the bookmark key last week?” Open **Memories and diary** from the portrait menu. In this sample reading app, Hare remembers that two books can share a title. Iroha’s diary tells the story of how both books ended up on page 42.

<p align="center"><img src="./assets/readme/diary.png" width="780" alt="Sample diary entry about the bookmark bug" /></p>

- **Remember a preference.** Choose **Remember** and add “Start each fix with a failing test.” Search by date or category, inspect the source, edit a mistake, or archive and restore a note.
- **Read a day back.** Filter by author, open the calendar or save a favorite. In **Settings**, choose when the diary is written, import past conversations for learning, and decide when your companion may start a conversation.
- **Keep a conversation private.** Use **Private conversation** to pause recall, learning and diary writing for a thread or exclude an entire project. You can delete a memory and keep the related diary entry.

Automatic extraction and diary writing use your configured [text generation model](./docs/user/text-generation.md). Daily limits default to **20 requests and 40,000 tokens**. Setting either field to `0` removes that limit. To stop automatic capture, turn off **Automatic memory** in the journal settings.

<details>
<summary>See the memory editor and source controls</summary>

![Personal preferences and project memories from the Bookshelf example](./assets/readme/memories.png)

</details>

<a name="development"></a>

## 💻 Everyday development

Try the same bookmark bug in a Git project. You can give two agents different tasks and review the result in one place.

1. **Reproduce the bug.** Ask Codex to save page 42 for one book and page 7 for another with the same title. Have it add a failing test and fix the lookup.
2. **Work in parallel.** Start Claude Code in a **New worktree** to check what happens when a page number is out of range. The separate checkout lets both agents edit files at once. [Delegation guide](./docs/user/subagents.md)
3. **Review the change.** Open **Diff**. Check that both save and resume use `book.id`. Leave an inline comment about migrating existing bookmarks, run the tests in the terminal and try two books in the built-in browser.
4. **Ship it.** Review the staged files, commit and push the branch, then open a pull request with your connected Git host. [Source control](./docs/user/source-control.md)

![Two Bookshelf tasks beside a diff switching the bookmark key from title to ID](./assets/readme/bookmark-diff.png)

### Agents and tools

Sign in on the host with your own subscription or API key. **Settings → Providers** lets you add multiple accounts. To move a task to another provider, use a [portable handoff](./docs/user/portable-handoffs.md).

[Claude Code](./docs/user/providers-claude.md) · [Codex](./docs/user/providers-codex.md) · [OpenCode](./docs/user/providers-opencode.md) · [Grok Build](./docs/user/providers-grok.md) · [Google Antigravity](./docs/user/providers-antigravity.md) · [Kiro](./docs/user/providers-kiro.md) · [Pi](./docs/user/providers-pi.md) · [Muse Code](./docs/user/providers-muse.md) · [fx](./docs/user/providers-fx.md) · [Oh My Pi / ACP](./docs/user/providers-acp.md)

| Task                                           | Where to start                                                                                         |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Review a patch and run its tests               | [Diff](./docs/user/diffs.md) · [Terminal](./docs/user/terminal.md) · [Browser](./docs/user/browser.md) |
| Give agents tools and reusable instructions    | [MCP / Skills](./docs/user/tools.md) · [Permissions](./docs/user/permission-modes.md)                  |
| Schedule project checks or automate a sequence | [Project settings](./docs/user/project-settings.md) · [Workflows (Labs)](./docs/user/workflows.md)     |
| Check token spend and subscription limits      | [Usage](./docs/user/usage.md)                                                                          |

## 🌐 Nagi Browser

Keep the page you are testing open in Chrome or Edge and chat in the side panel. The tab group shows your companion’s name and the task status. When the agent needs you, jump to the tab, take control and hand it back when you are done.

1. In the desktop app, open **Settings → Browser**, enable **External browser access** and select **Open extension folder**.
2. In `chrome://extensions` or `edge://extensions`, enable **Developer mode**, choose **Load unpacked** and select the folder containing `manifest.json`.
3. Click the extension icon. The panel connects to NagiCode on this computer. One browser can connect at a time. Disable **External browser access** to disconnect.

<details>
<summary>See the Chrome and Edge side panel</summary>

<p align="center">
  <img src="./assets/readme/browser-panel.png" width="246" alt="Iroha in a connected side panel" />
</p>

</details>

<a name="mobile"></a>

## 📱 Pick up the same thread anywhere

Keep the host awake. On the desktop, open **Settings → Sharing & access**, enable **Network access**, restart and create a pairing link. Open it on the same network from a phone or another computer. The paired client sees the same threads, so you can reply to an approval or check the diff without cloning the project again.

- **Away from home** — Use Tailscale or [host your own relay](#relay). The client prefers direct connections when reachable.
- **Multiple machines** — Add an SSH host in **Settings → Environments** or link hosts to delegate work and move a conversation. [Remote access](./docs/user/remote-access.md)
- **Native iOS and Android clients** — Install the mobile app and pair it with your host. [Build from source](./apps/mobile/README.md)

<details>
<summary>See the web client on a phone</summary>

<p align="center">
  <img src="./assets/readme/phone-web.png" width="294" alt="Hare greeting you in Bookshelf" />
</p>

</details>

<a name="feather"></a>

### Install on iPhone or iPad

On your iPhone or iPad, tap the button below to add NagiCode to Feather. The source includes pre-releases. Sign the IPA with your own certificate to install it. You can also copy the [source URL](https://raw.githubusercontent.com/InternetBugs/NagiCode/feather/AltSource.json) to add it manually.

<p align="center">
  <a href="https://intradeus.github.io/http-protocol-redirector/?r=feather://source/https://raw.githubusercontent.com/InternetBugs/NagiCode/feather/AltSource.json"><img src="./assets/readme/add_to_feather.png" height="60" alt="Add to Feather" /></a>
</p>

<a name="relay"></a>
<a name="self-hosted-relay"></a>

## ☁️ Self-hosted relay

For access outside your network, your computer can open an outbound tunnel to a relay you run. Your phone pairs with the computer. No NagiCode account or router port forwarding is required.

```mermaid
flowchart LR
    client["Phone or browser"] <-->|LAN / Tailscale| host["Computer with your repo and agents"]
    client <-->|HTTPS| relay["Your relay"]
    relay <-->|Tunnel| host
    host <--> model["Model provider"]
```

### Cloudflare Workers

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/InternetBugs/NagiCode/tree/main/deploy/relay-worker)

Set `NAGIC_RELAY_TOKEN` to a random secret of at least 32 characters. After deployment, enter the HTTPS URL and token under **Settings → Sharing & access → Self-hosted relay**, enable the tunnel and save. Choose **Create pairing link** for your other device. The host must serve the bundled web client for browser pairing. [Workers guide](./deploy/relay-worker/README.md)

<details>
<summary>Docker Compose, a standalone Node.js bundle or the CLI</summary>

From the repository root on a VPS with Docker Compose, set `NAGIC_RELAY_TOKEN` and start the service.

```sh
export NAGIC_RELAY_TOKEN="$(openssl rand -hex 32)"
docker compose -f deploy/relay/docker-compose.yml up -d
```

Keep the token for the host settings. The [Compose file](./deploy/relay/docker-compose.yml) binds to `127.0.0.1:8787`. Put an HTTPS reverse proxy with WebSocket support in front of it. Alternatively, build `deploy/relay/dist/nagic-relay.mjs` with `vp run build:relay` or use `nagic relay` if the CLI is installed. [Proxy, routing and deployment examples](./docs/operations/self-hosted-relay.md)

</details>

### Sync a companion across computers

For a second computer that runs its own agents, open **Sharing & access → Cross-host companion sync**. Generate a sync key on one computer and enter it on the other using the same relay. Profiles, custom portraits, memories and diaries are encrypted on each computer before upload. The sync key is separate from the relay access token.

<p align="center">
  <img src="./assets/readme/self-hosted-relay.png" width="900" alt="NagiCode Sharing and access settings showing self-hosted relay and cross-host companion sync" />
</p>

## ❓ Frequently asked questions

**Do I need another subscription?**

NagiCode is open source. Your provider bills usage under the subscription or API key you already use. Running a relay may incur hosting costs.

**Where does my code go?**

Your agent runs on the host and sends the context it needs to the model provider you chose. [Local diagnostics](./docs/user/telemetry.md)

**Why is my agent missing?**

Check that the CLI is signed in on the host. If the server cannot find it on `PATH`, set **Binary path** for that provider. [More answers](./docs/user/faq.md)

## 📚 Documentation

- [User guide & index](./docs/user/README.md)
- [Install and first run](./docs/user/install.md)
- [Remote access & self-hosted relay](./docs/user/remote-access.md)
- [CLI reference (`nagic`)](./docs/user/cli.md)
- [FAQ](./docs/user/faq.md)
- [ACP providers](./docs/user/providers-acp.md)
- [Self-hosted relay operations](./docs/operations/self-hosted-relay.md)
- [All docs](./docs/README.md)

## 🤝 Contributing

Issues and pull requests for NagiCode belong in [InternetBugs/NagiCode](https://github.com/InternetBugs/NagiCode).

- Read [CONTRIBUTING.md](./CONTRIBUTING.md) before opening a pull request.
- Build and test locally with the [development runbook](./docs/operations/00_development.md#first-checkout).
- Review the [architecture overview](./docs/internals/01_architecture.md) for how the server, clients, and providers fit together.

## ❤️ Acknowledgements

Thank you to the [T3 Code](https://github.com/pingdotgg/t3code) maintainers and contributors for the open-source workspace, agent integrations and remote infrastructure that NagiCode builds on.

## License, trademarks, and artwork notices

- **Source code:** Licensed under the [MIT License](./LICENSE).
- **Trademarks & unofficial fork notice:** NagiCode is an unofficial fork based on the [T3 Code](https://github.com/pingdotgg/t3code) source code and is not affiliated with, endorsed by, or maintained by T3 Tools, Inc. The MIT License covers source code only and does not grant rights to T3 Tools, Inc.'s trademarks, names, logos, or branding. See [TRADEMARK.md](./TRADEMARK.md).
- **Companion artwork** — Natsume Iroha and Omagari Hare are characters from _Blue Archive_ (© NEXON Games Co., Ltd. and respective rights holders). The fan-made portraits and animations are outside the MIT license. [Iroha](./apps/web/src/components/companion/iroha/NOTICE.md) · [Hare](./apps/web/src/components/companion/hare/NOTICE.md)
