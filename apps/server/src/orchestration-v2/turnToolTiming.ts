import type { OrchestrationV2TurnItem, ProviderTurnId } from "@t3tools/contracts";
import type { ProviderAdapterV2Event } from "@t3tools/provider-core/server/ProviderAdapter";
import * as DateTime from "effect/DateTime";

const toolTypes: ReadonlySet<OrchestrationV2TurnItem["type"]> = new Set([
  "command_execution",
  "dynamic_tool",
  "file_change",
  "file_search",
  "web_search",
]);

interface TurnTiming {
  lastOutputAt: number;
  pending: Array<{ start: number; end: number }>;
  countedThrough: number;
  waitMs: number;
}

// Record this on the turn before history paging can fold the individual tool rows away.
export function makeTurnToolTiming() {
  const turns = new Map<ProviderTurnId, TurnTiming>();

  function observe(item: OrchestrationV2TurnItem) {
    if (item.providerTurnId === null || item.startedAt === null || item.parentItemId !== null)
      return;
    const output = item.type === "assistant_message" || item.type === "reasoning";
    if (!output && !toolTypes.has(item.type)) return;
    let timing = turns.get(item.providerTurnId);
    if (!timing) {
      timing = { lastOutputAt: -Infinity, pending: [], countedThrough: -Infinity, waitMs: 0 };
      turns.set(item.providerTurnId, timing);
    }
    const start = DateTime.toEpochMillis(item.startedAt);
    if (output) {
      timing.lastOutputAt = Math.max(timing.lastOutputAt, start);
      return;
    }
    if (item.completedAt === null || (item.type === "command_execution" && item.monitor)) return;
    const end = DateTime.toEpochMillis(item.completedAt);
    // A command still running when the model resumed was doing background work.
    if (start < timing.lastOutputAt && timing.lastOutputAt < end) return;
    if (end > start) timing.pending.push({ start, end });
  }

  return (event: ProviderAdapterV2Event): ProviderAdapterV2Event => {
    if (event.type === "turn_item.updated") observe(event.turnItem);
    if (event.type === "turn.terminal") turns.delete(event.providerTurnId);
    if (event.type !== "provider_turn.updated") return event;
    const turn = event.providerTurn;
    const timing = turns.get(turn.id);
    if (turn.completedAt !== null) turns.delete(turn.id);
    if (!timing || !turn.turnTokenUsage || turn.startedAt === null) return event;
    const start = DateTime.toEpochMillis(turn.startedAt);
    const end =
      turn.completedAt === null
        ? Date.parse(turn.tokenUsage?.updatedAt ?? "")
        : DateTime.toEpochMillis(turn.completedAt);
    if (!(end > start)) return event;

    timing.pending.sort((a, b) => a.start - b.start);
    for (const wait of timing.pending) {
      const from = Math.max(wait.start, start, timing.countedThrough);
      const to = Math.min(wait.end, end);
      if (to <= from) continue;
      timing.waitMs += to - from;
      timing.countedThrough = to;
    }
    timing.pending.length = 0;
    if (timing.waitMs === 0) return event;
    return { ...event, providerTurn: { ...turn, toolWaitMs: timing.waitMs } };
  };
}
