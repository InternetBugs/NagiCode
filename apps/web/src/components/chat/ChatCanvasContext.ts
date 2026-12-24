import { createContext, useContext } from "react";
import type { resolveChatCanvasLayout } from "./chatCanvasLayout";
import type { resolveThreadDetailsCardLayout } from "./threadDetailsCardLayout";
import type { ScopedThreadRef } from "@t3tools/contracts";

/** The inline details card's measured full-density height at a card width. */
export interface DetailsCardMeasurement {
  readonly threadRef: ScopedThreadRef;
  readonly width: number;
  readonly fullContentHeight: number;
}

/** Where helper portraits stand in the left gutter, in canvas coordinates. */
export interface TeamGutterMeasurement {
  readonly threadRef: ScopedThreadRef;
  readonly top: number;
}

export interface ChatCanvas {
  container: { width: number; height: number };
  lane: { padding: number; minChatWidth: number };
  layout: ReturnType<typeof resolveChatCanvasLayout>;
  previewKey: string | null;
  measureDetailsCard: (measurement: DetailsCardMeasurement) => void;
  detailsCardTopInset: number;
  /** Where an inline card sits when nothing overlaps it; null when the canvas is too narrow. */
  preferredDetailsCard: ReturnType<typeof resolveThreadDetailsCardLayout>;
  /** Where the inline card sits now; null when it shows as a popover. */
  detailsCardPlacement: ReturnType<typeof resolveThreadDetailsCardLayout>;
  /** Bottom edge of an open inline details card in canvas coordinates; 0 when closed. */
  detailsCardOccupiedBottom?: number;
  /** Top edge of the helper portraits' band in canvas coordinates; null when none stand there. */
  readonly teamGutterTop: number | null;
  readonly setTeamGutter: (next: TeamGutterMeasurement | null) => void;
}

export const ChatCanvasContext = createContext<ChatCanvas | null>(null);

export const useChatCanvas = () => useContext(ChatCanvasContext);

export const ChatCanvasTimelineContext = createContext<{
  previewEndInset: number | null;
  registerTimeline: (element: HTMLElement | null) => void;
} | null>(null);
