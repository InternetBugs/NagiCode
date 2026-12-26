<p align="center"><strong>English</strong> · <a href="./README.zh-CN.md">简体中文</a> · <a href="./README.ja.md">日本語</a></p>

<h1 align="center">
  <a name="nagicode"></a>
  <img src="./assets/readme/nagicode.webp" width="100%" alt="NagiCode" />
</h1>

<p align="center">
  <strong>Chat with your companion and write code together.</strong><br />
  An open-source AI coding workspace built on <a href="https://github.com/pingdotgg/t3code">T3 Code</a> for desktop, web, <a href="#mobile">iOS and Android</a>.
</p>

<p align="center">
  <strong><a href="https://github.com/InternetBugs/NagiCode/releases">Download</a></strong> &nbsp; · &nbsp; <a href="#quick-start">Quick start</a> &nbsp; · &nbsp; <a href="./docs/README.md">Docs</a>
</p>

<p align="center">
  <a href="#development">Development</a> · <a href="#companion">Companions</a> · <a href="#diary">Diary</a> · <a href="#mobile">Mobile</a> · <a href="#relay">Relay</a> · <a href="#faq">FAQ</a>
</p>

<a name="development"></a>

## 💻 Coding workspace

Connect any coding agent that supports the [Agent Client Protocol (ACP)](./docs/user/providers-acp.md). Run agents in parallel in [separate worktrees](./docs/user/thread-sidebar.md) and switch threads to check progress.

![Task list, agent conversation, test results and code changes in the workspace](./docs/site/assets/bookshelf-workspace.png)

Comment on lines in the [diff](./docs/user/diffs.md) and send your feedback in one message. Run tests in the [terminal](./docs/user/terminal.md) and preview changes in the [browser](./docs/user/browser.md).

![Side-by-side diff with a review comment on a selected line](./docs/site/assets/code-review.webp)

<details>
<summary>Connect agents and explore more tools</summary>

In **Settings → Providers → Add provider → Show more**, search the ACP registry or choose **Local ACP command**.

[Claude Code](./docs/user/providers-claude.md) · [Codex](./docs/user/providers-codex.md) · [OpenCode](./docs/user/providers-opencode.md) · [Grok Build](./docs/user/providers-grok.md) · [Google Antigravity](./docs/user/providers-antigravity.md) · [Kiro](./docs/user/providers-kiro.md) · [Pi](./docs/user/providers-pi.md) · [Muse Code](./docs/user/providers-muse.md) · [fx](./docs/user/providers-fx.md) · [Oh My Pi / ACP](./docs/user/providers-acp.md)

[Thread handoffs](./docs/user/portable-handoffs.md) · [Delegation](./docs/user/subagents.md) · [Git and pull requests](./docs/user/source-control.md)

[Multi-repo projects](./docs/user/multi-repo-projects.md) · [MCP and skills](./docs/user/tools.md) · [Permissions](./docs/user/permission-modes.md) · [Scheduled tasks](./docs/user/project-settings.md) · [Workflows (Labs)](./docs/user/workflows.md) · [Usage](./docs/user/usage.md)

</details>

<details>
<summary>Use Nagi Browser in the Chrome or Edge side panel</summary>

1. In the desktop app, open **Settings → Browser**, enable **External browser access** and select **Open extension folder**.
2. In `chrome://extensions` or `edge://extensions`, enable **Developer mode**, choose **Load unpacked** and select the folder containing `manifest.json`.
3. Click the extension icon. The panel connects to NagiCode on this computer. One browser can connect at a time. Disable **External browser access** to disconnect.

<p align="center">
  <img src="./assets/readme/browser-panel.png" width="246" alt="Iroha in a connected side panel" />
</p>

</details>

<a name="companion"></a>

## 🌸 Meet your companions

Select the portrait in chat to pick a companion or [create your own](#create-a-character). Choose how they speak and what they call you.

- **Lead companion** — Discusses your request and writes code with you. The lead also assigns tasks, checks the results and reports back to you.
- **Subagent** — Takes on an assigned task, such as implementation, testing or code review, and reports back to the lead.

<p align="center">
  <img src="./docs/site/assets/companion-invite.webp" width="336" align="top" alt="Choosing a lead and inviting helpers in the companion menu" />
  <img src="./docs/site/assets/companion-tasks.webp" width="336" align="top" alt="Viewing assignments, stopping one task or removing a companion after a task" />
</p>

<details>
<summary>How do I assign work to companions?</summary>

1. Turn on **Enable subagent personas** in **Settings → Companion → Relationships**. You can also set each companion’s specialty and preferred model.
2. Click the avatar at the top of the thread. Select **Make lead**, then **Invite** the companions you want the lead to choose from.
3. With an agent that supports [delegation](./docs/user/subagents.md), assign tasks in chat or let the lead choose from your invitees. If you invite no one, the lead can choose from all other companions.

</details>

### An example team

> These **unofficial fan depictions of _Blue Archive_ characters are for demonstration only**. NagiCode is unaffiliated with the game or its rights holders. Character rights belong to NEXON Games Co., Ltd. and the respective rights holders.

<table align="center">
  <tr>
    <td width="50%" align="center">
      <img src="./apps/web/src/components/companion/iroha/laptop.webp" width="96" alt="Natsume Iroha" /><br />
      <strong>Natsume Iroha</strong><br />
      Lead · Coordination
    </td>
    <td width="50%" align="center">
      <img src="./apps/web/src/components/companion/hare/tablet.webp" width="96" alt="Omagari Hare" /><br />
      <strong>Omagari Hare</strong><br />
      Subagent · Development
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="./apps/web/src/components/companion/ibuki/board.webp" width="96" alt="Ibuki" /><br />
      <strong>Ibuki</strong><br />
      Subagent · Testing
    </td>
    <td width="50%" align="center">
      <img src="./apps/web/src/components/companion/mari/book.webp" width="96" alt="Mari" /><br />
      <strong>Mari</strong><br />
      Subagent · Review
    </td>
  </tr>
</table>

<details>
<summary>See your companion in chat and on the desktop</summary>

<p align="center">
  <img src="./assets/readme/chat-companion.png" width="960" alt="NagiCode chat view with the Iroha companion" />
</p>

Turn on the desktop companion in **Settings → Companion → Portraits and layout** to see task progress when the window is minimized.

<p align="center"><img src="./assets/readme/desktop-companion.png" width="180" alt="Iroha waiting for input on the desktop" /></p>

</details>

<a name="create-a-character"></a>

<details>
<summary>Create a companion and customize how they address you</summary>

Open **Settings → Companion → New character**, set a personality and preferred form of address, and upload an idle portrait. You can also ask an agent with access to NagiCode’s MCP tools to use the [persona skill](./skills/nagicode-persona/SKILL.md) in chat. For edits to a built-in profile, choose **Save as new character**.

<p align="center">
  <img src="./assets/readme/companion-settings.png" width="900" alt="NagiCode Companion settings panel showing profile, portraits and layout, memories and diary, and cross-host sync" />
</p>

</details>

<a name="diary"></a>

## 📖 Memories and diaries

Your companion can remember your preferences and project conventions. Open the diary to revisit a day’s work and the decisions you made together.

<p align="center"><img src="./assets/readme/diary.png" width="640" alt="Companion diary and calendar" /></p>

<details>
<summary>Manage memory sources, diary settings and daily limits</summary>

**Private conversation** pauses recall, learning and diary writing for the current thread. Automatic memories and diaries use your [text generation model](./docs/user/text-generation.md), with daily limits of **20 requests and 40,000 tokens** by default.

Exclude a whole project or delete a memory and keep its diary entry. In the journal settings, set a limit to `0` to remove it. Turn off **Automatic memory** to pause automatic capture.

![Personal preferences and project memories](./assets/readme/memories.png)

</details>

<a name="quick-start"></a>
<a name="install"></a>

## 🚀 Quick start

| Device                  | Installation                                                                    |
| ----------------------- | ------------------------------------------------------------------------------- |
| **Windows**             | [Get the installer](https://github.com/InternetBugs/NagiCode/releases) (`.exe`) |
| **macOS · Linux · Web** | [Run from source](./docs/user/install.md#run-from-source)                       |
| **Android**             | [Download the APK](https://github.com/InternetBugs/NagiCode/releases)           |
| **iPhone · iPad**       | [Install with Feather](#feather) using your own signing certificate             |

Start NagiCode on your computer, sign in to an agent, open your project and start a thread.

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

[Desktop builds](./docs/operations/00_development.md#desktop-artifacts) · [CLI reference (`nagic`)](./docs/user/cli.md) · [Appearance and language](./docs/user/appearance.md)

</details>

<a name="mobile"></a>

## 📱 Keep coding on your phone

Pick up the same thread on [iOS](#feather) or [Android](https://github.com/InternetBugs/NagiCode/releases) to review changes, handle approvals and [invite companions to help](#companion).

<details>
<summary>Pair your phone and connect remotely</summary>

1. **On your computer**, open **Settings → Sharing & access**, enable **Network access** and restart NagiCode.
2. Select **Create pairing link**. Scan the QR code or open the link on a phone on the same network.

Keep the computer running your agents awake. Away from home, connect via Tailscale or a [self-hosted relay](#relay).

- **Multiple machines** — Add an SSH host in **Settings → Environments** or link hosts to delegate work and move a conversation. [Remote access](./docs/user/remote-access.md)
- [Build the native iOS and Android apps from source](./apps/mobile/README.md)

<p align="center">
  <img src="./assets/readme/phone-web.png" width="294" alt="Companion and conversation in the mobile web client" />
</p>

</details>

<a name="feather"></a>

On iPhone or iPad, add the [source](https://raw.githubusercontent.com/InternetBugs/NagiCode/feather/AltSource.json) to Feather and sign the app with your certificate. The source includes pre-releases.

<p align="center">
  <a href="https://intradeus.github.io/http-protocol-redirector/?r=feather://source/https://raw.githubusercontent.com/InternetBugs/NagiCode/feather/AltSource.json"><img src="./assets/readme/add_to_feather.png" height="60" alt="Add to Feather" /></a>
</p>

<a name="relay"></a>
<a name="self-hosted-relay"></a>

## ☁️ Self-hosted relay

Connect remotely through your own relay and sync encrypted companion profiles, memories and diaries across computers.

<details>
<summary>Deploy a relay and connect devices</summary>

[Workers guide](./deploy/relay-worker/README.md) · [Docker Compose](./deploy/relay/docker-compose.yml) · [Self-hosting guide](./docs/operations/self-hosted-relay.md)

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/InternetBugs/NagiCode/tree/main/deploy/relay-worker)

1. Set `NAGIC_RELAY_TOKEN` to a random secret of at least 32 characters during deployment.
2. In **Settings → Sharing & access → Self-hosted relay**, enter the HTTPS URL and the same secret. Enable the tunnel and save.
3. Create a pairing link for your other device. For browser pairing, the host needs to serve the bundled web client.

```mermaid
flowchart LR
    client["Phone or browser"] <-->|LAN / Tailscale| host["Computer with your repo and agents"]
    client <-->|HTTPS| relay["Your relay"]
    relay <-->|Tunnel| host
    host <--> model["Model provider"]
```

</details>

<details>
<summary>Set up companion sync across computers</summary>

For a second computer that runs its own agents, open **Sharing & access → Cross-host companion sync**. Generate a sync key on one computer and enter it on the other using the same relay. Profiles, custom portraits, memories and diaries are encrypted on each computer before upload. The sync key is separate from the relay access token.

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

<a name="what-changed-from-t3-code"></a>

<details>
<summary>What changed from T3 Code?</summary>

NagiCode is a community-maintained [unofficial fork](https://github.com/pingdotgg/t3code/commit/96c6ba208955336e6b230b75474db45d8db8ac05) that adds customizable companions, memories, diaries, a browser side panel and a self-hosted relay.

</details>

## 📚 Documentation and contributing

[User guide & index](./docs/user/README.md) · [Install and first run](./docs/user/install.md) · [Remote access & self-hosted relay](./docs/user/remote-access.md) · [FAQ](./docs/user/faq.md)

[InternetBugs/NagiCode](https://github.com/InternetBugs/NagiCode) · [contribution guide](./CONTRIBUTING.md) · [Local builds and tests](./docs/operations/00_development.md#first-checkout) · [Architecture overview](./docs/internals/01_architecture.md)

Thanks to the maintainers and contributors of [T3 Code](https://github.com/pingdotgg/t3code).

<details>
<summary>License, trademarks, and artwork notices</summary>

- **Source code:** Licensed under the [MIT License](./LICENSE).
- **Trademarks & unofficial fork notice:** NagiCode is an unofficial fork based on the [T3 Code](https://github.com/pingdotgg/t3code) source code and is not affiliated with, endorsed by, or maintained by T3 Tools, Inc. The MIT License covers source code only and does not grant rights to T3 Tools, Inc.'s trademarks, names, logos, or branding. See [TRADEMARK.md](./TRADEMARK.md).
- **Companion artwork** — Natsume Iroha, Omagari Hare, Ibuki and Mari are characters from _Blue Archive_ (© NEXON Games Co., Ltd. and respective rights holders). The fan-made portraits and animations are outside the MIT license. [Iroha](./apps/web/src/components/companion/iroha/NOTICE.md) · [Hare](./apps/web/src/components/companion/hare/NOTICE.md)

</details>

<p align="center">
  <a href="#nagicode">↑ Back to top</a>
</p>
