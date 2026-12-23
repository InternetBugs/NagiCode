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
    .frame { position: absolute; inset: 0; border: 2px solid color-mix(in srgb, var(--glow) 32%, #e1e3e8);
      border-radius: 18px; box-shadow: inset 0 0 25px color-mix(in srgb, var(--glow) 12%, transparent); }
    button { position: absolute; top: 0; left: 50%; transform: translateX(-50%); display: flex;
      flex-direction: column; align-items: center; max-width: calc(100% - 28px); width: 148px;
      min-height: 190px; background: #fbfbfc; color: #20232d; border: 1px solid #e0e2e6;
      padding: 8px 10px 11px; border-radius: 76px 76px 22px 22px;
      box-shadow: 0 8px 22px #0002, 0 0 0 4px #fff8; white-space: nowrap; }
    img { width: 116px; height: 116px; border: 1px solid #e2e2e5; border-radius: 50%;
      background: white; object-fit: cover; object-position: 50% 10%; box-shadow: 0 1px 4px #0001; }
    span { max-width: 100%; overflow: hidden; text-align: center; text-overflow: ellipsis; }
    span:first-of-type { margin-top: 6px; font-size: 16px; font-weight: 600; line-height: 1.25; }
    span:last-child { margin-top: 5px; color: #5a6f88; font-size: 13px; line-height: 1.3; }
    button:focus-visible { outline: 2px solid color-mix(in srgb, var(--glow) 60%, #3476db); outline-offset: 4px; }
    .hint { position: fixed; padding: 5px 11px; border-radius: 22px; background: #161618ee;
      color: white; box-shadow: 0 3px 14px #0003; white-space: nowrap; }
    .manual { top: 10px; pointer-events: auto; cursor: pointer;
      border-color: color-mix(in srgb, var(--glow) 42%, #e0e2e6); }
    .manual:hover { filter: brightness(0.98); }
    [hidden] { display: none; }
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
    bar.setAttribute("aria-label", manual ? copy.release : copy.name);
    frame.hidden = manual;
    label.textContent = copy.name;
    action.textContent = manual ? copy.mine : owner === "viewer" ? copy.viewer : copy.workingStatus;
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
