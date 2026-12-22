import { copy } from "./copy.js";
import { installGuard } from "./guard.js";

const world = "t3-browser-control";
const binding = "t3BrowserRequest";
const tabs = new Map();
const byBrowserId = new Map();
let themeAccent;
const portrait = fetch(chrome.runtime.getURL("idle.webp"))
  .then((response) => response.arrayBuffer())
  .then(
    (buffer) => "data:image/webp;base64," + btoa(String.fromCharCode(...new Uint8Array(buffer))),
  );

export function tabList() {
  return Array.from(tabs.values(), ({ tabId, title, owner, url, revision }) => ({
    tabId,
    title,
    owner,
    url,
    revision,
  }));
}

export async function thumbnail(tabId) {
  const tab = tabs.get(tabId);
  if (!tab || tab.owner !== "agent") return;
  const { cssVisualViewport } = await debug(tab, "Page.getLayoutMetrics");
  const { pageX, pageY, clientWidth, clientHeight } = cssVisualViewport;
  if (!clientWidth || !clientHeight) return;
  const { data } = await debug(tab, "Page.captureScreenshot", {
    format: "jpeg",
    quality: 65,
    clip: {
      x: pageX,
      y: pageY,
      width: clientWidth,
      height: clientHeight,
      scale: Math.min(1, 480 / clientWidth, 400 / clientHeight),
    },
  });
  return "data:image/jpeg;base64," + data;
}

function send(tab, message) {
  if (tab.socket.readyState === WebSocket.OPEN)
    tab.socket.send(JSON.stringify({ ...message, tabId: tab.tabId }));
}

function debug(tab, method, params = {}, sessionId) {
  const target = { tabId: tab.id };
  if (sessionId) target.sessionId = sessionId;
  return chrome.debugger.sendCommand(target, method, params);
}

async function install(tab, sessionId) {
  await debug(tab, "Page.enable", {}, sessionId);
  await debug(tab, "Runtime.addBinding", { name: binding, executionContextName: world }, sessionId);
  await debug(
    tab,
    "Page.addScriptToEvaluateOnNewDocument",
    {
      worldName: world,
      source:
        "(" +
        installGuard.toString() +
        ")(" +
        JSON.stringify(copy) +
        "," +
        JSON.stringify(await portrait) +
        "," +
        JSON.stringify(themeAccent) +
        ")",
      runImmediately: true,
    },
    sessionId,
  );
}

async function render(tab, owner = tab.owner) {
  await Promise.all(
    [...tab.contexts].map(async ([key, { contextId, sessionId }]) => {
      try {
        const result = await debug(
          tab,
          "Runtime.evaluate",
          {
            contextId,
            expression:
              "globalThis.t3BrowserControl?.(..." + JSON.stringify([owner, themeAccent]) + ")",
          },
          sessionId,
        );
        if (result.exceptionDetails) tab.contexts.delete(key);
      } catch {
        tab.contexts.delete(key);
      }
    }),
  );
}

async function setOwner(tab, owner) {
  // New documents must have the right owner before the first page event, even during reload.
  if (tab.ownerScript) {
    await debug(tab, "Page.removeScriptToEvaluateOnNewDocument", tab.ownerScript);
    tab.ownerScript = undefined;
  }
  if (owner !== "agent") {
    tab.ownerScript = await debug(tab, "Page.addScriptToEvaluateOnNewDocument", {
      worldName: world,
      source: "globalThis.t3BrowserControl?.(" + JSON.stringify(owner) + ")",
    });
  }
  tab.owner = owner;
  await render(tab);
  tab.changed();
}

export function refreshGuards() {
  for (const tab of tabs.values()) void render(tab);
}

async function detach(tab, closePage) {
  if (tabs.get(tab.tabId) !== tab) return;
  tabs.delete(tab.tabId);
  byBrowserId.delete(tab.id);
  tab.changed();
  if (tab.id === undefined) return;
  await render(tab, "off");
  await chrome.debugger.detach({ tabId: tab.id }).catch(() => {});
  if (closePage && tab.owner !== "browser") await chrome.tabs.remove(tab.id).catch(() => {});
}

export function detachAll() {
  themeAccent = undefined;
  for (const tab of tabs.values()) void detach(tab, false);
}

export function panelAction({ type, tabId }) {
  const tab = tabs.get(tabId);
  if (!tab || tab.id === undefined) return;
  if (type === "open")
    return chrome.tabs
      .update(tab.id, { active: true })
      .then((current) => chrome.windows.update(current.windowId, { focused: true }));
  if (type === "take" || type === "release") send(tab, { type: "control", take: type === "take" });
}

async function openTab(message, socket, changed) {
  const { tabId, active } = message;
  if (tabs.has(tabId)) throw new Error("This tab is already attached.");
  const tab = {
    tabId,
    socket,
    changed,
    contexts: new Map(),
    owner: "agent",
    title: "",
    url: "",
    revision: 0,
    handoff: Promise.resolve(),
  };
  tabs.set(tabId, tab);
  try {
    const created = await chrome.tabs.create({ url: "about:blank", active });
    if (tabs.get(tabId) !== tab) return chrome.tabs.remove(created.id);
    tab.id = created.id;
    byBrowserId.set(tab.id, tab);
    await chrome.debugger.attach({ tabId: tab.id }, "1.3");
    const { frameTree } = await debug(tab, "Page.getFrameTree");
    changed();
    return { targetId: frameTree.frame.id, userAgent: navigator.userAgent };
  } catch (error) {
    await detach(tab, true);
    throw error;
  }
}

async function handle(message, socket, changed) {
  if (message.type === "open") return openTab(message, socket, changed);
  const tab = tabs.get(message.tabId);
  if (!tab || tab.socket !== socket) throw new Error("The tab is closed.");
  if (message.type === "close") return detach(tab, true);
  if (message.type === "control") {
    tab.handoff = tab.handoff.then(() => setOwner(tab, message.owner)).catch(() => removed(tab.id));
    return tab.handoff;
  }
  const { method, params, sessionId } = message;
  if (
    message.type !== "debugger" ||
    /^(Browser|Storage)\.|^Network\.clearBrowser|^Target\.(?!setAutoAttach|setDiscoverTargets|getTargetInfo)/.test(
      method,
    )
  ) {
    throw new Error("Unsupported tab command.");
  }
  // Chrome delivers debugger and physical input as trusted events. Mark the former for the guard.
  if (
    method === "Input.dispatchMouseEvent" ||
    method === "Input.dispatchKeyEvent" ||
    method === "Input.dispatchTouchEvent"
  )
    params.timestamp = 1;
  // Playwright resets Runtime during attach. Install the binding after that reset.
  if (method === "Runtime.enable" && !sessionId && !tab.installed) {
    const result = await debug(tab, method, params);
    await install(tab);
    tab.installed = true;
    return result;
  }
  return debug(tab, method, params, sessionId);
}

export async function command(message, socket, changed) {
  if (message.type === "theme") {
    if (/^#[0-9a-f]{6}$/i.test(message.accent)) {
      themeAccent = message.accent;
      refreshGuards();
    }
    return;
  }
  const reply = { type: "reply", tabId: message.tabId, id: message.id };
  try {
    reply.result = await handle(message, socket, changed);
  } catch (error) {
    reply.error = error.message;
  }
  if (message.id !== undefined && socket.readyState === WebSocket.OPEN)
    socket.send(JSON.stringify(reply));
}

chrome.debugger.onEvent.addListener(async ({ tabId, sessionId }, method, params = {}) => {
  const tab = byBrowserId.get(tabId);
  if (!tab) return;
  if (method === "Runtime.bindingCalled" && params.name === binding) {
    if (params.payload === "ready") {
      tab.contexts.set([sessionId, params.executionContextId].join(":"), {
        contextId: params.executionContextId,
        sessionId,
      });
      if (tab.owner !== "agent" || themeAccent) void render(tab);
    } else if (params.payload === "take" || params.payload === "release") {
      send(tab, { type: "control", take: params.payload === "take" });
    }
    return;
  }
  if (method === "Runtime.executionContextDestroyed")
    tab.contexts.delete([sessionId, params.executionContextId].join(":"));
  if (method === "Target.attachedToTarget" && params.targetInfo.type === "iframe") {
    await install(tab, params.sessionId).catch(() => {});
  }
  if (!sessionId && method === "Page.frameNavigated" && !params.frame.parentId) {
    tab.url = URL.parse(params.frame.url)?.host ?? "";
    tab.title = "";
    tab.changed();
  }
  send(tab, { type: "event", method, params, sessionId });
});

chrome.tabs.onUpdated.addListener(async (id, change) => {
  const tab = byBrowserId.get(id);
  if (!tab || change.status !== "complete") return;
  const result = await debug(tab, "Runtime.evaluate", {
    expression: "document.title",
    returnByValue: true,
  }).catch(() => null);
  if (typeof result?.result?.value === "string") tab.title = result.result.value.slice(0, 160);
  tab.revision++;
  tab.changed();
});
function removed(id) {
  const tab = byBrowserId.get(id);
  if (!tab) return;
  send(tab, { type: "closed" });
  void detach(tab, false);
}
chrome.debugger.onDetach.addListener(({ tabId }) => removed(tabId));
chrome.tabs.onRemoved.addListener(removed);
