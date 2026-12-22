import { command, detachAll, panelAction, refreshGuards, tabList, thumbnail } from "./tabs.js";

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
const panels = new Set();
let connection;
let status = "offline";
let origin = "";
let generation = 0;

function publish(next = status) {
  status = next;
  const tabs = tabList();
  for (const port of panels) port.postMessage({ status, origin, tabs });
  void chrome.action.setBadgeText({ text: tabs.length ? String(tabs.length) : "" });
}

async function post(base, path, init) {
  const response = await fetch(base + path, {
    method: "POST",
    credentials: "omit",
    redirect: "error",
    signal: AbortSignal.timeout(10000),
    ...init,
  });
  if (!response.ok) throw new Error(String(response.status));
  return response.json();
}

async function connect(pair) {
  const attempt = ++generation;
  connection?.close();
  connection = undefined;
  detachAll();
  publish("connecting");
  try {
    let account = (await chrome.storage.local.get("account")).account;
    if (pair) {
      const grant = await post(pair.origin, "/oauth/token", {
        body: new URLSearchParams({
          grant_type: "urn:ietf:params:oauth:grant-type:token-exchange",
          subject_token_type: "urn:t3:params:oauth:token-type:environment-bootstrap",
          subject_token: pair.token,
          requested_token_type: "urn:ietf:params:oauth:token-type:access_token",
          scope: "preview:operate",
          client_label: "Nagi Browser",
        }),
      });
      if (!grant.access_token || !grant.scope.split(" ").includes("preview:operate"))
        throw new Error("403");
      if (generation !== attempt) return;
      account = { origin: pair.origin, token: grant.access_token };
      await chrome.storage.local.set({ account });
    }
    if (generation !== attempt) return;
    if (!account) return publish("offline");
    origin = account.origin;
    const { ticket } = await post(origin, "/api/auth/websocket-ticket/media", {
      headers: { Authorization: "Bearer " + account.token },
    });
    if (generation !== attempt) return;
    const endpoint = new URL("/api/browser-extension/ws", origin);
    endpoint.protocol = endpoint.protocol === "https:" ? "wss:" : "ws:";
    endpoint.searchParams.set("wsTicket", ticket);
    const socket = new WebSocket(endpoint);
    connection = socket;
    let alive = true;
    const interval = setInterval(() => {
      if (!alive || socket.readyState !== WebSocket.OPEN) return socket.close();
      alive = false;
      socket.send(JSON.stringify({ type: "ping" }));
      refreshGuards();
    }, 15000);
    socket.onmessage = ({ data }) => {
      if (generation !== attempt) return;
      alive = true;
      const message = JSON.parse(data);
      if (message.type === "ready") return publish("ready");
      if (message.type !== "pong") void command(message, socket, publish);
    };
    socket.onclose = ({ code }) => {
      clearInterval(interval);
      if (generation !== attempt) return;
      connection = undefined;
      detachAll();
      if (code === 4403) return publish("disabled");
      publish(code === 4409 ? "busy" : "failed");
    };
  } catch (error) {
    if (generation !== attempt) return;
    if (pair || ["401", "403"].includes(error.message)) {
      await chrome.storage.local.remove("account");
      origin = "";
      publish("invalid");
    } else publish("failed");
  }
}

async function disconnect() {
  generation++;
  connection?.close();
  connection = undefined;
  detachAll();
  origin = "";
  await chrome.storage.local.remove("account");
  publish("offline");
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "side-panel") return;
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
    if (message.type === "disconnect") return void disconnect();
    if (message.type === "connect") return void connect(message.pair);
    void panelAction(message);
  });
  publish();
});
chrome.alarms.onAlarm.addListener(({ name }) => {
  if (name === "retry" && status === "failed") void connect();
});
chrome.alarms.create("retry", { periodInMinutes: 1 });
void connect();
