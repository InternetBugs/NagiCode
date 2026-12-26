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
    lineup:
      "Select the portrait at the top of a thread to choose a lead and invite helpers. Here’s how they could tackle the shared bookmark bug together.",
    profileSettings: "View profile settings",
    diaryIntro:
      "Why did we change how bookmarks are stored last week? Open Memories and diary from the portrait. The memory records the rule that books with the same title need separate bookmarks. The diary tells the story of how you figured it out.",
    codingIntro:
      "Mix and match ACP agents. For example, let Codex change how bookmarks are stored while Claude Code checks older data. The two threads can run independently and share context when needed.",
    mobileIntro:
      "Heading out while the bookmark tests are running? Open the same thread in the native Android or iOS app to check results, review changes line by line or approve the next step. Keep your computer awake so your agents can keep working there.",
    phoneCaption: "A thread in a mobile browser",
    relaySettings: "View desktop relay settings",
    team: "Invite teammates",
    teamText:
      "In Settings → Companion → Relationships, turn on Enable subagent personas. Pick a specialty and a model for each companion, then invite them from the thread’s companion menu.",
    customize: "Choose how she greets you",
    customizeText:
      "Create a character in Settings → Companion. Ask her to call you “Librarian” and greet you with a question about your next read when you open Bookshelf.",
    poses: "Match the portrait to the task",
    posesText:
      "Start with one idle image. Add pictures or looping videos for any of 12 states, including thinking, coding and waiting for input. Empty slots use the idle image.",
    desktop: "See progress on your desktop",
    desktopText:
      "Turn on Desktop companion in Portraits and layout. Minimize the main window and drag your companion to a corner to keep the task status in view.",
    remember: "Save a preference",
    rememberText:
      "Choose Remember in the portrait menu and add “Before fixing a bug, write a test that reproduces it.” Your companion can draw on this preference next time.",
    revisit: "Trace a decision",
    revisitText:
      "Search memories by date or category, check their sources and edit or archive outdated notes. Browse the diary by date, author or favorites to revisit a fix.",
    privacy: "Choose what to keep",
    privacyText:
      "Private conversation pauses recall, learning and diary entries for that thread. Automatic memory and diary writing use your text model’s quota. Set limits or disable them in settings.",
    workflow: "From bug to PR",
    workflowIntro:
      "You left one book on page 7 and another with the same title on page 42. Why do both books open on page 42 the next time you read them?",
    reproduce: "Write a regression test",
    reproduceText:
      "Attach a screenshot and bookmarks.js to your message. Ask the agent to reproduce the bug with a test that saves each book’s position and reads both back.",
    split: "Work in parallel with Git worktrees",
    splitText:
      "Have one agent fix the bug. Choose New worktree in a second thread and ask another agent to check page limits. Each has its own files to edit and test.",
    review: "Review the diff line by line",
    reviewText:
      "Both saving and loading now use book.id in place of book.title. Select the line that loads the bookmark and ask “How do we migrate bookmarks saved by title?”",
    test: "Run tests in the terminal",
    testText:
      "Run the new regression test, then the reader’s test suite. If a test fails, select the error in the built-in terminal and attach it to your next message.",
    browser: "Verify in the browser",
    browserText:
      "Open a local preview beside the conversation. Reopen both books and check for pages 7 and 42. If a page number looks wrong, mark that area and send it to the agent.",
    pullRequest: "Open a PR and follow CI",
    pullRequestText:
      "Compare your branch with the base branch to review the whole fix. Commit and push, open a GitHub pull request and follow checks and review comments in the thread.",
    reference: "Reference another thread",
    referenceText:
      "Type @ to find a thread or drag it in from the sidebar. The agent working on migration can look up why the fix uses a book ID.",
    delegate: "Delegate a review",
    delegateText:
      "With an agent that supports delegation, ask a helper to check old bookmarks. Expand its task to follow progress or ask the lead agent for a summary.",
    handoff: "Switch agents mid-thread",
    handoffText:
      "When you switch providers, NagiCode prioritizes the original request, recent messages and key command results. The next agent can pick up at the failing test.",
    delegationGuide: "How to delegate tasks",
    host: "Enable access on your computer",
    hostText:
      "In the desktop app, open Settings → Sharing & access, enable network access and restart NagiCode. Return to the same settings and choose Create pairing link.",
    pair: "Pair your phone",
    pairText:
      "On the same network, scan the QR code or open the pairing link. Choose the original project and thread, then ask “Did the migration test for old bookmarks pass?”",
    phoneTeam: "Invite a companion from your phone",
    phoneTeamText:
      "Open Companions in the thread menu. Tap a portrait to choose the lead, then tap Invite next to Mari. Back in chat, ask “Can Mari check whether old bookmarks still work after the update?”",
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
    irohaStyle:
      "A sleepy bookworm who gets straight to the point. Ask her to find out why both books open on the same page.",
    irohaLine: "“Just leave the paperwork there, Sensei… Five more minutes…”",
    hare: "Hare",
    hareStyle:
      "A soft-spoken engineer who leads with the answer. Ask her to save and load progress by book ID instead of title.",
    hareLine: "“Sensei, what feature should we add to Bookshelf today?”",
    ibuki: "Ibuki",
    ibukiStyle:
      "She loves drawing and explaining ideas with examples. Have her test that one book stays on page 7 and the other on page 42.",
    ibukiLine: "“Hmm… Sensei, how did the sun I drew turn into pudding?”",
    mari: "Mari",
    mariStyle:
      "Gentle and thoughtful, she puts readers first. Ask her to check whether they can recover old bookmarks after upgrading.",
    mariLine: "“Let’s take a little break, Sensei. I’ll stay with you.”",
    rights:
      "Blue Archive characters © NEXON Games Co., Ltd. and their respective rights holders. All rights reserved.",
    independent:
      "This unofficial fan art illustrates the companion feature. NagiCode has no affiliation with Blue Archive or its rights holders and receives no sponsorship or endorsement from them.",
    create: "Create a character",
    byline: "Sample companion diary",
    entry: "The bookmark that switched books",
    story:
      "Two books with the same title were sharing one bookmark. We left one on page 7, but when we opened it again, it jumped to page 42 of the other book.",
    ending:
      "We started saving progress by book ID. After the test passed, I peeked one more time. Page 7, right where we left it.",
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
      "スレッド上部のアイコンからメインのパートナーを選び、ほかの仲間を招待できます。同じ題名の本でしおりが混ざる不具合なら、こんな分担ができます。",
    profileSettings: "プロフィールの設定画面を見る",
    diaryIntro:
      "先週、しおりの保存方法を変えたのはなぜ？ 立ち絵から「記憶と日記」を開くと、記憶には「同じ題名でも本ごとに進み具合を記録する」というルールが、日記にはその理由を突き止めた日の出来事が残ります。",
    codingIntro:
      "ACP 対応のエージェントを自由に組み合わせられます。例えば、Codex にしおりの保存方法の変更を、Claude Code に古いデータの確認を依頼。別々のスレッドで作業しながら、必要なときに情報を共有できます。",
    mobileIntro:
      "しおりのテスト中に出かける時間になったら、Android・iOS のネイティブアプリで同じスレッドを開きましょう。テスト結果や行ごとの差分を確認し、次の操作を承認できます。エージェントはパソコンで動くので、スリープしないようにしておきます。",
    phoneCaption: "スマホのブラウザーで開いたスレッド",
    relaySettings: "パソコンの中継設定を見る",
    team: "仲間を招待して分担する",
    teamText:
      "「設定 → Companion → キャラクターの関係」でサブエージェントのペルソナを有効にします。各自の専門分野とモデルを設定し、スレッドのコンパニオンメニューから招待します。",
    customize: "呼び方や口調を決める",
    customizeText:
      "「設定 → Companion」でキャラクターを作成。例えば、あなたを「館長」と呼び、Bookshelf を開くと次に読みたい本を尋ねるように設定できます。",
    poses: "作業に合わせて立ち絵を変える",
    posesText:
      "待機中の画像が1枚あれば始められます。思考中、コーディング中、返事待ちなど12種類の状態に画像やループ動画を設定でき、空欄には待機中の画像が使われます。",
    desktop: "最小化しても進み具合を確認",
    desktopText:
      "デスクトップ版の「Portraits and layout」で「デスクトップの看板娘」をオンにします。ウィンドウを最小化したら、作業状況を表示する立ち絵を画面の隅にドラッグできます。",
    remember: "好みを覚えてもらう",
    rememberText:
      "立ち絵のメニューから「バグを直す前に、まず再現テストを書いて」と記憶に追加。次に不具合が起きたときも、パートナーがこの好みを参考にできます。",
    revisit: "判断の理由を振り返る",
    revisitText:
      "日付や分類で記憶を検索し、出典を確認して編集やアーカイブができます。日記はカレンダー、書き手、お気に入りから探せます。",
    privacy: "記録する会話を選ぶ",
    privacyText:
      "「プライベートな会話」では、その会話での記憶の参照、学習、日記への記録を一時停止します。自動記録にはテキストモデルの利用枠を使います。設定で上限を決めたり、オフにしたりできます。",
    workflow: "再現から PR まで",
    workflowIntro:
      "同じ題名の本を、片方は7ページ、もう片方は42ページまで読みました。次に開くとどちらも42ページから始まるのはなぜでしょう？",
    reproduce: "不具合を再現するテストを書く",
    reproduceText:
      "スクリーンショットと bookmarks.js をメッセージに添付。2冊の進み具合を別々に保存して読み戻すテストをエージェントに頼みます。",
    split: "Git ワークツリーで並行開発",
    splitText:
      "一方のエージェントに修正を任せ、別のスレッドで「新しいワークツリー」を選んでページ数の上限を調べます。それぞれの作業フォルダーで同時に編集やテストができます。",
    review: "差分を行ごとに確認する",
    reviewText:
      "保存と読み込みの両方が book.title から book.id に変わりました。読み込みの行を選び、「書名で保存した古いしおりはどう移行する？」と質問できます。",
    test: "ターミナルでテストを実行",
    testText:
      "まず追加した回帰テストを、次にリーダー全体のテストを実行。失敗したら、内蔵ターミナルでエラーを選択してメッセージに添付できます。",
    browser: "ブラウザーで動作を確認",
    browserText:
      "チャットの横にローカルプレビューを開き、2冊を開き直して7ページと42ページから読めるか確認します。表示がおかしければ、その部分を囲んでエージェントに送れます。",
    pullRequest: "PR を作成して CI を確認",
    pullRequestText:
      "ベースブランチとの差分で修正全体を確認。コミットしてプッシュし、GitHub で PR を作成したら、スレッドでチェック結果やレビューのコメントを追えます。",
    reference: "別のスレッドを参照する",
    referenceText:
      "入力欄に @ を打ってスレッドを検索するか、サイドバーからドラッグします。移行担当のエージェントは、本の ID を使うことにした経緯を必要に応じて確認できます。",
    delegate: "レビューを分担する",
    delegateText:
      "タスクの委任に対応したエージェントなら、古いしおりの確認を別のエージェントに任せられます。サブタスクを開いて進み具合を見たり、メインのスレッドで結果をまとめてもらったりできます。",
    handoff: "途中でエージェントを交代",
    handoffText:
      "プロバイダーを切り替えると、最初の依頼、直近のやり取り、主要なコマンドの結果を優先して引き継ぎます。次のエージェントは失敗したテストから調査を続けられます。",
    delegationGuide: "タスクの委任ガイド",
    host: "パソコンで接続を許可する",
    hostText:
      "デスクトップ版の「設定 → 共有とアクセス」でネットワークアクセスを有効にし、NagiCode を再起動します。同じ画面で「ペアリングリンクを作成」を選びます。",
    pair: "スマホでペアリングする",
    pairText:
      "同じネットワークで QR コードを読み取るか、リンクを開きます。元のプロジェクトとスレッドを選び、「古いしおりの移行テストは通った？」と続けて聞けます。",
    phoneTeam: "スマホから仲間に仕事を頼む",
    phoneTeamText:
      "スレッドのメニューでパートナーの一覧を開き、立ち絵をタップしてリーダーを選びます。マリーの「招待」をタップして、チャットで「更新後も古いしおりが使えるか、マリーに確認してもらって」と頼めます。",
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
    irohaStyle:
      "読書とお昼寝が大好きで、話すときは要点から。2冊とも同じページで開く原因を探してもらいましょう。",
    irohaLine: "「ふぁ……書類はそこに置いてください、先生……あと5分だけ……」",
    hare: "ハレ",
    hareStyle:
      "静かな声で結論から話すエンジニア。進み具合の保存と読み込みに、書名の代わりに本の ID を使う修正を任せます。",
    hareLine: "「先生、今日は Bookshelf にどんな機能を追加する？」",
    ibuki: "イブキ",
    ibukiStyle:
      "お絵描きが大好きで、例え話が得意。片方が7ページ、もう片方が42ページで開くことを確かめるテストを頼みます。",
    ibukiLine: "「あれ……先生、イブキが描いたお日さまがプリンになっちゃった……」",
    mari: "マリー",
    mariStyle:
      "穏やかで読者思い。アップデートした後も、前に保存したしおりが使えるか確認してもらいましょう。",
    mariLine: "「先生、少し手を休めましょう。私もご一緒しますね。」",
    rights:
      "『ブルーアーカイブ』のキャラクターの著作権は NEXON Games Co., Ltd. および各権利者に帰属します。© NEXON Games Co., Ltd.",
    independent:
      "掲載している立ち絵はパートナー機能を紹介するための非公式ファンアートです。NagiCode は原作および各権利者とは無関係で、協賛や推薦も受けていません。",
    create: "自分だけのキャラクターを作る",
    byline: "パートナーの日記の例",
    entry: "別の本に迷い込んだしおり",
    story:
      "同じタイトルの本が、しおりを一つだけ共有していた。7ページで閉じたはずの本を開いたら、もう一冊の42ページに飛んでしまう。",
    ending:
      "進み具合を本の ID ごとに保存するようにした。テストが通ってから、こっそりもう一度開いてみた。ちゃんと7ページのままだった。",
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
