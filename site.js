const translations = {
  "zh-CN": {
    menu: "菜单",
    close: "关闭",
    actualSize: "原始尺寸",
    stageTabsLabel: "伙伴协作场景",
  },
  en: {
    home: "Home",
    development: "Teamwork",
    features: "Features",
    download: "Download",
    docs: "Docs",
    menu: "Menu",
    close: "Close",
    actualSize: "Actual size",
    stageTabsLabel: "Companion collaboration scenarios",
    tagline: "Code with your favorite character",
    lead: "Talk through a new idea with your AI companion and write the code together. She gets to know how you work. Open her diary to see the day through her eyes.",
    description:
      "NagiCode is a free, open-source coding workspace. Code with your favorite character, read her diary and pick up the conversation on your phone. Connect any agent that supports ACP.",
    meet: "Meet your companion",
    customization: "How do I customize my companion?",
    agents: "Orchestrator",
    bringAgent: "Not another agent—an orchestrator for all of them",
    agentIntro:
      "NagiCode doesn’t replace your coding agents or lock you into one model. It coordinates the tools you already subscribe to via the open Agent Client Protocol (ACP), uniting companions, memory and mobile control.",
    orchBadge: "Agent Orchestrator",
    orchSummary:
      "Unifies threads, companion delegation, long-term memory, approvals and remote mobile access",
    orchProtocol: "Called via the open ACP protocol",
    antigravityTag: "Native ACP",
    orchMoreLabel: "Plus more built-in and any ACP-compatible agent",
    orchRegistry: "ACP Registry search",
    orchLocalCmd: "Any local ACP command",
    agentSetup: "How to add an agent",
    desktopSetup:
      "NagiCode is free and open source. Sign in to your preferred agent and open a project to start coding with your companion.",
    get: "Download NagiCode",
    getDesktop: "Desktop app",
    getMobile: "Mobile app",
    guide: "Get started",
    companion: "Companions",
    diary: "Diary",
    coding: "Parallel work",
    mobile: "Mobile app",
    profileIntro: "Deep in the code or waiting for your next move? You can tell at a glance.",
    chatCaption: "Talk through an idea with your companion beside the chat.",
    desktopCaption: "Minimize the window and she stays on your desktop.",
    lineup:
      "Need another pair of hands? Open the avatar at the top of the conversation and invite a teammate.",
    seeTeamwork: "See companions collaborate in chat",
    parallelThreadsLabel: "Active threads",
    parallelThread1Title: "Independent PR review",
    parallelThread1Status: "Active",
    parallelThread2Title: "Cache strategy refactor",
    parallelThread2Status: "Done",
    parallelThread3Title: "Regression test suite",
    parallelThread3Status: "14 passed",
    parallelHandoffLabel: "Reference & switch mid-thread",
    parallelRefLabel: "Referenced thread",
    parallelRefThread: "@ Mobile pairing notes",
    parallelSwitchLabel: "Switch agent",
    parallelHandoffNote:
      "Keeps your original goal, recent messages and key command results when switching agents.",
    codeReviewLink: "View diff & review UI",
    profileSettings: "View profile settings",
    diaryIntro:
      "What made you choose that approach? Look back at your companion’s diary to revisit the trade-offs you talked through.",
    codingIntro:
      "One companion writes the code while another reviews it. Pick an agent and model for each thread, mixing in any ACP-compatible tools you like.",
    mobileIntro:
      "Heading out while a task is running? Leave your computer awake and pick up the conversation in the Android or iOS app. Review changes and approve the next step on the go.",
    phoneCaption: "NagiCode mobile app",
    phoneGreetBefore: "What should we build in",
    phoneGreetAfter: "today?",
    phoneScratch: "Start without a project",
    phoneHostLabel: "Workstation",
    phonePlaceholder: "Ask anything, or pick up a thread…",
    relaySettings: "View desktop relay settings",
    team: "Invite teammates",
    teamText:
      "Enable subagent personas in Settings → Companion → Relationships. With an agent that supports delegation, assign tasks in chat or let the lead choose helpers by specialty.",
    customize: "Choose how she greets you",
    customizeText:
      "Set your companion’s personality, speaking style and greeting, and choose how she addresses you.",
    poses: "Match the portrait to the task",
    posesText:
      "Start with one idle image. Add pictures or looping videos for any of 12 states, including thinking, coding and waiting for input. Empty slots use the idle image.",
    desktop: "See progress on your desktop",
    desktopText:
      "Turn on Desktop companion in Portraits and layout. Minimize the main window and drag your companion to a corner to keep the task status in view.",
    remember: "Save a preference",
    rememberText:
      "Choose Remember in the portrait menu to save a preference for future conversations.",
    revisit: "Trace a decision",
    revisitText:
      "Find memories by date or category, check their sources, and edit or archive them. Filter diary entries by date, author or favorites.",
    privacy: "Choose what to keep",
    privacyText:
      "Private conversation pauses recall, learning and diary entries for that thread. Automatic memory and diary writing use your text model’s quota. Set limits or disable them in settings.",
    workflow: "Share the goal, watch companions team up",
    workflowIntro:
      "Give your lead companion the goal. She hands off reviews, checks and parallel runs in chat and brings back the verified result.",
    leadBadge: "Lead",
    helperBadge: "Subagent",
    replayDialogue: "Replay",
    subagentLabel: "Subagent",
    sceneReviewTab: "Split a review",
    sceneParallelTab: "Try both ideas",
    scenePreviewTab: "Point & ship the PR",
    scene1User:
      "This PR updates pairing and reconnect logic. Run an independent review against our guidelines and verify the tests.",
    scene1Task: "Independent PR review · Read-only",
    scene1Duration: "18s",
    scene1Line1:
      "Hare, could you run a read-only, independent PR review against our repo guidelines and share what you find?",
    scene1Line2:
      "Iroha, bottom line first: the main flow looks solid, but I caught 2 null edge cases during reconnect and listed both fixes.",
    scene1Line3:
      "Big help—I patched both edge cases and re-ran the tests. Everything is ready for you to check.",
    scene1Outcome: "Independent review passed · 2 edge cases fixed · 14 tests green",
    scene1Foot:
      "Your lead stays aligned with your goal while a subagent checks in a fresh context without blind spots.",
    scene2User:
      "Long lists drop frames while scrolling. Not sure between virtual scroll and pagination—try both and compare.",
    scene2Task: "Isolated worktree · Pagination prototype",
    scene2Duration: "34s",
    scene2Line1:
      "Hare, I’ll prototype virtual scrolling here while you build pagination in a separate worktree—neither gets in the other’s way.",
    scene2Line2:
      "Results are in: at 10k rows, virtual scrolling holds steadier frames and doesn’t require any backend changes.",
    scene2Line3:
      "Clear winner then. I’ve laid out both previews side by side so you can keep whichever you prefer.",
    scene2Outcome:
      "2 isolated Git worktrees finished in parallel · Zero conflicts · Keep or discard in one click",
    scene2Foot:
      "Each idea runs in its own Git worktree—no manual branch juggling, decide once you see real results.",
    scene3User:
      "This modal button clips on mobile (circled in browser preview). Fix it and watch the PR checks turn green.",
    scene3Task: "Browser verification & PR CI watch",
    scene3Duration: "26s",
    scene3Line1:
      "Hare, reproduce the circled mobile region for me and watch the PR checks for any failures.",
    scene3Line2:
      "Found it—bottom padding missed the safe-area inset. Verified on a narrow viewport after the fix, and all 5 CI checks passed.",
    scene3Line3:
      "All set—the updated preview and green PR status are right here whenever you’re ready to merge.",
    scene3Outcome: "Circled UI issue fixed · All 5 CI checks green · Ready to merge",
    scene3Foot:
      "Circle visual glitches in the built-in browser preview and track errors, CI and PR reviews in the same thread.",
    reference: "Reference another thread",
    referenceText:
      "Type @ to find a thread or drag one from the sidebar so your agent can refer to earlier discussions.",
    delegate: "Delegate subtasks",
    delegateText:
      "With agents that support delegation, split up research, implementation and review. Follow each task and get a summary in the main thread.",
    handoff: "Switch agents mid-thread",
    handoffText:
      "When switching providers in a thread, NagiCode prioritizes the original request, recent messages and key command results.",
    delegationGuide: "How to delegate tasks",
    host: "Enable access on your computer",
    hostText:
      "In the desktop app, open Settings → Sharing & access, enable network access and restart NagiCode. Return to the same settings and choose Create pairing link.",
    pair: "Pair your phone",
    pairText:
      "On the same network, scan the QR code or open the pairing link to access the projects and threads on your computer.",
    phoneTeam: "Invite a companion from your phone",
    phoneTeamText:
      "Open Companions in the thread menu, choose a lead, invite helpers and assign tasks in chat.",
    away: "Connect away from home",
    awayText:
      "Set up Tailscale or a self-hosted relay before leaving your network. With a relay, your computer connects out to your server, so you can skip router port forwarding.",
    desktopGroup: "Desktop and CLI",
    linuxDeb: "Linux .deb (x64)",
    setup:
      "Open Settings → Providers → Add provider → Show more. Search the ACP Registry or choose Local ACP command and enter the program path and arguments.",
    mobileSetup:
      "Install the app and scan the QR code from Settings → Sharing & access on your computer. Connect over Tailscale or a self-hosted relay when you’re away.",
    pairingGuide: "Pairing and remote access",
    acpGuide: "Connect an ACP agent",
    unsigned: "Self-sign · .ipa",
    preview: "Includes pre-releases",
    releases: "All releases and changelogs",
    license: "MIT-licensed source code",
    fork: "Independent fork of T3 Code",
    iroha: "Iroha",
    irohaStyle: "A sleepy bookworm with a knack for finding the heart of a tricky problem.",
    irohaLine: "“Just leave the paperwork there… Five more minutes…”",
    hare: "Hare",
    hareStyle:
      "A soft-spoken engineer who loves tinkering. She gives you the answer first, then walks you through the details.",
    hareLine: "“What feature should we add today?”",
    ibuki: "Ibuki",
    ibukiStyle: "An enthusiastic artist who explains complex ideas with simple examples.",
    ibukiLine: "“Hmm… How did the sun I drew turn into pudding?”",
    mari: "Mari",
    mariStyle:
      "Gentle and thoughtful, she looks at things from the user’s perspective and notices small details.",
    mariLine: "“Let’s take a little break. I’ll stay with you.”",
    rights:
      "Blue Archive characters © NEXON Games Co., Ltd. and their respective rights holders. All rights reserved.",
    independent:
      "This unofficial fan art illustrates the companion feature. NagiCode has no affiliation with Blue Archive or its rights holders and receives no sponsorship or endorsement from them.",
    create: "Create a character",
    diaryCaption: "Companion diary",
    art: "The MIT license covers source code only. Character and artwork rights belong to their respective owners.",
  },
  ja: {
    home: "ホーム",
    development: "チーム連携",
    features: "機能一覧",
    download: "ダウンロード",
    docs: "使い方",
    menu: "メニュー",
    close: "閉じる",
    actualSize: "原寸表示",
    stageTabsLabel: "パートナー連携のシーン",
    tagline: "好きなキャラと一緒にコードを書こう",
    lead: "ふと思いついたことを、AI パートナーに話してみよう。一緒にコードを書くうちに、あなたの好みも覚えてくれます。日記を開けば、彼女の目に映った一日がそこに。",
    description:
      "NagiCode は無料のオープンソース AI 開発環境です。好きなキャラとコードを書き、日記を読んで、スマホでも会話の続きを。ACP 対応のあらゆるエージェントを接続できます。",
    meet: "パートナーの紹介",
    customization: "パートナーをカスタマイズするには？",
    agents: "Agent 連携",
    bringAgent: "新しい Agent ではなく、あらゆる Agent の司令塔",
    agentIntro:
      "NagiCode は独自モデルに囲い込む別の Agent ではありません。オープンな ACP プロトコルでいつもの Agent を束ね、パートナー体験・記憶・スマホ操作をひとつの作業場に統合します。",
    orchBadge: "Agent オーケストレーター",
    orchSummary: "複数スレッド、仲間どうしの分担、長期記憶、承認、スマホ連携を一元管理",
    orchProtocol: "オープンな ACP プロトコルで統一呼び出し",
    antigravityTag: "公式 ACP",
    orchMoreLabel: "さらに以下の内蔵・ACP 対応エージェントすべてに対応",
    orchRegistry: "ACP Registry から検索",
    orchLocalCmd: "任意のローカル ACP コマンド",
    agentSetup: "エージェントの追加方法",
    desktopSetup:
      "NagiCode は無料で使えるオープンソースの開発環境です。いつものエージェントにログインしてプロジェクトを開いたら、パートナーと一緒に始めましょう。",
    get: "ダウンロード",
    getDesktop: "デスクトップ版",
    getMobile: "スマホ版",
    guide: "はじめに",
    companion: "パートナー",
    diary: "記憶と日記",
    coding: "並行開発",
    mobile: "スマホ版",
    profileIntro:
      "コードを書いているのかな、それとも返事を待っているのかな。隣にいる彼女のしぐさでわかります。",
    chatCaption: "アイデアを相談するときは、チャットのすぐ隣に。",
    desktopCaption: "最小化しても、デスクトップでそばにいてくれます。",
    lineup: "もうひとり手を借りたいときは、会話の上のアイコンから仲間を誘えます。",
    seeTeamwork: "チャットでの連携デモを見る",
    parallelThreadsLabel: "同時進行中のスレッド",
    parallelThread1Title: "PR の独立レビュー",
    parallelThread1Status: "進行中",
    parallelThread2Title: "キャッシュ設計の見直し",
    parallelThread2Status: "完了",
    parallelThread3Title: "回帰テストの追加",
    parallelThread3Status: "14 件通過",
    parallelHandoffLabel: "参照も途中交代もそのまま",
    parallelRefLabel: "参照中のスレッド",
    parallelRefThread: "@ スマホ連携の設計メモ",
    parallelSwitchLabel: "エージェント交代",
    parallelHandoffNote:
      "最初の依頼、直近の会話、主なコマンド結果を保ったまま別エージェントへ引き継げます。",
    codeReviewLink: "コード差分レビューを見る",
    profileSettings: "プロフィールの設定画面を見る",
    diaryIntro:
      "あのとき、どうしてこの方法に決めたんだっけ。パートナーの日記を開けば、ふたりで迷ったことも思い出せます。",
    codingIntro:
      "ひとりがコードを書いている間に、もうひとりがレビュー。スレッドごとにモデルとエージェントを選び、ACP 対応のツールも組み合わせられます。",
    mobileIntro:
      "作業の途中で出かけることになっても、パソコンを起動したままにしておけば、Android や iOS のアプリで会話の続きや変更の確認、承認ができます。",
    phoneCaption: "NagiCode スマホアプリ",
    phoneGreetBefore: "今日は",
    phoneGreetAfter: "にどんな機能を追加する？",
    phoneScratch: "プロジェクトなしで始める",
    phoneHostLabel: "自分のパソコン",
    phonePlaceholder: "何でも相談、または続きを進める…",
    relaySettings: "パソコンの中継設定を見る",
    team: "仲間を招待して分担する",
    teamText:
      "「設定 → Companion → キャラクターの関係」でサブエージェントのペルソナを有効にします。委任に対応したエージェントなら、チャットで分担を指定するか、担当選びをメインパートナーに任せられます。",
    customize: "呼び方や口調を決める",
    customizeText: "性格や話し方、最初のあいさつを設定し、あなたの呼び方も決められます。",
    poses: "作業に合わせて立ち絵を変える",
    posesText:
      "待機中の画像が1枚あれば始められます。思考中、コーディング中、返事待ちなど12種類の状態に画像やループ動画を設定でき、空欄には待機中の画像が使われます。",
    desktop: "最小化しても進み具合を確認",
    desktopText:
      "デスクトップ版の「Portraits and layout」で「デスクトップの看板娘」をオンにします。ウィンドウを最小化したら、作業状況を表示する立ち絵を画面の隅にドラッグできます。",
    remember: "好みを覚えてもらう",
    rememberText:
      "立ち絵のメニューから開発時の好みを記憶に追加し、次の会話で参考にしてもらえます。",
    revisit: "判断の理由を振り返る",
    revisitText:
      "日付や分類で記憶を検索し、出典の確認、編集、アーカイブができます。日記は日付、書き手、お気に入りで絞り込めます。",
    privacy: "記録する会話を選ぶ",
    privacyText:
      "「プライベートな会話」では、その会話での記憶の参照、学習、日記への記録を一時停止します。自動記録にはテキストモデルの利用枠を使います。設定で上限を決めたり、オフにしたりできます。",
    workflow: "やりたいことを話せば、仲間どうしで連携",
    workflowIntro:
      "メインパートナーに要望を伝えるだけ。調査やレビュー、並行検証はチャットの中で仲間どうしが進め、結果を持ち帰ります。",
    leadBadge: "メイン",
    helperBadge: "サブ",
    replayDialogue: "再生",
    subagentLabel: "サブエージェント",
    sceneReviewTab: "手分けしてレビュー",
    sceneParallelTab: "ふたつの案を同時検証",
    scenePreviewTab: "画面を指して PR まで",
    scene1User:
      "ペアリングと再接続まわりの PR なんだけど、規約に沿って独立レビューとテスト確認をお願い。",
    scene1Task: "PR 独立レビュー・読み取り専用",
    scene1Duration: "18秒",
    scene1Line1:
      "ハレ、リポジトリの規約に沿って読み取り専用の独立レビューをお願い。気づいた点をまとめて教えてね。",
    scene1Line2:
      "イロハ、結論から言うね。本筋は大丈夫だけど、再接続時の null 境界を 2 か所見つけたよ。直し方も添えておいた。",
    scene1Line3:
      "助かったよ。2 か所とも直してテストも通したから、このまま確認できるようにまとめておくね。",
    scene1Outcome: "独立レビュー完了・境界チェック 2 件を修正・テスト 14 件すべて通過",
    scene1Foot:
      "メインパートナーが全体を見て、サブエージェントが独立した文脈で点検するので見落としを防げます。",
    scene2User:
      "長い一覧のスクロールが少し重いんだ。仮想スクロールとページ分割、両方試して比べてほしい。",
    scene2Task: "独立ワークツリー・ページ分割の試作",
    scene2Duration: "34秒",
    scene2Line1:
      "ハレ、私は仮想スクロールを試すから、別のワークツリーでページ分割を動かしてみて。お互いに干渉しないから。",
    scene2Line2:
      "比較が出たよ。1 万件のデータなら仮想スクロールの方がフレームも安定して、バックエンドの変更も要らない。",
    scene2Line3:
      "それなら決まりだね。両方の結果を見比べやすくまとめておくから、好きな方を選んでね。",
    scene2Outcome: "2 つの独立 Git ワークツリーで並行完了・競合なし・ワンクリックで採用または破棄",
    scene2Foot:
      "案ごとに独立した Git ワークツリーで試せるので、ブランチ切り替え不要。結果を見てから選べます。",
    scene3User:
      "スマホ幅だとこのボタンが半分切れてる（プレビューで囲んだ箇所）。直して PR の CI も見守ってほしい。",
    scene3Task: "ブラウザ再現確認・PR CI 監視",
    scene3Duration: "26秒",
    scene3Line1:
      "ハレ、囲まれたスマホ領域を再現確認して、PR の自動チェックが落ちないかも見ておいてくれる？",
    scene3Line2:
      "再現できたよ。下の余白にセーフエリア分が抜けてた。修正後に狭い幅で再確認して、CI 5 項目も全部グリーン。",
    scene3Line3:
      "ばっちり。修正後の確認と PR の状態もこのスレッドに残してあるから、いつでもマージできるよ。",
    scene3Outcome: "プレビュー指摘を修正済み・CI チェック 5 件すべて通過・マージ準備完了",
    scene3Foot:
      "画面の違和感は内蔵プレビューで囲んで伝え、エラーや CI・レビュー対応も同じ会話で最後まで追えます。",
    reference: "別のスレッドを参照する",
    referenceText:
      "入力欄で @ を使ってスレッドを検索するか、サイドバーからドラッグすると、過去のやり取りを参照できます。",
    delegate: "タスクを分担",
    delegateText:
      "委任に対応するエージェントなら、調査、実装、レビューを分担し、それぞれの進捗を確認してメインの会話で結果をまとめられます。",
    handoff: "途中でエージェントを交代",
    handoffText:
      "プロバイダーを切り替えると、最初の依頼、直近の会話、主なコマンドの結果を優先して引き継ぎます。",
    delegationGuide: "タスクの委任ガイド",
    host: "パソコンで接続を許可する",
    hostText:
      "デスクトップ版の「設定 → 共有とアクセス」でネットワークアクセスを有効にし、NagiCode を再起動します。同じ画面で「ペアリングリンクを作成」を選びます。",
    pair: "スマホでペアリングする",
    pairText:
      "同じネットワークで QR コードを読み取るかリンクを開くと、パソコン上のプロジェクトやスレッドに接続できます。",
    phoneTeam: "スマホから仲間に仕事を頼む",
    phoneTeamText:
      "スレッドのメニューからパートナーを選び、ほかの仲間を招待してチャットで仕事を頼めます。",
    away: "外出先から接続する",
    awayText:
      "出かける前に Tailscale か自前の中継サーバーを設定します。中継を使う場合はパソコンから接続するので、自宅のルーターでポートを開放せずに済みます。",
    desktopGroup: "デスクトップ版と CLI",
    linuxDeb: "Linux .deb (x64)",
    setup:
      "「設定 → プロバイダー → プロバイダーを追加 → さらに表示」を開きます。ACP Registry から追加するか、「ローカルの ACP コマンド」でパスと引数を入力します。",
    mobileSetup:
      "アプリをインストールし、パソコンの「設定 → 共有とアクセス」に表示される QR コードを読み取ります。外出先からは Tailscale や自前の中継サーバーで接続できます。",
    pairingGuide: "ペアリングとリモートアクセス",
    acpGuide: "ACP 接続ガイド",
    unsigned: "要自己署名 · .ipa",
    preview: "プレリリースを含みます",
    releases: "すべてのリリースと更新履歴",
    license: "ソースコードは MIT ライセンス",
    fork: "T3 Code の独立したフォーク",
    iroha: "イロハ",
    irohaStyle: "読書とお昼寝が大好き。のんびりした口調で、難しい問題の要点をつかみます。",
    irohaLine: "「ふぁ……書類はそこに置いてください……あと5分だけ……」",
    hare: "ハレ",
    hareStyle: "機械いじりが好きなエンジニア。静かな声で結論から話し、仕組みを丁寧に説明します。",
    hareLine: "「今日はどんな機能を追加する？」",
    ibuki: "イブキ",
    ibukiStyle: "お絵描きが好きで元気いっぱい。難しいことも身近な例で説明してくれます。",
    ibukiLine: "「あれ……イブキが描いたお日さまがプリンになっちゃった……」",
    mari: "マリー",
    mariStyle: "穏やかで気配り上手。使う人の立場で考え、見落としがちな点にも気づきます。",
    mariLine: "「少し手を休めましょう。私もご一緒しますね。」",
    rights:
      "『ブルーアーカイブ』のキャラクターの著作権は NEXON Games Co., Ltd. および各権利者に帰属します。© NEXON Games Co., Ltd.",
    independent:
      "掲載している立ち絵はパートナー機能を紹介するための非公式ファンアートです。NagiCode は原作および各権利者とは無関係で、協賛や推薦も受けていません。",
    create: "自分だけのキャラクターを作る",
    diaryCaption: "パートナーの日記",
    art: "MIT ライセンスはソースコードにのみ適用されます。キャラクターと立ち絵の権利は各権利者に帰属します。",
  },
};

const language = document.querySelector(".locale select");
const address = new URL(location.href);
const requested = address.searchParams.get("lang");
const locale = Object.hasOwn(translations, requested) ? requested : "zh-CN";
const copy = translations[locale];
const menu = document.querySelector(".menu");
const navigation = document.querySelector("nav");
const dialog = document.querySelector("dialog");
const actualSize = dialog.querySelector('button[type="button"]');
const enlarged = dialog.querySelector("img");

language.value = locale;
language.onchange = () => {
  address.searchParams.set("lang", language.value);
  address.hash = location.hash;
  location.assign(address);
};

document.documentElement.lang = locale;
menu.setAttribute("aria-label", copy.menu);
dialog.querySelector('button[type="submit"]').setAttribute("aria-label", copy.close);
actualSize.setAttribute("aria-label", copy.actualSize);
actualSize.title = copy.actualSize;
if (locale !== "zh-CN") {
  document.title = "NagiCode — " + copy.tagline;
  document.querySelector('meta[property="og:title"]').content = document.title;
  document.querySelector('meta[name="description"]').content = copy.description;
  document.querySelector('meta[property="og:description"]').content = copy.description;
  document.querySelectorAll("[data-copy]").forEach((element) => {
    element.textContent = copy[element.dataset.copy];
  });
  document.querySelectorAll("[data-doc]").forEach((link) => {
    link.href = link.href.replace(".zh-CN.md", locale === "ja" ? ".ja.md" : ".md");
  });
  document.querySelector(".choices").setAttribute("aria-label", copy.features);
  document.querySelector(".stage-tabs")?.setAttribute("aria-label", copy.stageTabsLabel);
}

function setMenu(open) {
  navigation.classList.toggle("open", open);
  menu.setAttribute("aria-expanded", String(open));
  menu
    .querySelector("use")
    .setAttribute("href", open ? "assets/icons.svg#x" : "assets/icons.svg#menu-2");
}

menu.onclick = () => setMenu(!navigation.classList.contains("open"));
document.addEventListener("click", (event) => {
  if (navigation.classList.contains("open") && !menu.contains(event.target)) setMenu(false);
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && navigation.classList.contains("open")) {
    setMenu(false);
    menu.focus();
  }
});

const sections = [...document.querySelectorAll("main section")];
const links = navigation.querySelectorAll('a[href^="#"]');
const header = document.querySelector("header");
let activeSection;
function updateNavigation() {
  const atEnd = window.scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
  const headerHeight = header.offsetHeight;
  // On tall screens, multiple anchors can share the same final scroll position.
  const current = atEnd
    ? (sections.find(
        (section) =>
          section.matches(":target") && section.getBoundingClientRect().top >= headerHeight - 1,
      ) ?? sections.at(-1))
    : sections.findLast((section) => section.getBoundingClientRect().top <= headerHeight + 1);
  if (current === activeSection) return;
  activeSection = current;
  for (const link of links) {
    if (link.hash === "#" + current?.id) link.setAttribute("aria-current", "location");
    else link.removeAttribute("aria-current");
  }
}
window.addEventListener("scroll", updateNavigation, { passive: true });
window.addEventListener("hashchange", updateNavigation);
window.addEventListener("resize", updateNavigation);
updateNavigation();

const choices = document.querySelectorAll(".choices button");
const panels = document.querySelectorAll("[data-panel]");
choices.forEach((button) => {
  button.onclick = () => {
    for (const option of choices) option.setAttribute("aria-pressed", String(option === button));
    for (const panel of panels) {
      panel.hidden = !panel.dataset.panel.split(" ").includes(button.dataset.screen);
    }
  };
});

const sceneTabs = document.querySelectorAll("[data-scene-tab]");
const scenes = document.querySelectorAll("[data-scene]");
const sceneFeet = document.querySelectorAll("[data-scene-foot]");
const replayButton = document.querySelector("[data-replay]");

function replayScene(scene) {
  if (!scene) return;
  scene.classList.remove("is-replaying");
  void scene.offsetWidth;
  scene.classList.add("is-replaying");
}

function selectScene(name, animate) {
  for (const tab of sceneTabs) {
    tab.setAttribute("aria-pressed", String(tab.dataset.sceneTab === name));
  }
  let activeScene;
  for (const scene of scenes) {
    const match = scene.dataset.scene === name;
    scene.hidden = !match;
    if (match) activeScene = scene;
    else scene.classList.remove("is-replaying");
  }
  for (const foot of sceneFeet) {
    foot.hidden = foot.dataset.sceneFoot !== name;
  }
  if (animate) replayScene(activeScene);
}

sceneTabs.forEach((tab) => {
  tab.onclick = () => selectScene(tab.dataset.sceneTab, true);
});

replayButton?.addEventListener("click", () => {
  const current = [...scenes].find((scene) => !scene.hidden);
  replayScene(current);
});

function updateZoomControl() {
  if (!dialog.open) return;
  actualSize.hidden =
    actualSize.getAttribute("aria-pressed") === "false" &&
    enlarged.width === enlarged.naturalWidth &&
    enlarged.height === enlarged.naturalHeight;
}

enlarged.onload = updateZoomControl;
window.addEventListener("resize", updateZoomControl);
for (const link of document.querySelectorAll("[data-zoom]")) {
  link.onclick = (event) => {
    event.preventDefault();
    const label = document.getElementById(link.getAttribute("aria-labelledby")) ?? link;
    enlarged.src = link.href;
    enlarged.alt = label.textContent.trim();
    actualSize.setAttribute("aria-pressed", "false");
    dialog.showModal();
  };
}
actualSize.onclick = () => {
  actualSize.setAttribute(
    "aria-pressed",
    String(actualSize.getAttribute("aria-pressed") !== "true"),
  );
  updateZoomControl();
};
dialog.onclick = (event) => {
  if (event.target === dialog) dialog.close();
};

// Some releases only ship a subset of platforms. Keep a working link for each one.
async function refreshDownloads() {
  const response = await fetch(
    "https://api.github.com/repos/InternetBugs/NagiCode/releases?per_page=10",
  );
  if (!response.ok) return;
  const releases = await response.json();
  const published = releases.filter((release) => !release.draft);
  for (const link of document.querySelectorAll(".downloads a[data-suffix]")) {
    const suffixes = link.dataset.suffix
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
    let file;
    for (const release of published) {
      for (const suffix of suffixes) {
        const match = (release.assets ?? []).find(
          (asset) => asset.state === "uploaded" && asset.name.endsWith(suffix),
        );
        if (match) {
          file = match;
          break;
        }
      }
      if (file) break;
    }
    if (
      file?.browser_download_url.startsWith(
        "https://github.com/InternetBugs/NagiCode/releases/download/",
      )
    ) {
      link.href = file.browser_download_url;
    }
  }
}

refreshDownloads().catch(() => {
  // The static download links also work when the GitHub API is unavailable.
});
