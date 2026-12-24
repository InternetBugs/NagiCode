import { copyFor, defaultName } from "./copy.js";
import { installGuard } from "./guard.js";
import { portraitOf } from "./portraits.js";

const world = "t3-browser-control";
const binding = "t3BrowserRequest";
const GROUP_COLOR_HUES = [
  ["red", 4],
  ["orange", 28],
  ["yellow", 46],
  ["green", 138],
  ["cyan", 184],
  ["blue", 214],
  ["purple", 272],
  ["pink", 328],
];
const STATUS_EMOJI = {
  waiting: "⏳",
  paused: "⏸️",
  running: "▶️",
  failed: "❌",
  completed: "✅",
  idle: "💤",
};
const STATUS_PRIORITY = ["waiting", "paused", "running", "failed", "completed", "idle"];
const inputMethods = new Set([
  "Input.dispatchMouseEvent",
  "Input.dispatchKeyEvent",
  "Input.dispatchTouchEvent",
]);
const tabs = new Map();
const byBrowserId = new Map();
const windowGroups = new Map();
const managedGroups = new Set();
const groupLocks = new Map();
let themeAccent;
let companionRevision = 0;
let defaultCompanionId;
const companions = new Map();
const tabCompanions = new Map();

function companionOf(tabId) {
  const id = tabCompanions.get(tabId) ?? defaultCompanionId;
  return (id !== undefined && companions.get(id)) || null;
}

function companionKey(tabId) {
  const companion = companionOf(tabId);
  return companion ? companion.id + "@" + companion.revision : "default";
}

async function guardCompanion(tabId) {
  const companion = companionOf(tabId);
  return { copy: copyFor(companion?.name ?? defaultName), portrait: await portraitOf(companion) };
}

export function companionState() {
  return {
    defaultId: defaultCompanionId ?? null,
    revision: companionRevision,
    companions: [...companions.values()],
  };
}

export function tabList() {
  return Array.from(tabs.values())
    .filter((tab) => tab.owner === "agent")
    .map(({ tabId, title, url, revision }) => ({
      tabId,
      title,
      url,
      revision,
      companionId: tabCompanions.get(tabId) ?? defaultCompanionId ?? null,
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
  tab.baked = companionKey(tab.tabId);
  const companion = await guardCompanion(tab.tabId);
  await debug(
    tab,
    "Page.addScriptToEvaluateOnNewDocument",
    {
      worldName: world,
      source:
        "(" +
        installGuard.toString() +
        ")(" +
        JSON.stringify(companion.copy) +
        "," +
        JSON.stringify(companion.portrait) +
        "," +
        JSON.stringify(themeAccent) +
        ")",
      runImmediately: true,
    },
    sessionId,
  );
}

function applyCompanion(tab) {
  if (!tab.contexts.size) return Promise.resolve();
  return guardCompanion(tab.tabId).then((companion) =>
    evaluateContexts(tab, "globalThis.t3BrowserCompanion?.(" + JSON.stringify(companion) + ")"),
  );
}

export function refreshCompanions() {
  for (const tab of tabs.values()) {
    tab.baked = companionKey(tab.tabId);
    void applyCompanion(tab);
  }
}

async function evaluateContexts(tab, expression) {
  await Promise.all(
    [...tab.contexts].map(async ([key, { contextId, sessionId }]) => {
      try {
        const result = await debug(tab, "Runtime.evaluate", { contextId, expression }, sessionId);
        if (result.exceptionDetails) tab.contexts.delete(key);
      } catch {
        tab.contexts.delete(key);
      }
    }),
  );
}

function render(tab, owner = tab.owner) {
  return evaluateContexts(
    tab,
    "globalThis.t3BrowserControl?.(..." + JSON.stringify([owner, themeAccent]) + ")",
  );
}

function setInput(tab, active) {
  return evaluateContexts(tab, "globalThis.t3BrowserInput?.(" + JSON.stringify(active) + ")");
}

async function trackInput(tab, run) {
  if (tab.owner === "browser" || !tab.contexts.size) return run();
  const first = tab.dispatching === 0;
  tab.dispatching++;
  if (first) tab.inputGate = setInput(tab, true);
  const gate = tab.inputGate;
  try {
    await gate;
    return await run();
  } finally {
    tab.dispatching = Math.max(0, tab.dispatching - 1);
    if (tab.dispatching === 0) {
      tab.inputGate = undefined;
      void setInput(tab, false);
    }
  }
}

function accentToGroupColor(hex) {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return "grey";
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  const l = (max + min) / 2;
  const s = delta === 0 ? 0 : delta / (1 - Math.abs(2 * l - 1));
  if (s < 0.14 || l < 0.08 || l > 0.96) return "grey";
  let h;
  if (max === r) h = ((g - b) / delta + 6) % 6;
  else if (max === g) h = (b - r) / delta + 2;
  else h = (r - g) / delta + 4;
  h *= 60;
  let best = "grey";
  let bestDistance = Infinity;
  for (const [color, anchor] of GROUP_COLOR_HUES) {
    const diff = Math.abs(h - anchor);
    const distance = Math.min(diff, 360 - diff);
    if (distance < bestDistance) {
      best = color;
      bestDistance = distance;
    }
  }
  return best;
}

function groupColor() {
  return themeAccent ? accentToGroupColor(themeAccent) : "grey";
}

function groupName(tabId) {
  return companionOf(tabId)?.name ?? defaultName;
}

function effectiveTabStatus(tab) {
  if (tab.taskStatus === "waiting") return "waiting";
  if (tab.owner === "browser") return "paused";
  return tab.taskStatus ?? "running";
}

function groupTitleFor(groupId) {
  let best;
  let bestRank = STATUS_PRIORITY.length;
  let bestTabId;
  for (const tab of tabs.values()) {
    if (tab.groupId !== groupId) continue;
    const rank = STATUS_PRIORITY.indexOf(effectiveTabStatus(tab));
    if (rank !== -1 && rank < bestRank) {
      best = STATUS_PRIORITY[rank];
      bestRank = rank;
      bestTabId = tab.tabId;
    }
  }
  const name = groupName(bestTabId);
  return best ? STATUS_EMOJI[best] + " " + name : name;
}

function dropManagedGroup(groupId) {
  managedGroups.delete(groupId);
  for (const [windowId, id] of windowGroups) {
    if (id === groupId) windowGroups.delete(windowId);
  }
}

async function refreshGroup(groupId, setColor = false) {
  if (groupId === undefined || !managedGroups.has(groupId) || !chrome.tabGroups) return;
  const properties = setColor
    ? { title: groupTitleFor(groupId), color: groupColor() }
    : { title: groupTitleFor(groupId) };
  try {
    await chrome.tabGroups.update(groupId, properties);
  } catch {
    dropManagedGroup(groupId);
  }
}

function refreshAllGroups(setColor = false) {
  for (const groupId of managedGroups) void refreshGroup(groupId, setColor);
}

function assignToGroup(tab, created) {
  const windowId = created.windowId;
  const previous = groupLocks.get(windowId) ?? Promise.resolve();
  const task = previous.then(async () => {
    if (tabs.get(tab.tabId) !== tab || !chrome.tabGroups) return;
    let groupId = windowGroups.get(windowId);
    let isNew = false;
    if (groupId !== undefined) {
      try {
        await chrome.tabs.group({ tabIds: [created.id], groupId });
      } catch {
        dropManagedGroup(groupId);
        groupId = undefined;
      }
    }
    if (groupId === undefined) {
      groupId = await chrome.tabs.group({
        tabIds: [created.id],
        createProperties: { windowId },
      });
      managedGroups.add(groupId);
      windowGroups.set(windowId, groupId);
      isNew = true;
    }
    if (tabs.get(tab.tabId) !== tab) {
      await refreshGroup(groupId, isNew);
      return;
    }
    tab.groupId = groupId;
    await refreshGroup(groupId, isNew);
  });
  const settled = task.catch(() => {});
  groupLocks.set(windowId, settled);
  void settled.then(() => {
    if (groupLocks.get(windowId) === settled) groupLocks.delete(windowId);
  });
  return settled;
}

function setTaskStatus(tabId, status) {
  if (!Object.hasOwn(STATUS_EMOJI, status)) return;
  const tab = tabs.get(tabId);
  if (!tab || tab.taskStatus === status) return;
  tab.taskStatus = status;
  void refreshGroup(tab.groupId);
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
  void refreshGroup(tab.groupId);
  await render(tab);
  tab.changed();
}

export function refreshGuards() {
  for (const tab of tabs.values()) void render(tab);
}

async function detach(tab, closePage) {
  if (tabs.get(tab.tabId) !== tab) return;
  const { groupId } = tab;
  tabs.delete(tab.tabId);
  tabCompanions.delete(tab.tabId);
  byBrowserId.delete(tab.id);
  void refreshGroup(groupId);
  tab.changed();
  if (tab.id === undefined) return;
  await render(tab, "off");
  await chrome.debugger.detach({ tabId: tab.id }).catch(() => {});
  if (closePage && tab.owner !== "browser") await chrome.tabs.remove(tab.id).catch(() => {});
}

export function detachAll() {
  const title = groupName();
  themeAccent = undefined;
  defaultCompanionId = undefined;
  companions.clear();
  tabCompanions.clear();
  companionRevision++;
  const groups = [...managedGroups];
  managedGroups.clear();
  windowGroups.clear();
  for (const tab of tabs.values()) void detach(tab, false);
  if (chrome.tabGroups) {
    for (const groupId of groups) {
      void chrome.tabGroups.update(groupId, { title }).catch(() => {});
    }
  }
}

export function panelAction({ type, tabId }) {
  const tab = tabs.get(tabId);
  if (!tab || tab.id === undefined) return;
  if (type === "open")
    return chrome.tabs
      .update(tab.id, { active: true })
      .then((current) => chrome.windows.update(current.windowId, { focused: true }));
  if (type === "take") send(tab, { type: "control", take: true });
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
    dispatching: 0,
    inputGate: undefined,
    handoff: Promise.resolve(),
  };
  tabs.set(tabId, tab);
  try {
    const created = await chrome.tabs.create({ url: "about:blank", active });
    if (tabs.get(tabId) !== tab) return chrome.tabs.remove(created.id);
    tab.id = created.id;
    byBrowserId.set(tab.id, tab);
    await assignToGroup(tab, created);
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
  // Playwright resets Runtime during attach. Install the binding after that reset.
  if (method === "Runtime.enable" && !sessionId && !tab.installed) {
    const result = await debug(tab, method, params);
    await install(tab);
    tab.installed = true;
    return result;
  }
  if (inputMethods.has(method)) {
    return trackInput(tab, () => debug(tab, method, params, sessionId));
  }
  return debug(tab, method, params, sessionId);
}

export async function command(message, socket, changed) {
  if (message.type === "theme") {
    if (/^#[0-9a-f]{6}$/i.test(message.accent)) {
      themeAccent = message.accent;
      refreshGuards();
      refreshAllGroups(true);
    }
    return;
  }
  if (message.type === "companion") {
    const id = typeof message.id === "string" ? message.id.trim() : "";
    const name = typeof message.name === "string" ? message.name.trim() : "";
    const portrait = typeof message.portrait === "string" ? message.portrait : null;
    const previous = companions.get(id);
    if (!id || !name || (previous && previous.name === name && previous.portrait === portrait))
      return;
    companions.set(id, { id, name, portrait, revision: ++companionRevision });
    refreshAllGroups();
    refreshCompanions();
    changed();
    return;
  }
  if (message.type === "companion-tabs") {
    const nextDefault = typeof message.defaultId === "string" ? message.defaultId : undefined;
    let updated = nextDefault !== defaultCompanionId;
    for (const assignment of Array.isArray(message.tabs) ? message.tabs : []) {
      const tabId = typeof assignment?.tabId === "string" ? assignment.tabId : "";
      const companionId =
        typeof assignment?.companionId === "string" ? assignment.companionId : undefined;
      if (!tabId || tabCompanions.get(tabId) === companionId) continue;
      if (companionId === undefined) tabCompanions.delete(tabId);
      else tabCompanions.set(tabId, companionId);
      updated = true;
    }
    if (!updated) return;
    defaultCompanionId = nextDefault;
    companionRevision++;
    refreshAllGroups();
    refreshCompanions();
    changed();
    return;
  }
  if (message.type === "status") {
    setTaskStatus(message.tabId, message.status);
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
      if (companionKey(tab.tabId) !== tab.baked) void applyCompanion(tab);
      if (tab.dispatching > 0) void setInput(tab, true);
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
  if (!tab) return;
  if ("groupId" in change) {
    const previousGroupId = tab.groupId;
    const none = chrome.tabGroups?.TAB_GROUP_ID_NONE ?? -1;
    tab.groupId = change.groupId === none ? undefined : change.groupId;
    if (previousGroupId !== tab.groupId) {
      void refreshGroup(previousGroupId);
      void refreshGroup(tab.groupId);
    }
  }
  if (change.status !== "complete") return;
  const result = await debug(tab, "Runtime.evaluate", {
    expression: "document.title",
    returnByValue: true,
  }).catch(() => null);
  if (typeof result?.result?.value === "string") tab.title = result.result.value.slice(0, 160);
  tab.revision++;
  tab.changed();
});
chrome.tabGroups?.onRemoved.addListener(({ id }) => dropManagedGroup(id));
function removed(id) {
  const tab = byBrowserId.get(id);
  if (!tab) return;
  send(tab, { type: "closed" });
  void detach(tab, false);
}
chrome.debugger.onDetach.addListener(({ tabId }) => removed(tabId));
chrome.tabs.onRemoved.addListener(removed);
