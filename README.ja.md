<p align="center"><a href="./README.md">English</a> · <a href="./README.zh-CN.md">简体中文</a> · <strong>日本語</strong></p>

<h1 align="center">
  <a name="nagicode"></a>
  <img src="./assets/readme/nagicode.webp" width="100%" alt="NagiCode" />
</h1>

<p align="center">
  <strong>いつも話しているパートナーと、一緒にコードを書こう。</strong><br />
  <a href="https://github.com/pingdotgg/t3code">T3 Code</a> をベースにしたオープンソースの AI 開発環境。デスクトップ、Web、<a href="#mobile">iOS・Android</a> に対応しています。
</p>

<p align="center">
  <strong><a href="https://github.com/InternetBugs/NagiCode/releases">ダウンロード</a></strong> &nbsp; · &nbsp; <a href="#quick-start">はじめ方</a> &nbsp; · &nbsp; <a href="./docs/README.ja.md">ガイド</a>
</p>

<p align="center">
  <a href="#development">開発</a> · <a href="#companion">キャラ</a> · <a href="#diary">日記</a> · <a href="#mobile">スマホ</a> · <a href="#relay">Relay</a> · <a href="#faq">FAQ</a>
</p>

<a name="development"></a>

## 💻 開発ワークスペース

[ACP](./docs/user/providers-acp.md) に対応したコーディングエージェントを自由に選べます。[個別のワークツリー](./docs/user/thread-sidebar.md)で並行して作業を進め、スレッドを切り替えて進捗を確認できます。

![タスク一覧、会話、テスト結果、コードの差分を並べた開発画面](./docs/site/assets/bookshelf-workspace.png)

[差分](./docs/user/diffs.md)に行ごとのコメントを付けて、まとめてエージェントに送れます。[ターミナル](./docs/user/terminal.md)でテストを実行し、[ブラウザー](./docs/user/browser.md)で動作を確認できます。

![変更前後のコードを左右に並べ、選択した行にコメントを付ける画面](./docs/site/assets/code-review.webp)

<details>
<summary>エージェントの接続と開発ツール</summary>

**設定 → プロバイダー → プロバイダーを追加 → さらに表示** で ACP レジストリを検索するか、**ローカルの ACP コマンド** を選びます。

[Claude Code](./docs/user/providers-claude.md) · [Codex](./docs/user/providers-codex.md) · [OpenCode](./docs/user/providers-opencode.md) · [Grok Build](./docs/user/providers-grok.md) · [Google Antigravity](./docs/user/providers-antigravity.md) · [Kiro](./docs/user/providers-kiro.md) · [Pi](./docs/user/providers-pi.md) · [Muse Code](./docs/user/providers-muse.md) · [fx](./docs/user/providers-fx.md) · [Oh My Pi / ACP](./docs/user/providers-acp.md)

[スレッドの引き継ぎ](./docs/user/portable-handoffs.md) · [タスクの委任](./docs/user/subagents.md) · [Git と PR](./docs/user/source-control.md)

[複数のリポジトリ](./docs/user/multi-repo-projects.md) · [MCP とスキル](./docs/user/tools.md) · [権限モード](./docs/user/permission-modes.md) · [定期タスク](./docs/user/project-settings.md) · [Workflows (Labs)](./docs/user/workflows.md) · [使用状況](./docs/user/usage.md)

</details>

<details>
<summary>Chrome・Edge のサイドパネルで Nagi Browser を使う</summary>

1. デスクトップアプリの **設定 → Browser** で **外部ブラウザーへのアクセス** をオンにし、**拡張機能のフォルダーを開く** を選びます。
2. `chrome://extensions` または `edge://extensions` でデベロッパーモードを有効にし、展開済みの拡張機能として `manifest.json` のあるフォルダーを読み込みます。
3. 拡張機能のアイコンを押すと、同じパソコンの NagiCode に自動接続します。同時に接続できるブラウザーは一つです。切断するには **外部ブラウザーへのアクセス** をオフにします。

<p align="center">
  <img src="./assets/readme/browser-panel.png" width="246" alt="接続済みのサイドパネルにいるイロハ" />
</p>

</details>

<a name="companion"></a>
<a name="コンパニオン機能companion"></a>

## 🌸 コンパニオンの紹介

チャットの立ち絵からパートナーを選べます。[自分だけのキャラクターを作って](#create-a-character)、呼び方や口調を決めることもできます。

- **メインパートナー** は、あなたと相談しながらコードを書きます。仲間に作業を割り振り、結果を確認してあなたに報告します。
- **サブエージェント** は、実装やテスト、レビューなど、任された作業を終えたらメインパートナーに報告します。

<p align="center">
  <img src="./docs/site/assets/companion-invite.webp" width="336" align="top" alt="メインパートナーの設定と仲間の招待" />
  <img src="./docs/site/assets/companion-tasks.webp" width="336" align="top" alt="担当タスクの確認、個別の停止、完了後の退出" />
</p>

<details>
<summary>仲間と作業を分担するには？</summary>

1. **設定 → Companion → キャラクターの関係** で **サブエージェントのペルソナを有効にする** をオンにします。専門分野や優先モデルも設定できます。
2. スレッド上部のアイコンから **メインにする** を選び、ほかの仲間を **招待** して候補に加えます。
3. [委任](./docs/user/subagents.md)に対応したエージェントを選び、チャットで分担を指定するか、メインパートナーに任せます。招待した仲間がいればその中から、いなければほかの仲間全員から選べます。

</details>

### 役割分担の例

> 以下は『ブルーアーカイブ』の**非公式の二次創作で、機能紹介のみを目的としています**。NagiCode は原作および各権利者とは無関係です。キャラクターの著作権は NEXON Games Co., Ltd. および各権利者に帰属します。

<table align="center">
  <tr>
    <td width="50%" align="center">
      <img src="./apps/web/src/components/companion/iroha/laptop.webp" width="96" alt="棗イロハ" /><br />
      <strong>棗イロハ</strong><br />
      メイン · 進行管理
    </td>
    <td width="50%" align="center">
      <img src="./apps/web/src/components/companion/hare/tablet.webp" width="96" alt="小鈎ハレ" /><br />
      <strong>小鈎ハレ</strong><br />
      サブ · 実装
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="./apps/web/src/components/companion/ibuki/board.webp" width="96" alt="イブキ" /><br />
      <strong>イブキ</strong><br />
      サブ · テスト
    </td>
    <td width="50%" align="center">
      <img src="./apps/web/src/components/companion/mari/book.webp" width="96" alt="マリー" /><br />
      <strong>マリー</strong><br />
      サブ · レビュー
    </td>
  </tr>
</table>

<details>
<summary>チャットとデスクトップでの表示を見る</summary>

<p align="center">
  <img src="./assets/readme/chat-companion.png" width="960" alt="イロハのコンパニオンを表示した NagiCode のチャット画面" />
</p>

**設定 → Companion → Portraits and layout** で「デスクトップの看板娘」をオンにすると、最小化しても作業の進み具合がわかります。

<p align="center"><img src="./assets/readme/desktop-companion.png" width="180" alt="デスクトップで返事を待つイロハ" /></p>

</details>

<a name="create-a-character"></a>

<details>
<summary>キャラクターの作成と呼び方・立ち絵の設定</summary>

**設定 → Companion → 新しいキャラクター** で性格や呼び方を決め、待機中の立ち絵を 1 枚登録します。NagiCode の MCP ツールを使えるエージェントに、チャットで[キャラクター作成スキル](./skills/nagicode-persona/SKILL.md)を使ってもらうこともできます。プリセットを編集した場合は **新しいキャラクターとして保存** を選びます。

<p align="center">
  <img src="./assets/readme/companion-settings.png" width="900" alt="プロフィール、立ち絵とレイアウト、記憶と日記、ホスト間同期を備えた NagiCode の Companion 設定画面" />
</p>

</details>

<a name="diary"></a>

## 📖 記憶と日記

パートナーはあなたの好みやプロジェクトのルールを覚えます。日記を開くと、その日の作業や一緒に決めたことを振り返れます。

<p align="center"><img src="./assets/readme/diary.png" width="640" alt="コンパニオンの日記とカレンダー" /></p>

<details>
<summary>記憶の出典、日記、利用上限を管理する</summary>

**プライベートな会話** では、そのスレッドでの記憶の参照、学習、日記への記録が一時停止します。記憶の自動抽出と日記には[テキスト生成モデル](./docs/user/text-generation.md)を使います。上限の初期値は **1 日 20 リクエスト、40,000 トークン** です。

プロジェクト全体を対象外にしたり、記憶を削除して日記だけを残したりできます。日記の設定で上限を `0` にすると、その項目は無制限になります。自動記録を止めるには **Automatic memory** をオフにします。

![個人の好みとプロジェクトの記憶](./assets/readme/memories.png)

</details>

<a name="quick-start"></a>
<a name="インストール"></a>

## 🚀 クイックスタート

| 端末                    | インストール方法                                                            |
| ----------------------- | --------------------------------------------------------------------------- |
| **Windows**             | [ダウンロード](https://github.com/InternetBugs/NagiCode/releases)（`.exe`） |
| **macOS · Linux · Web** | [ソースから起動](./docs/user/install.ja.md#ソースから起動)                  |
| **Android**             | [APK をダウンロード](https://github.com/InternetBugs/NagiCode/releases)     |
| **iPhone · iPad**       | [Feather でインストール](#feather)（ご自身の署名用証明書が必要です）        |

パソコンで NagiCode を起動し、エージェントにログインして、プロジェクトで新しいスレッドを開きます。

<details>
<summary>Web 版またはデスクトップ版をソースから起動する</summary>

エージェントを動かすパソコンでソースから起動します。Git と [Vite+](https://viteplus.dev/guide/) をインストールしてください。Vite+ が [package.json](./package.json) 指定の Node.js を用意します。

Windows では先頭のコマンドを `git clone -c core.longpaths=true https://github.com/InternetBugs/NagiCode.git` に置き換え、長いパスを有効にしてください。

```sh
git clone https://github.com/InternetBugs/NagiCode.git
cd NagiCode
vp i
vp run dev
```

ターミナルに表示された**ペアリング URL 全体**を開きます。デスクトップ版なら最後のコマンドを `vp run dev:desktop` に置き換えます。

[デスクトップ版のビルド](./docs/operations/00_development.md#desktop-artifacts) · [CLI リファレンス（`nagic`）](./docs/user/cli.ja.md) · [外観と言語](./docs/user/appearance.md)

</details>

<a name="mobile"></a>

## 📱 スマホで開発を続ける

[iOS](#feather)・[Android](https://github.com/InternetBugs/NagiCode/releases) でパソコンと同じスレッドを開き、差分の確認や操作の承認、[仲間の招待や分担](#companion)ができます。

<details>
<summary>スマホのペアリングとリモート接続</summary>

1. パソコンで **設定 → 共有とアクセス** を開き、**ネットワークアクセス** を有効にして NagiCode を再起動します。
2. **ペアリングリンクを作成** を選び、同じネットワークのスマートフォンで QR コードを読み取るか、リンクを開きます。

エージェントが動くパソコンはスリープさせずにおきます。外出先では Tailscale または[セルフホスト Relay](#relay) で接続できます。

- **複数のマシン** は **設定 → 環境** で SSH ホストを追加したり、環境同士をリンクして作業の委任や会話の移動をしたりできます。[リモート接続](./docs/user/remote-access.ja.md)
- [iOS・Android のネイティブアプリをソースからビルドする](./apps/mobile/README.md)

<p align="center">
  <img src="./assets/readme/phone-web.png" width="294" alt="スマホの Web 版でのコンパニオンと会話" />
</p>

</details>

<a name="feather"></a>

iPhone・iPad では [配信元](https://raw.githubusercontent.com/InternetBugs/NagiCode/feather/AltSource.json) を Feather に追加し、ご自身の証明書で署名します。プレリリース版も含まれます。

<p align="center">
  <a href="https://intradeus.github.io/http-protocol-redirector/?r=feather://source/https://raw.githubusercontent.com/InternetBugs/NagiCode/feather/AltSource.json"><img src="./assets/readme/add_to_feather.png" height="60" alt="Feather に追加" /></a>
</p>

<a name="relay"></a>
<a name="セルフホスト-relay"></a>

## ☁️ セルフホスト Relay

自分の Relay 経由でパソコンに接続し、プロフィールや記憶、日記を暗号化して複数のパソコンで同期できます。

<details>
<summary>Relay の構築と接続</summary>

[Workers の手順](./deploy/relay-worker/README.md) · [Docker Compose](./deploy/relay/docker-compose.yml) · [セルフホストガイド](./docs/operations/self-hosted-relay.md)

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/InternetBugs/NagiCode/tree/main/deploy/relay-worker)

1. デプロイ時に `NAGIC_RELAY_TOKEN` に 32 文字以上のランダムな値を設定します。
2. **設定 → 共有とアクセス → Self-hosted relay** に HTTPS の URL と同じ値を入力し、トンネルを有効にして保存します。
3. 別の端末用にペアリングリンクを作成します。ブラウザーとのペアリングには、ホストからビルド済みの Web 版を配信する必要があります。[Workers の手順](./deploy/relay-worker/README.md)

```mermaid
flowchart LR
    client["スマホ・ブラウザー"] <-->|LAN / Tailscale| host["コードとエージェントのある PC"]
    client <-->|HTTPS| relay["自分の Relay"]
    relay <-->|トンネル| host
    host <--> model["モデル提供元"]
```

</details>

<details>
<summary>パソコン間でパートナーを同期する</summary>

別のパソコンでもエージェントを動かす場合は、**共有とアクセス → Cross-host companion sync** を開きます。片方で同期キーを生成し、同じ Relay を使うもう一台に入力します。プロフィール、自作の立ち絵、記憶、日記は各パソコンで暗号化してから送信されます。同期キーと Relay のアクセストークンは別々に管理します。

<p align="center">
  <img src="./assets/readme/self-hosted-relay.png" width="900" alt="セルフホスト Relay とホスト間コンパニオン同期を示す NagiCode の Sharing and access 設定画面" />
</p>

</details>

<a name="faq"></a>

## ❓ よくある質問

<details>
<summary><strong>追加の契約は必要ですか？</strong></summary>

NagiCode はオープンソースです。モデルの利用料金はお手持ちの契約や API キーに基づきます。Relay の運用にはホスティング費用がかかる場合があります。

</details>

<details>
<summary><strong>コードの送信先はどこですか？</strong></summary>

エージェントはホスト上で動作し、必要なコードや会話の内容を選択したモデル提供元に送信します。[ローカル診断](./docs/user/telemetry.md)

</details>

<details>
<summary><strong>インストール済みのエージェントが見つかりません。</strong></summary>

ホスト側で CLI にログインしているか確認してください。サーバーの `PATH` にない場合は、プロバイダー設定の **Binary path** を指定します。 [その他の質問](./docs/user/faq.ja.md)

</details>

<a name="t3-code-との違い"></a>

<details>
<summary>T3 Code との違い</summary>

NagiCode はコミュニティが管理する[非公式フォーク](https://github.com/pingdotgg/t3code/commit/96c6ba208955336e6b230b75474db45d8db8ac05)です。パートナーのカスタマイズや記憶と日記、ブラウザーのサイドパネル、セルフホスト Relay を追加しました。

</details>

## 📚 ドキュメントとコントリビューション

[ユーザーガイドと目次](./docs/user/README.ja.md) · [インストールと初回起動](./docs/user/install.ja.md) · [リモートアクセスとセルフホスト Relay](./docs/user/remote-access.ja.md) · [よくある質問（FAQ）](./docs/user/faq.ja.md)

[InternetBugs/NagiCode](https://github.com/InternetBugs/NagiCode) · [貢献ガイド](./CONTRIBUTING.md) · [ローカルビルドと検証](./docs/operations/00_development.md#first-checkout) · [アーキテクチャの概要](./docs/internals/01_architecture.md)

[T3 Code](https://github.com/pingdotgg/t3code) のメンテナーとコントリビューターの皆さまに感謝します。

<details>
<summary>ライセンス・トレードマーク・アートワーク表記</summary>

- **ソースコード:** [MIT License](./LICENSE) の下で提供されます。
- **商標と非公式フォーク表記:** NagiCode は [T3 Code](https://github.com/pingdotgg/t3code) のソースコードに基づく非公式フォークであり、T3 Tools, Inc. との提携・承認・保守関係はありません。MIT ライセンスはソースコードのみを対象とし、T3 Tools, Inc. の商標、名称、ロゴ、ブランド資産への権利は付与されません。詳細は [TRADEMARK.md](./TRADEMARK.md) をご覧ください。
- **コンパニオンの素材** — 棗イロハ、小鈎ハレ、イブキ、マリーは『ブルーアーカイブ』（© NEXON Games Co., Ltd. および各権利者）のキャラクターです。二次創作の立ち絵とアニメーションは MIT ライセンスの対象外です。 [Iroha](./apps/web/src/components/companion/iroha/NOTICE.md) · [Hare](./apps/web/src/components/companion/hare/NOTICE.md)

</details>

<p align="center">
  <a href="#nagicode">↑ 先頭に戻る</a>
</p>
