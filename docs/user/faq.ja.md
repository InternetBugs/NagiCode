[English](./faq.md) · [简体中文](./faq.zh-CN.md) · **日本語**

# よくある質問（FAQ）

## NagiCode 自体はエージェントハーネスですか？

いいえ。ハーネスとは Claude Code の Agent SDK や Codex App Server のように、LLM をツール実行・ループ付きのコードエージェントに変える仕組みです。NagiCode はそれらを操作する高速な統合 UI であり、インストール・認証済みのエージェントが少なくとも 1 つ必要です。

Claude Code、Codex、Grok Build、OpenCode、Google Antigravity、Kiro、Pi、Muse Code、fx、Oh My Pi ACP プリセット、および任意の [ACP エージェント](./providers-acp.md)に対応しています。詳細は[プロバイダー設定](./install.ja.md#プロバイダーの設定)をご覧ください。

## 上流の T3 Code との違いは何ですか？

NagiCode は [T3 Code](https://github.com/pingdotgg/t3code) の非公式フォークであり、主に次の点に注力しています。

- **カスタマイズ可能な AI コンパニオン**: イロハのプリセット、12 のライブアニメーション状態、カスタムペルソナ、開始メッセージとリアクション、使用中モデルによる記憶と日記、カスタム立ち絵／`2×2` スプライトシート、`nagicode-persona` スキル。
- **アカウント不要のセルフホスト Relay**: Cloudflare Workers、Docker（`nagic-relay`）、単一ファイルバンドル、`nagic relay` によるリバース HTTP/WS トンネルと E2EE コンパニオン同期ボルト。
- **ホスト型アカウントと解析の廃止**: 上流の T3 Connect サインインおよび組み込みプロダクト解析を削除しています。
- **CLI コマンド名**: サーバー CLI として `nagic` を使用します（互換性のため `~/.t3/userdata`、`t3.json`、`T3CODE_*` は維持）。

## NagiCode の料金はかかりますか？

無料です。ソースコードは MIT ライセンスで公開されています。費用が発生するのはご自身のモデル／エージェントの契約料と、Relay を運用する場合のインフラ費（個人用途なら Cloudflare Workers の無料プランで足ります）だけです。

## フォークや再配布はできますか？

ソースコードは [MIT License](../../LICENSE) の範囲で可能です。ただし MIT ライセンスが対象とするのは**ソースコードのみ**です。

- 上流の **T3 Code** の名称・ロゴ・ブランドは T3 Tools, Inc. に帰属します。[TRADEMARK.md](../../TRADEMARK.md) を参照してください。
- 組み込みの**棗イロハ**の立ち絵は『ブルーアーカイブ』（© NEXON Games Co., Ltd.）のファンアートであり、MIT ライセンス対象外です。[NOTICE.md](../../apps/web/src/components/companion/iroha/NOTICE.md) を参照してください。

## コンパニオン（Companion）FAQ

### 組み込みのイロハを別キャラや別画像に変更できますか？

はい。**Settings → Companion** でキャラクター切り替えや **New character** での新規作成ができ、12 状態（`idle`、`thinking`、`reading`、`coding`、`searching`、`running`、`waiting`、`success`、`failed`、`happy`、`sleepy`、`sleeping`）ごとに立ち絵をアップロードできます。同梱の [`nagicode-persona`](../../skills/nagicode-persona/SKILL.md) スキルを使って、エージェントにキャラ設計と立ち絵生成・適用を任せることも可能です。

### 組み込みイロハ素材の著作権はどうなっていますか？

`apps/web/src/components/companion/iroha/` の素材は『ブルーアーカイブ』（_Blue Archive_、© NEXON Games Co., Ltd. および各権利者）の棗イロハを描いた AI 生成ファンアートです。MIT ライセンスの対象では**ありません**。詳細は [NOTICE.md](../../apps/web/src/components/companion/iroha/NOTICE.md) をご覧ください。

### カスタム立ち絵の対応形式とサイズ上限は？

各アクションにつき PNG、JPEG、WebP、GIF、MP4、WebM を最大 **16 MiB** までアップロードでき、任意の静止ポスター（PNG/JPEG/WebP、最大 **1 MiB**）を付けられます。動画なしでも 4 等分の `2×2` スプライトシートで軽量アニメーションが使えます。

### 記憶や日記のプライバシーとトークン消費はどうなりますか？

記憶・日記はホスト環境に保存され、**現在会話で使用しているモデル**で抽出・想起されるため、別 API キーや外部ベクトル DB は不要です。そのためプロフィールと記憶処理は選択中モデルの通常利用枠に計上されます。**Settings → Companion → Memories and diary** で 1 日の回数・トークン上限（既定: **20 回 / 40,000 トークン**、どちらかを `0` にするとローカルのみ）、自動記録のオン／オフ、おやすみ時間を制御できます。

### ホスト間の同期キーはどう動きますか？

**Settings → Sharing & access → Cross-host companion sync** で 1 台のホストにて共有キーを生成し、同じ Relay を使う他ホストへ貼り付けて保存します。プロフィール・記憶・日記・カスタム立ち絵は送信前にローカルで **AES-256-GCM**（HKDF-SHA256 導出鍵）暗号化されます。Relay が保持するのは暗号文とルーティング用プリイメージのみなので、キーを紛失すると復号できません。

## リモートやスマホから使うには？

ホスト（PC・サーバー・VPS）で NagiCode を起動し、LAN/Tailscale または独自の[セルフホスト Relay](./remote-access.ja.md)経由で接続します。モバイルクライアントは `apps/mobile` にありソースからビルドします。スマホはリモコンなのでホストを起動したままにしてください。

## コードは第三者の NagiCode サーバーへ送られますか？

いいえ。コードとプロンプトはホストから選択したプロバイダーへ直接送られます。リモート通信も LAN/Tailscale またはご自身の Relay のみを経由します。このビルドに組み込みプロダクト解析やクラッシュ送信はありません（[ローカル診断](./telemetry.md)参照）。

## サブスクリプションの代わりに API キーや OpenRouter は使えますか？

はい。**Settings → Providers** から別インスタンスを追加し、環境変数とエンドポイントを設定すれば既存サブスクリプションに影響せず併用できます。[Claude の OpenRouter 設定](./providers-claude.md#openrouter-and-local-routers)および[プロバイダー設定](./install.ja.md#プロバイダーの設定)を参照してください。

## 同じプロバイダーで複数アカウントを追加できますか？

仕事用／個人用などの個別アカウント追加に対応しています（[Codex](./providers-codex.md#use-multiple-accounts)、[Claude](./providers-claude.md#multiple-accounts-and-presets)）。[CLIProxyAPI](https://github.com/router-for-me/CLIProxyAPI) などの外部プールは Usage で合算枠を確認できます（[ハブ接続](./usage.md#connect-a-cliproxyapi-hub)）。

## ローカルモデルに対応していますか？

NagiCode はフロンティアコーディングエージェント向けです。Ollama などの OpenAI 互換ローカルエンドポイントはタイトル生成などの軽量な[テキスト生成](./text-generation.md)に利用できます。

## Worktree がディスクを圧迫したらどうすればいいですか？

**Settings → Worktrees → Cleanup** で自動削除を有効にするか、**Delete now** を実行してください。[ストレージ整理](./project-settings.md#storage-cleanup)を参照。

## 音声入力はありますか？

はい。iOS、Android、macOS 26+ デスクトップではオンデバイス音声認識に対応し、Web／デスクトップ／モバイルはペアリング環境経由でも利用できます。[音声入力](./voice-input.md)を参照。

## Windows・macOS・Linux で動きますか？

3 プラットフォームすべてでソース起動およびローカルデスクトップビルド（`NagiCode (Beta)`）が可能です。Windows では WSL 内での実行にも対応しています。[インストールガイド](./install.ja.md)を参照。

## インストール済みのプロバイダーが表示されないのはなぜですか？

多くの場合、**サーバー側マシン**で CLI が未導入・未サインイン、または `PATH` に含まれていない（バージョンマネージャー利用時など）のが原因です。ホスト上で `codex login` や `claude auth login` を実行し、必要に応じて **Settings → Providers** で **Binary path** を指定してください。
