import type { PointerEvent as ReactPointerEvent } from "react";

import { isElementOfAnyWindow } from "./ownerWindow";

// Desktop Chromium does not always synthesize a contextmenu for a long touch.
export function startTouchContextMenu(
  event: ReactPointerEvent,
  rowSelector: string,
  trailingActionWidth = 0,
) {
  if (event.pointerType !== "touch" || !event.isPrimary || event.button !== 0) return;
  const target = event.nativeEvent.composedPath()[0] ?? event.target;
  if (!isElementOfAnyWindow(target) || !event.currentTarget.contains(event.target as Node)) return;
  const row = target.closest<HTMLElement>(rowSelector);
  if (!row || target.closest("a,input,textarea,[contenteditable=true],[data-sidebar-action-for]"))
    return;
  const button = target.closest("button");
  if (button && button !== row) return;
  const { pointerId, clientX, clientY } = event;
  const doc = row.ownerDocument;
  const view = doc.defaultView;
  if (!view) return;
  const controller = new AbortController();
  const options = { capture: true, signal: controller.signal };
  const cancel = () => {
    view.clearTimeout(timer);
    controller.abort();
  };
  const open = () => {
    cancel();
    if (!target.isConnected || !row.contains(target)) return;
    const menu = new MouseEvent("contextmenu", {
      button: 2,
      clientX,
      clientY,
      bubbles: true,
      composed: true,
      cancelable: true,
    });
    if (target.dispatchEvent(menu)) return;

    // The lift can generate a click or a second, native menu. A fresh press owns its click.
    const release = new AbortController();
    const stop = () => release.abort();
    const suppress = (next: MouseEvent) => {
      if (next.type === "click" && next.detail === 0) return;
      next.preventDefault();
      next.stopPropagation();
      if (next.type === "click") stop();
    };
    const capture = { capture: true, signal: release.signal };
    row.addEventListener("contextmenu", suppress, capture);
    // The compatibility mousedown would move focus back into the tree and dismiss the popup.
    doc.addEventListener("mousedown", suppress, capture);
    doc.addEventListener("click", suppress, capture);
    doc.addEventListener("pointerdown", stop, capture);
    doc.addEventListener("pointercancel", stop, capture);
    doc.addEventListener("keydown", stop, capture);
    view.addEventListener("blur", stop, { signal: release.signal });
  };
  const timer = view.setTimeout(open, 500);
  const tapMenu =
    trailingActionWidth > 0 && clientX >= row.getBoundingClientRect().right - trailingActionWidth;
  doc.addEventListener(
    "pointermove",
    (next) => {
      if (
        next.pointerId === pointerId &&
        Math.hypot(next.clientX - clientX, next.clientY - clientY) > 8
      )
        cancel();
    },
    options,
  );
  doc.addEventListener("pointerdown", cancel, options);
  doc.addEventListener(
    "pointerup",
    (next) => {
      if (tapMenu && next.pointerId === pointerId) open();
      else cancel();
    },
    options,
  );
  doc.addEventListener("pointercancel", cancel, options);
  doc.addEventListener("contextmenu", cancel, options);
  doc.addEventListener("scroll", cancel, options);
  view.addEventListener("blur", cancel, { signal: controller.signal });
}
