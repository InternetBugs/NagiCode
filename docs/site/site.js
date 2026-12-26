const translations = {
  "zh-CN": {
    menu: "菜单",
    close: "关闭",
    actualSize: "原始尺寸",
  },
  en: {
    home: "Home",
    development: "Workspace",
    features: "Features",
    download: "Download",
    docs: "Docs",
    menu: "Menu",
    close: "Close",
    actualSize: "Actual size",
    tagline: "Code with your favorite character",
    lead: "NagiCode is a free, open-source workspace for any agent that supports the Agent Client Protocol (ACP). Run agents in parallel, test in the built-in terminal and review changes on Android or iOS.",
    get: "Download NagiCode",
    getDesktop: "Desktop app",
    getMobile: "Mobile app",
    guide: "Get started",
    companion: "Companions",
    diary: "Diary",
    coding: "Parallel work",
    mobile: "Mobile app",
    profileIntro:
      "Your companion changes poses while reading code, running tests or waiting for your input. Turn on Desktop companion to keep an eye on the task when you minimize the window.",
    chatCaption: "Your companion sits beside the chat as you review code and test results.",
    desktopCaption: "On your desktop, she’s waiting for your reply.",
    lineup: "Select the avatar at the top of a thread to choose a lead and invite teammates.",
    leadRole: "Lead companion",
    leadRoleText:
      "The lead works with you on the code, assigns tasks, checks the results and reports back to you.",
    helperRole: "Subagent",
    helperRoleText:
      "A subagent takes on a coding, testing or review task and reports back to the lead. You can inspect or stop each task.",
    profileSettings: "View profile settings",
    diaryIntro:
      "Your companion can remember your coding preferences and project conventions, and keep a diary of your work and decisions.",
    codingIntro:
      "Choose an agent and model for each thread. Combine any ACP-compatible coding agents to work in parallel and review each other’s changes.",
    reviewCaption: "Compare versions side by side and select a line number to add a comment.",
    mobileIntro:
      "Continue a thread in the native Android or iOS app. Check progress, review changes and handle approvals. Keep your computer awake while your agents run there.",
    phoneCaption: "A thread in a mobile browser",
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
    workflow: "Coding workspace",
    workflowIntro:
      "Work with multiple agents to write code, review changes, run tests and open pull requests in one workspace.",
    workspaceCaption: "Workspace demo · Threads, test results and code changes",
    context: "Project context",
    contextText:
      "Attach project files, screenshots and terminal output to give your agent context for the task.",
    split: "Parallel development",
    splitText:
      "Give each agent a separate Git worktree so they can edit and test changes in parallel.",
    review: "Code review",
    reviewText:
      "Review changes by turn, commit or branch. Select lines in the diff to send feedback directly to your agent.",
    test: "Built-in terminal",
    testText:
      "Run commands, start development servers and test your project. Terminal history stays available across reconnects.",
    browser: "Browser preview",
    browserText:
      "Preview a site beside your chat. Mark an area for the agent to inspect or record an interaction.",
    pullRequest: "Git and pull requests",
    pullRequestText:
      "Commit and push changes, open or review pull requests, and follow CI checks and reviewer feedback in the thread.",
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
    development: "開発環境",
    features: "機能一覧",
    download: "ダウンロード",
    docs: "使い方",
    menu: "メニュー",
    close: "閉じる",
    actualSize: "原寸表示",
    tagline: "好きなキャラと一緒にコードを書こう",
    lead: "NagiCode は、ACP（Agent Client Protocol）対応のあらゆるエージェントを使える無料のオープンソース AI 開発環境です。複数のエージェントで並行開発し、内蔵ターミナルでテストを実行。外出先でも Android・iOS アプリで変更を確認できます。",
    get: "ダウンロード",
    getDesktop: "デスクトップ版",
    getMobile: "スマホ版",
    guide: "はじめに",
    companion: "パートナー",
    diary: "記憶と日記",
    coding: "並行開発",
    mobile: "スマホ版",
    profileIntro:
      "コードを読むとき、テストを実行するとき、返事を待つとき。作業に合わせてパートナーの仕草が変わります。「デスクトップの看板娘」をオンにすると、ウィンドウを最小化しても進み具合がわかります。",
    chatCaption: "チャットの右側に座るパートナーと、コードやテスト結果を確認。",
    desktopCaption: "最小化すると、デスクトップで返事を待ってくれます。",
    lineup:
      "メインパートナーはスレッドごとに選べます。上部のアイコンを開いて、ほかの仲間を招待しましょう。",
    leadRole: "メインパートナー",
    leadRoleText:
      "直接あなたと話し、要望を確認してコードを書きます。必要に応じて仲間に作業を任せ、結果を確認して報告します。",
    helperRole: "サブエージェント",
    helperRoleText:
      "依頼を受けると、調査、実装、テスト、レビューなどを担当し、メインパートナーに報告します。タスクごとに進捗を確認したり、停止したりできます。",
    profileSettings: "プロフィールの設定画面を見る",
    diaryIntro:
      "パートナーは開発の習慣やプロジェクトのルールを覚え、日々の作業や大切な決定を日記に残せます。",
    codingIntro:
      "スレッドごとにモデルとエージェントを選べます。ACP 対応のエージェントを自由に組み合わせて、開発やレビューを並行して進められます。",
    reviewCaption: "変更前後のコードを左右に並べ、行番号を選んでコメントを付けられます。",
    mobileIntro:
      "Android・iOS アプリで会話を続け、進捗や差分の確認、操作の承認ができます。エージェントが動いているパソコンはスリープしないようにしてください。",
    phoneCaption: "スマホのブラウザーで開いたスレッド",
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
    workflow: "開発ワークスペース",
    workflowIntro:
      "複数のエージェントと一緒に、コードの編集からレビュー、テスト、PR の作成までを一つの画面で進められます。",
    workspaceCaption: "開発画面の例 · スレッド一覧、テスト結果、コードの差分",
    context: "作業に必要な情報を共有",
    contextText:
      "ファイルやスクリーンショット、ターミナルの出力を添付して、作業の背景を伝えられます。",
    split: "並行開発",
    splitText:
      "Git ワークツリーで作業場所を分け、複数のエージェントが同時に編集やテストを行えます。",
    review: "コードレビュー",
    reviewText:
      "ターン、コミット、ブランチごとに差分を確認し、行を選んでエージェントにコメントを送れます。",
    test: "内蔵ターミナル",
    testText:
      "プロジェクト内でコマンドの実行や開発サーバーの起動、テストができます。再接続後も出力を見返せます。",
    browser: "ブラウザープレビュー",
    browserText:
      "会話の横で画面をプレビューし、気になる部分を囲んでエージェントに送ったり、操作を録画したりできます。",
    pullRequest: "Git と PR",
    pullRequestText:
      "変更のコミットやプッシュ、PR の作成とレビューができます。CI の結果やコメントも会話から確認できます。",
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
  document.querySelector('meta[name="description"]').content = copy.lead;
  document.querySelector('meta[property="og:description"]').content = copy.lead;
  document.querySelectorAll("[data-copy]").forEach((element) => {
    element.textContent = copy[element.dataset.copy];
  });
  document.querySelectorAll("[data-doc]").forEach((link) => {
    link.href = link.href.replace(".zh-CN.md", locale === "ja" ? ".ja.md" : ".md");
  });
  document.querySelector(".choices").setAttribute("aria-label", copy.features);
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
let activeSection;
function updateNavigation() {
  const atEnd = window.scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
  const current = atEnd
    ? sections.at(-1)
    : sections.findLast((section) => section.getBoundingClientRect().top <= innerHeight / 3);
  if (current === activeSection) return;
  activeSection = current;
  for (const link of links) {
    if (link.hash === "#" + current?.id) link.setAttribute("aria-current", "location");
    else link.removeAttribute("aria-current");
  }
}
window.addEventListener("scroll", updateNavigation, { passive: true });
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
  const files = releases.filter((release) => !release.draft).flatMap((release) => release.assets);
  for (const link of document.querySelectorAll(".packages a")) {
    const file = files.find((asset) => asset.name.endsWith(link.dataset.suffix));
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
