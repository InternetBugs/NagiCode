import { copyFor, defaultName } from "./copy.js";
import { portraitOf } from "./portraits.js";

const copy = copyFor(defaultName);
const get = (selector) => document.querySelector(selector);
const port = chrome.runtime.connect({ name: "side-panel" });
let catalog = new Map();
let defaultCompanionId = null;
document.documentElement.lang = chrome.i18n.getUILanguage();
get("#disconnect").textContent = copy.disconnect;
get("#retry").textContent = copy.retry;
get("#more").setAttribute("aria-label", copy.more);
get("#disconnect").onclick = () => {
  get("#options").hidePopover();
  port.postMessage({ type: "disconnect" });
};
get("#retry").onclick = () => port.postMessage({ type: "connect" });

function companionOf(id) {
  return (id && catalog.get(id)) || null;
}

function nameOf(id) {
  return companionOf(id)?.name ?? defaultName;
}

function paintPortrait(img, id) {
  const companion = companionOf(id);
  const key = companion ? companion.id + "@" + companion.revision : "default";
  if (img.dataset.companion === key) return;
  img.dataset.companion = key;
  void portraitOf(companion).then((src) => {
    if (img.dataset.companion !== key) return;
    img.hidden = !src;
    if (src) img.src = src;
  });
}

const cards = new Map();
function card({ tabId, title, url, revision, companionId }) {
  const item = cards.get(tabId) ?? get("#card").content.firstElementChild.cloneNode(true);
  cards.set(tabId, item);
  const id = companionId ?? defaultCompanionId;
  const lead = copyFor(nameOf(id));
  paintPortrait(item.querySelector(".summary img"), id);
  const preview = item.querySelector(".preview");
  if (revision && preview.dataset.revision !== String(revision)) {
    preview.dataset.revision = String(revision);
    port.postMessage({ type: "preview", tabId });
  }
  const button = item.querySelector(".control");
  const open = item.querySelector(".open");
  item.querySelector("strong").textContent = title || url || lead.browser;
  item.querySelector("p").textContent = lead.working;
  open.textContent = lead.open;
  open.onclick = () => port.postMessage({ type: "open", tabId });
  button.textContent = lead.take;
  button.onclick = () => port.postMessage({ type: "take", tabId });
  return item;
}

port.onMessage.addListener(({ status, tabs, image, tabId, companions }) => {
  if (image) {
    const preview = cards.get(tabId)?.querySelector(".preview");
    if (preview?.dataset.revision) {
      preview.src = image;
      preview.hidden = false;
    }
    return;
  }
  if (companions) {
    catalog = new Map(companions.companions.map((companion) => [companion.id, companion]));
    defaultCompanionId = companions.defaultId;
  }
  for (const key of cards.keys()) if (!tabs.some((tab) => tab.tabId === key)) cards.delete(key);
  const active = tabs.length > 0;
  const ready = status === "ready";
  const pending = ["starting", "offline", "connecting"].includes(status);
  const lead = copyFor(nameOf(defaultCompanionId));
  const ids = [...new Set(tabs.map((tab) => tab.companionId ?? defaultCompanionId))];
  get("#status").textContent = active
    ? ids.length === 1
      ? copyFor(nameOf(ids[0])).running(tabs.length)
      : lead.runningMany(tabs.length)
    : ready
      ? lead.ready
      : pending
        ? lead.connecting
        : lead.offline;
  get("#heading").textContent = ready ? lead.connected : pending ? lead.connecting : lead[status];
  get("#dot").className = active ? "working" : status;
  get("#more").hidden = !ready;
  get("#help").textContent =
    status === "waiting" ? lead.help : status === "busy" ? lead.busyHelp : "";
  paintPortrait(get("#empty img"), defaultCompanionId);
  get("#empty").hidden = active;
  get("#tabs").hidden = !active;
  get("#tabs").replaceChildren(...tabs.map(card));
  get("#retry").textContent = status === "busy" ? lead.takeover : lead.retry;
  get("#retry").hidden = pending || ready;
});
port.onDisconnect.addListener(() => location.reload());
