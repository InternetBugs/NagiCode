[English](./install.md) · [简体中文](./install.zh-CN.md) · **日本語**

# NagiCode のインストール

まずはコーディングエージェントを動かすホストマシンに NagiCode を用意してください。

## 前提条件

- [Vite+](https://viteplus.dev/guide/)（`vp`）
- Vite+ が [package.json](../../package.json) で指定された Node.js を使用します。
- スレッド開始前に、インストール・サインイン済みのコーディングエージェント（プロバイダー）を 1 つ以上用意

先に NagiCode を起動してから、[ウェルカムページ](./welcome-page.md)や **Settings → Providers** でプロバイダーを設定することもできます。

## ソースから起動

リポジトリをクローンし、開発モードでサーバーと Web クライアントを起動します。

```bash
git clone https://github.com/InternetBugs/NagiCode.git
cd NagiCode
vp i
vp run dev
```

Windows では `.repos/` を正常にチェックアウトできるよう、長いパスを有効にしてクローンしてください。

```powershell
git clone -c core.longpaths=true https://github.com/InternetBugs/NagiCode.git
```

dev ランナーが表示する完全なペアリング URL をブラウザで開きます（オリジン単体では新規ブラウザを認証できません）。

主な開発コマンド:

| 用途                                | コマンド             |
| ----------------------------------- | -------------------- |
| サーバー + Web クライアント起動     | `vp run dev`         |
| Electron デスクトップアプリ起動     | `vp run dev:desktop` |
| サーバーのみ起動                    | `vp run dev:server`  |
| Web クライアントのみ起動            | `vp run dev:web`     |
| セルフホスト Relay 単一ファイル生成 | `vp run build:relay` |

`--home-dir`、`--no-seed`、ポートオフセット、テスト環境については[開発ランブック](../operations/00_development.md)をご覧ください。

## ローカルデスクトップビルド

未署名のローカルデスクトップビルド（`NagiCode (Beta)`）を `release/` に出力します。

| プラットフォーム  | コマンド                    |
| ----------------- | --------------------------- |
| macOS（DMG）      | `vp run dist:desktop:dmg`   |
| Linux（AppImage） | `vp run dist:desktop:linux` |
| Windows（NSIS）   | `vp run dist:desktop:win`   |

`--arch`、`--signed` やビルド要件（Rust、Windows の Visual Studio Build Tools、macOS の Xcode Command Line Tools、Linux の `libsecret` ヘッダーなど）は[デスクトップ成果物](../operations/00_development.md#desktop-artifacts)を参照してください。

### Windows Subsystem for Linux（WSL）

**Settings → Sharing & access** で WSL ディストリビューションを選ぶと、エージェントとプロジェクトを WSL 内で実行できます（プロバイダー CLI はそのディストリビューション内にインストールしてください）。

## コマンドライン（`nagic`）

このフォークのサーバー CLI バイナリ名は **`nagic`**（`apps/server/dist/bin.mjs`）です。互換性のため、一部の内部パス・設定ファイル・環境変数には `~/.t3/userdata`、`t3.json`、`T3CODE_*` など上流の名称が残っています。

| 用途                                       | コマンド                                                                             |
| ------------------------------------------ | ------------------------------------------------------------------------------------ |
| サーバーを起動してブラウザを開く           | `nagic`（または `nagic ./my-project`）                                               |
| ブラウザを開かずサーバーを起動             | `nagic serve`                                                                        |
| LAN アクセスとバックグラウンドサービス設定 | `nagic up`（[リモートアクセス](./remote-access.ja.md)）                              |
| ペアリングリンク／QR コード生成            | `nagic pair`                                                                         |
| セルフホスト Relay サーバーを起動          | `nagic relay`（[セルフホスト Relay 運用ガイド](../operations/self-hosted-relay.md)） |
| バックグラウンドサービス管理               | `nagic service install`（[バックグラウンドサービス](./background-service.md)）       |
| データベース領域の回収                     | `nagic doctor`（[詳細](./background-service.md#reclaim-database-space)）             |

ソースチェックアウトから直接呼び出す場合は `node apps/server/src/bin.ts <command>` を実行してください。すべてのサブコマンドは [CLI リファレンス](./cli.ja.md)にあります。

## モバイルアプリ

iPhone または iPad で [Feather に追加](https://intradeus.github.io/http-protocol-redirector/?r=feather://source/https://raw.githubusercontent.com/InternetBugs/NagiCode/feather/AltSource.json) をタップし、NagiCode のソースの追加を確認します。NagiCode を選んで IPA をダウンロードし、ご自身の証明書で署名してインストールします。Feather でソースを更新すると、プレリリース版を含む新しいバージョンを確認できます。

Feather が開かない場合は「ソース」で次の URL を手動で追加してください。

```text
https://raw.githubusercontent.com/InternetBugs/NagiCode/feather/AltSource.json
```

React Native モバイルアプリは `apps/mobile` にあります。LAN、Tailscale、または[セルフホスト Relay](./remote-access.ja.md)経由で任意の NagiCode ホストへ接続でき、アクティブなチャット表示中はネイティブ動画プレーヤーでコンパニオンの立ち絵アニメーションを再生します。ローカルビルドとデバイス手順は `apps/mobile/README.md` をご覧ください。

## プロバイダーの設定

**Settings → Providers**（Web またはデスクトップ）を開き、対象環境を選んで使用するプロバイダーを有効にします。インストールとサインインは常に**環境側のマシン**で行います。

| プロバイダー                | インストールと認証                                                                                                                               | ガイド                                    |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------- |
| **Codex**                   | ウェルカムページの **Set up** で [Codex CLI](https://developers.openai.com/codex/cli) を導入してサインイン、または `codex login` を実行。        | [Codex](./providers-codex.md)             |
| **Claude**                  | ウェルカムページの **Set up** で [Claude Code](https://claude.com/product/claude-code) を導入してサインイン、または `claude auth login` を実行。 | [Claude](./providers-claude.md)           |
| **Grok Build**              | 設定から有効にしてサインイン、または `CURSOR_API_KEY` を設定。                                                                                   | [Grok Build](./providers-grok.md)         |
| **Antigravity**             | ウェルカムページの **Set up** で Google CLI（またはマネージドランタイム）を導入し Google でサインイン。                                          | [Antigravity](./providers-antigravity.md) |
| **OpenCode**                | [OpenCode](https://opencode.ai) を導入して `opencode auth login` を実行。                                                                        | [OpenCode](./providers-opencode.md)       |
| **Kiro**                    | [Kiro CLI](https://kiro.dev/docs/cli/) を導入して `kiro-cli login` を実行。                                                                      | [Kiro](./providers-kiro.md)               |
| **Pi**                      | [Pi](./providers-pi.md)（Node.js 22.19+）を導入して `pi` → `/login` を実行。                                                                     | [Pi](./providers-pi.md)                   |
| **Muse Code**               | [Muse Code](https://dev.meta.ai/docs/muse-code) を導入して `muse login` を実行。                                                                 | [Muse Code](./providers-muse.md)          |
| **fx**                      | [fx](https://fx.sh) を導入して `fx login` を実行。                                                                                               | [fx](./providers-fx.md)                   |
| **ACP Registry / Oh My Pi** | **Settings → Providers → Add provider → Show more** から Oh My Pi や GitHub Copilot などを追加。                                                 | [ACP](./providers-acp.md)                 |

- **Binary path**: CLI がサーバーの `PATH` にない場合（バージョンマネージャー使用時など）は、プロバイダー設定の **Binary path** を指定してください。
- **複数インスタンス**: 別アカウント・API キー・カスタムエンドポイント用にインスタンスを追加できます（機密環境変数は sensitive に指定してください）。

### プロバイダー確認のタイムアウト

正常に動作する CLI が起動チェックでタイムアウトする場合は、サーバーの環境変数（または systemd override / `service.env`）で制限時間（ミリ秒）を増やして再起動してください。

```bash
T3CODE_CODEX_PROBE_TIMEOUT_MS=60000 T3CODE_CLAUDE_PROBE_TIMEOUT_MS=60000 nagic serve
```

| プロバイダー | 環境変数                               |
| ------------ | -------------------------------------- |
| Codex        | `T3CODE_CODEX_PROBE_TIMEOUT_MS`        |
| Claude       | `T3CODE_CLAUDE_PROBE_TIMEOUT_MS`       |
| Grok Build   | `T3CODE_CURSOR_PROBE_TIMEOUT_MS`       |
| Antigravity  | `T3CODE_ANTIGRAVITY_PROBE_TIMEOUT_MS`  |
| Kiro         | `T3CODE_KIRO_PROBE_TIMEOUT_MS`         |
| fx           | `T3CODE_FX_PROBE_TIMEOUT_MS`           |
| Pi           | `T3CODE_PI_PROBE_TIMEOUT_MS`           |
| Muse Code    | `T3CODE_MUSE_PROBE_TIMEOUT_MS`         |
| OpenCode     | `T3CODE_OPENCODE_PROBE_TIMEOUT_MS`     |
| ACP Registry | `T3CODE_ACP_REGISTRY_PROBE_TIMEOUT_MS` |

## 次のステップ

- [ユーザーガイド目次](./README.ja.md) — NagiCode の全体像。
- [Companion の概要](../../README.ja.md#コンパニオン機能companion) — キャラクター・立ち絵・記憶・暗号化同期。
- [リモートアクセス](./remote-access.ja.md) — LAN・Tailscale・セルフホスト Relay の設定。
- [スレッドの操作](./thread-sidebar.md) — タスク開始と並列作業の整理。
- [権限モード](./permission-modes.md) — エージェントに確認を求めるタイミングの制御。
