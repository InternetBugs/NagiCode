[English](./remote-access.md) · [简体中文](./remote-access.zh-CN.md) · **日本語**

# リモートアクセス

コーディングエージェントをホスト PC やサーバーで動かしたまま、スマホ・別のデスクトップアプリ・ブラウザから NagiCode を操作できます。作業中はホストが起動している必要があります。

このフォークではホスト型の T3 Connect アカウントを廃止しています。LAN/Tailscale の直接接続、またはアカウント不要の[セルフホスト Relay](../operations/self-hosted-relay.md)を使って接続します。

## セルフホスト Relay（リモート接続の推奨）

セルフホスト Relay は、サードパーティアカウントやルーターのポート開放なしで、アウトバウンド HTTPS + WebSocket リバーストンネルとエンドツーエンド暗号化済みのコンパニオン同期ボルトを提供します。

1. Cloudflare Workers（[運用ガイド](../operations/self-hosted-relay.md)のワンクリックボタン）、GHCR イメージ `ghcr.io/internetbugs/nagic-relay:latest`、`vp run build:relay`、または `nagic relay` で Relay をデプロイします。
2. ホスト側で **Settings → Sharing & access → Self-hosted relay** を開きます。
3. **Relay server URL**（例: `https://relay.example.com`）と任意の **Access token**（`NAGIC_RELAY_TOKEN` / `--token`）を入力し、トンネルを有効にして **Save relay settings** を押します。
4. **Create pairing link** を押し、スマホ・タブレット・ブラウザで開くか QR を読み取ってペアリングします。

### CDN 分離とパスルーティング

- デフォルトの単一ドメイン・パスルーティング（`/r/rt-<routeId>/`）は、ワイルドカード DNS なしで一般的な HTTPS + WebSocket CDN の背後でも動作します。
- クライアントは CDN 経由で接続させつつ、ホストの長期トンネルはオリジン VPS へ直接張りたい場合は、**Public CDN URL** に CDN ドメインを指定します。
- **Subdomain routing** はワイルドカード DNS と TLS（`*.relay.example.com`）がある場合のみ有効化してください。

### ホスト間のコンパニオン同期

**Settings → Sharing & access → Cross-host companion sync** で最初のホストにて共有同期キーを生成し、他のホストへ同じキーを貼り付けて保存します。プロフィール・記憶・日記・カスタム立ち絵はアップロード前に AES-256-GCM（HKDF-SHA256 で鍵導出）で暗号化されます。2 MiB を超える立ち絵は CDN/WAF 制限を避けるためチャンク分割で送信されます。

具体的なデプロイコマンド、Caddyfile 例、CDN 設定は[セルフホスト Relay 運用ガイド](../operations/self-hosted-relay.md)をご覧ください。

## LAN またはプライベートネットワークでペアリング

- **デスクトップホスト**: **Settings → Sharing & access → Network access** を有効にして再起動し、ワンタイムのペアリングリンクを作成します。
- **CLI ホスト**: `nagic up --lan`（常駐サービス）または `nagic serve --lan`（フォアグラウンド）を実行し、`nagic pair` で QR コードとペアリング URL（`t3code://pair` はデスクトップで開けます）を生成します。
- **セッション期限**: アクティブな間は維持されます。30 日間未使用のセッションは再ペアリングが必要です。

### 経路の優先度とマルチ経路フェイルオーバー

ホストは複数の経路（LAN、Tailscale、VPN、パブリック URL、SSH、セルフホスト Relay）を持てます。クライアントはまず LAN 直接接続を試し、次にパブリック経路、到達できない場合はセルフホスト Relay へフォールバックし、LAN が戻れば自動で直接接続へ復帰します。**Settings → Environments**（**Add route**）で追加・並べ替えできます。

セルフホスト Relay で接続すると、モバイル、デスクトップ、ブラウザーはバックグラウンドでホストとの P2P 直接接続を試みます。両端末は中国国内（Xiaomi、Bilibili）と海外（Cloudflare、Google）の STUN サーバーに公開アドレスを問い合わせます。直接接続に成功すると、チャット、ターミナル、プロジェクトファイルの読み書きが直接通信に切り替わります。接続できない場合は Relay を使い続け、直接接続が切れた場合は Relay 経由で再接続します。セッション管理と添付ファイルの送受信に使うため、Relay は起動したままにしてください。

### Tailscale HTTPS

両端末を [MagicDNS と HTTPS 証明書](https://tailscale.com/docs/how-to/set-up-https-certificates)を有効にした tailnet へ参加させます（Linux では [operator 権限](https://tailscale.com/docs/reference/troubleshooting/linux/linux-operator-permission)を付与）。

- **デスクトップ**: **Settings → Sharing & access → Tailscale HTTPS** を有効にします。WSL のみで使う場合は Windows 側で Tailscale にサインインし、WSL localhost 転送を有効にしてください。
- **CLI**: `nagic serve --tailscale-serve` または `nagic pair --tailscale` を実行します（443 使用時は `--tailscale-serve-port`）。

### 複数ホスト間の負荷分散

2 台以上のホストに接続した Web／デスクトップでは、**Settings → Environments → Load balancing**（クライアント単位）から共有プロジェクトの新規スレッド配置先を **Prefer**、**Normal**、**Less often**、**Manual only** で制御できます。

## デスクトップ管理の SSH

デスクトップの **Settings → Environments → Add environment → SSH** でホストまたはエイリアス（例: `user@example.com`）を入力します。Linux または Apple Silicon macOS の `~/.t3/runtime` にサーバーランタイムを導入・起動し、ポート転送を自動管理します。

- プロバイダー CLI は非対話ログインシェルの `PATH` 上にある必要があります（`ssh user@example.com 'sh -lc "command -v claude codex"'` で確認）。
- 2FA/Duo がある環境では `~/.ssh/config` で SSH `ControlMaster` を有効にし、先にターミナルから接続しておいてください。
- 不要な SSH セッションは **Settings → Sharing & access** または `nagic auth session revoke <id>` で取り消せます。

## リモート環境のブラウザ

ブラウザタブはホスト環境に属するため、どのデバイスからでもエージェントと共有できます。

- **ストリーミングとローカル読み込み**: Web・モバイルはホストから配信し、デスクトップはローカル読み込みしつつ `localhost` 通信だけを **preview tunnel** でホストへ流します。
- **ポート転送（デスクトップ）**: スレッドの **Servers** 一覧またはコマンドパレットの **Forwarded ports** からローカルの `localhost` へ転送できます。
- **このデバイスで開く（モバイル）**: ストリーム中の `localhost` タブで **Open on this device** をタップするか、チャット内のリンクを長押しします。
- **プレビュートンネルの無効化**: ホストの **Settings → Sharing & access → Preview tunnel**（または[管理ポリシー](./managed-policy.md#other-capabilities)）で無効化できます。
- **Linux ホストの初回設定**: Ubuntu 23.10+ や最小構成コンテナでは、ヘッドレス Chromium 用の AppArmor プロファイル・ライブラリ・フォントを導入するため `sudo nagic browser setup` を一度実行してください（root でサーバーを実行しないでください）。

## 別の環境をリンクする

2 台の NagiCode ホストをリンクすると、片方のエージェントからもう一方のスレッドを起動・送信・委譲・管理できます。

1. **Settings → Environments → Linked environments → Link** を開くか、`nagic environment link <address> --pairing-code <code> --access <mode>` を実行します。
2. リンクは既定で片方向（**Also link … back** で双方向）かつ推移しません。30 日間非アクティブで失効し、**Settings → Sharing & access** または **Forget** から解除できます。
3. アイドル状態のスレッドは **Continue on another machine** でリンク先へ移動できます（コミット、未コミット変更、会話コンテキストが移動し、`.env` など無視ファイルは元のマシンに残ります）。

## アクセスの管理・取り消し

ペアリングリンクとアクティブセッションは **Settings → Sharing & access** または `nagic auth --help` で管理できます。

- **スコープ付きトークン**: `nagic pair`、`nagic auth pairing create`、`nagic auth session issue` に `--scope <scope>`（複数指定可）を渡し、`orchestration:read`、`source-control:write`、`filesystem:read`、`filesystem:write`、`terminal:operate`、`relay:configure` などの権限を制限できます。
- ペアリング URL・コード・Relay トークン・コンパニオン同期キーはパスワードと同等に扱い、ログやスクリーンショットへ含めないでください。

## デスクトップをリモコン専用として使う

デスクトップの **Settings → Environments → Local environment** をオフにすると、ローカルサーバーや WSL バックエンドを起動せずリモートホスト専用クライアントとして動作します。

## トラブルシューティング

MCP 接続は[外部エージェント](./outside-agents.md)、`/relay/health` の確認や CDN 設定は[セルフホスト Relay 運用ガイド](../operations/self-hosted-relay.md)を参照してください。
