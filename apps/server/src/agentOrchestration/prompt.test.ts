import { DEFAULT_AGENT_TEAM_SETTINGS, ThreadId } from "@t3tools/contracts";
import { assert, it } from "@effect/vitest";
import { teamPrompt } from "./prompt.ts";
import { initialTeam, type Job, newJob, type Team } from "./team.ts";

const threadId = ThreadId.make("thread:prompt-test");
const childThreadId = ThreadId.make("thread:prompt-child");

const team = (overrides: Partial<Team> = {}): Team => ({
  ...initialTeam(threadId, DEFAULT_AGENT_TEAM_SETTINGS),
  enabled: true,
  status: "running",
  goal: "Adapt the app to touch",
  branch: "orchestration/adapt-a1b2",
  worktreePath: "/wt/integration",
  ...overrides,
});

const job = (id: string, overrides: Partial<Job> = {}): Job => ({
  ...newJob({ id, title: `Title ${id}`, description: `Do ${id}` }, 0),
  ...overrides,
});

it("gives the main window the team state and the rules of dispatching", () => {
  const prompt = teamPrompt(
    team({ tasks: [job("login", { paths: ["src/login"] }), job("db")] }),
    undefined,
  );
  assert.ok(prompt.includes("agent_team"));
  assert.ok(prompt.includes("Bias strongly toward delegating"));
  assert.ok(prompt.includes("automatically dispatches"));
  assert.ok(prompt.includes("clientRequestId"));
  assert.ok(prompt.includes("orchestration/adapt-a1b2"));
  assert.ok(prompt.includes("Adapt the app to touch"));
  assert.ok(prompt.includes("login"));
});

it("keeps the lead available for review while tasks drain", () => {
  const tasks = [job("login", { status: "working", childThreadId })];
  assert.strictEqual(teamPrompt(team({ enabled: false, status: "off", tasks }), undefined), "");
  assert.include(
    teamPrompt(team({ enabled: false, status: "draining", tasks }), undefined),
    "Do not dispatch",
  );
});

it("gives a task its own scope and never the dispatch rules, even while the team drains", () => {
  const task = job("login", {
    paths: ["src/login", "src/auth"],
    branch: "agent/a1b2/login",
    worktreePath: "/wt/login",
    childThreadId,
  });
  const prompt = teamPrompt(
    team({
      enabled: false,
      status: "draining",
      isolationMode: "worktree",
      tasks: [task, job("db", { status: "merged" })],
    }),
    task,
  );
  assert.ok(prompt.includes("Task: login"));
  assert.ok(prompt.includes("Title login"));
  assert.ok(prompt.includes("src/login, src/auth"));
  assert.ok(prompt.includes("agent/a1b2/login"));
  assert.ok(prompt.includes("/wt/login"));
  assert.ok(prompt.includes("agent_team"));
  assert.ok(prompt.includes("Do not delegate"));
  assert.ok(!prompt.includes("clientRequestId"));
});

it("tells a task whether its dependencies are done and when no paths are assigned", () => {
  const task = job("login", { dependencies: ["db", "gone"], childThreadId });
  const prompt = teamPrompt(team({ tasks: [task, job("db", { status: "working" })] }), task);
  assert.ok(prompt.includes("Depends on: db (working), gone"));
  assert.ok(prompt.includes("none are assigned"));
});

it("cuts an over-long team state to fit", () => {
  const tasks = Array.from({ length: 80 }, (_, index) =>
    job(`task-${index}`, { progress: "p".repeat(600), description: "d".repeat(1200) }),
  );
  const prompt = teamPrompt(team({ tasks }), undefined);
  assert.ok(prompt.length <= 12_000);
  assert.ok(prompt.includes("cut to fit"));
});
