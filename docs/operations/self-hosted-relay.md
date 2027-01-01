# Self-hosted Relay & Cross-Host Companion Sync

NagiCode includes a zero-account self-hosted relay inspired by `paseo-relay`'s cryptographic preimage routing, extended with multiplexed HTTP + WebSocket reverse tunneling and an end-to-end encrypted companion sync vault.

## Cloudflare Workers

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/InternetBugs/NagiCode/tree/main/deploy/relay-worker)

Choose a random `NAGIC_RELAY_TOKEN` in the deployment form. Cloudflare creates a Worker and two SQLite-backed Durable Object classes. Each computer gets a separate tunnel. Computers with the same sync key share an encrypted vault.

Use the HTTPS Worker URL and the token in **Self-hosted relay**. Keep path routing enabled. Browser pairing loads the web client from the connected computer, which needs to serve the bundled web app. [Setup and local deployment](../../deploy/relay-worker/README.md)

## VPS deployment options

### Option 1: Pull lightweight Docker image from GHCR (recommended)

The workflow [`.github/workflows/relay-image.yml`](../../.github/workflows/relay-image.yml) automatically builds and publishes a minimal `node:22-alpine` multi-arch image (`linux/amd64` + `linux/arm64`, zero `node_modules`) to GitHub Container Registry:

```sh
docker pull ghcr.io/internetbugs/nagic-relay:latest
docker run -d --name nagic-relay --restart unless-stopped \
  -p 127.0.0.1:8787:8787 \
  -e NAGIC_RELAY_TOKEN="<optional-shared-access-token>" \
  -v nagic-relay-data:/data \
  ghcr.io/internetbugs/nagic-relay:latest
```

Or copy [`deploy/relay/docker-compose.yml`](../../deploy/relay/docker-compose.yml) to your VPS and start it:

```sh
NAGIC_RELAY_TOKEN="<optional-shared-access-token>" docker compose up -d
```

> After the very first workflow publish, open the `nagic-relay` package on GitHub (`Packages → nagic-relay → Package settings → Change visibility → Public`) if you want VPS hosts to run `docker pull` without `docker login`.

The workflow also uploads the single-file `nagic-relay.mjs` (~870 KB) artifact on every run.

### Option 2: Single-file zero-dependency Node bundle (no full repo on VPS)

Build locally once:

```sh
vp run --filter @t3tools/web build # optional: include hosted NagiCode web UI
vp run build:relay                 # or --no-web for a single ~870 KB file
```

Copy `deploy/relay/dist/nagic-relay.mjs` (and optional `deploy/relay/dist/client/`) to any VPS with Node 22+:

```sh
node nagic-relay.mjs \
  --host 127.0.0.1 \
  --port 8787 \
  --data-dir /var/lib/nagicode-relay \
  --token "<optional-shared-access-token>"
```

### Option 3: Built-in `nagic relay` CLI subcommand

If `nagic` is already installed on the machine:

```sh
NAGIC_RELAY_TOKEN="<optional-shared-access-token>" \
nagic relay --host 127.0.0.1 --port 8787 --data-dir /var/lib/nagicode-relay
```

### Example Caddyfile (single domain, no wildcard DNS needed)

See [`deploy/relay/Caddyfile.example`](../../deploy/relay/Caddyfile.example):

```caddyfile
relay.example.com {
    reverse_proxy 127.0.0.1:8787 {
        flush_interval -1
    }
}
```

By default the relay serves the bundled NagiCode web app at `https://relay.example.com/` (in hosted mode) and proxies each connected host at `https://relay.example.com/r/rt-<routeId>/`.

### Optional wildcard subdomain routing

If your DNS and TLS support `*.relay.example.com`, pass `--subdomain-base relay.example.com` (or `NAGIC_RELAY_SUBDOMAIN_BASE=relay.example.com`) and enable **Subdomain routing** in Settings → Sharing & access so hosts are reachable at `https://rt-<routeId>.relay.example.com/`.

## Deploying behind a CDN (Cloudflare, EdgeOne, CloudFront, ESA)

Single-domain path routing (`/r/rt-<routeId>/`) works directly behind standard HTTPS + WebSocket CDNs with no wildcard proxy required:

- **Enable WebSocket proxying** on your CDN domain.
- **Disable HTML/JS rewriting** (e.g. Cloudflare Rocket Loader, Auto-Minify, Email Obfuscation) for the relay domain so the hosted `<meta name="nagicode-hosted-relay" content="1">` tag and scripts remain untouched.
- **Caching is handled automatically via response headers**: `/assets/*` carries `Cache-Control: public, max-age=31536000, immutable` for edge caching, while `/r/*`, `/relay/*`, and `index.html` emit `CDN-Cache-Control: no-store`, `no-transform`, and `X-Accel-Buffering: no`. Still, avoid forcing "Cache Everything" over `/r/*` or `/relay/*`.
- **Large custom portraits**: Encrypted portrait blobs larger than 2 MiB are automatically uploaded in 2 MiB chunks (`/blobs/:id/chunks/:index` + `/commit`), keeping every request below typical CDN/WAF body limits.
- **Optional origin/CDN split**: To avoid periodic CDN edge restarts on your host's long-lived tunnel (while still serving remote clients through your CDN), enter your direct origin URL in **Relay server URL** and your CDN domain in **Public CDN URL (optional)**.
- **Keepalive & fast recovery**: Both ends send 20–25 s heartbeats with half-open socket detection (50–55 s) and jittered fast reconnect (starting at ~300 ms).

## Connecting hosts, route priority & syncing companions

1. On each host (PC, Mac, or server), open **Settings → Sharing & access → Self-hosted relay**.
2. Enter your relay URL (`https://relay.example.com`), optional access token, enable the relay tunnel, and click **Save relay settings**.
3. Click **Create pairing link** to open or scan a one-time link on your phone, tablet, or browser.
4. **LAN-direct priority with automatic relay fallback**:
   - Hosts advertise both their LAN addresses and their enabled self-hosted relay endpoint to connected clients.
   - The primary path is LAN direct, then a configured public endpoint, then the self-hosted relay. On the relay route, clients can upgrade the RPC stream to a direct WebRTC data channel.
   - On desktop and mobile, clients stay on direct LAN whenever reachable, fall back to the self-hosted relay when LAN cannot connect (away from home), and upgrade back to direct LAN automatically when back on the same network. You can still drag-reorder routes manually in Settings.
5. To sync characters, custom portraits, and memories/diary across multiple hosts:
   - On your first host, click **Generate key** under **Cross-host companion sync** and copy the key.
   - Paste the same sync key into your other hosts and click **Save**.
   - All companion profiles, memories, and custom portrait binaries are encrypted with AES-256-GCM (HKDF-SHA256 derived from your sync key) before leaving each host. The relay only verifies a derived preimage and stores opaque ciphertext.

## Automatic peer connections

The host and client exchange WebRTC descriptions over the authenticated relay WebSocket.
Both try public STUN servers in China (Xiaomi and Bilibili) and overseas (Cloudflare and Google).
These servers see the source IP and UDP port used for discovery. ICE checks which addresses
actually work. The relay continues to carry RPC traffic during negotiation.

Once the direct channel opens, chat, terminal and project file RPCs use it. Keep the relay
running for session control and HTTP traffic, including attachment uploads and downloads.
If UDP is blocked or either app lacks support, the session continues over the relay.
Losing an established peer channel triggers a fresh relay session to avoid replaying commands.
The existing VPS and Worker relays support this exchange without a TURN deployment.
