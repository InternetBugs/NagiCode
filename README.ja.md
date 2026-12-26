<p align="center">
  <img src="./assets/prod/nagicode.svg" width="80" height="80" alt="NagiCode" />
</p>

<h1 align="center">NagiCode</h1>

<p align="center"><strong>好きなキャラクターと一緒に、コードを書こう。</strong></p>

<p align="center">NagiCode は <a href="https://github.com/pingdotgg/t3code">T3 Code</a> をベースにしたオープンソースの AI 開発環境です。自分好みのアニメキャラクターと記憶や日記を残しながら、複数のエージェントによる並行作業からコードレビューまで進められます。</p>

<p align="center"><a href="./README.md">English</a> · <a href="./README.zh-CN.md">简体中文</a> · <strong>日本語</strong></p>

<p align="center">
  <a href="./LICENSE"><img src="https://img.shields.io/badge/code-MIT-3182ce" alt="MIT" /></a>
  <img src="https://img.shields.io/badge/desktop-macOS%20%C2%B7%20Windows%20%C2%B7%20Linux-3182ce" alt="macOS, Windows, Linux" />
  <img src="https://img.shields.io/badge/clients-Web%20%C2%B7%20iOS%20%C2%B7%20Android-3182ce" alt="Web, iOS, Android" />
</p>

<p align="center"><a href="#quick-start">クイックスタート</a> · <a href="#create-a-character">キャラクター作成</a> · <a href="#relay">セルフホスト Relay</a> · <a href="./docs/README.ja.md">ドキュメント</a></p>

<p align="center">
  <img src="./assets/readme/chat-companion.png" width="960" alt="イロハのコンパニオンを表示した NagiCode のチャット画面" />
</p>

## NagiCode でできること

テストを走らせて別のウィンドウで資料を読んでいると、デスクトップの片隅でコンパニオンが手を差し出します。エージェントが確認を待っている合図です。差分を開いて気になる行にコメントし、外出先ではスマートフォンからテスト結果を確認できます。リポジトリもエージェントも作業用のパソコンに置いたままです。

いつもの Codex や Claude Code に、好きなコンパニオンを組み合わせてみましょう。プリセットのほか、口調や立ち絵を指定して[チャットで自分だけのキャラクターを作る](#create-a-character)こともできます。

### T3 Code との違い

NagiCode は独自に開発を続けている非公式フォークです。[2026 年 12 月 13 日のフォーク元](https://github.com/pingdotgg/t3code/commit/96c6ba208955336e6b230b75474db45d8db8ac05)と比較しています。

| 機能           | フォーク時点の T3 Code                                 | NagiCode                                                                     |
| -------------- | ------------------------------------------------------ | ---------------------------------------------------------------------------- |
| 開発           | エージェントの並列実行、Worktree、ターミナル、差分、PR | 同じ開発機能に加え、コンパニオンも進捗を表示                                 |
| コンパニオン   | ワークスペースでエージェントの動作を確認               | 自作キャラクター、デスクトップ表示、記憶、日記                               |
| ブラウザー     | 内蔵ブラウザー                                         | 内蔵ブラウザーと Chrome・Edge 用の Nagi Browser サイドパネル                 |
| リモート接続   | 直接接続とホスト型の T3 Connect                        | 直接接続と任意のセルフホスト Relay。コンパニオンのデータを暗号化して同期可能 |
| 利用状況の分析 | プロダクト分析を内蔵                                   | ローカル診断を残し、内蔵のプロダクト分析を削除                               |

<a name="コンパニオン機能companion"></a>

## 🌸 コンパニオンの紹介

チャットの立ち絵をクリックし、キャラクターメニューから切り替えます。二人のプリセットは、口調も最初のあいさつも違います。

|                                                                                                                                                    棗イロハ                                                                                                                                                     |                                                                                                                   小鈎ハレ                                                                                                                    |
| :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------: | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------: |
|                                                                                                         <img src="./apps/web/src/components/companion/iroha/large/idle.webp" width="230" alt="Iroha" />                                                                                                         |                                                                         <img src="./apps/web/src/components/companion/hare/large/idle.webp" width="230" alt="Hare" />                                                                         |
|                                                                                                                   読書と昼寝が好き。普段はのんびり、トラブルのときは要点から話してくれます。                                                                                                                    |                                                                              新しい機器に目がない、物静かなエンジニア。ときどきエナジードリンクを探しています。                                                                               |
|                                                                                                                         「ん……書類はそこに置いておいてください、先生。あと五分だけ……」                                                                                                                          |                                                                                            「先生、今日は Bookshelf にどんな機能を追加しようか？」                                                                                            |
| <img src="./apps/web/src/components/companion/iroha/thinking.webp" width="28%" alt="Iroha · 考え中" /> <img src="./apps/web/src/components/companion/iroha/happy.webp" width="28%" alt="Iroha · 喜び" /> <img src="./apps/web/src/components/companion/iroha/sleeping.webp" width="28%" alt="Iroha · 睡眠中" /> | <img src="./assets/readme/hare-thinking.webp" width="28%" alt="Hare · 考え中" /> <img src="./assets/readme/hare-happy.webp" width="28%" alt="Hare · 喜び" /> <img src="./assets/readme/hare-sleeping.webp" width="28%" alt="Hare · 睡眠中" /> |

考え込んだり、キーボードを打ったり、返事を待ったり、眠ってしまったり。12 種類の状態に立ち絵を設定できます。未設定のポーズには待機中の立ち絵が使われます。

<details>
<summary>デスクトップ表示と 12 種類の状態</summary>

デスクトップアプリの **Settings → Companion → Portraits and layout → デスクトップの看板娘** をオンにします。メインウィンドウを最小化すると、立ち絵とタスクの状態が表示されます。ドラッグで移動でき、高さは設定で変更できます。

<p align="center"><img src="./assets/readme/desktop-companion.png" width="180" alt="デスクトップで返事を待つイロハ" /></p>

`idle` · `thinking` · `reading` · `coding` · `searching` · `running` · `waiting` · `success` · `failed` · `happy` · `sleepy` · `sleeping`

</details>

<a name="create-a-character"></a>

### チャットで自分だけのキャラクターを作る

NagiCode の MCP ツールを使えるエージェントを選び、新しいスレッドで次のように頼んでみましょう。

> `nagicode-persona` スキルで、夜勤の司書「ミオ」を作って有効にしてください。私の呼び方は「館長」。技術の話は結論を先に、短い例を一つ添えて。Bookshelf を開いたときとテストが通ったときの台詞を一つずつ用意して。青いカーディガンを着て、真鍮のランプと開いた本をそばに置いた、背景が透明な待機用の立ち絵も生成して設定してください。

[キャラクター作成スキル](./skills/nagicode-persona/SKILL.md)に沿って、エージェントがプロフィールを作成・保存します。立ち絵やアニメーションの生成には画像・動画ツールが必要です。手持ちの画像を渡したり、後から `waiting` のポーズだけ追加したりすることもできます。

<details>
<summary>プロフィールの編集と立ち絵のアップロード</summary>

**Settings → Companion → 新しいキャラクター** で名前、あなたの呼び方、性格、口調、背景、追加の指示を設定します。あいさつとリアクションを書いたら、**Portraits and layout** で画像を登録します。

各ポーズには 16 MiB までの PNG、JPEG、WebP、GIF、MP4、WebM を使えます。1 MiB までの PNG、JPEG、WebP の表紙画像を添えたり、2×2 のスプライトシートを読み込んだりできます。

<p align="center">
  <img src="./assets/readme/companion-settings.png" width="900" alt="プロフィール、立ち絵とレイアウト、記憶と日記、ホスト間同期を備えた NagiCode の Companion 設定画面" />
</p>

</details>

## 📖 記憶と日記

「先週、しおりの保存方法を変えたのはどうしてだっけ？」立ち絵のメニューから **Memories and diary** を開いてみましょう。読書アプリの作例では、同じ題名の本でも別々に進捗を保存するという決まりをハレが覚えています。イロハの日記には、両方の本が 42 ページ目で開いてしまった日のことが書かれています。

<p align="center"><img src="./assets/readme/diary.png" width="780" alt="しおりの不具合を振り返る日記の例" /></p>

- **好みを覚えてもらう。** メニューの **Remember** から「修正前にまず再現テストを書く」と登録します。日付や分類で検索し、出典の確認、訂正、アーカイブ、復元ができます。
- **一日を振り返る。** カレンダー、書き手、お気に入りで日記を絞り込めます。設定で日記を書く時刻や過去の会話から学ぶ範囲、話しかけてほしいタイミングを選べます。
- **会話ごとに管理する。** 「プライベートな会話」をオンにして特定のスレッドで記憶の参照・学習・日記への記録を一時停止したり、プロジェクト全体を除外したりできます。記憶を削除しても、関連する日記は残せます。

記憶の自動抽出と日記の作成には、設定した[テキスト生成モデル](./docs/user/text-generation.md)を使います。既定の上限は **1 日 20 リクエスト、40,000 トークン** です。`0` にした項目は無制限になります。自動記録を止めるには、日記の設定で **Automatic memory** をオフにします。

<details>
<summary>記憶の編集画面と出典の表示を見る</summary>

![Bookshelf の作例にある個人の好みと仕事の記憶](./assets/readme/memories.png)

</details>

## 💻 普段の開発に使う

先ほどのしおりの不具合を例に、Git プロジェクトで二つの作業を並行して進めてみましょう。

1. **不具合を再現する。** 同じ題名の本を 2 冊用意し、片方は 42 ページ、もう片方は 7 ページで保存します。Codex に再現テストを書いてから読み込み処理を直すよう頼みます。
2. **別の作業も進める。** 新しいスレッドで **New worktree** を選び、Claude Code にページ番号が範囲外のときの挙動を調べてもらいます。作業ディレクトリが分かれるので同時に編集できます。[タスクの委任](./docs/user/subagents.md)
3. **変更をレビューする。** **Diff** を開き、保存と再開の両方が `book.id` を使うことを確認します。既存のしおりの移行について行コメントを付け、ターミナルでテストを実行し、内蔵ブラウザーで 2 冊を開いてみます。
4. **PR を作る。** ステージしたファイルを確認し、コミットしてブランチをプッシュします。連携した Git ホスティングサービスにプルリクエストを作成できます。[ソース管理](./docs/user/source-control.md)

![Bookshelf の二つのタスクと、しおりのキーを題名から ID に変更した差分](./assets/readme/bookmark-diff.png)

### エージェントと開発ツール

ホストで契約中のサービスや API キーを使ってログインします。**Settings → Providers** で複数のアカウントを追加できます。別のプロバイダーで作業を続けるには[会話の引き継ぎ](./docs/user/portable-handoffs.md)を使います。

[Claude Code](./docs/user/providers-claude.md) · [Codex](./docs/user/providers-codex.md) · [OpenCode](./docs/user/providers-opencode.md) · [Grok Build](./docs/user/providers-grok.md) · [Google Antigravity](./docs/user/providers-antigravity.md) · [Kiro](./docs/user/providers-kiro.md) · [Pi](./docs/user/providers-pi.md) · [Muse Code](./docs/user/providers-muse.md) · [fx](./docs/user/providers-fx.md) · [Oh My Pi / ACP](./docs/user/providers-acp.md)

| やりたいこと                     | 使う機能                                                                                                    |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| 変更を確認してテストを実行       | [Diff](./docs/user/diffs.md) · [ターミナル](./docs/user/terminal.md) · [ブラウザー](./docs/user/browser.md) |
| ツールや手順をエージェントに追加 | [MCP / Skills](./docs/user/tools.md) · [権限モード](./docs/user/permission-modes.md)                        |
| 定期チェックや複数の作業を自動化 | [プロジェクト設定](./docs/user/project-settings.md) · [Workflows (Labs)](./docs/user/workflows.md)          |
| トークン使用量と契約の上限を確認 | [使用状況](./docs/user/usage.md)                                                                            |

## 🌐 Nagi Browser

Chrome や Edge でテスト中のページを開いたまま、サイドパネルからエージェントと話せます。タブグループにはコンパニオンの名前と作業状況が表示されます。対象タブに移動して自分で操作し、終わったらエージェントに操作を戻せます。

1. デスクトップアプリの **Settings → Browser** で **外部ブラウザーへのアクセス** をオンにし、**拡張機能のフォルダーを開く** を選びます。
2. `chrome://extensions` または `edge://extensions` でデベロッパーモードを有効にし、展開済みの拡張機能として `manifest.json` のあるフォルダーを読み込みます。
3. 拡張機能のアイコンを押すと、同じパソコンの NagiCode に自動接続します。同時に接続できるブラウザーは一つです。切断するには **外部ブラウザーへのアクセス** をオフにします。

|                                     Nagi Browser のサイドパネル                                      |                                 スマートフォン幅の Web 版                                  |
| :--------------------------------------------------------------------------------------------------: | :----------------------------------------------------------------------------------------: |
| <img src="./assets/readme/browser-panel.png" width="246" alt="接続済みのサイドパネルにいるイロハ" /> | <img src="./assets/readme/phone-web.png" width="294" alt="Bookshelf であいさつするハレ" /> |

## 📱 外出先で作業を続ける

エージェントを動かすパソコンをスリープさせずに、デスクトップの **Settings → 共有とアクセス** で **ネットワークアクセス** を有効にします。再起動後にペアリングリンクを作り、同じネットワークのスマートフォンや別のパソコンで開きます。同じスレッドで承認依頼に応じたり、差分を確認したりできます。

- **外出先から** Tailscale または[セルフホスト Relay](#relay) を利用できます。直接接続できる場合はそちらが優先されます。
- **複数のマシン** は **Settings → Environments** で SSH ホストを追加したり、環境同士をリンクして作業の委任や会話の移動をしたりできます。[リモート接続](./docs/user/remote-access.ja.md)
- **iOS・Android のネイティブ版** はインストール後にホストとペアリングします。[ソースからビルドする](./apps/mobile/README.md)

iPhone または iPad で下のボタンをタップすると、NagiCode のソースを Feather に追加できます。プレリリース版も含まれます。インストール時はご自身の証明書で IPA に署名してください。[ソースの URL](https://raw.githubusercontent.com/InternetBugs/NagiCode/feather/AltSource.json) をコピーして手動で追加することもできます。

<p align="center">
  <a href="https://intradeus.github.io/http-protocol-redirector/?r=feather://source/https://raw.githubusercontent.com/InternetBugs/NagiCode/feather/AltSource.json"><img src="./assets/readme/add_to_feather.png" height="60" alt="Feather に追加" /></a>
</p>

<a name="relay"></a>
<a name="セルフホスト-relay"></a>

## ☁️ セルフホスト Relay

外出先から接続するには、作業用パソコンから自分の Relay にトンネルを張ります。スマートフォンのペアリング先はパソコンです。NagiCode のアカウントやルーターのポート開放は不要です。

```mermaid
flowchart LR
    client["スマホ・ブラウザー"] <-->|LAN / Tailscale| host["コードとエージェントのある PC"]
    client <-->|HTTPS| relay["自分の Relay"]
    relay <-->|トンネル| host
    host <--> model["モデル提供元"]
```

### Cloudflare Workers

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/InternetBugs/NagiCode/tree/main/deploy/relay-worker)

デプロイ時に `NAGIC_RELAY_TOKEN` に 32 文字以上のランダムな値を設定します。**Settings → Sharing & access → Self-hosted relay** に HTTPS の URL と同じトークンを入力し、トンネルを有効にして保存します。**Create pairing link** で別の端末を接続します。ブラウザーとのペアリングには、ホストからビルド済みの Web 版を配信できる環境が必要です。[Workers の手順](./deploy/relay-worker/README.md)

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

別のパソコンでもエージェントを動かす場合は、**Sharing & access → Cross-host companion sync** を開きます。片方で同期キーを生成し、同じ Relay を使うもう一台に入力します。プロフィール、自作の立ち絵、記憶、日記は各パソコンで暗号化してから送信されます。同期キーと Relay のアクセストークンは別々に管理します。

<p align="center">
  <img src="./assets/readme/self-hosted-relay.png" width="900" alt="セルフホスト Relay とホスト間コンパニオン同期を示す NagiCode の Sharing and access 設定画面" />
</p>

<a name="quick-start"></a>
<a name="インストール"></a>

## 🚀 クイックスタート

エージェントを動かすパソコンでソースから起動します。Git と [Vite+](https://viteplus.dev/guide/) をインストールしてください。Vite+ が [package.json](./package.json) 指定の Node.js を用意します。

Windows では先頭のコマンドを `git clone -c core.longpaths=true https://github.com/InternetBugs/NagiCode.git` に置き換え、長いパスを有効にしてください。

```sh
git clone https://github.com/InternetBugs/NagiCode.git
cd NagiCode
vp i
vp run dev
```

1. ターミナルに表示された**ペアリング URL 全体**を開きます。デスクトップ版なら最後のコマンドを `vp run dev:desktop` に置き換えます。
2. ようこそ画面か **Settings → Providers** からホスト上のエージェントを設定します。CLI をインストール済みなら `codex login` または `claude auth login` でログインできます。
3. プロジェクトを開き、**New thread** でモデルを選んで「このプロジェクトはユーザー設定をどこに保存する？ テスト方法も教えて」と聞いてみましょう。立ち絵のメニューで[コンパニオンを選択・作成](#コンパニオン機能companion)できます。

画面表示は日本語、簡体字中国語、英語を含む 11 言語に対応しています。[外観の設定](./docs/user/appearance.md)

<details>
<summary>デスクトップ版のビルドと CLI</summary>

未署名のローカルデスクトップビルド（`NagiCode (Beta)`）は `release/` に出力されます。

| プラットフォーム  | コマンド                    |
| ----------------- | --------------------------- |
| macOS（DMG）      | `vp run dist:desktop:dmg`   |
| Linux（AppImage） | `vp run dist:desktop:linux` |
| Windows（NSIS）   | `vp run dist:desktop:win`   |

各プラットフォームのビルド要件（Rust、ネイティブツールチェーン、Linux の `libsecret` ヘッダーなど）は[開発ランブック](./docs/operations/00_development.md#desktop-artifacts)を参照してください。

### CLI コマンド名について

このフォークのサーバー CLI コマンド名は **`nagic`** です（例: `nagic`、`nagic serve`、`nagic pair`、`nagic relay`）。互換性のため、一部の内部パス・設定ファイル・環境変数には `~/.t3/userdata`、`t3.json`、`T3CODE_*` など上流の名称が残っています。詳細は [CLI リファレンス](./docs/user/cli.ja.md)をご覧ください。

</details>

## ❓ よくある質問

**追加の契約は必要ですか？**

NagiCode はオープンソースです。モデルの利用料金はお手持ちの契約や API キーに基づきます。Relay の運用にはホスティング費用がかかる場合があります。

**コードの送信先はどこですか？**

エージェントはホスト上で動作し、必要なコードや会話の内容を選択したモデル提供元に送信します。[ローカル診断](./docs/user/telemetry.md)

**インストール済みのエージェントが見つかりません。**

ホスト側で CLI にログインしているか確認してください。サーバーの `PATH` にない場合は、プロバイダー設定の **Binary path** を指定します。 [その他の質問](./docs/user/faq.ja.md)

## 📚 ドキュメント

- [ユーザーガイドと目次](./docs/user/README.ja.md)
- [インストールと初回起動](./docs/user/install.ja.md)
- [リモートアクセスとセルフホスト Relay](./docs/user/remote-access.ja.md)
- [CLI リファレンス（`nagic`）](./docs/user/cli.ja.md)
- [よくある質問（FAQ）](./docs/user/faq.ja.md)
- [ACP プロバイダー](./docs/user/providers-acp.md)
- [セルフホスト Relay 運用ガイド](./docs/operations/self-hosted-relay.md)
- [ドキュメント一覧](./docs/README.ja.md)

## 🤝 コントリビューション

NagiCode に関する Issue と Pull Request は [InternetBugs/NagiCode](https://github.com/InternetBugs/NagiCode) へお願いします。

- Pull Request を作成する前に [CONTRIBUTING.md](./CONTRIBUTING.md) をお読みください。
- ローカルビルドと検証手順は[開発ランブック](./docs/operations/00_development.md#first-checkout)を参照してください。
- サーバー・クライアント・プロバイダーの構成は[アーキテクチャ概要](./docs/internals/01_architecture.md)で確認できます。

## ❤️ 謝辞

NagiCode の基盤となるワークスペース、エージェント連携、リモート接続の仕組みを公開してくださった [T3 Code](https://github.com/pingdotgg/t3code) のメンテナーとコントリビューターの皆さまに感謝します。

## ライセンス・トレードマーク・アートワーク表記

- **ソースコード:** [MIT License](./LICENSE) の下で提供されます。
- **商標と非公式フォーク表記:** NagiCode は [T3 Code](https://github.com/pingdotgg/t3code) のソースコードに基づく非公式フォークであり、T3 Tools, Inc. との提携・承認・保守関係はありません。MIT ライセンスはソースコードのみを対象とし、T3 Tools, Inc. の商標、名称、ロゴ、ブランド資産への権利は付与されません。詳細は [TRADEMARK.md](./TRADEMARK.md) をご覧ください。
- **コンパニオンの素材** — 棗イロハと小鈎ハレは『ブルーアーカイブ』（© NEXON Games Co., Ltd. および各権利者）のキャラクターです。二次創作の立ち絵とアニメーションは MIT ライセンスの対象外です。 [Iroha](./apps/web/src/components/companion/iroha/NOTICE.md) · [Hare](./apps/web/src/components/companion/hare/NOTICE.md)
