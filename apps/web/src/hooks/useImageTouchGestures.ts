import { type MouseEvent, type PointerEvent, useRef } from "react";

import { useTouchControls } from "./useTouchMode";

type Point = { x: number; y: number };

export function useImageTouchGestures(
  onPinch: (factor: number, anchor: Point) => void,
  disabled = false,
) {
  const enabled = useTouchControls() && !disabled;
  const pointers = useRef(new Map<number, Point>());
  const suppressClick = useRef(false);

  function start(event: PointerEvent<HTMLDivElement>) {
    if (event.isPrimary) {
      pointers.current.clear();
      suppressClick.current = false;
    }
    if (event.pointerType !== "touch") return;
    const point = { x: event.clientX, y: event.clientY };
    if (pointers.current.size > 0) suppressClick.current = true;
    pointers.current.set(event.pointerId, point);
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const points = pointers.current;
    const before = points.get(event.pointerId);
    if (!before || points.size > 2) return;
    const after = { x: event.clientX, y: event.clientY };
    const viewport = event.currentTarget;
    if (points.size === 1 && !suppressClick.current) {
      if (Math.hypot(after.x - before.x, after.y - before.y) < 5) return;
      suppressClick.current = true;
    }
    const other =
      points.size === 2 ? [...points.values()].find((point) => point !== before) : undefined;
    points.set(event.pointerId, after);
    if (other) {
      const distance = Math.hypot(before.x - other.x, before.y - other.y);
      const next = Math.hypot(after.x - other.x, after.y - other.y);
      if (distance > 1 && next > 1) {
        onPinch(next / distance, { x: (before.x + other.x) / 2, y: (before.y + other.y) / 2 });
      }
    }
    viewport.scrollLeft += (before.x - after.x) / points.size;
    viewport.scrollTop += (before.y - after.y) / points.size;
  }

  function end(event: PointerEvent<HTMLDivElement>) {
    pointers.current.delete(event.pointerId);
  }

  function stopGestureClick(event: MouseEvent<HTMLDivElement>) {
    if (!suppressClick.current || event.detail === 0) return;
    event.preventDefault();
    event.stopPropagation();
  }

  return {
    isPinching: () => enabled && pointers.current.size > 1,
    handlers: enabled
      ? {
          onPointerDownCapture: start,
          onPointerMoveCapture: move,
          onPointerUpCapture: end,
          onPointerCancelCapture: end,
          onLostPointerCaptureCapture: end,
          onClickCapture: stopGestureClick,
        }
      : undefined,
  };
}
