import { copy } from "./copy.js";

const get = (selector) => document.querySelector(selector);
const port = chrome.runtime.connect({ name: "side-panel" });
const chat = get("#chat");
const showTabs = get("#show-tabs");
const tabList = get("#tabs");
let currentTabs = [];
let chatTimeout;
let chatUrl;
let chatToken;
document.documentElement.lang = chrome.i18n.getUILanguage();
get("#disconnect").textContent = copy.disconnect;
get("#retry").textContent = copy.retry;
get("#more").setAttribute("aria-label", copy.more);
get("#disconnect").onclick = () => {
  get("#options").hidePopover();
  port.postMessage({ type: "disconnect" });
};
get("#retry").onclick = () => {
  if (chatToken) openChat();
  else if (chatUrl) {
    showLoading();
    port.postMessage({ type: "retry-chat" });
  } else port.postMessage({ type: "connect" });
};
showTabs.textContent = copy.tabs;
showTabs.onclick = () => {
  showTabs.setAttribute("aria-expanded", String(tabList.hidden));
  renderTabs();
};

function showLoading() {
  clearTimeout(chatTimeout);
  chat.hidden = true;
  get("#empty").hidden = false;
  get("#heading").textContent = copy.loadingChat;
  get("#help").textContent = "";
  get("#retry").hidden = true;
  chatTimeout = setTimeout(showFailure, 30000);
}

function showFailure() {
  clearTimeout(chatTimeout);
  chat.hidden = true;
  chat.removeAttribute("src");
  get("#empty").hidden = false;
  get("#heading").textContent = copy.chatFailed;
  get("#retry").hidden = false;
}

function openChat() {
  showLoading();
  chat.src = chatUrl;
}

window.addEventListener("message", (event) => {
  if (!chatToken || event.source !== chat.contentWindow || event.origin !== chatUrl) return;
  if (event.data === "nagi-chat-auth") {
    event.ports[0]?.postMessage(chatToken);
    return;
  }
  if (event.data !== "nagi-chat-ready") return;
  clearTimeout(chatTimeout);
  get("#empty").hidden = true;
  chat.hidden = false;
});

const cards = new Map();
function renderTabs() {
  tabList.hidden =
    currentTabs.length === 0 ||
    (!showTabs.hidden && showTabs.getAttribute("aria-expanded") !== "true");
  if (tabList.hidden) {
    cards.clear();
    tabList.replaceChildren();
    return;
  }
  for (const key of cards.keys()) {
    if (!currentTabs.some((tab) => tab.tabId === key)) cards.delete(key);
  }
  tabList.replaceChildren(...currentTabs.map(card));
}

function card({ tabId, title, url, owner, revision }) {
  const item = cards.get(tabId) ?? get("#card").content.firstElementChild.cloneNode(true);
  cards.set(tabId, item);
  const preview = item.querySelector(".preview");
  if (owner !== "agent") {
    preview.hidden = true;
    preview.removeAttribute("src");
    delete preview.dataset.revision;
  } else if (revision && preview.dataset.revision !== String(revision)) {
    preview.dataset.revision = String(revision);
    port.postMessage({ type: "preview", tabId });
  }
  const button = item.querySelector(".control");
  const open = item.querySelector(".open");
  item.querySelector("strong").textContent = title || url || copy.browser;
  item.querySelector("p").textContent =
    owner === "browser" ? copy.mine : owner === "viewer" ? copy.viewer : copy.working;
  open.textContent = copy.open;
  open.onclick = () => port.postMessage({ type: "open", tabId });
  button.textContent = owner === "browser" ? copy.release : copy.take;
  button.disabled = owner === "viewer";
  button.onclick = () =>
    port.postMessage({ type: owner === "browser" ? "release" : "take", tabId });
  return item;
}

port.onMessage.addListener(({ type, token, status, tabs, image, tabId, chatPort }) => {
  if (type === "panel-session") {
    if (!chatUrl) return;
    chatToken = token;
    if (chatToken) openChat();
    else showFailure();
    return;
  }
  if (image) {
    const preview = cards.get(tabId)?.querySelector(".preview");
    if (preview?.dataset.revision) {
      preview.src = image;
      preview.hidden = false;
    }
    return;
  }
  currentTabs = tabs;
  const active = tabs.length > 0;
  const ready = status === "ready";
  const pending = ["starting", "offline", "connecting"].includes(status);
  get("#status").textContent = active
    ? copy.running(tabs.length)
    : ready
      ? copy.ready
      : pending
        ? copy.connecting
        : copy.offline;
  get("#dot").className = active ? "working" : status;
  get("#more").hidden = !ready;
  showTabs.hidden = !active || !chatPort;
  if (showTabs.hidden) showTabs.setAttribute("aria-expanded", "false");
  renderTabs();
  if (chatPort) {
    if (!chatUrl) showLoading();
    chatUrl = "http://127.0.0.1:" + chatPort;
    return;
  }
  chatUrl = undefined;
  chatToken = undefined;
  clearTimeout(chatTimeout);
  chat.hidden = true;
  chat.removeAttribute("src");
  get("#heading").textContent = ready ? copy.connected : pending ? copy.connecting : copy[status];
  get("#help").textContent = ready ? copy.update : status === "waiting" ? copy.help : "";
  get("#empty").hidden = active;
  get("#retry").hidden = pending || ready;
});
port.onDisconnect.addListener(() => location.reload());
