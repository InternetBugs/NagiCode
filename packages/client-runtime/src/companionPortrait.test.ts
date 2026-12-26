import { RunId } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { companionAction, isCompanionWaiting } from "./companionPortrait.ts";
import type { ThreadStructureVisibleTurnItem } from "./state/models.ts";

const runId = RunId.make("run-1");

function visibleItem(
  item: Record<string, unknown>,
  visibility: ThreadStructureVisibleTurnItem["visibility"] = "local",
): ThreadStructureVisibleTurnItem {
  return {
    visibility,
    item: {
      runId,
      ...item,
    },
  } as unknown as ThreadStructureVisibleTurnItem;
}

describe("isCompanionWaiting", () => {
  it("treats approvals, user input, subagent waits, and guest requests as waiting", () => {
    expect(isCompanionWaiting({ hasPendingApproval: true, working: true })).toBe(true);
    expect(isCompanionWaiting({ hasPendingUserInput: true, working: true })).toBe(true);
    expect(isCompanionWaiting({ pendingSubagentRequest: "user_input", working: true })).toBe(true);
    expect(isCompanionWaiting({ pendingSubagentRequest: "approval", working: false })).toBe(true);
    expect(isCompanionWaiting({ pendingGuestMessageCount: 1, working: false })).toBe(true);
  });

  it("treats an unsettled actionable proposed plan in plan mode as waiting once settled", () => {
    expect(
      isCompanionWaiting({
        interactionMode: "plan",
        hasActionableProposedPlan: true,
        settledOverride: null,
        working: false,
        status: "completed",
      }),
    ).toBe(true);

    expect(
      isCompanionWaiting({
        interactionMode: "plan",
        hasActionableProposedPlan: true,
        settledOverride: null,
        working: true,
        status: "running",
      }),
    ).toBe(false);

    expect(
      isCompanionWaiting({
        interactionMode: "plan",
        hasActionableProposedPlan: true,
        settledOverride: null,
        working: false,
        status: "failed",
      }),
    ).toBe(false);

    expect(
      isCompanionWaiting({
        interactionMode: "plan",
        hasActionableProposedPlan: true,
        settledOverride: "settled",
        working: false,
        status: "completed",
      }),
    ).toBe(false);

    expect(
      isCompanionWaiting({
        interactionMode: "default",
        hasActionableProposedPlan: true,
        settledOverride: null,
        working: false,
        status: "completed",
      }),
    ).toBe(false);
  });
});

describe("companionAction", () => {
  it("switches to waiting when the active run's latest item is a waiting user request", () => {
    for (const type of [
      "approval_request",
      "user_input_request",
      "secret_request",
      "link_request",
      "feedback_request",
      "handoff_request",
    ] as const) {
      expect(
        companionAction({
          waiting: false,
          working: true,
          status: "running",
          runId,
          items: [visibleItem({ type, status: "waiting" })],
        }),
      ).toBe("waiting");
    }
  });

  it("keeps working poses when a request item is already completed or another tool runs", () => {
    expect(
      companionAction({
        waiting: false,
        working: true,
        status: "running",
        runId,
        items: [
          visibleItem({ type: "secret_request", status: "completed" }),
          visibleItem({ type: "file_change", status: "running" }),
        ],
      }),
    ).toBe("coding");

    expect(
      companionAction({
        waiting: false,
        working: true,
        status: "running",
        runId,
        items: [visibleItem({ type: "user_input_request", status: "completed" })],
      }),
    ).toBe("thinking");
  });
});
