import { useGT } from "gt-react";
import type { ReactNode } from "react";
import { useChatCanvas } from "./ChatCanvasContext";
import { DETAILS_CARD_CLEARANCE } from "./chatCanvasLayout";
import { ThreadDetailsTasks } from "./ThreadDetailsTasks";
import { THREAD_DETAILS_CARD_GAP } from "./threadDetailsCardLayout";
import type { ThreadTasks } from "./threadTasks";

export function useTaskCardPlacement() {
  const canvas = useChatCanvas();
  return {
    placement: canvas ? taskCardPlacement(canvas) : null,
    mode: canvas?.detailsCardPlacement ? ("inline" as const) : ("popover" as const),
    showSummary: canvas !== null && canvas.container.width > 0 && !canvas.detailsCardTopInset,
  };
}

function taskCardPlacement(canvas: NonNullable<ReturnType<typeof useChatCanvas>>) {
  const { layout, container, detailsCardTopInset, teamGutterTop } = canvas;
  const gap = THREAD_DETAILS_CARD_GAP;
  // Leave the minimap's hit strip and wide inline previews clear of the card.
  const leftEdge = 76;
  const rightEdge = layout.htmlPreview.left - DETAILS_CARD_CLEARANCE;
  const width = Math.min(canvas.preferredDetailsCard?.width ?? 256, rightEdge - leftEdge);
  const top = detailsCardTopInset + gap;
  // Helper portraits stand in this same gutter at the bottom, so the card ends above them.
  const bottom = Math.min(
    layout.frame && layout.frame.x < rightEdge ? layout.frame.y : container.height,
    teamGutterTop === null ? container.height : teamGutterTop - gap,
  );
  const maxHeight = bottom - top - gap;
  if (width < 148 || maxHeight < 156) return null;
  return { left: rightEdge - width, top, width, maxHeight };
}

export function ThreadTaskCards({
  placement,
  children,
}: {
  placement: ReturnType<typeof taskCardPlacement>;
  children: ReactNode;
}) {
  return (
    <div
      style={
        placement
          ? {
              ...placement,
              maxHeight: `min(${placement.maxHeight}px, var(--thread-task-card-max-height, 100%))`,
            }
          : undefined
      }
      className={
        placement
          ? "absolute z-20 flex flex-col gap-3"
          : "chat-composer-lane order-first flex max-h-[36dvh] shrink-0 flex-col"
      }
    >
      {children}
    </div>
  );
}

export function ThreadTaskCard({ tasks }: { tasks: ThreadTasks }) {
  const gt = useGT();
  return (
    <aside
      data-thread-task-card
      aria-label={gt`Tasks`}
      className="dropdown-glass flex min-h-14 flex-col overflow-hidden rounded-2xl"
    >
      <ThreadDetailsTasks tasks={tasks} display="card" />
    </aside>
  );
}
