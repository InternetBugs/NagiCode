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
  const meta = document.createElement("div");
  const label = document.createElement("span");
  const hint = document.createElement("div");
  const action = document.createElement("span");
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`
    :host { all: initial !important; position: fixed !important; inset: 0 !important;
      display: block !important; z-index: 2147483647 !important; pointer-events: none !important; }
    * { box-sizing: border-box; font: 13px/1.4 system-ui, sans-serif; }
    .frame, button { --glow: AccentColor; }
    .frame { position: absolute; inset: 0; border: 3px solid color-mix(in srgb, var(--glow) 90%, #1e2230);
      box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--glow) 50%, transparent),
        inset 0 0 14px color-mix(in srgb, var(--glow) 40%, transparent),
        inset 0 0 36px color-mix(in srgb, var(--glow) 22%, transparent); }
    button { position: absolute; top: 12px; left: 50%; transform: translateX(-50%); display: flex;
      align-items: center; gap: 9px; max-width: calc(100% - 28px); width: max-content;
      background: #fbfbfc; color: #20232d; border: 1px solid color-mix(in srgb, var(--glow) 60%, #d4d8df);
      padding: 6px 14px 6px 6px; border-radius: 999px;
      box-shadow: 0 8px 22px #00000024, 0 2px 8px color-mix(in srgb, var(--glow) 22%, transparent);
      white-space: nowrap; }
    img { flex: none; width: 36px; height: 36px; border: 1px solid #e2e2e5; border-radius: 50%;
      background: white; object-fit: cover; object-position: 50% 10%; box-shadow: 0 1px 3px #0001; }
    .meta { display: flex; flex-direction: column; align-items: flex-start; min-width: 0; text-align: left; }
    span { max-width: 100%; overflow: hidden; text-overflow: ellipsis; }
    span:first-of-type { font-size: 13.5px; font-weight: 600; line-height: 1.25; }
    span:last-child { margin-top: 1px; color: #5a6f88; font-size: 11.5px; line-height: 1.25; }
    button:focus-visible { outline: 2px solid color-mix(in srgb, var(--glow) 60%, #3476db); outline-offset: 4px; }
    .hint { position: fixed; padding: 5px 11px; border-radius: 22px; background: #161618ee;
      color: white; box-shadow: 0 3px 14px #0003; white-space: nowrap; }
    .manual { pointer-events: auto; cursor: pointer;
      border-color: color-mix(in srgb, var(--glow) 78%, #cfd3db); }
    .manual:hover { filter: brightness(0.98); }
    [hidden] { display: none; }
  `);
  root.adoptedStyleSheets = [sheet];
  photo.hidden = !portrait;
  if (portrait) photo.src = portrait;
  photo.alt = "";
  bar.type = "button";
  bar.tabIndex = -1;
  meta.className = "meta";
  meta.append(label, action);
  bar.append(photo, meta);
  frame.className = "frame";
  hint.className = "hint";
  hint.textContent = copy.takeHint;
  hint.hidden = true;
  if (main) root.append(frame, bar);
  root.append(hint);
  let owner = "agent";
  let dispatching = false;
  let expiry;
  let inputExpiry;
  let scrollListeners = null;
  let hintFrame = 0;
  let hintX = 0;
  let hintY = 0;
  const mount = () => {
    if (document.documentElement && !host.isConnected) document.documentElement.append(host);
  };
  const dispose = () => {
    clearTimeout(expiry);
    clearTimeout(inputExpiry);
    listeners.abort();
    scrollListeners?.abort();
    scrollListeners = null;
    if (hintFrame !== 0) cancelAnimationFrame(hintFrame);
    hintFrame = 0;
    host.remove();
    delete globalThis.t3BrowserControl;
    delete globalThis.t3BrowserCompanion;
    delete globalThis.t3BrowserInput;
  };
  // Track in-flight CDP input without falsifying event timestamps (negative TimeTicks crash Blink).
  globalThis.t3BrowserInput = (active) => {
    clearTimeout(inputExpiry);
    dispatching = Boolean(active);
    if (dispatching) {
      inputExpiry = setTimeout(() => {
        dispatching = false;
      }, 10000);
    }
  };
  const paint = () => {
    const manual = owner === "browser";
    bar.classList.toggle("manual", manual);
    bar.tabIndex = manual ? 0 : -1;
    bar.setAttribute("aria-label", manual ? copy.release : copy.name);
    frame.hidden = manual;
    label.textContent = copy.name;
    action.textContent = manual ? copy.mine : owner === "viewer" ? copy.viewer : copy.workingStatus;
    mount();
  };
  globalThis.t3BrowserCompanion = (next) => {
    copy = next.copy;
    photo.hidden = !next.portrait;
    if (next.portrait) photo.src = next.portrait;
    paint();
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
    if (owner !== next) {
      hint.hidden = true;
      if (hintFrame !== 0) {
        cancelAnimationFrame(hintFrame);
        hintFrame = 0;
      }
    }
    owner = next;
    setScrollListening(owner !== "browser");
    paint();
  };
  bar.addEventListener("click", (event) => {
    if (event.isTrusted && owner === "browser") globalThis.t3BrowserRequest("release");
  });
  function guard(event) {
    // DOM-synthesized events belong to the page; in-flight CDP input is flagged by tabs.js.
    if (owner === "browser" || !event.isTrusted || dispatching) return;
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
      hintX = event.clientX;
      hintY = event.clientY;
      if (hintFrame === 0)
        hintFrame = requestAnimationFrame(() => {
          hintFrame = 0;
          hint.hidden = false;
          hint.style.left = Math.max(4, Math.min(innerWidth - 158, hintX + 12)) + "px";
          hint.style.top = Math.max(4, Math.min(innerHeight - 36, hintY + 16)) + "px";
        });
    }
    if (event.type === "pointerout" && !event.relatedTarget) {
      if (hintFrame !== 0) {
        cancelAnimationFrame(hintFrame);
        hintFrame = 0;
      }
      hint.hidden = true;
    }
  }
  // Non-passive wheel/touch listeners force every scroll onto the main thread, so only hold them
  // while the guard is intercepting input.
  function setScrollListening(active) {
    if (active === (scrollListeners !== null)) return;
    if (!active) {
      scrollListeners.abort();
      scrollListeners = null;
      return;
    }
    scrollListeners = new AbortController();
    for (const event of ["wheel", "touchmove"])
      window.addEventListener(event, guard, {
        capture: true,
        passive: false,
        signal: scrollListeners.signal,
      });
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
    "keydown",
    "keypress",
    "keyup",
    "paste",
    "cut",
    "drop",
    "dragstart",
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
