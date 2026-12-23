<p align="center">
  <img src="./assets/prod/nagicode.svg" width="80" height="80" alt="NagiCode" />
</p>

<h1 align="center">NagiCode</h1>

<p align="center">カスタマイズ可能な AI コンパニオンと、アカウント不要のセルフホスト Relay を中心に構築された <a href="https://github.com/pingdotgg/t3code">T3 Code</a> の非公式フォークです。T3 Tools, Inc. とは独立してメンテナンスされています。</p>

<p align="center"><a href="./README.md">English</a> · <a href="./README.zh-CN.md">简体中文</a> · <strong>日本語</strong></p>

<p align="center"><a href="#インストール">ソースからビルド</a> · <a href="./docs/README.ja.md">ドキュメント</a> · <a href="./docs/operations/self-hosted-relay.md">セルフホスト Relay</a></p>

<p align="center">
  <img src="./assets/readme/chat-companion.png" width="960" alt="イロハのコンパニオンを表示した NagiCode のチャット画面" />
</p>

NagiCode は、お使いのマシンにインストール済みのコーディングエージェントを 1 つの高速なインターフェースにまとめ、作業のそばで反応するコンパニオンと一緒に使えるようにします。デスクでスレッドを始め、エージェントの動きに合わせた反応を見ながら作業し、外出先からは独自の Relay 経由でスマホやブラウザから続けられます。

Claude Code、Codex、OpenCode、Grok Build、Google Antigravity、Kiro、Pi、Muse Code、fx、組み込みの Oh My Pi ACP プリセット、および任意の [ACP](./docs/user/providers-acp.md) エージェントに対応しています。

## コンパニオン機能（Companion）

エージェントの状態をスピナーやログだけで見せるのではなく、カスタマイズ可能なキャラクターをワークスペースの中に常駐させられます。

- **イロハのプリセットと 12 のライブ状態。** デフォルトのコンパニオンは会話の状態に応じて `idle`、`thinking`、`reading`、`coding`、`searching`、`running`、`waiting`、`success`、`failed`、`happy`、`sleepy`、`sleeping` を切り替えます。デスクトップ／Web では packed-alpha H.264 `.mp4` ループをハードウェアデコードし、モバイルではネイティブ動画プレーヤーで再生します。
- **カスタムペルソナと口調。** **Settings → Companion** から複数のキャラクターを作成・切り替えできます。プロフィールは 6 項目（`name`、`address`、`personality`、`style`、`background`、`instructions`）、開始メッセージは 6 種類（`project`、`noProject`、`scratch`、`sleepy`、`sleeping`、`reminder`）、さらにチャット内のリアクション用スロット 5 種類（`working`、`success`、`failed`、`happy`、`idle`）を備えています。
- **現在のモデルを使う記憶と日記。** 記憶や日記の抽出・想起は会話で使っているモデルをそのまま利用するため、追加の API キーやベクトルデータベースは不要です。自動記録、おやすみ時間、休憩リマインダー、ロック／お気に入り、1 日あたりの呼び出し回数・トークン上限（デフォルト: 20 回 / 40,000 トークン。どちらかを `0` にするとローカルのみ）を調整できます。
- **エージェントにキャラ設定と立ち絵を任せる。** 同梱の [`nagicode-persona`](./skills/nagicode-persona/SKILL.md) スキルと MCP ツール（`nagicode_persona_skill`、`nagicode_persona_create`、`nagicode_portrait_set`）により、チャットから直接ペルソナを作成し、静止画・アニメーション立ち絵の生成と適用を行えます。
- **立ち絵のカスタムアップロード。** 各アクションに最大 16 MiB の PNG、JPEG、WebP、GIF、MP4、WebM を設定できます。静止ポスター（PNG/JPEG/WebP、最大 1 MiB）や軽量アニメーション用の `2×2` スプライトシートにも対応しています。
- **ホスト間のエンドツーエンド暗号化同期。** プロフィール、記憶、日記、カスタム立ち絵を複数マシン間で同期できます。データは各ホストを出る前に AES-256-GCM（共有同期キーから HKDF-SHA256 で鍵導出）で暗号化され、2 MiB を超える立ち絵は CDN/WAF 制限に収まるようチャンク分割でアップロードされます。

<p align="center">
  <img src="./assets/readme/companion-settings.png" width="900" alt="プロフィール、立ち絵とレイアウト、記憶と日記、ホスト間同期を備えた NagiCode の Companion 設定画面" />
</p>

組み込みの棗イロハの立ち絵はファンアート素材です。詳細は[ライセンス・商標・アートワーク表記](#ライセンストレードマークアートワーク表記)および [NOTICE.md](./apps/web/src/components/companion/iroha/NOTICE.md) をご覧ください。

## コンパニオン以外の主な特徴

- **自分のサブスクリプションをそのまま活用。** トークンの転売は行わず、マシンに認証済みのエージェント CLI とサブスクリプションを直接駆動します。
- **複数エージェントを 1 か所で。** スレッドの途中でモデルを切り替えたり、ACP エージェント（Oh My Pi プリセット含む）を動かしたり、エージェント間でタスクを委譲したりできます。
- **デスクトップ・Web・モバイル。** 1 つのサーバーでデスクトップアプリ、ローカル／ホスト型 Web UI、React Native モバイルアプリに同じスレッドとコンパニオン状態を配信します。
- **Git を標準統合。** スレッドごとに分離された Worktree で作業し、差分の確認、コミット、プッシュ、Pull Request の作成まで完結できます。
- **ローカルファースト・ホスト型アカウント不要。** このフォークでは上流の T3 Connect サインインおよび組み込みプロダクト解析を廃止しています。LAN/Tailscale の直接接続または独自の Relay で接続します。
- **11 言語に対応。** 英語、簡体字中国語、日本語、韓国語、ドイツ語、スペイン語、フランス語、ポーランド語、ブラジルポルトガル語、ロシア語、スウェーデン語にローカライズされています。

## セルフホスト Relay

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/InternetBugs/NagiCode/tree/main/deploy/relay-worker)

アカウント不要の Relay をデプロイし、HTTP/WebSocket のリバーストンネルとエンドツーエンド暗号化済みのコンパニオン同期ボルトを自前で運用できます。

| 方法                     | 向いている用途                 | 詳細                                                                                                                                                      |
| ------------------------ | ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Cloudflare Workers**   | サーバーレス・ワンクリック導入 | デプロイ画面で `NAGIC_RELAY_TOKEN`（32 文字以上）を設定します。2 つの SQLite Durable Object クラスを利用します。[ガイド](./deploy/relay-worker/README.md) |
| **GHCR Docker イメージ** | VPS／自宅サーバー（推奨）      | マルチアーキテクチャの `node:22-alpine` イメージ（`ghcr.io/internetbugs/nagic-relay:latest`、`node_modules` なし）。                                      |
| **単一ファイルバンドル** | Node 22+ のみの最小 VPS        | `vp run build:relay` で `deploy/relay/dist/nagic-relay.mjs` を生成します。                                                                                |
| **`nagic relay` CLI**    | `nagic` 導入済みホスト         | `--host`、`--port`、`--data-dir`、`--token` に対応した組み込みサブコマンドです。                                                                          |

クライアントはまず LAN 直接接続を優先し、到達できない場合にセルフホスト Relay へフォールバックし、同じネットワークに戻ると自動で直接接続へ復帰します。パスルーティング（`/r/rt-<routeId>/`）により、ワイルドカード DNS なしで一般的な HTTPS + WebSocket CDN 背後でも動作します。デプロイと CDN 設定の詳細は[セルフホスト Relay 運用ガイド](./docs/operations/self-hosted-relay.md)を参照してください。

<p align="center">
  <img src="./assets/readme/self-hosted-relay.png" width="900" alt="セルフホスト Relay とホスト間コンパニオン同期を示す NagiCode の Sharing and access 設定画面" />
</p>

## インストール

現在 NagiCode はソースコードでのみ提供しています（公式のビルド済みインストーラー、npm パッケージ、アプリストア配信は未公開です）。

### 前提条件

- [Vite+](https://viteplus.dev/guide/)（`vp`）
- Node.js `^22.16`、`^23.11`、または `>=24.10`
- インストール・サインイン済みのコーディングエージェント 1 つ以上（例: `claude auth login` や `codex login`）

### ソースから起動

```bash
git clone https://github.com/InternetBugs/NagiCode.git
cd NagiCode
vp i
vp run dev
```

Windows では長いパスを有効にしてクローンしてください。

```powershell
git clone -c core.longpaths=true https://github.com/InternetBugs/NagiCode.git
```

dev ランナーが出力するペアリング URL をブラウザで開きます。起動フラグやポート、`vp run dev:desktop` については[開発ランブック](./docs/operations/00_development.md)をご覧ください。

### ローカルデスクトップビルド

未署名のローカルデスクトップビルド（`NagiCode (Beta)`）は `release/` に出力されます。

| プラットフォーム  | コマンド                    |
| ----------------- | --------------------------- |
| macOS（DMG）      | `vp run dist:desktop:dmg`   |
| Linux（AppImage） | `vp run dist:desktop:linux` |
| Windows（NSIS）   | `vp run dist:desktop:win`   |

各プラットフォームのビルド要件（Rust、ネイティブツールチェーン、Linux の `libsecret` ヘッダーなど）は[開発ランブック](./docs/operations/00_development.md#desktop-artifacts)を参照してください。

### CLI コマンド名について

このフォークのサーバー CLI コマンド名は **`nagic`** です（例: `nagic`、`nagic serve`、`nagic pair`、`nagic relay`）。互換性のため、一部の内部パス・設定ファイル・環境変数には `~/.t3/userdata`、`t3.json`、`T3CODE_*` など上流の名称が残っています。詳細は [CLI リファレンス](./docs/user/cli.ja.md)をご覧ください。

## ドキュメント

- [ユーザーガイドと目次](./docs/user/README.ja.md)
- [インストールと初回起動](./docs/user/install.ja.md)
- [リモートアクセスとセルフホスト Relay](./docs/user/remote-access.ja.md)
- [CLI リファレンス（`nagic`）](./docs/user/cli.ja.md)
- [よくある質問（FAQ）](./docs/user/faq.ja.md)
- [ACP プロバイダー](./docs/user/providers-acp.md)
- [セルフホスト Relay 運用ガイド](./docs/operations/self-hosted-relay.md)
- [ドキュメント一覧](./docs/README.ja.md)

## コントリビューション

NagiCode に関する Issue と Pull Request は [InternetBugs/NagiCode](https://github.com/InternetBugs/NagiCode) へお願いします。

- Pull Request を作成する前に [CONTRIBUTING.md](./CONTRIBUTING.md) をお読みください。
- ローカルビルドと検証手順は[開発ランブック](./docs/operations/00_development.md#first-checkout)を参照してください。
- サーバー・クライアント・プロバイダーの構成は[アーキテクチャ概要](./docs/internals/01_architecture.md)で確認できます。

## ライセンス・トレードマーク・アートワーク表記

- **ソースコード:** [MIT License](./LICENSE) の下で提供されます。
- **商標と非公式フォーク表記:** NagiCode は [T3 Code](https://github.com/pingdotgg/t3code) のソースコードに基づく非公式フォークであり、T3 Tools, Inc. との提携・承認・保守関係はありません。MIT ライセンスはソースコードのみを対象とし、T3 Tools, Inc. の商標、名称、ロゴ、ブランド資産への権利は付与されません。詳細は [TRADEMARK.md](./TRADEMARK.md) をご覧ください。
- **組み込みコンパニオン素材:** `apps/web/src/components/companion/iroha/` に含まれる棗イロハの立ち絵は『ブルーアーカイブ』（_Blue Archive_、© NEXON Games Co., Ltd. および各権利者）のキャラクターです。packed-alpha MP4 アニメーションおよび WebP 静止画は AI 生成のファンアートであり、MIT ライセンスの対象外です。詳細は [NOTICE.md](./apps/web/src/components/companion/iroha/NOTICE.md) をご覧ください。
