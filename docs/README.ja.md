[English](./README.md) · [简体中文](./README.zh-CN.md) · **日本語**

# NagiCode ドキュメント

NagiCode は、カスタマイズ可能な AI コンパニオンとアカウント不要のセルフホスト Relay に注力した [T3 Code](https://github.com/pingdotgg/t3code) の非公式フォークです。

## NagiCode を使う

初めて NagiCode を使う場合は、**[ユーザーガイドと目次](./user/README.ja.md)** から仕組み・前提条件・全ガイド一覧を確認してください。

### 基本

- [NagiCode のインストール](./user/install.ja.md) · [ウェルカムページ](./user/welcome-page.md) · [FAQ](./user/faq.ja.md)
- [スレッドの操作](./user/thread-sidebar.md) · [メッセージとコンテキスト](./user/composer.md) · [権限モード](./user/permission-modes.md)
- [差分とワークスペースファイル](./user/diffs.md) · [ソース管理](./user/source-control.md) · [サブエージェントと委譲](./user/subagents.md)
- [設定とプロジェクト上書き](./user/project-settings.md) · [プロジェクト設定（`t3.json`）](./user/t3-json.md) · [マルチリポジトリプロジェクト](./user/multi-repo-projects.md)

### コンパニオン機能（Companion）

- [Companion の概要](../README.ja.md#コンパニオン機能companion) · [`nagicode-persona` スキル](../skills/nagicode-persona/SKILL.md) · [組み込みイロハ素材の表記](../apps/web/src/components/companion/iroha/NOTICE.md)

### ワークスペースツール・自動化

- [組み込みブラウザ](./user/browser.md)（[セッションのインポート](./user/browser-import.md) · [デフォルトブラウザ](./user/default-browser.md)） · [デバイス](./user/devices.md)
- [ターミナル](./user/terminal.md) · [ビジュアル応答と MCP アプリ](./user/html-renders.md) · [SnapShots](./user/snap-shot.md) · [音声入力](./user/voice-input.md)
- [ワークフロー](./user/workflows.md) · [テキスト生成モデル](./user/text-generation.md) · [プロンプトリンク](./user/prompt-links.md) · [MCP サーバーとスキル](./user/tools.md)
- [アクティビティログ](./user/activity-log.md) · [外観とテーマ](./user/appearance.md) · [キーバインド](./user/keybindings.md) · [キーボードフォーカス](./user/keyboard-focus.md)

### リモート・セキュリティ・運用

- [リモートアクセス](./user/remote-access.ja.md) · [セルフホスト Relay 運用ガイド](./operations/self-hosted-relay.md) · [Cloudflare Workers Relay](../deploy/relay-worker/README.md)
- [モバイル通知](./user/mobile-notifications.md) · [ゲストリンク](./user/guest-links.md)
- [外部エージェント（MCP）](./user/outside-agents.md) · [シークレット](./user/secrets.md)（[1Password サービスアカウント](./user/secrets-1password-service-account.md) · [1Password Connect](./user/secrets-1password-connect.md)）
- [バックグラウンドサービス](./user/background-service.md) · [アップデート](./user/updating.md) · [利用量と上限](./user/usage.md) · [メンテナンスと診断](./user/diagnostics.md)
- [CLI リファレンス（`nagic`）](./user/cli.ja.md) · [ローカル診断](./user/telemetry.md) · [管理ポリシー](./user/managed-policy.md) · [トリアージ](./user/triage.md) · [V1 移行](./user/thread-migration.md) · [ポータブル引き継ぎ](./user/portable-handoffs.md) · [質問への添付](./user/question-attachments.md) · [オープンソースライセンス](./user/open-source-licenses.md)

### プロバイダー

[Codex](./user/providers-codex.md) · [Claude](./user/providers-claude.md) · [Grok Build](./user/providers-grok.md) · [Antigravity](./user/providers-antigravity.md) · [OpenCode](./user/providers-opencode.md) · [Kiro](./user/providers-kiro.md) · [Pi](./user/providers-pi.md) · [Muse Code](./user/providers-muse.md) · [fx](./user/providers-fx.md) · [ACP プロバイダー](./user/providers-acp.md)

---

## NagiCode の開発

[開発ランブック](./operations/00_development.md)、[コントリビューション方針](../CONTRIBUTING.md)、[商標ポリシー](../TRADEMARK.md)から始めてください。

内部ドキュメントはコードだけでは分かりにくい設計判断・信頼境界・規約を保持します。追記前に[ドキュメント規約](../AGENTS.md#documentation)を確認してください。

### 内部ドキュメント（推奨順）

- [00 · 用語集](./internals/00_glossary.md)
- [01 · アーキテクチャ](./internals/01_architecture.md)
- [02 · Effect サービス](./internals/02_effect-services.md)
- [03 · プロバイダー](./internals/03_providers.md)
- [04 · 環境認証](./internals/04_environment-auth.md)
- [05 · リモート環境](./internals/05_remote.md)
- [07 · サーバー更新](./internals/07_server-updates.md)
- [08 · プロダクト解析](./internals/08_product-analytics.md)
- [09 · 接続ランタイム](./internals/09_connection-runtime.md)
- [10 · Web UI](./internals/10_web-ui.md)
- [11 · モバイルレイアウト](./internals/11_mobile-layout.md)
- [12 · モバイルナビゲーション](./internals/12_mobile-navigation.md)
- [13 · モバイル開発ライフサイクル](./internals/13_mobile-development.md)
- [14 · UI の翻訳（i18n）](./internals/14_i18n.md)
- [15 · テスト](./internals/15_testing.md)
- [16 · パフォーマンス回帰チェック](./internals/16_performance-regressions.md)
- [17 · スクリプト](./internals/17_scripts.md)

### 運用ランブック（英語）

- [00 · 開発とローカルビルド](./operations/00_development.md)
- [01 · Dev container](./operations/01_devcontainer.md)
- [03 · リリース](./operations/03_release.md)
- [04 · オブザーバビリティ](./operations/04_observability.md)
- [セルフホスト Relay とコンパニオン同期](./operations/self-hosted-relay.md)
