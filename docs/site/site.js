const translations = {
  "zh-CN": {
    menu: "菜单",
    close: "关闭",
  },
  en: {
    home: "Home",
    features: "Features",
    download: "Download",
    docs: "Docs",
    menu: "Menu",
    close: "Close",
    tagline: "Code with your favorite character",
    lead: "Run Codex and Claude Code side by side in an open-source workspace. Your companion flags changes for review and keeps a diary of what you solve together.",
    get: "Download NagiCode",
    guide: "Get started",
    companion: "Companions",
    diary: "Diary",
    coding: "Multitasking",
    mobile: "Mobile",
    captions: [
      "Choose the artwork, voice and greetings for your companion. Minimize the window and they’ll stay on your desktop to let you know when a task needs your input.",
      "Why did we change how bookmarks are stored last week? Look up the discussion in your companion’s diary. Edit memories or pause recording in a private chat.",
      "Have Codex fix a bookmark bug while Claude Code writes tests in a separate worktree. Review the diff and leave a comment on the exact line that needs work.",
      "Leave the tests running on your computer. Check results and reply from a paired phone in the same thread. Your agents and code stay on your computer.",
    ],
    setup:
      "Install NagiCode on your computer and connect a coding agent you’ve signed in to. Pair your phone to continue on the go.",
    unsigned: "Self-sign · .ipa",
    preview: "Includes pre-releases",
    releases: "All releases and changelogs",
    license: "MIT-licensed source code",
    fork: "Independent fork of T3 Code",
    iroha: "Iroha",
    hare: "Hare",
    ibuki: "Ibuki",
    mari: "Mari",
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
    features: "機能一覧",
    download: "ダウンロード",
    docs: "使い方",
    menu: "メニュー",
    close: "閉じる",
    tagline: "好きなキャラと一緒にコードを書こう",
    lead: "Codex や Claude Code で並行開発できるオープンソースの AI 開発環境。デスクトップのパートナーがレビューのタイミングを知らせ、一緒に解決したことを日記に残します。",
    get: "ダウンロード",
    guide: "はじめに",
    companion: "パートナー",
    diary: "記憶と日記",
    coding: "並行開発",
    mobile: "スマホ連携",
    captions: [
      "立ち絵や口調、あいさつを自分好みに。ウィンドウを最小化しても、パートナーがデスクトップに残って返信が必要なときにお知らせします。",
      "先週、しおりの保存方法を変えたのはなぜ？ パートナーの日記で当時のやり取りを振り返れます。記憶の編集や、プライベートチャットでの記録の一時停止もできます。",
      "Codex がしおりの不具合を直す間に、別の作業ツリーで Claude Code にテストを依頼。差分を確認し、気になる行に直接コメントできます。",
      "パソコンでテストを走らせたまま、ペアリングしたスマホで結果を確認。同じスレッドで返信でき、コードもエージェントもパソコンに残ります。",
    ],
    setup:
      "まずパソコンに NagiCode をインストールし、ログイン済みのコーディングエージェントに接続します。スマホはパソコンとペアリングして使えます。",
    unsigned: "要自己署名 · .ipa",
    preview: "プレリリースを含みます",
    releases: "すべてのリリースと更新履歴",
    license: "ソースコードは MIT ライセンス",
    fork: "T3 Code の独立したフォーク",
    iroha: "イロハ",
    hare: "ハレ",
    ibuki: "イブキ",
    mari: "マリー",
    rights:
      "『ブルーアーカイブ』のキャラクターの著作権は NEXON Games Co., Ltd. および各権利者に帰属します。© NEXON Games Co., Ltd.",
    independent:
      "上記はパートナー機能を紹介するための非公式ファンアートです。NagiCode は原作および各権利者とは無関係で、協賛や推薦も受けていません。",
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
const captions = document.querySelectorAll("figcaption p");
const menu = document.querySelector(".menu");
const navigation = document.querySelector("nav");
const dialog = document.querySelector("dialog");

language.value = locale;
language.onchange = () => {
  address.searchParams.set("lang", language.value);
  address.hash = location.hash;
  location.assign(address);
};

document.documentElement.lang = locale;
menu.setAttribute("aria-label", copy.menu);
dialog.querySelector("button").setAttribute("aria-label", copy.close);
if (locale !== "zh-CN") {
  document.title = "NagiCode — " + copy.tagline;
  document.querySelectorAll("[data-copy]").forEach((element) => {
    element.textContent = copy[element.dataset.copy];
  });
  document.querySelectorAll("[data-doc]").forEach((link) => {
    link.href = link.href.replace(".zh-CN.md", locale === "ja" ? ".ja.md" : ".md");
  });
  document.querySelector(".choices").setAttribute("aria-label", copy.features);
  document.querySelector(".primary span").textContent = copy.download;
  captions.forEach((caption, index) => {
    caption.textContent = copy.captions[index];
  });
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

const screenshot = document.querySelector(".screenshot");
const image = screenshot.querySelector("img");
const choices = document.querySelectorAll(".choices button");
choices.forEach((button, index) => {
  button.onclick = () => {
    for (const option of choices) option.setAttribute("aria-pressed", String(option === button));
    captions.forEach((caption, position) => {
      caption.hidden = position !== index;
    });
    const screen = button.dataset.screen;
    document.querySelector(".profile").hidden = screen !== "profile";
    document.querySelector(".journal").hidden = screen !== "diary";
    screenshot.hidden = screen === "profile" || screen === "diary";
    if (!screenshot.hidden) {
      screenshot.href = "assets/" + screen + ".webp";
      image.src = screenshot.href;
      image.alt = "NagiCode · " + button.textContent.trim();
    }
  };
});

screenshot.onclick = (event) => {
  event.preventDefault();
  const enlarged = dialog.querySelector("img");
  enlarged.src = image.src;
  enlarged.alt = image.alt;
  dialog.showModal();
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
