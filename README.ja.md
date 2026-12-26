<p align="center">
  <a href="./README.md">English</a> · <a href="./README.zh-CN.md">简体中文</a> · <strong>日本語</strong>
</p>

<h1 align="center">
  <a name="nagicode"></a>
  <img src="./assets/readme/nagicode.webp" width="100%" alt="NagiCode" />
</h1>

<p align="center">
  <strong>いつも話しているパートナーと、一緒にコードを書こう。</strong><br />
  デスクトップ、Web、iOS・Android に対応したオープンソースの AI 開発ワークスペース。<br />
  <a href="https://github.com/pingdotgg/t3code">T3 Code</a> をベースにしたコミュニティ保守の非公式フォークとして、カスタム可能なコンパニオン、記憶と日記、ブラウザーサイドパネル、アカウント不要のセルフホスト Relay を備えています。
</p>

<p align="center">
  <a href="https://github.com/InternetBugs/NagiCode/releases"><img src="https://img.shields.io/github/v/release/InternetBugs/NagiCode?include_prereleases&style=flat-square&label=release&color=2563eb" alt="最新リリース" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/github/license/InternetBugs/NagiCode?style=flat-square&color=0f766e" alt="MIT License" /></a>
  <a href="https://internetbugs.github.io/NagiCode/"><img src="https://img.shields.io/badge/website-nagicode-0ea5e9?style=flat-square" alt="Web サイト" /></a>
</p>

<p align="center">
  <a href="https://internetbugs.github.io/NagiCode/"><strong>Web サイト</strong></a> ·
  <a href="https://github.com/InternetBugs/NagiCode/releases"><strong>ダウンロード</strong></a> ·
  <a href="#quick-start">クイックスタート</a> ·
  <a href="./docs/README.ja.md">ガイド</a>
</p>

<p align="center">
  <img src="./assets/readme/hero-devices.webp" width="100%" alt="デスクトップ版（イロハとバグ修正）とモバイル版（ハレの画面）を並べた NagiCode のマルチプラットフォーム表示" />
</p>

NagiCode は手元のパソコンに導入済みのコーディングエージェントを一つの軽快な画面で操り、好みのパートナーと一緒に開発できる環境です。デスクで始めたスレッドを、そのままスマートフォンで引き継げます。

## 主な特徴

- **手持ちの契約とエージェントをそのまま活用。** Claude Code、Codex、OpenCode、Grok Build、Google Antigravity、Kiro、Pi、Muse Code、fx、さらに [ACP](./docs/user/providers-acp.md) 対応エージェントを直接動かせます。トークンの再販はありません。
- **そばで支えるコンパニオン。** 組み込みキャラクターのほか、[自作キャラクター](#create-a-character)の性格・立ち絵・呼び方も自由に設定でき、メインパートナーとサブエージェントの分担にも対応します。
- **記憶と日記。** あなたの好みやプロジェクトのルールを覚え、その日の開発を振り返る日記を残せます（プライベート会話や 1 日の利用上限も設定可能）。
- **実用的な開発ワークフロー。** 分離された [Git ワークツリー](./docs/user/thread-sidebar.md)、[差分への行コメント](./docs/user/diffs.md)、統合[ターミナル](./docs/user/terminal.md)、内蔵[プレビューブラウザー](./docs/user/browser.md)、Chrome / Edge サイドパネル（Nagi Browser）を統合しています。
- **デスクトップ・Web・iOS・Android 同期。** ホスト PC 1 台で動かし、すべての端末から同じスレッド、承認操作、仲間との分担をリアルタイムに続けられます。
- **アカウント不要のセルフホスト Relay。** LAN や Tailscale に加え、自前の Relay で外出先から安全に接続でき、複数 PC 間でキャラクターや記憶・日記を暗号化同期できます。

<a name="companion"></a>
<a name="コンパニオン機能companion"></a>
<a name="create-a-character"></a>
<a name="diary"></a>

## コンパニオンと日記

**設定 → Companion**（またはチャットから [`nagicode-persona`](./skills/nagicode-persona/SKILL.md) スキル）で、パートナーの口調・呼び方・チャットやデスクトップ表示の立ち絵をカスタマイズできます。[タスクの委任](./docs/user/subagents.md)に対応したエージェントなら、**メインパートナー**と**サブエージェント**で実装・テスト・レビューを分担できます。

自動記憶と日記は指定した[テキスト生成モデル](./docs/user/text-generation.md)で動作し、スレッド単位の**プライベート会話**、プロジェクト除外、日次上限の調整に対応します。

<p align="center">
  <img src="./assets/readme/diary.png" width="760" alt="その日の修正を振り返るコンパニオンの日記とカレンダー画面" />
</p>

<a name="mobile"></a>
<a name="relay"></a>
<a name="self-hosted-relay"></a>
<a name="セルフホスト-relay"></a>

## モバイルとセルフホスト Relay

パソコンの **設定 → 共有とアクセス** からペアリングリンクを作成すれば、同じネットワークや Tailscale 経由でスマホ・ブラウザーからすぐ接続できます。複数マシンを SSH や環境リンクで結んで委任することも可能です。詳しくは[リモート接続ガイド](./docs/user/remote-access.ja.md)をご覧ください。

外出先からの接続や複数 PC 間の暗号化同期には、[Cloudflare Workers](./deploy/relay-worker/README.md)（[ワンクリックデプロイ](https://deploy.workers.cloudflare.com/?url=https://github.com/InternetBugs/NagiCode/tree/main/deploy/relay-worker)）または [Docker Compose](./deploy/relay/docker-compose.yml) で自前の Relay を構築できます。同期データは端末側で暗号化されてから送信されます。詳しくは[セルフホストガイド](./docs/operations/self-hosted-relay.md)を参照してください。

<a name="quick-start"></a>
<a name="install"></a>
<a name="インストール"></a>
<a name="feather"></a>

## クイックスタート

| プラットフォーム             | インストール方法                                                                                                                                                                                                                 |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Windows**（`x64`）         | [インストーラーをダウンロード（`.exe`）](https://github.com/InternetBugs/NagiCode/releases)                                                                                                                                      |
| **macOS**（`Apple Silicon`） | [アプリをダウンロード（`.zip`）](https://github.com/InternetBugs/NagiCode/releases)                                                                                                                                              |
| **Linux**（`x64 CLI`）       | [アーカイブをダウンロード（`.tar.gz`）](https://github.com/InternetBugs/NagiCode/releases) または[ソースから起動](./docs/user/install.ja.md#ソースから起動)                                                                      |
| **Android**（`ARM64`）       | [APK をダウンロード](https://github.com/InternetBugs/NagiCode/releases)                                                                                                                                                          |
| **iOS / iPadOS**             | [未署名 `.ipa`](https://github.com/InternetBugs/NagiCode/releases)、または [Feather 配信元](https://raw.githubusercontent.com/InternetBugs/NagiCode/feather/AltSource.json) を追加してご自身の証明書で署名（プレリリースを含む） |

<p align="center">
  <a href="https://intradeus.github.io/http-protocol-redirector/?r=feather://source/https://raw.githubusercontent.com/InternetBugs/NagiCode/feather/AltSource.json"><img src="./assets/readme/add_to_feather.png" height="44" alt="Feather に追加" /></a>
</p>

リポジトリのあるパソコンで NagiCode を起動し、Claude Code や Codex など 1 つ以上のエージェントにログインしたら、プロジェクトを開いてスレッドを始めます。

<details>
<summary>Web 版またはデスクトップ版をソースから起動する</summary>

Git と [Vite+](https://viteplus.dev/guide/)（[package.json](./package.json) 指定の Node.js を用意します）をインストールしてください。Windows では先頭のコマンドを `git clone -c core.longpaths=true https://github.com/InternetBugs/NagiCode.git` に置き換えます。

```sh
git clone https://github.com/InternetBugs/NagiCode.git
cd NagiCode
vp i
vp run dev
```

ターミナルに表示された**ペアリング URL 全体**を開きます。デスクトップ版は最後のコマンドを `vp run dev:desktop` に置き換えてください。関連リンク：[インストールガイド](./docs/user/install.ja.md) · [CLI リファレンス（`nagic`）](./docs/user/cli.ja.md) · [モバイル版のソースビルド](./apps/mobile/README.md)。

</details>

## ドキュメントとコントリビューション

- [ユーザーガイドと目次](./docs/user/README.ja.md) · [インストールと初回起動](./docs/user/install.ja.md) · [ACP とプロバイダー](./docs/user/providers-acp.md) · [リモート接続](./docs/user/remote-access.ja.md) · [FAQ](./docs/user/faq.ja.md)
- [貢献ガイド](./CONTRIBUTING.md) · [ローカルビルドと検証](./docs/operations/00_development.md#first-checkout) · [アーキテクチャの概要](./docs/internals/01_architecture.md)

[T3 Code](https://github.com/pingdotgg/t3code) のメンテナーとコントリビューターの皆さまに感謝します。

## ライセンス・商標・アートワーク表記

- **ソースコード:** [MIT License](./LICENSE) の下で提供されます。
- **商標と非公式フォーク表記:** NagiCode は [T3 Code](https://github.com/pingdotgg/t3code) のソースコードに基づくコミュニティ保守の[非公式フォーク](https://github.com/pingdotgg/t3code/commit/96c6ba208955336e6b230b75474db45d8db8ac05)であり、T3 Tools, Inc. との提携・承認・保守関係はありません。MIT ライセンスはソースコードのみを対象とし、T3 Tools, Inc. の商標、名称、ロゴ、ブランド資産への権利は付与されません。詳細は [TRADEMARK.md](./TRADEMARK.md) をご覧ください。
- **コンパニオンの素材:** 組み込みのサンプル表現（棗イロハ、小鈎ハレ、イブキ、マリー）は『ブルーアーカイブ』（© NEXON Games Co., Ltd. および各権利者）のキャラクターによる機能紹介用の非公式二次創作であり、各権利者とは無関係です。これらの二次創作立ち絵およびアニメーションは MIT ライセンスの対象外です。[Iroha 表記](./apps/web/src/components/companion/iroha/NOTICE.md) · [Hare 表記](./apps/web/src/components/companion/hare/NOTICE.md)
