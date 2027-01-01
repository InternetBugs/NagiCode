import {
  DEFAULT_SERVER_SETTINGS,
  type OrchestrationV2ProviderTurn,
  ProviderDriverKind,
  ProviderInstanceId,
  ProviderThreadId,
  RunId,
  type ServerProvider,
  type ServerSettings,
  type TurnTokenUsage,
} from "@t3tools/contracts";
import {
  CLAUDE_RESUME_COMPACTION_NEVER_ANSWER,
  formatClaudeResumeCompactionQuestion,
} from "@t3tools/shared/claudeCompaction";
import * as DateTime from "effect/DateTime";
import { describe, expect, it } from "vite-plus/test";

import { compactBeforeSendTokens, deriveLatestTurnUsageMetrics } from "./contextWindow.ts";
import type { ThreadStructure } from "./models.ts";
import { v2Projection } from "./orchestrationV2TestFixtures.ts";

const claude = ProviderInstanceId.make("claudeAgent");
const claudeWork = ProviderInstanceId.make("claude_work");
const claudeOtherHome = ProviderInstanceId.make("claude_other_home");
const codex = ProviderInstanceId.make("codex");
const lastTurnAt = "2026-10-30T14:23:02.000Z";
const returnedAt = "2026-10-30T23:03:21.000Z";

function sendInput(
  overrides: {
    readonly usedTokens?: number;
    readonly promptCacheTtlMs?: number;
    readonly now?: string;
    readonly settings?: Partial<ServerSettings>;
    readonly source?: ProviderInstanceId;
    readonly selected?: ProviderInstanceId;
    readonly onlyEarlierConversationUsage?: boolean;
    readonly unstartedFork?: boolean;
    readonly slashCommands?: ReadonlyArray<string>;
    readonly dismissed?: boolean;
    readonly heldQueue?: boolean;
    readonly pendingRequest?: boolean;
    readonly onlyCompactMessages?: boolean;
    readonly promptOutsideWindow?: boolean;
    readonly text?: string;
    readonly threadIdle?: boolean;
    readonly rewound?: boolean;
  } = {},
) {
  const source = overrides.source ?? claude;
  const sourceSelection = {
    instanceId: source,
    model: source === codex ? "gpt-5.4" : "claude-opus-4-6",
  };
  const providers = [
    { instanceId: claude, driver: "claudeAgent", groupKey: "claude:~/.claude" },
    { instanceId: claudeWork, driver: "claudeAgent", groupKey: "claude:~/.claude" },
    { instanceId: claudeOtherHome, driver: "claudeAgent", groupKey: "claude:~/.claude-other" },
    { instanceId: codex, driver: "codex", groupKey: "codex:~/.codex" },
  ].map(({ instanceId, driver, groupKey }) => ({
    instanceId,
    driver: ProviderDriverKind.make(driver),
    continuation: { groupKey },
    slashCommands: (overrides.slashCommands ?? ["compact"]).map((name) => ({ name })),
  })) as unknown as ReadonlyArray<ServerProvider>;
  const providerThread = (id: string) => ({
    id: ProviderThreadId.make(id),
    driver: providers.find((provider) => provider.instanceId === source)!.driver,
    providerInstanceId: source,
    contextUsage: null,
    updatedAt: DateTime.makeUnsafe(lastTurnAt),
  });
  const visibleTurnItems =
    overrides.promptOutsideWindow === true
      ? [{ item: { type: "assistant_message", text: "Build fixed" } }]
      : [
          {
            item: {
              type: "user_message",
              runId: RunId.make("run-1"),
              text: overrides.onlyCompactMessages === true ? "/compact" : "Fix the build",
              attachments: [],
            },
          },
        ];
  const projection = {
    ...v2Projection,
    thread: {
      ...v2Projection.thread,
      providerInstanceId: source,
      modelSelection: sourceSelection,
      activeProviderThreadId: ProviderThreadId.make("provider-thread-current"),
    },
    providerThreads: [
      providerThread("provider-thread-earlier"),
      providerThread("provider-thread-current"),
    ],
    providerTurns: [
      {
        providerThreadId: ProviderThreadId.make(
          overrides.onlyEarlierConversationUsage === true
            ? "provider-thread-earlier"
            : "provider-thread-current",
        ),
        runAttemptId: "attempt-1",
        tokenUsage: {
          usedTokens: overrides.usedTokens ?? 293_611,
          updatedAt: lastTurnAt,
          ...(overrides.promptCacheTtlMs === undefined
            ? {}
            : { promptCacheTtlMs: overrides.promptCacheTtlMs }),
        },
      },
    ],
    runs: [
      {
        id: RunId.make("run-1"),
        ordinal: 1,
        providerInstanceId: source,
        modelSelection: sourceSelection,
        status: overrides.rewound === true ? "rolled_back" : "completed",
        startedAt: "2026-10-30T14:20:00.000Z",
        contextHandoffId: null,
      },
      ...(overrides.heldQueue === true
        ? [{ id: RunId.make("queued-run"), status: "queued", queueHeld: true, startedAt: null }]
        : []),
    ],
    attempts: [{ id: "attempt-1", runId: RunId.make("run-1") }],
    runtimeRequests: [
      ...(overrides.dismissed === true
        ? [
            {
              kind: "user_input",
              status: "resolved",
              answers: {
                [formatClaudeResumeCompactionQuestion({
                  ageMinutes: 90,
                  estimatedTokens: 250_000,
                })]: CLAUDE_RESUME_COMPACTION_NEVER_ANSWER,
              },
            },
          ]
        : []),
      ...(overrides.pendingRequest === true ? [{ kind: "approval", status: "pending" }] : []),
    ],
    visibleTurnItems,
  } as unknown as ThreadStructure;
  if (overrides.unstartedFork === true) {
    Object.assign(projection, {
      thread: {
        ...projection.thread,
        activeProviderThreadId: null,
        forkedFrom: { type: "run", threadId: "source-thread", runId: "source-run" },
      },
      runs: [],
      providerThreads: [],
      providerTurns: [],
      contextTransfers: [
        {
          type: "fork",
          targetThreadId: projection.thread.id,
          sourceThreadId: "source-thread",
          sourcePoint: { runId: "source-run" },
          sourceProviderInstanceId: source,
          status: "pending",
          sourceTokenUsage: { usedTokens: 293_611, updatedAt: lastTurnAt },
        },
      ],
    });
  }
  const selected = overrides.selected ?? claude;
  return {
    projection,
    visibleTurnItems: visibleTurnItems as never,
    selection: {
      instanceId: selected,
      model: selected === codex ? "gpt-5.4" : "claude-opus-4-6",
    },
    providers,
    settings: { ...DEFAULT_SERVER_SETTINGS, ...overrides.settings },
    text: overrides.text ?? "back again",
    threadIdle: overrides.threadIdle ?? true,
    now: overrides.now ?? returnedAt,
  };
}

describe("compactBeforeSendTokens", () => {
  it.each([
    { name: "a stale Claude thread over 200K", expected: true },
    { name: "within the fallback TTL", now: "2026-10-30T15:23:02.000Z", expected: false },
    { name: "under 200K", usedTokens: 150_000, expected: false },
    { name: "with idle compaction off", settings: { idleCompaction: "off" }, expected: false },
    { name: "on a Codex thread", source: codex, selected: codex, expected: false },
    {
      name: "after Claude's resume dialog was answered Don't ask again",
      dismissed: true,
      expected: false,
    },
    { name: "while the thread is working", threadIdle: false, expected: false },
    { name: "after the turn that filled it was rewound", rewound: true, expected: false },
  ] as const)("$name", ({ name: _name, expected, ...overrides }) => {
    expect(compactBeforeSendTokens(sendInput(overrides as Parameters<typeof sendInput>[0]))).toBe(
      expected ? 293_611 : null,
    );
  });
});
type TurnMetricsTurn = Pick<
  OrchestrationV2ProviderTurn,
  "providerThreadId" | "startedAt" | "completedAt" | "status" | "turnTokenUsage"
>;

function turnUsageTurn(
  overrides: {
    readonly providerThreadId?: ProviderThreadId;
    readonly startedAt?: string | null;
    readonly completedAt?: string | null;
    readonly usageStatus?: "complete" | "partial" | "unavailable";
    readonly localCommand?: boolean;
    readonly inputTokens?: number;
    readonly cachedInputTokens?: number;
    readonly outputTokens?: number;
  } = {},
): TurnMetricsTurn {
  const { startedAt = "2026-12-24T10:00:00.000Z", completedAt = "2026-12-24T10:00:10.000Z" } =
    overrides;
  const usageStatus = overrides.usageStatus ?? "complete";
  const usage: TurnTokenUsage =
    usageStatus === "complete"
      ? {
          usageStatus,
          usageScope: "main_agent",
          hasSubagents: false,
          ...(overrides.localCommand === true ? { localCommand: true } : {}),
          inputTokens: overrides.inputTokens ?? 1_000,
          ...(overrides.cachedInputTokens === undefined
            ? {}
            : { cachedInputTokens: overrides.cachedInputTokens }),
          outputTokens: overrides.outputTokens ?? 400,
        }
      : {
          usageStatus,
          usageScope: "main_agent",
          hasSubagents: false,
          ...(overrides.inputTokens === undefined ? {} : { inputTokens: overrides.inputTokens }),
          ...(overrides.outputTokens === undefined ? {} : { outputTokens: overrides.outputTokens }),
        };
  return {
    providerThreadId:
      overrides.providerThreadId ?? ProviderThreadId.make("provider-thread-current"),
    status: completedAt === null ? "running" : "completed",
    startedAt: startedAt === null ? null : DateTime.makeUnsafe(startedAt),
    completedAt: completedAt === null ? null : DateTime.makeUnsafe(completedAt),
    turnTokenUsage: usage,
  };
}

describe("deriveLatestTurnUsageMetrics", () => {
  const thread = ProviderThreadId.make("provider-thread-current");

  it("reads the latest settled turn's cache rate and output speed", () => {
    expect(
      deriveLatestTurnUsageMetrics([
        turnUsageTurn({ inputTokens: 1_000, cachedInputTokens: 800, outputTokens: 400 }),
        turnUsageTurn({
          startedAt: "2026-12-24T10:20:00.000Z",
          completedAt: "2026-12-24T10:20:10.500Z",
          inputTokens: 2_000,
          cachedInputTokens: 500,
          outputTokens: 1_000,
        }),
      ]),
    ).toEqual({
      cacheRate: 0.25,
      outputTps: (1_000 * 1_000) / 10_500,
      durationMs: 10_500,
      outputTokens: 1_000,
    });
  });

  it("skips local command turns and unsettled usage", () => {
    expect(
      deriveLatestTurnUsageMetrics([
        turnUsageTurn({ localCommand: true, completedAt: "2026-12-24T10:30:00.000Z" }),
        turnUsageTurn({ usageStatus: "partial", completedAt: "2026-12-24T10:25:00.000Z" }),
        turnUsageTurn({ inputTokens: 1_000, cachedInputTokens: 300, outputTokens: 200 }),
      ]),
    ).toEqual({
      cacheRate: 0.3,
      outputTps: 20,
      durationMs: 10_000,
      outputTokens: 200,
    });
  });

  it("updates speed at each cumulative report, then uses the completed turn's counts", () => {
    const previous = turnUsageTurn();
    const running = {
      ...turnUsageTurn({
        startedAt: "2026-12-24T10:01:00.000Z",
        completedAt: null,
        usageStatus: "partial",
        outputTokens: 300,
      }),
      tokenUsage: { usedTokens: 2000, outputTokens: 50, updatedAt: "2026-12-24T10:01:10.000Z" },
      toolWaitMs: 4000,
    };
    expect(deriveLatestTurnUsageMetrics([previous, running])).toMatchObject({
      durationMs: 6000,
      outputTokens: 300,
      outputTps: 50,
      toolWaitMs: 4000,
    });
    expect(
      deriveLatestTurnUsageMetrics([previous, { ...running, status: "interrupted" }])?.outputTps,
    ).toBe(40);
    const finished = {
      ...turnUsageTurn({
        startedAt: "2026-12-24T10:01:00.000Z",
        completedAt: "2026-12-24T10:01:14.000Z",
        outputTokens: 600,
      }),
      tokenUsage: running.tokenUsage,
      toolWaitMs: 4000,
    };
    expect(deriveLatestTurnUsageMetrics([previous, finished])?.outputTps).toBe(60);
  });

  it("ignores other provider threads' turns while one is active", () => {
    expect(
      deriveLatestTurnUsageMetrics(
        [
          turnUsageTurn({
            providerThreadId: ProviderThreadId.make("provider-thread-other"),
            completedAt: "2026-12-24T10:30:00.000Z",
            cachedInputTokens: 900,
          }),
          turnUsageTurn({ cachedInputTokens: 100 }),
        ],
        { id: thread },
      ),
    ).toEqual({
      cacheRate: 0.1,
      outputTps: 40,
      durationMs: 10_000,
      outputTokens: 400,
    });
  });

  it("returns null without a settled turn", () => {
    expect(
      deriveLatestTurnUsageMetrics([turnUsageTurn({ usageStatus: "unavailable" })]),
    ).toBeNull();
    expect(deriveLatestTurnUsageMetrics([])).toBeNull();
  });
});
