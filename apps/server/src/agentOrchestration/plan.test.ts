import { ThreadId } from "@t3tools/contracts";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import { applyPlan, applyProgress, locateTeam, refusalMessage, toolResult } from "./plan.ts";
import { availableSlots, initialTeam, type Job, newJob, type Team } from "./team.ts";
import { DEFAULT_AGENT_TEAM_SETTINGS } from "@t3tools/contracts";
import * as TeamStore from "./TeamStore.ts";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Layer from "effect/Layer";
import * as ServerConfig from "../config.ts";
import { decided } from "./plan.ts";

const threadId = ThreadId.make("thread:plan-test");
const childThreadId = ThreadId.make("thread:plan-child");
const otherChildThreadId = ThreadId.make("thread:plan-other-child");

const team = (overrides: Partial<Team> = {}): Team => ({
  ...initialTeam(threadId, DEFAULT_AGENT_TEAM_SETTINGS),
  enabled: true,
  status: "ready",
  ...overrides,
});

const job = (id: string, overrides: Partial<Job> = {}): Job => ({
  ...newJob({ id, title: id, description: `Do ${id}` }, 0),
  ...overrides,
});

it("shares an environment limit by priority and time waiting, releasing an unanswered turn", () => {
  const settings = { ...DEFAULT_AGENT_TEAM_SETTINGS, environmentLimit: 1 };
  const first = team({ settings, status: "running", tasks: [job("waiting", { updatedAt: 1 })] });
  const second = team({
    settings,
    threadId: otherChildThreadId,
    status: "running",
    tasks: [job("urgent", { priority: 1, updatedAt: 90_000 })],
  });
  const ledger = { settings, teams: [second, first] };
  assert.strictEqual(availableSlots(ledger, first, 130_000), 1);
  assert.strictEqual(availableSlots(ledger, second, 130_000), 0);
  const served = { ...first, lastDispatchAt: 125_000 };
  assert.strictEqual(availableSlots({ ...ledger, teams: [served, second] }, second, 130_000), 1);
  const inactive = { ...first, lastWakeAt: 1, lastWakeRevision: first.revision };
  assert.strictEqual(availableSlots({ ...ledger, teams: [inactive, second] }, second, 130_000), 1);
});

it("only the main window plans, and a later plan keeps what already started", () => {
  const current = team({
    goal: "Old goal",
    status: "running",
    tasks: [job("login", { status: "working", childThreadId, progress: "halfway" }), job("old")],
  });
  const refused = applyPlan(
    current,
    childThreadId,
    { action: "plan", goal: "New goal", tasks: [{ id: "login", title: "x", description: "y" }] },
    5,
  );
  assert.deepStrictEqual(refused, {
    reason: "permission",
    message: 'Only the main window plans the team. A task reports with action "progress".',
  });

  const replanned = applyPlan(
    current,
    threadId,
    {
      action: "plan",
      goal: "Adapt the app",
      tasks: [
        { id: "login", title: "Login", description: "Do login", paths: ["src/login"] },
        { id: "settings", title: "Settings", description: "Do settings", dependencies: ["login"] },
      ],
    },
    7,
  );
  assert.ok(!("reason" in replanned));
  assert.strictEqual(replanned.goal, "Adapt the app");
  assert.strictEqual(replanned.status, "running");
  assert.deepStrictEqual(
    replanned.tasks.map((task) => [task.id, task.status, task.progress]),
    [
      ["login", "working", "halfway"],
      ["settings", "queued", ""],
    ],
  );
  assert.deepStrictEqual(replanned.tasks[1]?.dependencies, ["login"]);
  assert.deepStrictEqual(replanned.tasks[1]?.priority, 0);

  assert.deepStrictEqual(
    applyPlan(
      team(),
      threadId,
      {
        action: "plan",
        goal: "Broken",
        tasks: [
          { id: "a", title: "A", description: "A" },
          { id: "b", title: "B", description: "B", dependencies: ["missing"] },
        ],
      },
      1,
    ),
    {
      reason: "invalid",
      message:
        "The plan has duplicate task ids, or a task depends on an unknown task or on a cycle of tasks. Fix the plan and submit it again.",
    },
  );
  assert.deepStrictEqual(
    applyPlan(team({ enabled: false }), threadId, { action: "plan", goal: "g", tasks: [] }, 1),
    {
      reason: "blocked",
      message:
        "Workgroup mode is off for this chat. Add a member in the chat header or mention someone with @ first; for a one-off child task, use delegate_task on its own.",
    },
  );
});

it("a task reports on itself and never on another task", () => {
  const current = team({
    status: "running",
    tasks: [
      job("login", { childThreadId, status: "working" }),
      job("settings", { childThreadId: otherChildThreadId, status: "working" }),
    ],
  });
  const own = applyProgress(
    current,
    childThreadId,
    { action: "progress", text: "  core done  ", verification: "vp test run passed" },
    9,
  );
  assert.ok(!("reason" in own));
  assert.strictEqual(own.tasks[0]?.progress, "core done");
  const accepted = team({ tasks: [job("login", { childThreadId, status: "merged" })] });
  assert.deepStrictEqual(
    applyProgress(accepted, childThreadId, { action: "progress", verification: "stale" }, 13),
    { reason: "blocked", message: "This assignment is no longer active." },
  );
  assert.strictEqual(own.tasks[0]?.verification, "vp test run passed");
  assert.strictEqual(own.tasks[0]?.status, "working");

  const appended = applyProgress(own, childThreadId, { action: "progress", text: "second" }, 10);
  assert.ok(!("reason" in appended));
  assert.strictEqual(appended.tasks[0]?.progress, "core done\nsecond");

  assert.deepStrictEqual(
    applyProgress(current, childThreadId, { action: "progress", taskId: "settings" }, 11),
    {
      reason: "permission",
      message: "A task can only report on itself. The main window reports for other tasks.",
    },
  );
  // With no taskId a child reports on its own task, whatever the main window's task was.
  const otherOwn = applyProgress(current, otherChildThreadId, { action: "progress" }, 12);
  assert.ok(!("reason" in otherOwn));
  assert.strictEqual(otherOwn.tasks[1]?.progress, "");
  assert.strictEqual(otherOwn.tasks[1]?.eventAt, 12);
  assert.strictEqual(otherOwn.tasks[0]?.progress, "");
  // A thread that is nobody's child and names no task has nothing to report on.
  assert.deepStrictEqual(
    applyProgress(current, ThreadId.make("thread:plan-stranger"), { action: "progress" }, 12),
    {
      reason: "invalid",
      message: "Pass the task's id.",
    },
  );
  assert.deepStrictEqual(
    applyProgress(current, threadId, { action: "progress", taskId: "none" }, 12),
    {
      reason: "missing",
      message: 'The team has no task "none".',
    },
  );

  const fromMain = applyProgress(
    current,
    threadId,
    { action: "progress", taskId: "settings", text: "note" },
    13,
  );
  assert.ok(!("reason" in fromMain));
  assert.strictEqual(fromMain.tasks[1]?.progress, "note");
});

it("finds the team a thread belongs to and folds refusals into the store error", () => {
  const owner = team({ tasks: [job("login", { childThreadId })] });
  const stranger = team({ threadId: otherChildThreadId });
  assert.strictEqual(
    locateTeam({ settings: owner.settings, teams: [owner, stranger] }, childThreadId)?.team,
    owner,
  );
  assert.strictEqual(
    locateTeam({ settings: owner.settings, teams: [owner, stranger] }, otherChildThreadId)?.task,
    undefined,
  );
  assert.strictEqual(
    locateTeam({ settings: owner.settings, teams: [owner] }, childThreadId)?.task?.id,
    "login",
  );
  assert.strictEqual(locateTeam({ settings: owner.settings, teams: [] }, threadId), undefined);

  const result = toolResult(
    team({
      goal: "Adapt",
      concurrency: 5,
      tasks: [job("a", { status: "working" }), job("b", { priority: 3 })],
    }),
  );
  assert.deepStrictEqual(result, {
    goal: "Adapt",
    status: "ready",
    isolationMode: "none",
    branch: null,
    available: 4,
    tasks: [
      {
        id: "b",
        clientRequestId: "b",
        title: "b",
        status: "queued",
        childThreadId: null,
        progress: "",
        verification: "",
        branch: null,
        worktreePath: null,
        changedPaths: [],
      },
      {
        id: "a",
        title: "a",
        status: "working",
        childThreadId: null,
        progress: "",
        verification: "",
        branch: null,
        worktreePath: null,
        changedPaths: [],
      },
    ],
  });

  const refused = decided(
    applyProgress(team({ enabled: false }), threadId, { action: "progress" }, 1),
  );
  assert.ok("reason" in refused && "cause" in refused);
  assert.strictEqual(refused.reason, "blocked");
  assert.strictEqual(
    refusalMessage(refused),
    "Workgroup mode is off for this chat. Add a member in the chat header or mention someone with @ first; for a one-off child task, use delegate_task on its own.",
  );
});

it.effect("saves an accepted plan and refuses a stale one through the store", () =>
  Effect.gen(function* () {
    const store = yield* TeamStore.TeamStore;
    yield* store.change(threadId, () => team());
    const now = 1;
    const saved = yield* store.change(threadId, (current) =>
      decided(
        applyPlan(
          current,
          threadId,
          {
            action: "plan",
            goal: "Adapt the app",
            tasks: [{ id: "login", title: "Login", description: "Do login" }],
          },
          now,
        ),
      ),
    );
    assert.strictEqual(saved.goal, "Adapt the app");
    assert.strictEqual(saved.status, "running");
    // Seeding the team is itself a change, so the accepted plan is the second revision.
    assert.strictEqual(saved.revision, 2);
    const turnedOff = yield* store.change(threadId, (current) => ({ ...current, enabled: false }));
    const stale = yield* store
      .change(threadId, (current) =>
        decided(applyPlan(current, threadId, { action: "plan", goal: "Again", tasks: [] }, 2)),
      )
      .pipe(Effect.flip);
    assert.strictEqual(stale.reason, "blocked");
    assert.strictEqual(turnedOff.revision, 3);
  }).pipe(
    Effect.provide(
      TeamStore.layer.pipe(
        Layer.provideMerge(ServerConfig.layerTest(process.cwd(), { prefix: "t3-team-" })),
        Layer.provideMerge(Layer.merge(NodeServices.layer, NodeCrypto.layer)),
      ),
    ),
  ),
);
