import { command, detachAll, panelAction, refreshGuards, tabList, thumbnail } from "./tabs.js";

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
const panels = new Set();
const ports = [13769, 13770, 13771, 13772];
const protocol = "nagi-browser-v1";
let connection;
let discovering = false;
let status = "starting";
let chatPort;
let panelSession;
let retryTimer;
let retryDelay = 1000;

function publish(next = status) {
  status = next;
  if (status !== "ready") {
    chatPort = undefined;
    panelSession = undefined;
  }
  const tabs = tabList();
  for (const port of panels) port.postMessage({ status, tabs, chatPort });
  void chrome.action.setBadgeText({ text: tabs.length ? String(tabs.length) : "" });
}

function setPanelOpen(open) {
  if (!open) panelSession = undefined;
  if (chatPort && connection?.readyState === WebSocket.OPEN) {
    connection.send(JSON.stringify({ type: "panel", open }));
  }
}

function retry(reason) {
  publish(reason);
  retryTimer = setTimeout(connect, retryDelay);
  retryDelay = Math.min(30000, retryDelay * 2);
}

async function connect() {
  if (connection || discovering || status === "paused" || status === "starting") return;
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
      if (
        message.panelAuth &&
        Number.isInteger(message.chatPort) &&
        message.chatPort > 0 &&
        message.chatPort <= 65535
      ) {
        chatPort = message.chatPort;
        if (panels.size) setPanelOpen(true);
      }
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
    if (message.type === "panel-session") {
      if (!panels.size || !chatPort) return;
      panelSession = message;
      for (const port of panels) port.postMessage(panelSession);
      return;
    }
    if (message.type !== "pong") void command(message, socket, publish);
  };
  socket.onclose = ({ code }) => {
    clearTimeout(timeout);
    clearInterval(heartbeat);
    if (connection !== socket) return;
    connection = undefined;
    if (ready) detachAll();
    retry(code === 4409 ? "busy" : "waiting");
  };
}

function setPaused(paused) {
  if (!paused && connection) return;
  void chrome.storage.local.set({ paused });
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
  port.onDisconnect.addListener(() => {
    panels.delete(port);
    if (!panels.size) setPanelOpen(false);
  });
  port.onMessage.addListener((message) => {
    if (message.type === "retry-chat") {
      setPanelOpen(false);
      setPanelOpen(true);
      return;
    }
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
  publish();
  if (panels.size === 1) setPanelOpen(true);
  else if (panelSession) port.postMessage(panelSession);
  connect();
});
// Alarms resume discovery after Chromium suspends an idle service worker.
chrome.alarms.onAlarm.addListener(({ name }) => {
  if (name === "retry") connect();
});
chrome.alarms.create("retry", { periodInMinutes: 0.5 });
void chrome.storage.local.remove("account");
void chrome.storage.local.get("paused").then(({ paused }) => {
  if (status !== "starting") return;
  publish(paused ? "paused" : "offline");
  connect();
});
