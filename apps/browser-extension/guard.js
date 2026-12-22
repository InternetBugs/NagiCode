// Runs in a dedicated isolated world in the extension's own tabs only.
export function installGuard(copy, portrait, initialAccent) {
  if (globalThis.t3BrowserControl || typeof globalThis.t3BrowserRequest !== "function") return;
  const main = window === window.top;
  const listeners = new AbortController();
  const host = document.createElement("div");
  const root = host.attachShadow({ mode: "closed" });
  const frame = document.createElement("div");
  const bar = document.createElement("button");
  const photo = document.createElement("img");
  const label = document.createElement("span");
  const hint = document.createElement("div");
  const action = document.createElement("span");
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`
    :host { all: initial !important; position: fixed !important; inset: 0 !important;
      display: block !important; z-index: 2147483647 !important; pointer-events: none !important; }
    * { box-sizing: border-box; font: 13px/1.4 system-ui, sans-serif; }
    .frame, button { --glow: AccentColor; }
    .frame { position: absolute; inset: 0; border: 5px solid #0c0c0e; border-radius: 17px;
      box-shadow: inset 0 0 25px color-mix(in srgb, var(--glow) 33%, transparent), inset 0 0 2px var(--glow); }
    button { position: absolute; top: 0; left: 50%; transform: translateX(-50%); display: flex;
      align-items: center; gap: 9px; max-width: calc(100% - 28px); width: 292px; height: 40px;
      background: #0c0c0e; color: white; border: 0; padding: 3px 14px 5px 9px; border-radius: 0 0 19px 19px;
      box-shadow: 0 4px 14px color-mix(in srgb, var(--glow) 38%, transparent); white-space: nowrap; }
    button:before, button:after { content: ''; position: absolute; top: 5px; width: 15px; height: 15px; }
    button:before { right: 100%; border-top-right-radius: 100%; box-shadow: 5px -5px #0c0c0e; }
    button:after { left: 100%; border-top-left-radius: 100%; box-shadow: -5px -5px #0c0c0e; }
    img { width: 26px; height: 26px; border-radius: 50%; background: white; object-fit: cover; object-position: 50% 10%; }
    span { overflow: hidden; text-overflow: ellipsis; }
    span:last-child { margin-left: auto; color: color-mix(in srgb, var(--glow) 45%, white); font-size: 12px; }
    .hint { position: fixed; padding: 5px 11px; border-radius: 22px; background: #161618ee;
      color: white; box-shadow: 0 3px 14px #0003; white-space: nowrap; }
    .manual { top: 10px; border-radius: 22px; width: max-content; pointer-events: auto;
      cursor: pointer; padding-block: 5px; box-shadow: 0 4px 15px #0003; }
    .manual:before, .manual:after, [hidden] { display: none; }
  `);
  root.adoptedStyleSheets = [sheet];
  photo.src = portrait;
  photo.alt = "";
  bar.type = "button";
  bar.tabIndex = -1;
  bar.append(photo, label, action);
  frame.className = "frame";
  hint.className = "hint";
  hint.textContent = copy.takeHint;
  hint.hidden = true;
  if (main) root.append(frame, bar);
  root.append(hint);
  let owner = "agent";
  let expiry;
  const mount = () => {
    if (document.documentElement && !host.isConnected) document.documentElement.append(host);
  };
  const dispose = () => {
    clearTimeout(expiry);
    listeners.abort();
    host.remove();
    delete globalThis.t3BrowserControl;
  };
  globalThis.t3BrowserControl = (next, accent) => {
    if (next === "off") return dispose();
    if (main && accent) {
      frame.style.setProperty("--glow", accent);
      bar.style.setProperty("--glow", accent);
    }
    // The browser can detach the debugger without giving the extension a chance to clean up.
    clearTimeout(expiry);
    expiry = setTimeout(dispose, 45000);
    if (owner !== next) hint.hidden = true;
    owner = next;
    const manual = owner === "browser";
    bar.classList.toggle("manual", manual);
    bar.tabIndex = manual ? 0 : -1;
    frame.hidden = manual;
    label.textContent = manual ? copy.mine : owner === "viewer" ? copy.viewer : copy.working;
    action.textContent = manual ? copy.release : owner === "viewer" ? "" : copy.take;
    mount();
  };
  bar.addEventListener("click", (event) => {
    if (event.isTrusted && owner === "browser") globalThis.t3BrowserRequest("release");
  });
  function guard(event) {
    // CDP input is stamped before the document's time origin. DOM-synthesized events belong to the page.
    if (owner === "browser" || !event.isTrusted || event.timeStamp === 0) return;
    if (
      event.type === "keydown" &&
      (event.ctrlKey || event.metaKey) &&
      ["l", "w", "t", "r"].includes(event.key)
    )
      return;
    event.stopImmediatePropagation();
    event.preventDefault();
    if (owner !== "agent") return;
    if (event.type === "click" && event.button === 0) globalThis.t3BrowserRequest("take");
    if (event.type === "pointermove") {
      hint.hidden = false;
      hint.style.left = Math.max(4, Math.min(innerWidth - 158, event.clientX + 12)) + "px";
      hint.style.top = Math.max(4, Math.min(innerHeight - 36, event.clientY + 16)) + "px";
    }
    if (event.type === "pointerout" && !event.relatedTarget) hint.hidden = true;
  }
  for (const event of [
    "pointermove",
    "pointerout",
    "pointerdown",
    "pointerup",
    "mousedown",
    "mouseup",
    "mousemove",
    "click",
    "auxclick",
    "dblclick",
    "contextmenu",
    "wheel",
    "keydown",
    "keypress",
    "keyup",
    "paste",
    "cut",
    "drop",
    "dragstart",
    "touchmove",
  ]) {
    window.addEventListener(event, guard, {
      capture: true,
      passive: false,
      signal: listeners.signal,
    });
  }
  document.addEventListener("DOMContentLoaded", mount, { once: true, signal: listeners.signal });
  globalThis.t3BrowserControl("agent", initialAccent);
  globalThis.t3BrowserRequest("ready");
}
