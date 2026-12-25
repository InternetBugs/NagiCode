import {
  command,
  companionState,
  detachAll,
  panelAction,
  refreshGuards,
  tabList,
  thumbnail,
} from "./tabs.js";

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
const panels = new Set();
const ports = [13769, 13770, 13771, 13772];
const protocol = "nagi-browser-v1";
let connection;
let discovering = false;
let status = "starting";
let retryTimer;
let retryDelay = 1000;
let sentCompanions = "";

function publish(next = status, withCompanions = false) {
  status = next;
  const tabs = tabList();
  const { defaultId, revision, companions } = companionState();
  const key = revision + ":" + defaultId;
  const fresh = key !== sentCompanions;
  sentCompanions = key;
  const state = fresh || withCompanions ? { defaultId, companions } : undefined;
  for (const port of panels) port.postMessage({ status, tabs, companions: state });
  void chrome.action.setBadgeText({ text: tabs.length ? String(tabs.length) : "" });
}

function retry(reason) {
  publish(reason);
  retryTimer = setTimeout(connect, retryDelay);
  retryDelay = Math.min(30000, retryDelay * 2);
}

async function connect() {
  if (
    connection ||
    discovering ||
    status === "paused" ||
    status === "busy" ||
    status === "starting"
  )
    return;
  clearTimeout(retryTimer);
  if (status === "offline") publish("connecting");
  discovering = true;
  try {
    for (const port of ports) {
      const path = "127.0.0.1:" + port + "/api/browser-extension/ws";
      // Chromium throttles retries after repeated failed WebSocket handshakes.
      const response = await fetch("http://" + path, {
        method: "HEAD",
        cache: "no-store",
        credentials: "omit",
        redirect: "error",
        signal: AbortSignal.timeout(800),
      }).catch(() => undefined);
      if (status === "paused") return;
      if (response?.status === 204 && response.headers.get("x-nagi-browser") === protocol)
        return openSocket(path);
    }
    retry("waiting");
  } finally {
    discovering = false;
  }
}

function openSocket(path) {
  const socket = new WebSocket("ws://" + path, protocol);
  connection = socket;
  let ready = false;
  let alive = true;
  let heartbeat;
  const timeout = setTimeout(() => {
    if (connection !== socket) return;
    connection = undefined;
    socket.close();
    retry("waiting");
  }, 5000);
  socket.onmessage = ({ data }) => {
    if (connection !== socket) return;
    let message;
    try {
      message = JSON.parse(data);
    } catch {
      return socket.close();
    }
    if (!ready) {
      if (
        message?.type !== "ready" ||
        message.protocol !== protocol ||
        socket.protocol !== protocol
      )
        return socket.close();
      clearTimeout(timeout);
      ready = true;
      retryDelay = 1000;
      heartbeat = setInterval(() => {
        if (!alive || socket.readyState !== WebSocket.OPEN) return socket.close();
        alive = false;
        socket.send(JSON.stringify({ type: "ping" }));
        refreshGuards();
      }, 15000);
      return publish("ready");
    }
    alive = true;
    if (message.type !== "pong") void command(message, socket, publish);
  };
  socket.onclose = ({ code }) => {
    clearTimeout(timeout);
    clearInterval(heartbeat);
    if (connection !== socket) return;
    connection = undefined;
    if (ready) detachAll();
    if (code === 4409) {
      // Avoid auto-reconnect ping-pong after another browser takes over.
      clearTimeout(retryTimer);
      void chrome.storage.session.set({ busy: true });
      return publish("busy");
    }
    retry("waiting");
  };
}

function setPaused(paused) {
  if (!paused && connection) return;
  void chrome.storage.local.set({ paused });
  void chrome.storage.session.remove("busy");
  retryDelay = 1000;
  if (!paused) {
    publish("offline");
    return connect();
  }
  clearTimeout(retryTimer);
  connection?.close();
  connection = undefined;
  detachAll();
  publish("paused");
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "side-panel" || port.sender?.url !== chrome.runtime.getURL("panel.html"))
    return;
  panels.add(port);
  port.onDisconnect.addListener(() => panels.delete(port));
  port.onMessage.addListener((message) => {
    if (message.type === "preview") {
      void thumbnail(message.tabId)
        .then((image) => {
          if (image && panels.has(port)) port.postMessage({ image, tabId: message.tabId });
        })
        .catch(() => {});
      return;
    }
    if (message.type === "disconnect") return setPaused(true);
    if (message.type === "connect") return setPaused(false);
    void panelAction(message);
  });
  publish(status, true);
  connect();
});
// Alarms resume discovery after Chromium suspends an idle service worker.
chrome.alarms.onAlarm.addListener(({ name }) => {
  if (name === "retry") connect();
});
chrome.alarms.create("retry", { periodInMinutes: 0.5 });
void chrome.storage.local.remove("account");
void Promise.all([chrome.storage.local.get("paused"), chrome.storage.session.get("busy")]).then(
  ([{ paused }, { busy }]) => {
    if (status !== "starting") return;
    publish(paused ? "paused" : busy ? "busy" : "offline");
    connect();
  },
);
