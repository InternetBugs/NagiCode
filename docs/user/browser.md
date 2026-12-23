# Built-in browser

T3 Code includes a built-in preview browser beside your conversation so you and your agents can inspect local dev servers, annotate UI issues, record flows, and test web apps without leaving the thread.

## Open and navigate

- Open the right panel in a thread and choose **Browser** (or click a running dev server in the thread's **Servers** list).
- **Local vs. remote**: On the desktop app, tabs for your local environment run natively. On web, mobile, or remote environments, tabs stream from the host's headless Chromium (~120 MB one-time download; see [Browser host setup](./remote-access.md#browser-host-setup)). On desktop, tabs you open for a remote environment can also load locally over the [preview tunnel](./remote-access.md#browser-on-a-remote-environment).
- **Find on page**: Press `mod+f` inside a desktop browser tab (or use its **⋮** menu if the page intercepts `mod+f`).
- **Default browser (macOS)**: You can set the desktop app as your [default web browser](./default-browser.md).

## Profiles, viewports, and settings

Configure defaults in **Settings → Browser**:

- **Browser profiles**: Maintain separate cookie/storage profiles and set a **Default browser profile**. Desktop users can copy signed-in cookies from Chrome, Safari, Firefox, Zen, or Helium ([Import browser sessions](./browser-import.md)).
- **Viewport, zoom & appearance**: Set **Default browser viewport** (fill, freeform, or phone/tablet presets with portrait/landscape rotation), **Default browser zoom**, and **Default browser appearance** (system/light/dark).
- **Links & search**: Configure **Open links in** and **Search engine**.

## Pick elements, annotate, and record

- **Element picker & annotations**: Pick elements or annotate regions on the page to attach them directly into the composer as inline context chips.
- **Screen recordings**: Record browser interactions directly from the tab toolbar. Configure **Browser recording frame rate**, **Show key presses in recordings**, and **Show mouse presses in recordings** in **Settings → Browser**.

## Agent browser access

Agents can open tabs, navigate, click, type, inspect accessibility snapshots, and take screenshots using T3 Code's `preview_*` tools.

- Toggle **Settings → Browser → Agent browser access** (per environment or project override; takes effect when the next agent session starts). When it is off, T3 Code also stops turning on [Claude in Chrome](./providers-claude.md#claude-in-chrome) automatically. Your own Claude in Chrome settings, such as `--chrome`, still apply.
- **Floating preview**: By default, agent-opened tabs float over chat, and closing the right panel floats its browser tab (**Settings → Browser → Auto-show floating preview**). Turn this off to open agent tabs in the right panel instead and to close the panel without a float.
- **Take control**: Click **Take control** before interacting with an agent's tab, and release control when you want the agent to resume.

## Use your signed-in browser

External browser access is off by default. Install **Nagi Browser** on the same computer as NagiCode to let agents choose between the built-in browser and new tabs in your signed-in Chrome or Edge profile. Each environment can connect to one browser at a time.

1. In **Settings → Browser**, turn on **External browser access** for the environment.
2. On the desktop app, choose **Open extension folder**. NagiCode updates this folder on startup and restores missing files when you open it. If you see **Download Nagi Browser**, extract the ZIP to a permanent folder. You can delete the ZIP once you have extracted it.
3. Open `chrome://extensions` or `edge://extensions` and enable **Developer mode**. If you previously loaded Nagi Browser from another folder, remove that copy first.
4. Choose **Load unpacked** and select the folder containing `manifest.json`. Chrome and Edge read the files there, so keep the folder in place.
5. Click the Nagi Browser icon to open the side panel and check the connection.

To chat in the side panel, create a pairing link in **Settings → Sharing & access → Authorized clients** on this computer. Choose **Copy code only** and paste the code into the panel. The browser remembers the pairing. You can start a thread or open the thread list to continue a conversation. Reopening the panel returns to your last available thread.

When the agent opens a tab, choose **Tabs** above the chat to see it. Click a controlled page once or choose **Take control** in the panel to pause the agent on that tab. The first click only transfers control. Use **Return to Iroha** to let the agent resume.

Turning off **External browser access** disconnects the extension. It reconnects automatically when you turn access back on. To pause automatic connections in one browser, choose **Disconnect** from the panel menu. Choose **Reconnect** to resume.
