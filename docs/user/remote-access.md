**English** · [简体中文](./remote-access.zh-CN.md) · [日本語](./remote-access.ja.md)

# Remote access

Drive NagiCode from your phone, another desktop app, or a browser while your coding agents run on a host computer or server. The host must stay awake and running while you work.

This fork removes hosted T3 Connect accounts. Connect directly over your LAN/Tailscale, or deploy your own zero-account [self-hosted relay](../operations/self-hosted-relay.md).

## Self-hosted relay (recommended for remote access)

The self-hosted relay provides an outbound HTTPS + WebSocket reverse tunnel and an end-to-end encrypted companion sync vault with no third-party accounts or port-forwarding.

1. Deploy a relay using Cloudflare Workers (one-click button in the [relay guide](../operations/self-hosted-relay.md)), the GHCR image `ghcr.io/internetbugs/nagic-relay:latest`, `vp run build:relay`, or `nagic relay`.
2. On the host, open **Settings → Sharing & access → Self-hosted relay**.
3. Enter your **Relay server URL** (e.g. `https://relay.example.com`) and optional **Access token** (`NAGIC_RELAY_TOKEN` / `--token`), enable the tunnel, and click **Save relay settings**.
4. Click **Create pairing link** to open or scan a one-time link from your phone, tablet, or browser.

### Optional CDN split & path routing

- Default single-domain path routing (`/r/rt-<routeId>/`) works behind standard HTTPS + WebSocket CDNs without wildcard DNS.
- Optionally set **Public CDN URL** if clients connect through a CDN while the host dials your origin VPS directly for long-lived tunnels.
- Enable **Subdomain routing** only if your relay has wildcard DNS and TLS (`*.relay.example.com`).

### Cross-host companion sync

Under **Settings → Sharing & access → Cross-host companion sync**, generate a shared sync key on your first host and paste it into your other hosts. Character profiles, memories, diary entries, and custom portraits are encrypted with AES-256-GCM (HKDF-SHA256 derived from your key) before upload. Portraits larger than 2 MiB are uploaded in chunks to stay under CDN/WAF limits.

See [Self-hosted relay operations](../operations/self-hosted-relay.md) for deployment commands, Caddyfile examples, and CDN settings.

## Pair over a LAN or private network

- **Desktop host**: Enable **Settings → Sharing & access → Network access** (restarts desktop) and create a one-time pairing link.
- **CLI host**: Run `nagic up --lan` (background service) or `nagic serve --lan` (foreground), then run `nagic pair` to generate a QR code and pairing URL (`t3code://pair` opens in the desktop app).
- **Session lifetime**: Paired devices stay signed in while active; sessions unused for 30 days must re-pair.

### Route priority & multi-route failover

A host can expose multiple routes (LAN, Tailscale, VPN, public endpoint, SSH, self-hosted relay). Clients try direct LAN first, then a reachable public endpoint, and fall back to the self-hosted relay when away—upgrading back automatically when LAN is reachable again. You can reorder or add routes in **Settings → Environments** (**Add route**).

After connecting through a self-hosted relay, mobile, desktop and web clients try a direct peer connection in the background. Both devices query STUN servers in China (Xiaomi and Bilibili) and overseas (Cloudflare and Google) to discover their public addresses. Chat, terminal sessions and project file reads and writes switch to the direct connection when available. If the attempt fails, the relay stays in use. If the direct connection drops, the client reconnects through the relay. Keep the relay running for session management and attachment uploads and downloads.

### Tailscale HTTPS

Join both devices to a tailnet with [MagicDNS and HTTPS certificates](https://tailscale.com/docs/how-to/set-up-https-certificates) enabled (on Linux, grant [operator permission](https://tailscale.com/docs/reference/troubleshooting/linux/linux-operator-permission)).

- **Desktop**: Enable **Settings → Sharing & access → Tailscale HTTPS**. In WSL-only mode, sign in to Tailscale on Windows and keep WSL localhost forwarding enabled.
- **CLI**: Run `nagic serve --tailscale-serve` or `nagic pair --tailscale` (use `--tailscale-serve-port` if 443 is taken).

### Balance new threads across machines

On web and desktop with 2+ connected machines, enable **Settings → Environments → Load balancing** (per client) to auto-select a host for new threads in shared projects. Set each machine to **Prefer**, **Normal**, **Less often**, or **Manual only**.

## Desktop-managed SSH

In the desktop app, open **Settings → Environments → Add environment → SSH** and enter a host or SSH alias (e.g. `user@example.com`). The desktop app downloads its server runtime to `~/.t3/runtime` on the Linux or Apple Silicon macOS host, starts or reuses a server, and manages port forwarding automatically.

- Provider CLIs must be on a non-interactive login shell's `PATH` (check with `ssh user@example.com 'sh -lc "command -v claude codex"'`).
- For 2FA/Duo hosts on macOS/Linux, enable SSH `ControlMaster` in `~/.ssh/config` and open a terminal SSH session first.
- Revoke unused SSH sessions in **Settings → Sharing & access** or `nagic auth session revoke <id>`.

## Browser on a remote environment

Browser tabs belong to the host environment so you and your agents share them from any device.

- **Streaming & local loading**: Web and mobile stream tabs from the host. In the desktop app, tabs for a remote environment load locally while routing `localhost` requests to the host over the **preview tunnel**.
- **Port forwarding (desktop)**: Forward any remote host port to your local `localhost` via the thread's **Servers** list or **Forwarded ports** in the command palette.
- **Open on this device (mobile)**: Tap **Open on this device** on a streamed `localhost` tab or long-press a `localhost` link in chat.
- **Disable preview tunnel**: Turn off **Settings → Sharing & access → Preview tunnel** on the host (or via [managed policy](./managed-policy.md#other-capabilities)) to disable port forwarding and **Open on this device**.
- **Linux browser host setup**: Run `sudo nagic browser setup` once on Ubuntu 23.10+ or minimal Linux containers to install the AppArmor sandbox profile, libraries, and fonts for headless Chromium. Never run the server as root.

## Link another environment

Link two NagiCode machines so agents on one can launch, message, delegate to, and manage threads on the other.

1. Open **Settings → Environments → Linked environments → Link**, or run `nagic environment link <address> --pairing-code <code> --access <mode>`.
2. Links are one-way (tick **Also link … back** for two-way) and do not chain. Links expire after 30 days of inactivity and can be revoked in **Settings → Sharing & access** or **Forget**.
3. Idle threads can also move between linked machines via **Continue on another machine** (commits, uncommitted changes, and conversation context travel together; ignored files such as `.env` stay behind).

## Manage or revoke access

Manage pairing links and active client sessions in **Settings → Sharing & access** or via `nagic auth --help`.

- **Scoped tokens**: Pass `--scope <scope>` (repeatable) to `nagic pair`, `nagic auth pairing create`, or `nagic auth session issue` to restrict permissions (for example `orchestration:read`, `source-control:write`, `filesystem:read`, `filesystem:write`, `terminal:operate`, `relay:configure`).
- Treat pairing URLs, codes, relay tokens, and companion sync keys as passwords—never paste them into logs or screenshots.

## Desktop app as a remote only

Switch off **Settings → Environments → Local environment** in the desktop app to run with no local server, WSL backend, or incoming connections while continuing to drive remote hosts.

## Troubleshooting

See [Outside agents](./outside-agents.md) for MCP connections and [Self-hosted relay operations](../operations/self-hosted-relay.md) for `/relay/health` checks and CDN rules.
