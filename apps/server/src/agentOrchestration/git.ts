import { sanitizeBranchFragment } from "@t3tools/shared/git";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import * as ServerConfig from "../config.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as GitVcsDriver from "../vcs/GitVcsDriver.ts";
import { isNonRepositoryGitStderr } from "../vcs/GitVcsDriverCore.ts";
import { makeIsManagedWorktreePath, resolveWorktreesDirectory } from "../worktreesDirectory.ts";

export class AgentOrchestrationGitError extends Schema.TaggedError<AgentOrchestrationGitError>()(
  "AgentOrchestrationGitError",
  {
    reason: Schema.Literals([
      "not-repository",
      "missing-head",
      "dirty",
      "invalid-selection",
      "invalid-checkout",
      "stale",
      "git",
      "filesystem",
    ]),
    cause: Schema.optional(Schema.Defect()),
  },
) {
  override get message() {
    return `Orchestration Git operation failed (${this.reason}).`;
  }
}

interface Checkout {
  readonly cwd: string;
  readonly branch: string;
  readonly baseSha: string;
}

export interface Integration extends Checkout {
  readonly sourceCwd: string;
  readonly sourceBranch: string | null;
  readonly sourceSha: string;
}

export interface TaskCheckout extends Checkout {
  readonly owned: boolean;
}

interface Inspection {
  readonly isRepo: boolean;
  readonly headSha: string | null;
  readonly branch: string | null;
  readonly dirtyPaths: readonly string[];
}

interface Delivery {
  readonly headSha: string;
  readonly changedPaths: readonly string[];
  readonly commits: readonly string[];
}

interface Name {
  readonly id: string;
  readonly title: string;
}

interface TaskInput {
  readonly integration: Integration;
  readonly task: TaskCheckout;
}

type GitEffect<A> = Effect.Effect<A, AgentOrchestrationGitError>;

export class AgentOrchestrationGit extends Context.Service<
  AgentOrchestrationGit,
  {
    readonly inspect: (cwd: string) => GitEffect<Inspection>;
    readonly createIntegration: (
      input: Name & {
        readonly cwd: string;
        readonly expectedHeadSha?: string;
        readonly includeChanges?: boolean | readonly string[];
      },
    ) => GitEffect<Integration>;
    readonly createTask: (
      input: Name & { readonly integration: Integration },
    ) => GitEffect<TaskCheckout>;
    readonly attachTask: (
      input: Checkout & { readonly integration: Integration },
    ) => GitEffect<TaskCheckout>;
    readonly delivery: (input: TaskInput) => GitEffect<Delivery>;
  }
>()("t3/agentOrchestration/git/AgentOrchestrationGit") {}

const shaPattern = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
const fields = (output: string) => output.split("\0").filter(Boolean);
const shortId = (id: string) =>
  sanitizeBranchFragment(id)
    .replace(/[^a-z0-9]/g, "")
    .slice(-10);
const slug = (title: string) => sanitizeBranchFragment(title).replaceAll("/", "-").slice(0, 25);

const make = Effect.gen(function* () {
  const driver = yield* GitVcsDriver.GitVcsDriver;
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const config = yield* ServerConfig.ServerConfig;
  const settings = yield* ServerSettings.ServerSettingsService;
  const isManaged = yield* makeIsManagedWorktreePath;

  const git = Effect.fn("AgentOrchestrationGit.execute")(function* (
    cwd: string,
    args: readonly string[],
    options: Pick<
      GitVcsDriver.ExecuteGitInput,
      "env" | "stdin" | "allowNonZeroExit" | "timeoutMs"
    > = {},
  ) {
    return yield* driver
      .execute({
        operation: "AgentOrchestrationGit.execute",
        cwd,
        args,
        ...options,
        env: { GIT_TERMINAL_PROMPT: "0", GIT_NO_REPLACE_OBJECTS: "1", LC_ALL: "C", ...options.env },
      })
      .pipe(Effect.mapError((cause) => new AgentOrchestrationGitError({ reason: "git", cause })));
  });

  const inspect = Effect.fn("AgentOrchestrationGit.inspect")(function* (
    cwd: string,
  ): Effect.fn.Return<Inspection, AgentOrchestrationGitError> {
    const status = yield* git(
      cwd,
      [
        "status",
        "--porcelain=v2",
        "--branch",
        "--no-ahead-behind",
        "--no-renames",
        "--untracked-files=all",
        "--ignore-submodules=none",
        "-z",
      ],
      { allowNonZeroExit: true },
    );
    if (status.exitCode !== 0) {
      if (isNonRepositoryGitStderr(status.stderr)) {
        return { isRepo: false, headSha: null, branch: null, dirtyPaths: [] };
      }
      return yield* new AgentOrchestrationGitError({ reason: "git" });
    }
    let headSha: string | null = null;
    let branch: string | null = null;
    const dirtyPaths = new Set<string>();
    for (const record of fields(status.stdout)) {
      if (record.startsWith("# branch.oid ")) {
        const oid = record.slice("# branch.oid ".length);
        headSha = shaPattern.test(oid) ? oid : null;
      } else if (record.startsWith("# branch.head ")) {
        const name = record.slice("# branch.head ".length);
        branch = name === "(detached)" ? null : name;
      } else if (record.startsWith("? ")) {
        dirtyPaths.add(record.slice(2));
      } else if (!record.startsWith("# ")) {
        // With renames off, porcelain v2 puts the literal path after 8 ordinary or 10 unmerged fields.
        dirtyPaths.add(
          record
            .split(" ")
            .slice(record.startsWith("u ") ? 10 : 8)
            .join(" "),
        );
      }
    }
    return { isRepo: true, headSha, branch, dirtyPaths: [...dirtyPaths] };
  });

  const snapshot = Effect.fn("AgentOrchestrationGit.snapshot")(function* (
    cwd: string,
    headSha: string,
    paths: readonly string[],
  ) {
    const temp = yield* fs
      .makeTempDirectoryScoped({ prefix: "t3-baseline-" })
      .pipe(
        Effect.mapError((cause) => new AgentOrchestrationGitError({ reason: "filesystem", cause })),
      );
    const env = { GIT_INDEX_FILE: path.join(temp, "index") };
    yield* git(cwd, ["read-tree", headSha], { env });
    yield* git(
      cwd,
      ["--literal-pathspecs", "add", "-A", "--pathspec-from-file=-", "--pathspec-file-nul"],
      {
        env,
        stdin: paths.join("\0") + "\0",
      },
    );
    const staged = yield* git(
      cwd,
      ["diff", "--cached", "--name-only", "--no-renames", "-z", headSha],
      { env },
    );
    const allowed = new Set(paths);
    if (fields(staged.stdout).some((file) => !allowed.has(file))) {
      return yield* new AgentOrchestrationGitError({ reason: "invalid-selection" });
    }
    if (!staged.stdout) return headSha;
    const tree = (yield* git(cwd, ["write-tree"], { env })).stdout.trim();
    const commit = yield* git(cwd, [
      "commit-tree",
      tree,
      "-p",
      headSha,
      "-m",
      "Capture orchestration baseline",
    ]);
    return commit.stdout.trim();
  }, Effect.scoped);

  const create = Effect.fn("AgentOrchestrationGit.create")(function* (
    cwd: string,
    branch: string,
    baseSha: string,
  ) {
    const { worktreesDirectory } = yield* settings.getSettings.pipe(
      Effect.mapError((cause) => new AgentOrchestrationGitError({ reason: "filesystem", cause })),
    );
    const root = resolveWorktreesDirectory(
      worktreesDirectory,
      config.worktreesDir,
      path,
      yield* HostProcess.HomeDirectory,
    );
    if (!root || !shaPattern.test(baseSha)) {
      return yield* new AgentOrchestrationGitError({ reason: "invalid-checkout" });
    }
    const target = path.join(root, path.basename(cwd), branch.replaceAll("/", "-"));
    if (
      !(yield* isManaged(target)) ||
      (yield* fs.exists(target).pipe(Effect.orElseSucceed(() => true)))
    ) {
      return yield* new AgentOrchestrationGitError({ reason: "invalid-checkout" });
    }
    const { worktree } = yield* driver
      .createWorktree(
        { cwd, refName: baseSha, newRefName: branch, path: target },
        { submodules: "none", refreshIndexBeforeReturning: true },
      )
      .pipe(Effect.mapError((cause) => new AgentOrchestrationGitError({ reason: "git", cause })));
    return { cwd: worktree.path, branch: worktree.refName, baseSha };
  });

  const createIntegration: AgentOrchestrationGit["Service"]["createIntegration"] = Effect.fn(
    "AgentOrchestrationGit.createIntegration",
  )(function* (input) {
    const state = yield* inspect(input.cwd);
    if (!state.isRepo) return yield* new AgentOrchestrationGitError({ reason: "not-repository" });
    if (!state.headSha) return yield* new AgentOrchestrationGitError({ reason: "missing-head" });
    if (input.expectedHeadSha !== undefined && input.expectedHeadSha !== state.headSha) {
      return yield* new AgentOrchestrationGitError({ reason: "stale" });
    }
    if (input.includeChanges === undefined && state.dirtyPaths.length > 0) {
      return yield* new AgentOrchestrationGitError({ reason: "dirty" });
    }
    const selected = input.includeChanges === true ? state.dirtyPaths : input.includeChanges || [];
    const dirty = new Set(state.dirtyPaths);
    if (selected.some((file) => !dirty.has(file))) {
      return yield* new AgentOrchestrationGitError({ reason: "invalid-selection" });
    }
    const top = yield* git(input.cwd, ["rev-parse", "--show-toplevel"]);
    const sourceCwd = path.resolve(top.stdout.replace(/\r?\n$/, ""));
    const baseSha = selected.length
      ? yield* snapshot(sourceCwd, state.headSha, selected)
      : state.headSha;
    const branch = `orchestration/${slug(input.title)}-${shortId(input.id)}`;
    const checkout = yield* create(sourceCwd, branch, baseSha);
    return { ...checkout, sourceCwd, sourceBranch: state.branch, sourceSha: state.headSha };
  });

  const ancestor = Effect.fn("AgentOrchestrationGit.ancestor")(function* (
    cwd: string,
    base: string,
    tip: string,
  ) {
    if (!shaPattern.test(base) || !shaPattern.test(tip)) return false;
    return (
      (yield* git(cwd, ["merge-base", "--is-ancestor", base, tip], { allowNonZeroExit: true }))
        .exitCode === 0
    );
  });

  const worktrees = Effect.fn("AgentOrchestrationGit.worktrees")(function* (sourceCwd: string) {
    const listed = yield* git(sourceCwd, ["worktree", "list", "--porcelain", "-z"]);
    return listed.stdout.split("\0\0").flatMap((entry) => {
      const [location, ...details] = fields(entry);
      const ref = details.find((line) => line.startsWith("branch refs/heads/"));
      if (!location?.startsWith("worktree ") || !ref) return [];
      return [
        {
          cwd: path.resolve(location.slice("worktree ".length)),
          branch: ref.slice("branch refs/heads/".length),
        },
      ];
    });
  });

  const checkoutHead = Effect.fn("AgentOrchestrationGit.checkoutHead")(function* (
    integration: Integration,
    checkout: Checkout,
    requireClean: boolean,
  ) {
    const { cwd, branch, baseSha } = checkout;
    if (
      !/^orchestration\/[a-z0-9_-]+$/.test(integration.branch) ||
      !(yield* isManaged(cwd)) ||
      path.relative(integration.sourceCwd, cwd) === ""
    ) {
      return yield* new AgentOrchestrationGitError({ reason: "invalid-checkout" });
    }
    const registered = (yield* worktrees(integration.sourceCwd)).some(
      (tree) => path.relative(tree.cwd, cwd) === "" && tree.branch === branch,
    );
    if (!registered) return yield* new AgentOrchestrationGitError({ reason: "invalid-checkout" });
    const current = yield* inspect(cwd);
    if (
      current.branch !== branch ||
      !current.headSha ||
      !(yield* ancestor(cwd, baseSha, current.headSha))
    ) {
      return yield* new AgentOrchestrationGitError({ reason: "invalid-checkout" });
    }
    if (requireClean && current.dirtyPaths.length > 0) {
      return yield* new AgentOrchestrationGitError({ reason: "dirty" });
    }
    return current.headSha;
  });

  const createTask: AgentOrchestrationGit["Service"]["createTask"] = Effect.fn(
    "AgentOrchestrationGit.createTask",
  )(function* ({ integration, id, title }) {
    const baseSha = yield* checkoutHead(integration, integration, true);
    const group = integration.branch.split("-").at(-1);
    const branch = `agent/${group}/${slug(title)}-${shortId(id)}`;
    return { ...(yield* create(integration.sourceCwd, branch, baseSha)), owned: true };
  });

  const taskHead = Effect.fn("AgentOrchestrationGit.taskHead")(function* (
    integration: Integration,
    task: Checkout,
    clean: boolean,
  ) {
    if (
      task.branch === integration.branch ||
      task.branch === integration.sourceBranch ||
      path.relative(integration.cwd, task.cwd) === ""
    ) {
      return yield* new AgentOrchestrationGitError({ reason: "invalid-checkout" });
    }
    const head = yield* checkoutHead(integration, integration, false);
    if (
      !(yield* ancestor(integration.cwd, task.baseSha, head)) ||
      !(yield* ancestor(integration.cwd, integration.baseSha, task.baseSha))
    ) {
      return yield* new AgentOrchestrationGitError({ reason: "invalid-checkout" });
    }
    return yield* checkoutHead(integration, task, clean);
  });

  const attachTask: AgentOrchestrationGit["Service"]["attachTask"] = Effect.fn(
    "AgentOrchestrationGit.attachTask",
  )(function* ({ integration, cwd, branch, baseSha }) {
    const task = { cwd, branch, baseSha, owned: false };
    yield* taskHead(integration, task, false);
    return task;
  });

  const pathsChanged = Effect.fn("AgentOrchestrationGit.pathsChanged")(function* (
    cwd: string,
    from: string,
    to: string,
  ) {
    return fields(
      (yield* git(cwd, ["diff", "--name-only", "--no-renames", "-z", from, to, "--"])).stdout,
    );
  });

  const delivery: AgentOrchestrationGit["Service"]["delivery"] = Effect.fn(
    "AgentOrchestrationGit.delivery",
  )(function* ({ integration, task }) {
    const headSha = yield* taskHead(integration, task, true);
    const changedPaths = yield* pathsChanged(task.cwd, task.baseSha, headSha);
    const log = yield* git(task.cwd, ["rev-list", "--reverse", `${task.baseSha}..${headSha}`]);
    return { headSha, changedPaths, commits: log.stdout.split(/\r?\n/).filter(Boolean) };
  });

  return AgentOrchestrationGit.of({ inspect, createIntegration, createTask, attachTask, delivery });
});

export const layer = Layer.effect(AgentOrchestrationGit, make);
