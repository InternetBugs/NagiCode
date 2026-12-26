<p align="center"><a href="./README.md">English</a> · <a href="./README.zh-CN.md">简体中文</a> · <strong>日本語</strong></p>

<h1 align="center">
  <a name="nagicode"></a>
  <img src="./assets/readme/nagicode.webp" width="100%" alt="NagiCode" />
</h1>

<p align="center">
  <strong>好きなキャラとコードを書こう。</strong><br />
  <a href="https://github.com/pingdotgg/t3code">T3 Code</a> をベースにしたオープンソースの AI 開発環境。パソコンでもスマホでも、複数のエージェントと一緒に作業できます。
</p>

<p align="center">
  <strong><a href="https://github.com/InternetBugs/NagiCode/releases">ダウンロード</a></strong> &nbsp; · &nbsp; <a href="#quick-start">はじめ方</a> &nbsp; · &nbsp; <a href="./docs/README.ja.md">ガイド</a>
</p>

## NagiCode でできること

**いつも話している[コンパニオン](#companion)と、プロジェクトのコードも一緒に書けます。** どう呼んでもらうかは自分で決められます。「不具合を直す前に再現テストを書く」といった約束も覚えてくれます。

NagiCode では **[ACP（Agent Client Protocol）](./docs/user/providers-acp.md) に対応したコーディングエージェントを自由に選べます**。「7 ページで閉じたのに、どうして 42 ページに戻るの？」と聞くと、コンパニオンは再現テストを書き、同じ題名の本でしおりが混ざる不具合を直して、その経緯を[日記](#diary)に残せます。

パソコンを離れたら、**[iOS・Android アプリ](#mobile)** で同じスレッドを開き、コードの差分を確認したり、承認リクエストに対応したりできます。「前のしおりもまだ使える？」と続けて聞いてみましょう。

<p align="center">
  <a href="#development">開発</a> · <a href="#companion">キャラ</a> · <a href="#diary">日記</a> · <a href="#mobile">スマホ</a> · <a href="#relay">Relay</a> · <a href="#faq">FAQ</a>
</p>

<details>
<summary>ワークスペースとチャット画面を見る</summary>

<p align="center">
  <img src="./assets/readme/chat-companion.png" width="960" alt="イロハのコンパニオンを表示した NagiCode のチャット画面" />
</p>

</details>

<a name="t3-code-との違い"></a>

<details>
<summary>T3 Code との違い</summary>

NagiCode は独自に開発を続けている非公式フォークです。[2026 年 12 月 13 日のフォーク元](https://github.com/pingdotgg/t3code/commit/96c6ba208955336e6b230b75474db45d8db8ac05)と比較しています。

| フォーク時点の T3 Code                                               | NagiCode                                                                     |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| **開発**<br />エージェントの並列実行、Worktree、ターミナル、差分、PR | 同じ開発機能に加え、コンパニオンも進捗を表示                                 |
| **コンパニオン**<br />ワークスペースでエージェントの動作を確認       | 自作キャラクター、デスクトップ表示、記憶、日記                               |
| **ブラウザー**<br />内蔵ブラウザー                                   | 内蔵ブラウザーと Chrome・Edge 用の Nagi Browser サイドパネル                 |
| **リモート接続**<br />直接接続とホスト型の T3 Connect                | 直接接続と任意のセルフホスト Relay。コンパニオンのデータを暗号化して同期可能 |
| **利用状況の分析**<br />プロダクト分析を内蔵                         | ローカル診断を残し、内蔵のプロダクト分析を削除                               |

</details>

<a name="quick-start"></a>
<a name="インストール"></a>

## 🚀 クイックスタート

プロジェクトがあるパソコンで NagiCode を起動します。スマートフォンやタブレットは[ペアリングリンク](#mobile)で接続します。

| 端末                    | インストール方法                                                            |
| ----------------------- | --------------------------------------------------------------------------- |
| **Windows**             | [ダウンロード](https://github.com/InternetBugs/NagiCode/releases)（`.exe`） |
| **macOS · Linux · Web** | [ソースから起動](./docs/user/install.ja.md#ソースから起動)                  |
| **Android**             | [APK をダウンロード](https://github.com/InternetBugs/NagiCode/releases)     |
| **iPhone · iPad**       | [Feather でインストール](#feather)（ご自身の署名用証明書が必要です）        |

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

</details>

ようこそ画面か **設定 → プロバイダー** でエージェントを選び、ログインします。[ACP 対応エージェント](./docs/user/providers-acp.md)を追加するには、**プロバイダーを追加 → さらに表示** からレジストリを検索するか、**ローカルの ACP コマンド** を選びます。

プロジェクトを開き、**新しいスレッド** でモデルを選んだら、次のように聞いてみましょう。

> このプロジェクトのユーザー設定はどこに保存される？ 読み書きするコードと対応するテストを探して。

<details>
<summary>デスクトップ版のビルド、CLI、表示言語</summary>

未署名のローカルデスクトップビルド（`NagiCode (Beta)`）は `release/` に出力されます。

- **macOS（DMG）** — `vp run dist:desktop:dmg`
- **Linux（AppImage）** — `vp run dist:desktop:linux`
- **Windows（NSIS）** — `vp run dist:desktop:win`

各プラットフォームのビルド要件（Rust、ネイティブツールチェーン、Linux の `libsecret` ヘッダーなど）は[開発ランブック](./docs/operations/00_development.md#desktop-artifacts)を参照してください。

### CLI コマンド名について

このフォークのサーバー CLI コマンド名は **`nagic`** です（例: `nagic`、`nagic serve`、`nagic pair`、`nagic relay`）。互換性のため、一部の内部パス・設定ファイル・環境変数には `~/.t3/userdata`、`t3.json`、`T3CODE_*` など上流の名称が残っています。詳細は [CLI リファレンス](./docs/user/cli.ja.md)をご覧ください。

画面表示は日本語、簡体字中国語、英語を含む 11 言語に対応しています。[外観の設定](./docs/user/appearance.md)

</details>

<a name="development"></a>

## 💻 普段の開発に使う

読書アプリ Bookshelf で、同じ題名の本がどちらも 42 ページ目で開いてしまいます。修正とページ範囲のチェックを別々のエージェントに任せてみましょう。

![Bookshelf の二つのタスクと、しおりのキーを題名から ID に変更した差分](./assets/readme/bookmark-diff.png)

<details>
<summary>再現から並行作業、PR 作成までの手順</summary>

1. **不具合を再現する。** 片方は 42 ページ、もう片方は 7 ページで保存します。最初のエージェントに失敗するテストを書いてもらい、しおりの検索に `book.id` を使うよう修正します。
2. **ページの範囲を確認する。** 別のスレッドで **新しいワークツリー** を選び、もう一方のエージェントに最終ページを超えた場合の動作を確認してもらいます。[タスクの委任](./docs/user/subagents.md)
3. **変更をレビューする。** **Diff** で保存と再開の両方に本の ID が使われているか確認し、既存のしおりの移行について行コメントを残します。ターミナルでテストを実行し、ブラウザーで 2 冊を開いてから [PR を作成](./docs/user/source-control.md)します。

</details>

### エージェントと開発ツール

お持ちの契約や API キーでログインします。**設定 → プロバイダー** で複数のアカウントを追加でき、別のプロバイダーに[会話を引き継ぐ](./docs/user/portable-handoffs.md)こともできます。

[Claude Code](./docs/user/providers-claude.md) · [Codex](./docs/user/providers-codex.md) · [OpenCode](./docs/user/providers-opencode.md) · [Grok Build](./docs/user/providers-grok.md) · [Google Antigravity](./docs/user/providers-antigravity.md) · [Kiro](./docs/user/providers-kiro.md) · [Pi](./docs/user/providers-pi.md) · [Muse Code](./docs/user/providers-muse.md) · [fx](./docs/user/providers-fx.md) · [Oh My Pi / ACP](./docs/user/providers-acp.md)

| やりたいこと                     | 使う機能                                                                                                    |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| 変更を確認してテストを実行       | [Diff](./docs/user/diffs.md) · [ターミナル](./docs/user/terminal.md) · [ブラウザー](./docs/user/browser.md) |
| ツールや手順をエージェントに追加 | [MCP / Skills](./docs/user/tools.md) · [権限モード](./docs/user/permission-modes.md)                        |
| 定期チェックや複数の作業を自動化 | [プロジェクト設定](./docs/user/project-settings.md) · [Workflows (Labs)](./docs/user/workflows.md)          |
| トークン使用量と契約の上限を確認 | [使用状況](./docs/user/usage.md)                                                                            |

### 🌐 Nagi Browser

Chrome や Edge でテスト中のページを開いたまま、サイドパネルからエージェントと話せます。タブグループにはコンパニオンの名前と作業状況が表示されます。対象タブに移動して自分で操作し、終わったらエージェントに操作を戻せます。

<details>
<summary>拡張機能の導入手順とサイドパネルを見る</summary>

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

チャットの立ち絵からコンパニオンを選ぶか、[自分だけのキャラクターを作成](#create-a-character)できます。**設定 → Companion → Profile** の **What should I call you?** に希望の呼び方を入力します。プリセットを編集した場合は **新しいキャラクターとして保存** を選びます。

### 仲間と作業を分担するには？

1. **共同作業を有効にする。** **設定 → Companion → キャラクターの関係** で **サブエージェントのペルソナを有効にする** をオンにします。**専門分野とモデル** で一人ずつ得意分野と優先するモデルも設定できます。
2. **メインの担当を決めて仲間を招待する。** スレッド上部のアイコンから **コンパニオンを切り替え** を開きます。しおりの例では、イロハの横の **メインにする** を選び、ハレ、イブキ、マリーの横にある **招待** をそれぞれ押します。
3. **チャットで作業を頼む。** [タスクの委任](./docs/user/subagents.md)に対応したエージェントを選び、メインパートナーに次のように伝えます。

> イロハ、同じ題名の本がしおりを共有してしまう原因を調べて。まずイブキに再現テストを、次にハレに本の ID でしおりを保存・読み込みする修正を頼んでね。最後にマリーに、更新後も以前のしおりが使えるか確認してもらって。イロハはテストを実行して、変更点と結果をまとめてね。

仲間を招待すると、メインパートナーは招待したメンバーの中から担当を選びます。誰も招待していない場合は、ほかのコンパニオン全員の中から得意分野に応じて選べます。

> **以下の 4 人は『ブルーアーカイブ』のキャラクターをもとにした非公式の二次創作で、機能紹介のみを目的としています。** NagiCode は原作および各権利者とは無関係です。キャラクターの著作権は NEXON Games Co., Ltd. および各権利者に帰属します。

<table align="center">
  <tr>
    <td width="26%" align="center"><img src="./apps/web/src/components/companion/iroha/laptop.webp" width="104" alt="棗イロハ" /></td>
    <td width="74%">
      <strong>棗イロハ</strong><br />
      のんびり屋の読書好き。要点をつかむのは得意。<br />
      <strong>原因の調査</strong> &nbsp; なぜ 2 冊の本が同じしおりを使っているのか調べます。
    </td>
  </tr>
  <tr>
    <td width="26%" align="center"><img src="./apps/web/src/components/companion/hare/tablet.webp" width="104" alt="小鈎ハレ" /></td>
    <td width="74%">
      <strong>小鈎ハレ</strong><br />
      仕組みを一つずつひも解く、物静かなエンジニア。<br />
      <strong>コードの修正</strong> &nbsp; しおりの保存と読み込みに本の ID を使うように直します。
    </td>
  </tr>
  <tr>
    <td width="26%" align="center"><img src="./apps/web/src/components/companion/ibuki/board.webp" width="104" alt="イブキ" /></td>
    <td width="74%">
      <strong>イブキ</strong><br />
      絵を描くのが大好き。身近な例で説明してくれます。<br />
      <strong>回帰テスト</strong> &nbsp; 同じ題名の 2 冊を 7 ページと 42 ページで保存し、それぞれの続きから読めることをテストで確かめます。
    </td>
  </tr>
  <tr>
    <td width="26%" align="center"><img src="./apps/web/src/components/companion/mari/book.webp" width="104" alt="マリー" /></td>
    <td width="74%">
      <strong>マリー</strong><br />
      穏やかで、使う人のことを気にかけてくれます。<br />
      <strong>互換性の確認</strong> &nbsp; 更新後も読者が以前のしおりを使えるか確認します。
    </td>
  </tr>
</table>

<details>
<summary>デスクトップ表示と 12 種類の状態</summary>

コードを読んだり、テストを実行したり、返事を待ったりするときに立ち絵が切り替わります。12 種類の状態に対応し、待機中の立ち絵が 1 枚あれば未設定のポーズにも使われます。

デスクトップアプリの **設定 → Companion → Portraits and layout → デスクトップの看板娘** をオンにします。メインウィンドウを最小化すると、立ち絵とタスクの状態が表示されます。ドラッグで移動でき、高さは設定で変更できます。

<p align="center"><img src="./assets/readme/desktop-companion.png" width="180" alt="デスクトップで返事を待つイロハ" /></p>

`idle` · `thinking` · `reading` · `coding` · `searching` · `running` · `waiting` · `success` · `failed` · `happy` · `sleepy` · `sleeping`

</details>

<a name="create-a-character"></a>

### チャットで自分だけのキャラクターを作る

新しいスレッドで NagiCode の MCP ツールを使えるエージェントを選び、[キャラクター作成スキル](./skills/nagicode-persona/SKILL.md)でプロフィールの保存を頼みます。次の例を試してみましょう。

> `nagicode-persona` スキルで、夜勤の司書「ミオ」を作って有効にしてください。私の呼び方は「館長」。技術の話は結論を先に、短い例を一つ添えて。Bookshelf を開いたときとテストが通ったときの台詞を一つずつ用意して。青いカーディガンを着て、真鍮のランプと開いた本をそばに置いた、背景が透明な待機用の立ち絵も生成して設定してください。

立ち絵やアニメーションの生成には画像・動画ツールが必要です。手元の画像を使うなら、待機中の立ち絵が 1 枚あれば始められます。

<details>
<summary>プロフィールの編集と立ち絵のアップロード</summary>

**設定 → Companion → 新しいキャラクター** で名前、あなたの呼び方、性格、口調、背景、追加の指示を設定します。あいさつとリアクションを書いたら、**Portraits and layout** で画像を登録します。

各ポーズには 16 MiB までの PNG、JPEG、WebP、GIF、MP4、WebM を使えます。1 MiB までの PNG、JPEG、WebP の表紙画像を添えたり、2×2 のスプライトシートを読み込んだりできます。

<p align="center">
  <img src="./assets/readme/companion-settings.png" width="900" alt="プロフィール、立ち絵とレイアウト、記憶と日記、ホスト間同期を備えた NagiCode の Companion 設定画面" />
</p>

</details>

<a name="diary"></a>

## 📖 記憶と日記

> 「先週、しおりの保存方法を変えたのはどうしてだっけ？」

立ち絵のメニューから **Memories and diary** を開きます。Bookshelf の記憶には、同じ題名の本でも進捗を別々に保存するという決まりが残ります。日記を開くと、どちらも 42 ページ目で開いた原因と修正の経緯が読めます。

<p align="center"><img src="./assets/readme/diary.png" width="640" alt="しおりの不具合を振り返る日記の例" /></p>

**プライベートな会話** では、そのスレッドでの記憶の参照、学習、日記への記録が一時停止します。記憶の自動抽出と日記には[テキスト生成モデル](./docs/user/text-generation.md)を使います。上限の初期値は **1 日 20 リクエスト、40,000 トークン** です。

<details>
<summary>記憶の出典、日記、利用上限を管理する</summary>

- **好みを覚えてもらう。** メニューの **記憶する** から「修正前にまず再現テストを書く」と登録します。日付や分類で検索し、出典の確認、訂正、アーカイブ、復元ができます。
- **一日を振り返る。** カレンダー、書き手、お気に入りで日記を絞り込めます。設定で日記を書く時刻や過去の会話から学ぶ範囲、話しかけてほしいタイミングを選べます。

プロジェクト全体を対象外にしたり、記憶を削除して日記だけを残したりできます。日記の設定で上限を `0` にすると、その項目は無制限になります。自動記録を止めるには **Automatic memory** をオフにします。

![Bookshelf の作例にある個人の好みと仕事の記憶](./assets/readme/memories.png)

</details>

<a name="mobile"></a>

## 📱 スマホで開発を続ける

Android では [APK をダウンロード](https://github.com/InternetBugs/NagiCode/releases)し、iPhone・iPad では [Feather でインストール](#feather)します。プロジェクトの保存先もエージェントの実行環境もパソコンなので、作業中はスリープさせずにおきます。

1. パソコンで **設定 → 共有とアクセス** を開き、**ネットワークアクセス** を有効にして NagiCode を再起動します。
2. **ペアリングリンクを作成** を選び、同じネットワークのスマートフォンで QR コードを読み取るか、リンクを開きます。
3. **スマホで同じスレッドを開き**、差分の確認や承認をしたり、コンパニオンに次の作業を頼んだりします。

スマホでも[作業を分担](#companion)できます。スレッドのメニューで **パートナー** を開き、イロハの立ち絵をタップしてメインに設定し、マリーの横の **招待** をタップします。チャットに戻り、イロハに「アップデート後も以前のしおりが使えるか、マリーに確認してもらって」と伝えます。

外出先では Tailscale または[セルフホスト Relay](#relay) を使えます。クライアントは直接接続を優先し、接続できないときは設定済みの Relay を使います。

<details>
<summary>スマホの Web 版、アプリのビルド、複数のホストの接続</summary>

- **複数のマシン** は **設定 → 環境** で SSH ホストを追加したり、環境同士をリンクして作業の委任や会話の移動をしたりできます。[リモート接続](./docs/user/remote-access.ja.md)
- [iOS・Android のネイティブアプリをソースからビルドする](./apps/mobile/README.md)

<p align="center">
  <img src="./assets/readme/phone-web.png" width="294" alt="Bookshelf であいさつするハレ" />
</p>

</details>

<a name="feather"></a>

### iPhone・iPad にインストールする

iPhone または iPad で下のボタンをタップすると、NagiCode のソースを Feather に追加できます。プレリリース版も含まれます。インストール時はご自身の証明書で IPA に署名してください。[ソースの URL](https://raw.githubusercontent.com/InternetBugs/NagiCode/feather/AltSource.json) をコピーして手動で追加することもできます。

<p align="center">
  <a href="https://intradeus.github.io/http-protocol-redirector/?r=feather://source/https://raw.githubusercontent.com/InternetBugs/NagiCode/feather/AltSource.json"><img src="./assets/readme/add_to_feather.png" height="60" alt="Feather に追加" /></a>
</p>

<a name="relay"></a>
<a name="セルフホスト-relay"></a>

## ☁️ セルフホスト Relay

外出先から接続するには、作業用パソコンから自分の Relay にトンネルを張ります。スマートフォンのペアリング先はパソコンです。NagiCode のアカウントやルーターのポート開放は不要です。

<details>
<summary>直接接続と Relay の仕組みを見る</summary>

```mermaid
flowchart LR
    client["スマホ・ブラウザー"] <-->|LAN / Tailscale| host["コードとエージェントのある PC"]
    client <-->|HTTPS| relay["自分の Relay"]
    relay <-->|トンネル| host
    host <--> model["モデル提供元"]
```

</details>

### Cloudflare Workers

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/InternetBugs/NagiCode/tree/main/deploy/relay-worker)

1. デプロイ時に `NAGIC_RELAY_TOKEN` に 32 文字以上のランダムな値を設定します。
2. **設定 → 共有とアクセス → Self-hosted relay** に HTTPS の URL と同じ値を入力し、トンネルを有効にして保存します。
3. 別の端末用にペアリングリンクを作成します。ブラウザーとのペアリングには、ホストからビルド済みの Web 版を配信する必要があります。[Workers の手順](./deploy/relay-worker/README.md)

<details>
<summary>Docker Compose、単一ファイル版、CLI での構築</summary>

Docker Compose が使える VPS で、リポジトリのルートから `NAGIC_RELAY_TOKEN` を設定して起動します。

```sh
export NAGIC_RELAY_TOKEN="$(openssl rand -hex 32)"
docker compose -f deploy/relay/docker-compose.yml up -d
```

トークンはホストの設定に使うので保管します。[Compose ファイル](./deploy/relay/docker-compose.yml)の待ち受けは `127.0.0.1:8787` です。WebSocket 対応の HTTPS リバースプロキシを前段に置きます。`vp run build:relay` で単一ファイル `deploy/relay/dist/nagic-relay.mjs` を作成する方法や、CLI の `nagic relay` も使えます。[プロキシ、ルーティング、構築例](./docs/operations/self-hosted-relay.md)

</details>

### 複数のパソコンでコンパニオンを同期する

別のパソコンでもエージェントを動かす場合は、**共有とアクセス → Cross-host companion sync** を開きます。片方で同期キーを生成し、同じ Relay を使うもう一台に入力します。プロフィール、自作の立ち絵、記憶、日記は各パソコンで暗号化してから送信されます。同期キーと Relay のアクセストークンは別々に管理します。

<details>
<summary>Relay と同期の設定画面を見る</summary>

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

## 📚 ドキュメント

- **はじめに** &nbsp; [ユーザーガイドと目次](./docs/user/README.ja.md) · [インストールと初回起動](./docs/user/install.ja.md)
- **設定** &nbsp; [CLI リファレンス（`nagic`）](./docs/user/cli.ja.md) · [ACP プロバイダー](./docs/user/providers-acp.md)
- **リモート接続** &nbsp; [リモートアクセスとセルフホスト Relay](./docs/user/remote-access.ja.md) · [セルフホスト Relay 運用ガイド](./docs/operations/self-hosted-relay.md)
- **ヘルプ** &nbsp; [よくある質問（FAQ）](./docs/user/faq.ja.md) · [ドキュメント一覧](./docs/README.ja.md)

## 🤝 コントリビューション

Issue とプルリクエストは [InternetBugs/NagiCode](https://github.com/InternetBugs/NagiCode) へお願いします。プルリクエストの作成前に[貢献ガイド](./CONTRIBUTING.md)をご覧ください。

[ローカルビルドと検証](./docs/operations/00_development.md#first-checkout) · [アーキテクチャの概要](./docs/internals/01_architecture.md)

## ❤️ 謝辞

NagiCode の基盤となるワークスペース、エージェント連携、リモート接続の仕組みを公開してくださった [T3 Code](https://github.com/pingdotgg/t3code) のメンテナーとコントリビューターの皆さまに感謝します。

## ライセンス・トレードマーク・アートワーク表記

- **ソースコード:** [MIT License](./LICENSE) の下で提供されます。
- **商標と非公式フォーク表記:** NagiCode は [T3 Code](https://github.com/pingdotgg/t3code) のソースコードに基づく非公式フォークであり、T3 Tools, Inc. との提携・承認・保守関係はありません。MIT ライセンスはソースコードのみを対象とし、T3 Tools, Inc. の商標、名称、ロゴ、ブランド資産への権利は付与されません。詳細は [TRADEMARK.md](./TRADEMARK.md) をご覧ください。
- **コンパニオンの素材** — 棗イロハ、小鈎ハレ、イブキ、マリーは『ブルーアーカイブ』（© NEXON Games Co., Ltd. および各権利者）のキャラクターです。二次創作の立ち絵とアニメーションは MIT ライセンスの対象外です。 [Iroha](./apps/web/src/components/companion/iroha/NOTICE.md) · [Hare](./apps/web/src/components/companion/hare/NOTICE.md)

<p align="center">
  <a href="#nagicode">↑ 先頭に戻る</a>
</p>
