import { copy } from "./copy.js";

const get = (selector) => document.querySelector(selector);
const port = chrome.runtime.connect({ name: "side-panel" });
const form = get("form");
const link = get("#link");
document.documentElement.lang = chrome.i18n.getUILanguage();
for (const key of ["help", "connect", "disconnect", "retry"])
  get("#" + key).textContent = copy[key];
link.placeholder = copy.link;
link.setAttribute("aria-label", copy.link);
get("#more").setAttribute("aria-label", copy.more);
get("#disconnect").onclick = () => {
  get("#options").hidePopover();
  port.postMessage({ type: "disconnect" });
};
get("#retry").onclick = () => port.postMessage({ type: "connect" });

form.onsubmit = (event) => {
  event.preventDefault();
  try {
    const pasted = new URL(link.value.trim());
    const url =
      pasted.protocol === "t3code:" ? new URL(pasted.searchParams.get("pairingUrl")) : pasted;
    const token = new URLSearchParams(url.hash.slice(1)).get("token");
    const target = new URL(url.searchParams.get("host") || url.origin);
    if (
      !token ||
      !["http:", "https:"].includes(target.protocol) ||
      target.username ||
      target.password
    )
      throw new Error();
    port.postMessage({ type: "connect", pair: { origin: target.origin, token } });
    link.value = "";
  } catch {
    get("#error").textContent = copy.invalid;
  }
};

const cards = new Map();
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

port.onMessage.addListener(({ status, origin, tabs, image, tabId }) => {
  if (image) {
    const preview = cards.get(tabId)?.querySelector(".preview");
    if (preview?.dataset.revision) {
      preview.src = image;
      preview.hidden = false;
    }
    return;
  }
  for (const key of cards.keys()) if (!tabs.some((tab) => tab.tabId === key)) cards.delete(key);
  const active = tabs.length > 0;
  const ready = status === "ready";
  const pending = status === "connecting";
  get("#status").textContent = active
    ? copy.running(tabs.length)
    : ready
      ? copy.ready
      : pending
        ? copy.connecting
        : copy.offline;
  get("#heading").textContent = ready ? copy.connected : pending ? copy.connecting : copy.pair;
  get("#dot").className = active ? "working" : status;
  get("#more").hidden = !origin;
  get("#origin").textContent = origin;
  get("#error").textContent = ["invalid", "failed", "busy", "disabled"].includes(status)
    ? copy[status]
    : "";
  get("#empty").hidden = active;
  get("#tabs").hidden = !active;
  get("#tabs").replaceChildren(...tabs.map(card));
  form.hidden = Boolean(origin) || pending;
  get("#retry").hidden = !origin || pending || ready;
});
port.onDisconnect.addListener(() => location.reload());
