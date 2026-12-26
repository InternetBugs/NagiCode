<p align="center"><strong>English</strong> · <a href="./README.zh-CN.md">简体中文</a> · <a href="./README.ja.md">日本語</a></p>

<h1 align="center">
  <a name="nagicode"></a>
  <img src="./assets/readme/nagicode.webp" width="100%" alt="NagiCode" />
</h1>

<p align="center">
  <strong>Code with your favorite character.</strong><br />
  NagiCode is an open-source AI coding workspace for desktop, web and mobile, built on <a href="https://github.com/pingdotgg/t3code">T3 Code</a>.
</p>

<p align="center">
  <strong><a href="https://github.com/InternetBugs/NagiCode/releases">Download</a></strong> &nbsp; · &nbsp; <a href="#quick-start">Quick start</a> &nbsp; · &nbsp; <a href="./docs/README.md">Docs</a>
</p>

## Why NagiCode?

**The [companion](#companion) you chat with can also write code in your project.** You decide what they call you. They can also remember preferences like “Write a failing test before fixing a bug.”

NagiCode works with **any coding agent that supports the [Agent Client Protocol (ACP)](./docs/user/providers-acp.md)**. Ask “I stopped on page 7. Why am I back on page 42?” Your companion can write a test to reproduce the bug and fix it so books with the same title keep separate bookmarks. Their [diary](#diary) can tell you how they tracked it down.

Away from your desk? Open the same thread in the **[iOS or Android app](#mobile)**, review the changes, respond to approval requests and ask “Will my old bookmarks still work?”

<p align="center">
  <a href="#development">Development</a> · <a href="#companion">Companions</a> · <a href="#diary">Diary</a> · <a href="#mobile">Mobile</a> · <a href="#relay">Relay</a> · <a href="#faq">FAQ</a>
</p>

<details>
<summary>See the workspace and chat</summary>

<p align="center">
  <img src="./assets/readme/chat-companion.png" width="960" alt="NagiCode chat view with the Iroha companion" />
</p>

</details>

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

Start NagiCode on the computer with your project. Use a [pairing link](#mobile) to connect a phone or tablet.

| Device                  | Installation                                                                    |
| ----------------------- | ------------------------------------------------------------------------------- |
| **Windows**             | [Get the installer](https://github.com/InternetBugs/NagiCode/releases) (`.exe`) |
| **macOS · Linux · Web** | [Run from source](./docs/user/install.md#run-from-source)                       |
| **Android**             | [Download the APK](https://github.com/InternetBugs/NagiCode/releases)           |
| **iPhone · iPad**       | [Install with Feather](#feather) using your own signing certificate             |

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

Choose an agent and sign in on the welcome page or in **Settings → Providers**. To connect an [ACP agent](./docs/user/providers-acp.md), select **Add provider → Show more**, then search the registry or choose **Local ACP command**.

Open your project, select **New thread**, pick a model and try this question.

> Where does this project save user preferences? Find the code that reads and writes them and the tests that cover it.

<details>
<summary>Build desktop installers, use the CLI and change languages</summary>

Unsigned local desktop builds (`NagiCode (Beta)`) write to `release/`.

- **macOS (DMG)** — `vp run dist:desktop:dmg`
- **Linux (AppImage)** — `vp run dist:desktop:linux`
- **Windows (NSIS)** — `vp run dist:desktop:win`

Platform build prerequisites (Rust, native toolchains, and Linux `libsecret` headers) are documented in [Development runbook](./docs/operations/00_development.md#desktop-artifacts).

### CLI naming note

The server CLI command in this fork is **`nagic`** (for example `nagic`, `nagic serve`, `nagic pair`, `nagic relay`). Some internal paths, config files, and environment variables keep upstream names such as `~/.t3/userdata`, `t3.json`, and `T3CODE_*` for compatibility. See [CLI reference](./docs/user/cli.md).

The interface supports 11 languages, including English, Simplified Chinese and Japanese. [Appearance settings](./docs/user/appearance.md)

</details>

<a name="development"></a>

## 💻 Everyday development

In the Bookshelf reading app, two books with the same title both open on page 42. Give one agent the bug and another the page limit checks.

![Two Bookshelf tasks beside a diff switching the bookmark key from title to ID](./assets/readme/bookmark-diff.png)

<details>
<summary>Walk through the fix, parallel work and pull request</summary>

1. **Reproduce the bug.** Ask one agent to save page 42 for one book and page 7 for the other, write a failing test and switch the bookmark lookup to `book.id`.
2. **Check page limits.** Choose **New worktree** in a second thread and ask another agent to test page numbers beyond the end of a book. [Delegation guide](./docs/user/subagents.md)
3. **Review the patch.** In **Diff**, check that save and resume both use the book ID. Leave an inline comment about migrating older bookmarks. Run the tests in the terminal, try both books in the browser and [open a pull request](./docs/user/source-control.md).

</details>

### Agents and tools

Sign in with your existing subscription or API key. Add accounts in **Settings → Providers** and [hand off a thread](./docs/user/portable-handoffs.md) when switching providers.

[Claude Code](./docs/user/providers-claude.md) · [Codex](./docs/user/providers-codex.md) · [OpenCode](./docs/user/providers-opencode.md) · [Grok Build](./docs/user/providers-grok.md) · [Google Antigravity](./docs/user/providers-antigravity.md) · [Kiro](./docs/user/providers-kiro.md) · [Pi](./docs/user/providers-pi.md) · [Muse Code](./docs/user/providers-muse.md) · [fx](./docs/user/providers-fx.md) · [Oh My Pi / ACP](./docs/user/providers-acp.md)

| Task                                           | Where to start                                                                                         |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Review a patch and run its tests               | [Diff](./docs/user/diffs.md) · [Terminal](./docs/user/terminal.md) · [Browser](./docs/user/browser.md) |
| Give agents tools and reusable instructions    | [MCP / Skills](./docs/user/tools.md) · [Permissions](./docs/user/permission-modes.md)                  |
| Schedule project checks or automate a sequence | [Project settings](./docs/user/project-settings.md) · [Workflows (Labs)](./docs/user/workflows.md)     |
| Check token spend and subscription limits      | [Usage](./docs/user/usage.md)                                                                          |

### 🌐 Nagi Browser

Keep the page you are testing open in Chrome or Edge and chat in the side panel. The tab group shows your companion’s name and the task status. When the agent needs you, jump to the tab, take control and hand it back when you are done.

<details>
<summary>Install the extension and see the side panel</summary>

1. In the desktop app, open **Settings → Browser**, enable **External browser access** and select **Open extension folder**.
2. In `chrome://extensions` or `edge://extensions`, enable **Developer mode**, choose **Load unpacked** and select the folder containing `manifest.json`.
3. Click the extension icon. The panel connects to NagiCode on this computer. One browser can connect at a time. Disable **External browser access** to disconnect.

<p align="center">
  <img src="./assets/readme/browser-panel.png" width="246" alt="Iroha in a connected side panel" />
</p>

</details>

<a name="companion"></a>

## 🌸 Meet your companions

Select the portrait in chat to choose a companion or [create your own](#create-a-character). In **Settings → Companion → Profile**, enter your preferred name under **What should I call you?** If you edited a built-in companion, select **Save as new character**.

### How do companions split up the work?

1. **Enable teamwork.** In **Settings → Companion → Relationships**, turn on **Enable subagent personas**. Under **Expertise and models**, you can give each companion a specialty and a preferred model.
2. **Choose a lead and invite helpers.** Click the companion avatar at the top of the thread to open **Switch companion**. For the bookmark bug, select **Make lead** next to Iroha, then **Invite** next to Hare, Ibuki and Mari.
3. **Describe the work in chat.** Choose an agent that supports [task delegation](./docs/user/subagents.md) and send the lead a message like this.

> Iroha, find out why two books with the same title share a bookmark. Ask Ibuki to write a failing test first, then have Hare save and load bookmarks by book ID. Ask Mari to check whether old bookmarks still work after the upgrade. Run the tests and summarize the changes and results.

If you invite companions, the lead chooses helpers from that group. With no invitations, the lead can choose from all other companions based on their expertise.

> **These four unofficial fan interpretations of _Blue Archive_ characters are for demonstration only.** NagiCode is unaffiliated with the game or its rights holders. Character rights belong to NEXON Games Co., Ltd. and the respective rights holders.

<table align="center">
  <tr>
    <td width="26%" align="center"><img src="./apps/web/src/components/companion/iroha/laptop.webp" width="104" alt="Natsume Iroha" /></td>
    <td width="74%">
      <strong>Natsume Iroha</strong><br />
      A sleepy bookworm who gets straight to the point.<br />
      <strong>Investigate</strong> &nbsp; Find out why two books share a bookmark.
    </td>
  </tr>
  <tr>
    <td width="26%" align="center"><img src="./apps/web/src/components/companion/hare/tablet.webp" width="104" alt="Omagari Hare" /></td>
    <td width="74%">
      <strong>Omagari Hare</strong><br />
      A quiet engineer who likes to take things apart.<br />
      <strong>Fix the code</strong> &nbsp; Use the book ID to save and load bookmarks.
    </td>
  </tr>
  <tr>
    <td width="26%" align="center"><img src="./apps/web/src/components/companion/ibuki/board.webp" width="104" alt="Ibuki" /></td>
    <td width="74%">
      <strong>Ibuki</strong><br />
      An eager artist who explains things with examples.<br />
      <strong>Write a regression test</strong> &nbsp; Save pages 7 and 42 for two books with the same title. Check that each book opens on its own page.
    </td>
  </tr>
  <tr>
    <td width="26%" align="center"><img src="./apps/web/src/components/companion/mari/book.webp" width="104" alt="Mari" /></td>
    <td width="74%">
      <strong>Mari</strong><br />
      A gentle listener who looks out for the reader.<br />
      <strong>Check compatibility</strong> &nbsp; Make sure readers can still find their old bookmarks after the update.
    </td>
  </tr>
</table>

<details>
<summary>Desktop companion and the 12 portrait slots</summary>

Your companion changes poses as the agent reads code, runs tests or waits for you. You can set a portrait for each of 12 states. An idle portrait fills in for any missing poses.

In the desktop app, enable **Settings → Companion → Portraits and layout → Desktop companion**. Minimize the main window to see the floating portrait and task status. Drag it to a convenient spot or adjust its height in settings.

<p align="center"><img src="./assets/readme/desktop-companion.png" width="180" alt="Iroha waiting for input on the desktop" /></p>

`idle` · `thinking` · `reading` · `coding` · `searching` · `running` · `waiting` · `success` · `failed` · `happy` · `sleepy` · `sleeping`

</details>

<a name="create-a-character"></a>

### Generate your own character in chat

In a new thread, choose an agent with access to NagiCode’s MCP tools. Ask it to use the [persona skill](./skills/nagicode-persona/SKILL.md) to save your character. Try this prompt.

> Use the `nagicode-persona` skill to create and activate Mio, a night-shift librarian who calls me “Captain”. Give me the conclusion first, then one short example. Write a greeting for opening Bookshelf and a line for when tests pass. Generate and apply a transparent idle portrait with a blue cardigan, a brass reading lamp and an open book.

Generating artwork or animation requires an image or video tool. You can also upload your own artwork. One idle portrait is enough to start.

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

> “Why did we change the bookmark key last week?”

Open **Memories and diary** from the portrait menu. In Bookshelf, a memory records the rule that books with the same title need separate reading positions. The diary tells the story of the page 42 bug and how you fixed it.

<p align="center"><img src="./assets/readme/diary.png" width="640" alt="Sample diary entry about the bookmark bug" /></p>

**Private conversation** pauses recall, learning and diary writing for the current thread. Automatic memories and diaries use your [text generation model](./docs/user/text-generation.md), with daily limits of **20 requests and 40,000 tokens** by default.

<details>
<summary>Manage memory sources, diary settings and daily limits</summary>

- **Remember a preference.** Choose **Remember** and add “Start each fix with a failing test.” Search by date or category, inspect the source, edit a mistake, or archive and restore a note.
- **Read a day back.** Filter by author, open the calendar or save a favorite. In **Settings**, choose when the diary is written, import past conversations for learning, and decide when your companion may start a conversation.

Exclude a whole project or delete a memory and keep its diary entry. In the journal settings, set a limit to `0` to remove it. Turn off **Automatic memory** to pause automatic capture.

![Personal preferences and project memories from the Bookshelf example](./assets/readme/memories.png)

</details>

<a name="mobile"></a>

## 📱 Keep coding on your phone

[Download the Android APK](https://github.com/InternetBugs/NagiCode/releases) or [install with Feather on iPhone or iPad](#feather). Your project and agents stay on your computer, so keep it awake while you work.

1. **On your computer**, open **Settings → Sharing & access**, enable **Network access** and restart NagiCode.
2. Select **Create pairing link**. Scan the QR code or open the link on a phone on the same network.
3. **Open the same thread on your phone** to review the diff, respond to approval requests or send your companion a follow-up.

You can [split up the work](#companion) on your phone, too. Open **Companions** in the thread menu, tap Iroha’s portrait to make her the lead, then tap **Invite** next to Mari. Back in chat, tell Iroha “Ask Mari to check whether my old bookmarks still work after the upgrade.”

Away from home, connect with Tailscale or a [self-hosted relay](#relay). Clients try a direct connection first and fall back to your configured relay.

<details>
<summary>See the mobile web client, build the app or connect more hosts</summary>

- **Multiple machines** — Add an SSH host in **Settings → Environments** or link hosts to delegate work and move a conversation. [Remote access](./docs/user/remote-access.md)
- [Build the native iOS and Android apps from source](./apps/mobile/README.md)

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

<details>
<summary>See how direct connections and relay tunnels work</summary>

```mermaid
flowchart LR
    client["Phone or browser"] <-->|LAN / Tailscale| host["Computer with your repo and agents"]
    client <-->|HTTPS| relay["Your relay"]
    relay <-->|Tunnel| host
    host <--> model["Model provider"]
```

</details>

### Cloudflare Workers

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/InternetBugs/NagiCode/tree/main/deploy/relay-worker)

1. Set `NAGIC_RELAY_TOKEN` to a random secret of at least 32 characters during deployment.
2. In **Settings → Sharing & access → Self-hosted relay**, enter the HTTPS URL and the same secret. Enable the tunnel and save.
3. Create a pairing link for your other device. For browser pairing, the host needs to serve the bundled web client. [Workers guide](./deploy/relay-worker/README.md)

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

<details>
<summary>See relay and sync settings</summary>

<p align="center">
  <img src="./assets/readme/self-hosted-relay.png" width="900" alt="NagiCode Sharing and access settings showing self-hosted relay and cross-host companion sync" />
</p>

</details>

<a name="faq"></a>

## ❓ Frequently asked questions

<details>
<summary><strong>Do I need another subscription?</strong></summary>

NagiCode is open source. Your provider bills usage under the subscription or API key you already use. Running a relay may incur hosting costs.

</details>

<details>
<summary><strong>Where does my code go?</strong></summary>

Your agent runs on the host and sends the context it needs to the model provider you chose. [Local diagnostics](./docs/user/telemetry.md)

</details>

<details>
<summary><strong>Why is my agent missing?</strong></summary>

Check that the CLI is signed in on the host. If the server cannot find it on `PATH`, set **Binary path** for that provider. [More answers](./docs/user/faq.md)

</details>

## 📚 Documentation

- **Get started** &nbsp; [User guide & index](./docs/user/README.md) · [Install and first run](./docs/user/install.md)
- **Configure** &nbsp; [CLI reference (`nagic`)](./docs/user/cli.md) · [ACP providers](./docs/user/providers-acp.md)
- **Remote access** &nbsp; [Remote access & self-hosted relay](./docs/user/remote-access.md) · [Self-hosted relay operations](./docs/operations/self-hosted-relay.md)
- **Find help** &nbsp; [FAQ](./docs/user/faq.md) · [All docs](./docs/README.md)

## 🤝 Contributing

File issues and pull requests at [InternetBugs/NagiCode](https://github.com/InternetBugs/NagiCode). Read the [contribution guide](./CONTRIBUTING.md) before opening a pull request.

[Local builds and tests](./docs/operations/00_development.md#first-checkout) · [Architecture overview](./docs/internals/01_architecture.md)

## ❤️ Acknowledgements

Thank you to the [T3 Code](https://github.com/pingdotgg/t3code) maintainers and contributors for the open-source workspace, agent integrations and remote infrastructure that NagiCode builds on.

## License, trademarks, and artwork notices

- **Source code:** Licensed under the [MIT License](./LICENSE).
- **Trademarks & unofficial fork notice:** NagiCode is an unofficial fork based on the [T3 Code](https://github.com/pingdotgg/t3code) source code and is not affiliated with, endorsed by, or maintained by T3 Tools, Inc. The MIT License covers source code only and does not grant rights to T3 Tools, Inc.'s trademarks, names, logos, or branding. See [TRADEMARK.md](./TRADEMARK.md).
- **Companion artwork** — Natsume Iroha, Omagari Hare, Ibuki and Mari are characters from _Blue Archive_ (© NEXON Games Co., Ltd. and respective rights holders). The fan-made portraits and animations are outside the MIT license. [Iroha](./apps/web/src/components/companion/iroha/NOTICE.md) · [Hare](./apps/web/src/components/companion/hare/NOTICE.md)

<p align="center">
  <a href="#nagicode">↑ Back to top</a>
</p>
