[English](./README.md) · [简体中文](./README.zh-CN.md) · **日本語**

# NagiCode ユーザーガイド

NagiCode へようこそ。カスタマイズ可能な AI コンパニオンとアカウント不要のセルフホスト Relay に焦点を当てた [T3 Code](https://github.com/pingdotgg/t3code) の非公式フォークです。このガイドでは仕組み・前提条件・各機能ドキュメントへの入口をまとめています。

## NagiCode の仕組み

NagiCode はコーディングエージェント向けのオープンソース操作インターフェースです。お使いの PC やサーバーにインストールされたエージェントを 1 つの高速な UI にまとめ、**デスクトップ**、**Web**（ローカルまたはセルフホスト Relay 経由）、**モバイル**（iOS / Android、ソースからビルド）で利用できます。

![デスクトップ、Web、モバイルの各クライアントがホスト上のサーバーに接続し、そこに導入されたエージェントを駆動。エージェントはプロバイダーへ直接通信する](./images/how-it-works.svg)

### コアコンセプト

- **ホスト（環境）とクライアント**: NagiCode **サーバー**はコードとプロバイダー CLI があるマシン（ノート PC、デスクトップ、ワークステーション、VPS）で動作します。デスクトップアプリ・ブラウザ・スマホは 1 つ以上の環境へ接続する**クライアント**です。
- **単体のハーネスではない**: 既存の Claude Code、Codex、Grok Build、Google Antigravity、OpenCode、Kiro、Pi、Muse Code、fx、Oh My Pi ACP プリセット、および任意の [ACP](./providers-acp.md) エージェントを駆動します。スレッド途中でモデルを切り替えたり、別エージェントへ委譲したりできます。
- **コンパニオン（Companion）**: カスタマイズ可能なキャラクター（イロハ、ハレ、自作キャラクター）が会話状態に応じて反応し、設定したテキスト生成モデルで記憶と日記を保持します。カスタム立ち絵や `2×2` スプライトシート、セルフホスト Relay 経由の E2EE ホスト間同期にも対応します。詳細は [Companion の概要](../../README.ja.md#コンパニオン機能companion) をご覧ください。
- **プロジェクト**: 環境上のフォルダ（単一 Git リポジトリ、[マルチリポジトリ](./multi-repo-projects.md)、または通常フォルダ）を指します。プロジェクトなしの[スクラッチスレッド](./thread-sidebar.md#start-without-a-project)も開始できます。
- **スレッドと Worktree**: タスクごとに**スレッド**を持ちます。メイン作業ツリーで実行するか、**New worktree** で分離された Git ブランチ・作業ディレクトリを作って並列作業できます。
- **権限モード**: 実行前に確認するか（**Supervised**）、ファイル編集を自動承認するか（**Auto-accept edits**）、プロバイダー自動レビュー（**Auto**）か、確認なし（**Full access**）かをスレッド単位で制御します。

## 前提条件と動作イメージ

- **自分のサブスクリプション／API キーを利用**: トークン転売はありません。スレッド開始前に、ホスト側へ**インストール・認証済みのプロバイダーが 1 つ以上**必要です。
- **コードはローカルから直接送信**: コードとプロンプトはホストマシンから選択したプロバイダーへ直接送られます。このフォークではホスト型 T3 Connect アカウントと組み込みプロダクト解析を廃止しています。
- **ホストは起動したままにする**: スマホやリモートブラウザはリモコンです。ホストがスリープまたは停止するとエージェントも一時停止します。常時稼働させる場合は[バックグラウンドサービス](./background-service.md)を利用してください。
- **Git でフル機能を有効化**: ブランチ、Worktree、差分、Pull Request には Git リポジトリ（および PR/Issue 用の認証済み CLI／トークン）が必要です。
- **フロンティアエージェント向け**: 主に最上位コーディングエージェントを想定しています（Ollama などの OpenAI 互換ローカルエンドポイントはタイトル生成等の軽量な[テキスト生成](./text-generation.md)に利用できます）。
- **デバイス設定とサーバー設定**: 外観・キーバインド・保存済み PR ビューはデバイス単位、プロバイダー設定・コンパニオン情報／記憶・スレッドルール・Worktree クリーンアップ・スケジュールタスクは各環境単位で保持されます。

## クイックスタート

1. エージェントを動かすマシンで **NagiCode をビルド・起動**します（[インストールガイド](./install.ja.md)）。
2. [ウェルカムページ](./welcome-page.md)または **Settings → Providers** から**プロバイダーを 1 つ以上設定**します（例: `claude auth login` や `codex login`）。
3. **Settings → Companion** で**コンパニオンをカスタマイズ**するか、チャットから [`nagicode-persona`](../../skills/nagicode-persona/SKILL.md) スキルでキャラと立ち絵を作成します。
4. **プロジェクトを開いてスレッドを開始**します（[スレッドの操作](./thread-sidebar.md)）。
5. **任意 — 他デバイスから接続**: LAN/Tailscale でペアリングするか、独自の[セルフホスト Relay](./remote-access.ja.md)を設定します。

---

## ドキュメント一覧

日本語表記のリンク先は 3 言語対応済み、その他の個別ガイドは現在英語版です。

### はじめに

- [NagiCode のインストール](./install.ja.md) — ソースビルド、ローカルデスクトップパッケージ、`nagic` CLI、プロバイダー設定。
- [ウェルカムページ](./welcome-page.md) — 初回セットアップと既存 Claude/Codex/Pi セッションのインポート。
- [よくある質問（FAQ）](./faq.ja.md) — NagiCode、Companion、プライバシー、セルフホスト Relay、トラブルシューティング。
- [旧バージョンからの移行](./thread-migration.md) — V1 → V2 データベース移行とバックアップ復元。

### 日常のワークフロー

- [スレッドの操作](./thread-sidebar.md) — 開始、スクラッチ、ピン留め、完了、スヌーズ、アーカイブ、サイドチャット。
- [メッセージとコンテキスト](./composer.md) — フォーマット、添付、キュー／ステアリング、`@`、`#`、`/goal`、スタッシュ、巻き戻し。
- [権限モード](./permission-modes.md) — Supervised、Auto-accept edits、Auto、Full access とプロバイダー差異。
- [差分とワークスペースファイル](./diffs.md) — ターン差分、ブランチ比較、コミット、エディター、インラインコメント。
- [ソース管理](./source-control.md) — GitHub、GitLab、Forgejo/Gitea、Bitbucket、Azure DevOps、GitCafe、Cursor Origin、Linear/Jira。
- [アクティビティログ](./activity-log.md) — ツール呼び出し、Zen モード、スクリーンリーダー通知。
- [サブエージェントと委譲](./subagents.md) — 並列委譲とネイティブサブエージェント。
- [ポータブル引き継ぎ](./portable-handoffs.md) — プロバイダー切替・フォーク時のコンテキスト転送。
- [質問への添付](./question-attachments.md) — 質問回答時のファイル・画像添付。
- [ターミナル](./terminal.md) — 統合ターミナル、スクロールバック、カスタムシェル。

### ツールとメディア

- [組み込みブラウザ](./browser.md) — プレビュータブ、プロファイル、ビューポート、要素選択、注釈、録画。
- [ブラウザセッションのインポート](./browser-import.md) — Chrome、Safari、Firefox、Zen、Helium の Cookie 取り込み。
- [デフォルトブラウザとして使用](./default-browser.md) — macOS でリンクと HTML を開く。
- [デバイス](./devices.md) — iOS シミュレーター、Android エミュレーター、実機、SSH デバイス、Simlock。
- [ビジュアル応答と MCP アプリ](./html-renders.md) — インライン HTML 図表／モックと MCP Apps。
- [SnapShots](./snap-shot.md) — ウィンドウキャプチャとアクセシビリティテキストの添付。
- [音声入力](./voice-input.md) — オンデバイス・環境・クラウド音声入力と整形。
- [プロンプトリンク](./prompt-links.md) — 共有可能な下書き・スレッドリンク。

### プロジェクト・自動化・カスタマイズ

- [設定とプロジェクト上書き](./project-settings.md) — スコープ継承、ピン／アーカイブ、Worktree 整理、スケジュール、Webhook。
- [プロジェクト設定（`t3.json`）](./t3-json.md) — リポジトリ設定、セットアップ／終了スクリプト、スキーマ。
- [マルチリポジトリプロジェクト](./multi-repo-projects.md) — 複数リポジトリ、外部フォルダ、サブモジュール。
- [ワークフロー](./workflows.md) — 永続的な多段 TypeScript ワークフロー（Labs）。
- [テキスト生成モデル](./text-generation.md) — タイトル、コミット、PR 説明、音声整形用の高速モデル。
- [MCP サーバーとスキル](./tools.md) — `settings.json` での MCP 追加とスキル非表示。
- [外観とテーマ](./appearance.md) — 組み込みテーマ、カスタム配色／CSS、背景画像、LaTeX、環境テーマ。
- [カスタムフロントエンド](./custom-frontends.md) — 既存デスクトップアプリでのホットリロード。
- [キーバインド](./keybindings.md) — ショートカット、`keybindings.json`、`when` 条件。
- [キーボードフォーカス](./keyboard-focus.md) — フルキーボードナビゲーション。

### プロバイダー

- [Codex](./providers-codex.md) · [Claude](./providers-claude.md) · [Grok Build](./providers-grok.md) · [Antigravity](./providers-antigravity.md) · [OpenCode](./providers-opencode.md) · [Kiro](./providers-kiro.md) · [Pi](./providers-pi.md) · [Muse Code](./providers-muse.md) · [fx](./providers-fx.md) · [ACP プロバイダー](./providers-acp.md)

### リモート・モバイル・連携

- [リモートアクセス](./remote-access.ja.md) — セルフホスト Relay、LAN/Tailscale ペアリング、デスクトップ SSH、マルチ経路フェイルオーバー、負荷分散、リンク環境。
- [セルフホスト Relay 運用ガイド](../operations/self-hosted-relay.md) — Cloudflare Workers、GHCR Docker、単一ファイル `nagic-relay.mjs`、CDN、E2EE コンパニオン同期。
- [モバイル通知](./mobile-notifications.md) — プッシュ通知、iOS Live Activities／ウィジェット、Android Live Updates。
- [ゲストリンク](./guest-links.md) — アカウント不要でスレッドをブラウザ共有。
- [外部エージェント（MCP）](./outside-agents.md) — Claude Code、Codex、ChatGPT、Bot との MCP 接続と `nagic thread`。
- [シークレット](./secrets.md) — 1Password CLI 参照とスレッド内シークレットカード（[サービスアカウント](./secrets-1password-service-account.md) · [Connect](./secrets-1password-connect.md)）。

### 運用・監視・管理

- [バックグラウンドサービス](./background-service.md) — ユーザー常駐サービス、`service.env`、Linux OOM 保護、`nagic doctor`。
- [アップデート](./updating.md) — デスクトップ、サーバー、プロバイダーの更新。
- [利用量と上限](./usage.md) — トークン／コスト追跡、カスタム単価、プール枠、CLIProxyAPI、HTTP 枠取得。
- [メンテナンスと診断](./diagnostics.md) — バックグラウンド設定、スリープ防止、診断 UI、`nagic trace`。
- [CLI リファレンス（`nagic`）](./cli.ja.md) — `nagic` サブコマンド一覧。
- [ローカル診断](./telemetry.md) — 起動クラッシュ、保存済みフィードバック、OTLP 出力。
- [トリアージ](./triage.md) — エージェントによる不具合調査と Issue ドラフト。
- [管理ポリシー](./managed-policy.md) — JSON、macOS プロファイル、Windows GPO／レジストリ設定。
- [オープンソースライセンス](./open-source-licenses.md) — アプリ内でのサードパーティライセンス確認。
