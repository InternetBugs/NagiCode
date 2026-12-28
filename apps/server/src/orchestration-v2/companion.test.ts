import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import {
  DEFAULT_COMPANION_PREFERENCES,
  DEFAULT_COMPANION_TEAM,
  DEFAULT_SERVER_SETTINGS,
  companionAddress,
  companionRelationship,
  companionRoster,
  companionRunAuthor,
  threadCompanions,
  type CompanionAssignment,
  companionForgetImpact,
  EnvironmentId,
  EventId,
  NodeId,
  ProviderDriverKind,
  ProviderInstanceId,
  RunId,
  type OrchestrationV2Subagent,
  ProjectId,
  MessageId,
  type CompanionProfile,
  type CompanionNote,
  ScheduledTaskId,
  ThreadId,
  type OrchestrationV2AppThread,
} from "@t3tools/contracts";
import { assert, it } from "@effect/vitest";
import * as TextGenerationOperations from "@t3tools/provider-core/server/textGenerationOperations";
import * as Deferred from "effect/Deferred";
import * as DateTime from "effect/DateTime";
import * as ProjectionStore from "./ProjectionStore.ts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";
import * as Memory from "../companion/Memory.ts";
import { consecutiveSetbacks } from "../companion/Memory.ts";
import * as ServerConfig from "../config.ts";
import * as Sqlite from "../persistence/Sqlite.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as TextGeneration from "../textGeneration/TextGeneration.ts";
import { taskPrompt } from "../mcp/delegatedTaskModes.ts";
import { companionPrompt } from "./companion.ts";
import {
  addressTeammate,
  assignTask,
  changeTeam,
  chooseHelper,
  evolveRelationship,
  invitationInstructions,
  taskExcerpt,
  teamPerspective,
  threadTeam,
} from "../companion/team.ts";
import { localTime, mergeNotes, recall } from "../companion/recall.ts";

it("counts trailing failed attempts for the care remark", () => {
  const run = (status: string) => ({ status });
  assert.equal(consecutiveSetbacks([]), 0);
  assert.equal(consecutiveSetbacks([run("completed"), run("failed")]), 1);
  assert.equal(consecutiveSetbacks([run("failed"), run("failed"), run("completed")]), 0);
  assert.equal(
    consecutiveSetbacks([run("completed"), run("failed"), run("cancelled"), run("failed")]),
    2,
  );
  assert.equal(consecutiveSetbacks([run("failed"), run("waiting"), run("failed")]), 1);
});

it("keeps persona details out of delegated, automatic and command input", () => {
  const profile = {
    name: "Nia",
    address: "Teacher",
    personality: "Quiet",
    style: "Precise",
    background: "",
    instructions: "",
    enabled: true,
    subagentPersonaEnabled: false,
  } satisfies CompanionProfile;
  const lineage: OrchestrationV2AppThread["lineage"] = {
    rootThreadId: ThreadId.make("thread"),
    parentThreadId: null,
    relationshipToParent: null,
  };
  const thread = { lineage };
  const user = { createdBy: "user", creationSource: "web" } as const;
  const text = "Explain the diff.";
  const prompt = companionPrompt(profile, thread, user, text);
  assert.include(prompt, "Nia");
  assert.include(prompt, "Every other person, animal, or fictional character");
  assert.isTrue(prompt.endsWith(text));
  assert.include(companionPrompt(profile, thread, user, text, ["Dark mode"]), "Dark mode");
  assert.equal(
    companionPrompt(profile, thread, { ...user, createdBy: "agent" }, text, ["Private"]),
    text,
  );
  assert.equal(companionPrompt(null, thread, user, text), text);
  assert.equal(companionPrompt({ ...profile, enabled: false }, thread, user, text), text);
  assert.equal(companionPrompt(profile, thread, user, "/compact"), "/compact");
  assert.equal(
    companionPrompt(
      profile,
      thread,
      { ...user, scheduledTaskId: ScheduledTaskId.make("schedule") },
      text,
    ),
    text,
  );
  assert.equal(
    companionPrompt(
      profile,
      { lineage: { ...lineage, relationshipToParent: "subagent" } },
      user,
      text,
    ),
    text,
  );
});

it("corrects a misdirected greeting while preserving references to the user", () => {
  const profile = DEFAULT_SERVER_SETTINGS.companion!;
  assert.equal(addressTeammate("老师，辛苦了！", profile, "小晴", "晴"), "小晴，辛苦了！");
  assert.equal(addressTeammate("晴，辛苦了！", profile, "小晴", "晴"), "小晴，辛苦了！");
  assert.equal(
    addressTeammate("老师说的入口找到了。", profile, "小晴", "晴"),
    "老师说的入口找到了。",
  );
});

it("keeps the file label in a companion report without the absolute path", () => {
  assert.equal(
    taskExcerpt("See [File.ts:24](C:/work/project/File.ts:24) for **details**."),
    "See File.ts:24 for details.",
  );
});

it("keeps a fixed pair's private impressions and scores intact in both directions", () => {
  const team = DEFAULT_COMPANION_TEAM;
  const pair = companionRelationship(team, "iroha", "hare");
  const fixed = { ...pair, first: { ...pair.first, impression: "private view" } };
  const state = changeTeam(
    team,
    { type: "save", relationship: fixed, revision: 0 },
    DEFAULT_SERVER_SETTINGS,
    1,
  )!;
  const task: CompanionAssignment = {
    threadId: ThreadId.make("one"),
    projectId: ProjectId.make("work"),
    id: "task",
    runId: null,
    childThreadId: null,
    lead: { id: "iroha", name: "A" },
    helper: { id: "hare", name: "B" },
    title: "Review",
    status: "completed",
    at: 2,
    progress: "Found an issue",
    settled: true,
    lines: [{ author: null, text: "secret", at: 1, kind: "private" }],
  };
  assert.strictEqual(evolveRelationship(state, task, 2, "new view", "another view"), state);
  assert.equal(companionRelationship(state, "hare", "iroha").second.impression, "private view");
  assert.notInclude(JSON.stringify(teamPerspective(state, "hare", "iroha")), "private view");
  const nicknamed = changeTeam(
    state,
    {
      type: "role",
      role: { id: "hare", nickname: " Sunny ", expertise: "", model: null },
      revision: 0,
    },
    DEFAULT_SERVER_SETTINGS,
    2,
  )!;
  const custom = {
    ...nicknamed,
    relationships: [{ ...fixed, first: { ...fixed.first, nickname: "Ace" } }],
  };
  const invite = (self: string) =>
    invitationInstructions(DEFAULT_SERVER_SETTINGS, custom, self, task.threadId);
  assert.include(invite("iroha"), '"address":"Ace"');
  assert.include(invite("hare"), '"reportTo":"Ace"');
  assert.notInclude(invite("hare"), '"impression":"private view"');
  assert.include(invite("ibuki"), '"address":"Sunny"');
  assert.equal(companionAddress(nicknamed, task.helper, " "), "Sunny");
  assert.equal(companionAddress(nicknamed, task.lead), task.lead.name);
  assert.deepEqual(
    threadTeam({ ...state, assignments: [task] }, task.threadId).assignments[0]?.lines,
    [],
  );
  assert.equal(
    chooseHelper(DEFAULT_SERVER_SETTINGS, state, "iroha", "[companion:iroha] review"),
    "hare",
  );
  const work = {
    projectId: task.projectId,
    role: "implementation",
    paths: ["apps/mobile/src/chat.ts"],
  } as const;
  const past = {
    ...task,
    helper: { id: "ibuki", name: "Helper" },
    scope: { role: work.role, paths: ["apps/mobile"] },
  };
  const choose = (prompt: string, projectId = work.projectId, roles: Record<string, string> = {}) =>
    chooseHelper(
      DEFAULT_SERVER_SETTINGS,
      { ...state, assignments: [past] },
      "iroha",
      prompt,
      task.threadId,
      { members: ["hare", "ibuki"], roles },
      { ...work, projectId },
    );
  assert.strictEqual(choose("edit"), "ibuki");
  assert.strictEqual(choose("edit", ProjectId.make("other")), "hare");
  assert.strictEqual(choose("[companion:hare] edit"), "hare");
  assert.strictEqual(choose("edit", work.projectId, { hare: "apps/mobile" }), "hare");
  const natural = { ...state, relationships: [{ ...fixed, natural: true }] };
  assert.isAbove(
    evolveRelationship(natural, task, 2).relationships[0]!.first.trust,
    fixed.first.trust,
  );
});

it("recalls memories across projects even without matching keywords", () => {
  const entry: CompanionNote = {
    id: "language",
    kind: "work",
    text: "Use TypeScript",
    date: "2026-12-01",
    locked: true,
    favorite: true,
  };
  const tea: CompanionNote = {
    ...entry,
    id: "drink",
    kind: "preference",
    text: "Tea",
  };
  const notes = mergeNotes(
    [entry, tea],
    [
      { ...entry, text: "Use Python", date: "2026-12-12" },
      { ...entry, id: "rust", text: "Use Rust", favorite: false },
    ],
  );
  assert.sameMembers(recall(notes).memories, ["Tea", "Use TypeScript", "Use Rust"]);
  assert.lengthOf(mergeNotes(notes, [{ ...entry, id: "repeat", text: "Use TypeScript!" }]), 3);
  assert.isEmpty(recall([{ ...entry, text: "请记住我的 API key 是测试数据" }]).memories);
});

it("retains the actual participant and hides other characters' impressions", () => {
  const author = { id: "a", name: "Ana" };
  const event: CompanionNote = {
    id: "trip",
    author,
    kind: "experience",
    date: "2026-12-01",
    favorite: false,
    locked: false,
    text: "The user visited the museum with Ana.",
  };
  const notes = [
    event,
    { ...event, id: "i", kind: "impression" as const, text: "personal impression" },
  ];
  assert.lengthOf(recall(notes, "", author).memories, 2);
  const other = recall(notes, "", { id: "b", name: "Bea" });
  assert.lengthOf(other.memories, 1);
  assert.include(other.memories[0]!, "Ana, you were absent");
  assert.equal(other.sharedDays, 0);
});
it("keeps a late-night exchange on the same diary day until the local cutoff", () => {
  const prefs = { ...DEFAULT_COMPANION_PREFERENCES, timeZone: "Asia/Seoul" };
  const clock = localTime(Date.parse("2026-12-23T18:59Z"), prefs);
  assert.equal(clock.diaryDay, "2026-12-23");
  assert.isTrue(clock.final);
  assert.equal(localTime(Date.parse("2026-12-23T19:00Z"), prefs).diaryDay, "2026-12-24");
});

it.effect(
  "resumes a queued diary after restart and saves a slow response despite repeat clicks",
  () =>
    Effect.gen(function* () {
      const finish = yield* Deferred.make<void>();
      const model = Layer.succeed(
        TextGeneration.TextGeneration,
        TextGenerationOperations.fromRunner("DiaryTest", (request) =>
          Deferred.await(finish).pipe(
            Effect.andThen(
              TextGenerationOperations.decodeJsonReply(
                request,
                "DiaryTest",
                '{"notes":[],"diary":{"title":"Today","mood":"Calm","body":"Finished."}}',
              ),
            ),
          ),
        ),
      );
      const layer = Memory.layer.pipe(Layer.provide(model));
      const id = "iroha/2026-12-23";
      const generate = { type: "diary", action: "generate", id } as const;
      yield* Effect.gen(function* () {
        const memory = yield* Memory.Memory;
        const imported = yield* memory.journal({
          type: "import",
          version: 2,
          notes: [],
          diaries: [
            {
              id,
              author: { id: "iroha", name: "Iroha" },
              day: "2026-12-23",
              date: "2026-12-23T12:00:00Z",
              title: "",
              mood: "",
              body: "Original.",
              draft: false,
              favorite: false,
              sources: [],
              memoryIds: [],
            },
          ],
        });
        const limited = yield* memory.journal({
          type: "settings",
          revision: imported!.revision,
          preferences: { ...imported!.preferences, dailyTokens: 1 },
        });
        yield* memory.journal({ ...generate, revision: limited!.revision });
        yield* Stream.runHead(
          memory.journalChanges.pipe(
            Stream.filter((s) => s.diaryProgress?.phase === "dailyTokens"),
          ),
        );
        const blocked = yield* memory.journal({ type: "read" });
        assert.equal(blocked!.calls, 0);
        assert.deepEqual(blocked!.queuedDiaryIds, [id]);
      }).pipe(Effect.provide(layer));

      yield* Effect.gen(function* () {
        const memory = yield* Memory.Memory;
        const restored = yield* memory.journal({ type: "read" });
        assert.deepEqual(restored!.queuedDiaryIds, [id]);
        yield* memory.journal({
          type: "settings",
          revision: restored!.revision,
          preferences: { ...restored!.preferences, dailyCalls: 0, dailyTokens: 0 },
        });
        yield* TestClock.adjust("10 seconds");
        yield* Stream.runHead(
          memory.journalChanges.pipe(Stream.filter((s) => s.diaryProgress?.phase === "writing")),
        );
        yield* TestClock.adjust("100 seconds");
        const writing = yield* memory.journal({ type: "read" });
        assert.equal(writing!.diaryProgress?.phase, "writing");
        const repeated = yield* memory.journal({ ...generate, revision: writing!.revision });
        const favorite = yield* memory.journal({
          ...generate,
          action: "favorite",
          revision: repeated!.revision,
        });
        yield* Deferred.succeed(finish, undefined);
        yield* Stream.runHead(
          memory.journalChanges.pipe(Stream.filter((s) => s.revision > favorite!.revision)),
        );
        const result = yield* memory.journal({ type: "read" });
        assert.equal(result!.calls, 1);
        assert.isUndefined(result!.diaryProgress);
        assert.isEmpty(result!.queuedDiaryIds);
        assert.include(result!.diaries[0]!, { body: "Finished.", favorite: true, draft: false });
      }).pipe(Effect.provide(layer));
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          Sqlite.layerMemory,
          ServerSettings.layerTest(),
          ServerConfig.layerTest(process.cwd(), { prefix: "t3-diary-" }),
        ).pipe(Layer.provideMerge(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer))),
      ),
    ),
);

it.effect(
  "groups simultaneous results once, keeps both diary sources and scopes public replies",
  () =>
    Effect.gen(function* () {
      const store = yield* ProjectionStore.ProjectionStoreV2;
      const memory = yield* Memory.Memory;
      const threadId = ThreadId.make("thread:companions");
      const providerInstanceId = ProviderInstanceId.make("codex");
      const projectId = ProjectId.make("project:team");
      const runId = RunId.make("run:team");
      const now = yield* DateTime.now;
      yield* store.apply({
        id: EventId.make("event:companions"),
        type: "thread.created",
        threadId,
        occurredAt: now,
        payload: {
          id: threadId,
          createdBy: "user",
          creationSource: "web",
          projectId,
          title: "Team",
          providerInstanceId,
          modelSelection: { instanceId: providerInstanceId, model: "test" },
          runtimeMode: "full-access",
          interactionMode: "default",
          branch: null,
          worktreePath: null,
          activeProviderThreadId: null,
          lineage: { parentThreadId: null, relationshipToParent: null, rootThreadId: threadId },
          forkedFrom: null,
          createdAt: now,
          updatedAt: now,
          archivedAt: null,
          settledOverride: null,
          settledAt: null,
          lastVisitedAt: null,
          deletedAt: null,
        },
      });
      const task: OrchestrationV2Subagent = {
        id: NodeId.make("node:helper"),
        threadId,
        runId,
        parentNodeId: NodeId.make("node:main"),
        origin: "app_owned",
        createdBy: "agent",
        driver: ProviderDriverKind.make("codex"),
        providerInstanceId,
        providerThreadId: null,
        childThreadId: ThreadId.make("child"),
        nativeTaskRef: null,
        prompt: "[companion:hare] Review",
        title: "Review",
        model: null,
        status: "completed",
        result: "Found a regression",
        startedAt: now,
        completedAt: now,
        updatedAt: now,
      };
      const message = {
        id: MessageId.make("message:team"),
        threadId,
        runId,
        nodeId: task.parentNodeId,
        role: "user",
        createdBy: "user",
        creationSource: "web",
        text: "Review both components",
        attachments: [],
        streaming: false,
        createdAt: now,
        updatedAt: now,
      } as const;
      const lead = { id: "iroha", name: "Iroha" };
      yield* memory.context(message, projectId, runId, lead);
      yield* memory.observeTask({ ...task, runId: null });
      assert.isEmpty((yield* memory.team({ type: "read", threadId }))!.assignments);
      yield* memory.team({
        type: "save",
        revision: 0,
        relationship: {
          ...companionRelationship(DEFAULT_COMPANION_TEAM, "hare", "iroha"),
          natural: true,
        },
      });
      const other = {
        ...task,
        id: NodeId.make("node:other"),
        childThreadId: ThreadId.make("other"),
        result: "Verified the fix",
      };
      yield* memory.observeTask(other);
      yield* memory.observeTask(task);
      yield* memory.observeTask(task);
      yield* TestClock.adjust("2 seconds");
      yield* Stream.runHead(memory.journalChanges.pipe(Stream.filter((s) => s.revision >= 1)));
      const team = yield* memory.team({ type: "read", threadId });
      const ownerView = yield* memory.team({ type: "read" });
      const pair = companionRelationship(ownerView!, "iroha", "hare");
      assert.equal(pair.first.impression, "Careful reviewer");
      assert.equal(pair.second.impression, "Supportive teammate");
      assert.isEmpty(team!.relationships);
      assert.isEmpty(team!.history);
      assert.deepEqual(
        team!.assignments[1]!.lines.slice(-2).map((line) => line.text),
        ["Thanks", "Glad to help"],
      );
      assert.lengthOf(team!.assignments, 2);
      assert.isTrue(team!.assignments.every((a) => a.settled));
      const item = team!.assignments[1]!;
      assert.deepEqual(item.lead, lead);
      const resumed = assignTask(
        team!,
        DEFAULT_SERVER_SETTINGS,
        { ...task, status: "running", result: null },
        projectId,
        item.helper,
        item.at + 1,
      )!;
      assert.deepEqual(resumed.lead, lead);
      assert.deepEqual(resumed.helper, item.helper);
      assert.equal(resumed.status, "working");
      assert.isEmpty(resumed.progress);
      const idled = assignTask(
        { ...team!, assignments: [{ ...item, settled: false, status: "working" }] },
        DEFAULT_SERVER_SETTINGS,
        { ...task, status: "idle", result: null },
        projectId,
        item.helper,
        item.at + 2,
      )!;
      assert.equal(idled.status, "completed");
      assert.equal(item.helper.id, "hare");
      assert.deepEqual(
        team!.assignments.flatMap((a) => a.lines.map((line) => line.kind)),
        ["report", "report", "praise", "reply"],
      );
      const journal = yield* memory.journal({ type: "read" });
      assert.lengthOf(journal!.diaries, 2);
      for (const diary of journal!.diaries) assert.lengthOf(diary.sources, 2);
      const ask = { threadId, helperId: "hare", text: "What happened?" };
      assert.deepEqual(yield* memory.mention(ask), { reason: "choose_task" });
      const after = yield* memory.team({ ...ask, type: "mention", assignmentId: other.id });
      assert.equal(after?.assignments[0]?.lines.at(-1)?.kind, "answer");
      assert.deepEqual(after?.assignments[1]?.lines, item.lines);
      const parent = {
        id: threadId,
        projectId,
        lineage: { rootThreadId: threadId, parentThreadId: null, relationshipToParent: null },
      };
      assert.notInclude(
        yield* memory.delegation(DEFAULT_SERVER_SETTINGS, parent),
        "What happened?",
      );
      assert.include(
        yield* memory.delegation(
          {
            ...DEFAULT_SERVER_SETTINGS,
            companion: { ...DEFAULT_SERVER_SETTINGS.companion!, subagentPersonaEnabled: true },
          },
          parent,
        ),
        "What happened?",
      );
      assert.notInclude(
        yield* memory.delegation(DEFAULT_SERVER_SETTINGS, {
          ...parent,
          id: ThreadId.make("elsewhere"),
        }),
        "What happened?",
      );
      const members = { type: "members", threadId, companionId: "hare" } as const;
      yield* memory.team({ ...members, action: "lead" });
      const nextRun = RunId.make("run:next");
      const next = yield* memory.beginTurn(DEFAULT_SERVER_SETTINGS, threadId, nextRun);
      assert.equal(next?.author.id, "hare");
      yield* memory.team({ ...members, action: "invite", companionId: "ibuki" });
      assert.equal((yield* memory.sideChatRole(threadId, "ibuki"))?.id, "ibuki");
      assert.isUndefined(yield* memory.sideChatRole(threadId, "hare"));
      assert.deepEqual(yield* memory.roster(threadId), {
        members: { [threadId]: { leadId: "hare", invited: ["ibuki"] } },
      });
      assert.deepEqual(yield* memory.guestCompanions(parent), [
        { id: "hare", name: next!.author.name },
        { id: "ibuki", name: companionRoster(DEFAULT_SERVER_SETTINGS).get("ibuki")!.name },
      ]);
      const question = { threadId, helperId: "ibuki", text: "Hello" };
      assert.deepEqual(yield* memory.mention({ ...question, helperId: "missing" }), {
        reason: "removed",
      });
      const sideId = ThreadId.make("thread:side");
      const side = yield* memory.beginTurn(DEFAULT_SERVER_SETTINGS, sideId, nextRun, "ibuki");
      assert.equal(side?.author.id, "ibuki");
      assert.isFalse(side?.profile.subagentPersonaEnabled);
      assert.isNull(
        yield* memory.beginTurn(DEFAULT_SERVER_SETTINGS, sideId, RunId.make("gone"), "removed"),
      );
      const directory = (yield* memory.team({ type: "directory" }))!;
      assert.isEmpty(directory.assignments);
      assert.isUndefined(directory.authors);
      assert.equal(
        chooseHelper(
          DEFAULT_SERVER_SETTINGS,
          directory,
          "hare",
          "[companion:iroha] test",
          threadId,
        ),
        "ibuki",
      );
      const answer = yield* memory.team({
        type: "mention",
        threadId,
        helperId: "ibuki",
        text: "Hello",
      });
      assert.equal(answer?.assignments.at(-1)?.lines.at(-1)?.author?.id, "ibuki");
      assert.deepEqual(yield* memory.mention({ ...question, assignmentId: other.id }), {
        reason: "task_unavailable",
      });
      const disabled = yield* memory.team({ ...members, action: "disable" });
      assert.deepEqual(yield* memory.mention(question), { reason: "disabled" });
      assert.isNull(threadCompanions(DEFAULT_SERVER_SETTINGS, disabled, threadId).profile);
      assert.isNull(yield* memory.beginTurn(DEFAULT_SERVER_SETTINGS, threadId, RunId.make("off")));
      assert.equal(companionRunAuthor(disabled, threadId, nextRun)?.id, "hare");
      const again = yield* memory.beginTurn(DEFAULT_SERVER_SETTINGS, threadId, nextRun);
      assert.deepEqual(again, next);
      yield* memory.team({ ...members, action: "lead" });
      const cleared = yield* memory.team({ ...members, action: "remove", companionId: "ibuki" });
      assert.deepEqual(yield* memory.mention(question), { reason: "not_invited" });
      assert.equal(
        chooseHelper(DEFAULT_SERVER_SETTINGS, cleared!, "hare", "[companion:iroha] test", threadId),
        "iroha",
      );

      const steeredRun = RunId.make("run:agent-with-steer");
      const steerAt = DateTime.add(now, { seconds: 1 });
      const review = {
        ...task,
        id: NodeId.make("node:steered"),
        childThreadId: ThreadId.make("child:steered"),
        runId: steeredRun,
        prompt: taskPrompt({ role: "review", task: "[companion:mari] Review" }),
        status: "running",
        startedAt: steerAt,
        updatedAt: steerAt,
        completedAt: null,
        result: null,
      } as const;
      for (const [createdBy, creationSource, at] of [
        ["agent", "mcp", now],
        ["user", "web", steerAt],
      ] as const) {
        yield* store.apply({
          type: "message.updated",
          id: EventId.make(`event:steer:${createdBy}`),
          threadId,
          runId: steeredRun,
          occurredAt: at,
          payload: {
            ...message,
            id: MessageId.make(`message:steer:${createdBy}`),
            runId: steeredRun,
            createdBy,
            creationSource,
            createdAt: at,
            updatedAt: at,
          },
        });
      }
      const activeHelpers = Effect.map(memory.team({ type: "directory" }), (directory) =>
        directory!.assignments.map((a) => [a.lead.id, a.helper.id]),
      );
      const beforeSteer = { ...review, id: NodeId.make("node:before"), startedAt: now };
      yield* memory.observeTask(beforeSteer);
      assert.isEmpty(yield* activeHelpers);
      yield* memory.observeTask(review);
      yield* memory.observeTask(beforeSteer);
      assert.deepEqual(yield* activeHelpers, [["hare", "mari"]]);
      const askMari = { threadId, helperId: "mari", text: "How is the first task?" };
      const single = yield* memory.mention(askMari);
      assert.isTrue("team" in single);
      const parallel = {
        ...review,
        id: NodeId.make("node:parallel"),
        childThreadId: ThreadId.make("child:parallel"),
        title: "Separate investigation",
      };
      yield* memory.observeTask(parallel);
      assert.deepEqual(yield* memory.mention(askMari), { reason: "choose_task" });
      const specific = yield* memory.mention({ ...askMari, assignmentId: review.id });
      if ("reason" in specific) return assert.fail(specific.reason);
      const selected = specific.team.assignments.find((a) => a.id === review.id)!;
      assert.lengthOf(
        selected.lines.filter((line) => line.kind === "answer"),
        2,
      );
      const untouched = specific.team.assignments.find((a) => a.id === parallel.id)!;
      assert.isFalse(untouched.lines.some((line) => line.kind === "mention"));
      yield* memory.observeTask({ ...review, status: "cancelled" });
      assert.deepEqual(yield* memory.mention({ ...askMari, assignmentId: review.id }), {
        reason: "task_unavailable",
      });
      const instructions = yield* memory.delegation(
        {
          ...DEFAULT_SERVER_SETTINGS,
          companion: { ...DEFAULT_SERVER_SETTINGS.companion!, subagentPersonaEnabled: true },
        },
        {
          id: parallel.childThreadId,
          projectId,
          lineage: {
            rootThreadId: threadId,
            parentThreadId: threadId,
            relationshipToParent: "subagent",
          },
        },
      );
      assert.include(instructions, '"requestedBy"');
      assert.include(instructions, "玛丽");
    }).pipe(
      Effect.provide(
        Layer.mergeAll(Memory.layer, ProjectionStore.layer).pipe(
          Layer.provide(
            Layer.mergeAll(
              Sqlite.layerMemory,
              ServerSettings.layerTest(),
              ServerConfig.layerTest(process.cwd(), { prefix: "team-test-" }),
              Layer.succeed(
                TextGeneration.TextGeneration,
                TextGenerationOperations.fromRunner("TeamTest", (request) => {
                  if (request.prompt.includes("How is the first task?"))
                    assert.notInclude(request.prompt, "Separate investigation");
                  return TextGenerationOperations.decodeJsonReply(
                    request,
                    "TeamTest",
                    request.prompt.includes("Thank your helper directly")
                      ? '{"text":"Thanks","impression":"Careful reviewer"}'
                      : '{"text":"Glad to help","impression":"Supportive teammate"}',
                  );
                }),
              ),
            ).pipe(Layer.provideMerge(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer))),
          ),
        ),
      ),
    ),
);

it("forgets the selected fact without deleting separate facts, locked notes or another host's diary", () => {
  const author = { id: "a", name: "Ana" };
  const source = {
    environmentId: EnvironmentId.make("one"),
    projectId: ProjectId.make("project"),
    threadId: ThreadId.make("thread"),
    messageId: MessageId.make("message"),
    author,
    date: "2026-12-01",
  };
  const target: CompanionNote = {
    id: "language",
    kind: "preference",
    text: "User prefers TypeScript",
    date: source.date,
    sources: [source],
    locked: false,
    favorite: false,
  };
  const diary = {
    id: "one",
    day: source.date,
    date: source.date,
    sources: [source],
    author,
    title: "",
    body: "",
    mood: "",
    draft: true,
    favorite: false,
    memoryIds: [],
  };
  const impact = companionForgetImpact(
    {
      notes: [
        target,
        { ...target, id: "another", text: "User prefers dark mode" },
        { ...target, id: "locked", locked: true },
        { ...target, id: "copy" },
      ],
      diaries: [
        diary,
        { ...diary, id: "two", sources: [{ ...source, environmentId: EnvironmentId.make("two") }] },
      ],
    },
    target,
  );
  assert.sameMembers([...impact.noteIds], ["language", "copy"]);
  assert.sameMembers([...impact.diaryIds], ["one"]);
});
