import { randomUuidV4 } from "@t3tools/provider-core/server/randomUuid";
import { sanitizeBranchFragment } from "@t3tools/shared/git";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as KeyedLock from "@t3tools/shared/KeyedLock";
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
      "conflict",
      "validation",
      "invalid-receipt",
      "empty",
      "git",
      "filesystem",
    ]),
    paths: Schema.optional(Schema.Array(Schema.String)),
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

type Strategy = "merge" | "squash" | "rebase";

export interface MergeReceipt {
  readonly branch: string;
  readonly beforeSha: string;
  readonly afterSha: string;
  readonly deliverySha: string;
  readonly strategy: Strategy;
}

export interface BaselineSnapshot {
  readonly ref: string;
  readonly treeSha: string;
  readonly headSha: string;
  readonly sourceCwd: string;
  readonly sourceBranch: string | null;
  readonly dirtyPaths: readonly string[];
}

export interface Validation {
  readonly integration: Integration;
  readonly validate: (candidate: {
    readonly cwd: string;
    readonly headSha: string;
    readonly changedPaths: readonly string[];
  }) => GitEffect<boolean>;
}

interface MergeInput extends Validation {
  readonly deliverySha: string;
  readonly strategy?: Strategy;
  readonly preferTheirs?: boolean;
}

interface Proposal extends Validation {
  readonly branch: string;
  readonly beforeSha: string;
  readonly deliverySha: string;
  readonly strategy: Strategy;
  readonly preferTheirs?: boolean;
  readonly source: Checkout;
  readonly revert?: MergeReceipt;
}

type GitEffect<A> = Effect.Effect<A, AgentOrchestrationGitError>;

export class AgentOrchestrationGit extends Context.Service<
  AgentOrchestrationGit,
  {
    readonly inspect: (cwd: string) => GitEffect<Inspection>;
    readonly captureBaseline: (input: {
      readonly cwd: string;
      readonly id: string;
    }) => GitEffect<BaselineSnapshot | null>;
    readonly restoreBaseline: (input: {
      readonly cwd: string;
      readonly ref: string;
    }) => GitEffect<void>;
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
    readonly commitWorktreeChanges: (
      input: TaskInput & { readonly message: string },
    ) => GitEffect<boolean>;
    readonly delivery: (input: TaskInput) => GitEffect<Delivery>;
    readonly merge: (input: MergeInput & TaskInput) => GitEffect<MergeReceipt>;
    readonly revert: (
      input: Validation & { readonly receipt: MergeReceipt },
    ) => GitEffect<MergeReceipt>;
    readonly cleanup: (
      input: TaskInput & { readonly receipt?: MergeReceipt },
    ) => GitEffect<boolean>;
    readonly deliver: (
      input: MergeInput & {
        readonly targetBranch: string;
        readonly expectedTargetSha: string;
      },
    ) => GitEffect<MergeReceipt>;
    readonly applyToWorkspace: (input: {
      readonly integration: Integration;
      readonly deliverySha: string;
    }) => GitEffect<{ readonly changedPaths: readonly string[] }>;
    readonly revertReceiptFromWorkspace: (input: {
      readonly integration: Integration;
      readonly receipt: MergeReceipt;
    }) => GitEffect<void>;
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
  const locks = yield* KeyedLock.make<string>();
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
  )(function* ({ integration, title }) {
    const baseSha = yield* checkoutHead(integration, integration, true);
    const group = integration.branch.split("-").at(-1);
    const branch = `agent/${group}/${slug(title)}-${shortId(yield* randomUuidV4)}`;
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

  const assertClean = Effect.fn("AgentOrchestrationGit.assertClean")(function* (
    cwd: string,
    branch: string | null,
    sha: string,
  ) {
    const state = yield* inspect(cwd);
    if (state.headSha !== sha || state.branch !== branch) {
      return yield* new AgentOrchestrationGitError({ reason: "stale" });
    }
    if (state.dirtyPaths.length) return yield* new AgentOrchestrationGitError({ reason: "dirty" });
    const dir = (yield* git(cwd, ["rev-parse", "--absolute-git-dir"])).stdout.trimEnd();
    for (const operation of [
      "MERGE_HEAD",
      "CHERRY_PICK_HEAD",
      "REVERT_HEAD",
      "rebase-merge",
      "rebase-apply",
      "sequencer",
    ]) {
      if (yield* fs.exists(path.join(dir, operation)).pipe(Effect.orElseSucceed(() => true))) {
        return yield* new AgentOrchestrationGitError({ reason: "dirty" });
      }
    }
    return dir;
  });

  const candidate = Effect.fn("AgentOrchestrationGit.candidate")(function* (
    cwd: string,
    proposal: Proposal,
  ) {
    const { beforeSha, deliverySha, strategy, revert } = proposal;
    const apply = Effect.fn("AgentOrchestrationGit.apply")(function* (args: string[]) {
      yield* git(cwd, ["-c", "rerere.enabled=false", "-c", "rebase.updateRefs=false", ...args], {
        timeoutMs: null,
      }).pipe(
        Effect.catch((cause) =>
          Effect.gen(function* () {
            const conflicts = yield* git(cwd, ["diff", "--name-only", "--diff-filter=U", "-z"]);
            if (!conflicts.stdout) return yield* cause;
            return yield* new AgentOrchestrationGitError({
              reason: "conflict",
              paths: fields(conflicts.stdout),
              cause,
            });
          }),
        ),
      );
    });
    if (revert) {
      // One inverse patch covers the whole verified range, even a multi-commit rebase.
      const inverse = yield* git(cwd, [
        "commit-tree",
        `${revert.beforeSha}^{tree}`,
        "-p",
        revert.afterSha,
        "-m",
        `Revert orchestration delivery ${revert.deliverySha}`,
      ]);
      yield* apply(["cherry-pick", inverse.stdout.trim()]);
    } else if (strategy === "rebase") {
      yield* apply([
        "rebase",
        "--no-fork-point",
        "--no-autostash",
        ...(proposal.preferTheirs ? ["-X", "theirs"] : []),
        beforeSha,
      ]);
    } else if (strategy === "squash") {
      yield* apply([
        "merge",
        "--squash",
        "--no-autostash",
        ...(proposal.preferTheirs ? ["-X", "theirs"] : []),
        deliverySha,
      ]);
      yield* apply(["commit", "-m", `Squash orchestration delivery ${deliverySha}`]);
    } else {
      yield* apply([
        "merge",
        "--no-ff",
        "--no-edit",
        "--no-autostash",
        ...(proposal.preferTheirs ? ["-X", "theirs"] : []),
        "-m",
        `Merge orchestration delivery ${deliverySha}`,
        deliverySha,
      ]);
    }
    const headSha = (yield* git(cwd, ["rev-parse", "HEAD"])).stdout.trim();
    if (headSha === beforeSha || !(yield* ancestor(cwd, beforeSha, headSha))) {
      return yield* new AgentOrchestrationGitError({ reason: "empty" });
    }
    const changedPaths = yield* pathsChanged(cwd, beforeSha, headSha);
    yield* assertClean(cwd, null, headSha);
    const checked = yield* git(
      cwd,
      ["diff", "--check", "--no-ext-diff", "--no-textconv", beforeSha, headSha, "--"],
      { allowNonZeroExit: true },
    );
    if (checked.exitCode !== 0)
      return yield* new AgentOrchestrationGitError({ reason: "validation" });
    const passed = yield* proposal.validate({ cwd, headSha, changedPaths });
    if (passed !== true) return yield* new AgentOrchestrationGitError({ reason: "validation" });
    yield* assertClean(cwd, null, headSha);
    return headSha;
  });

  const validateCandidate = Effect.fn("AgentOrchestrationGit.validateCandidate")(function* (
    proposal: Proposal,
  ) {
    const { integration, beforeSha, deliverySha, strategy } = proposal;
    const root = yield* fs
      .makeTempDirectoryScoped({ prefix: "t3-merge-" })
      .pipe(
        Effect.mapError((cause) => new AgentOrchestrationGitError({ reason: "filesystem", cause })),
      );
    const cwd = path.join(root, "candidate");
    const start = strategy === "rebase" && !proposal.revert ? deliverySha : beforeSha;
    yield* Effect.acquireRelease(
      git(integration.cwd, ["worktree", "add", "--detach", "--", cwd, start], { timeoutMs: null }),
      () =>
        driver
          .removeWorktree({ cwd: integration.cwd, path: cwd, force: true })
          .pipe(
            Effect.catch(() => Effect.logWarning("Failed to remove the temporary merge checkout")),
          ),
    );
    return yield* candidate(cwd, proposal);
  }, Effect.scoped);

  const mergeRef = (receipt: MergeReceipt) =>
    `refs/t3code/${receipt.branch}/merged/${receipt.deliverySha}/${receipt.strategy}-${receipt.beforeSha}`;
  const revertRef = (receipt: MergeReceipt) =>
    `refs/t3code/${receipt.branch}/reverted/${receipt.afterSha}`;

  const checkReceipt = Effect.fn("AgentOrchestrationGit.checkReceipt")(function* (
    integration: Integration,
    receipt: MergeReceipt,
    head: string,
  ) {
    if (
      receipt.branch !== integration.branch ||
      ![receipt.beforeSha, receipt.afterSha, receipt.deliverySha].every((sha) =>
        shaPattern.test(sha),
      ) ||
      !["merge", "squash", "rebase"].includes(receipt.strategy)
    ) {
      return yield* new AgentOrchestrationGitError({ reason: "invalid-receipt" });
    }
    const recorded = yield* git(
      integration.cwd,
      ["show-ref", "--verify", "--hash", mergeRef(receipt)],
      { allowNonZeroExit: true },
    );
    const reverted = yield* git(
      integration.cwd,
      ["show-ref", "--verify", "--quiet", revertRef(receipt)],
      { allowNonZeroExit: true },
    );
    if (
      recorded.stdout.trim() !== receipt.afterSha ||
      reverted.exitCode !== 1 ||
      !(yield* ancestor(integration.cwd, receipt.afterSha, head))
    ) {
      return yield* new AgentOrchestrationGitError({ reason: "invalid-receipt" });
    }
  });

  const publish = Effect.fn("AgentOrchestrationGit.publish")(function* (
    proposal: Proposal,
    receipt: MergeReceipt,
  ) {
    const { integration, source, revert } = proposal;
    const { branch, beforeSha, afterSha, deliverySha } = receipt;
    const target = (yield* worktrees(integration.sourceCwd)).filter(
      (entry) => entry.branch === branch,
    );
    const checkout = target[0];
    const isIntegration = branch === integration.branch;
    if (
      target.length > 1 ||
      (isIntegration && !checkout) ||
      (checkout &&
        path.relative(checkout.cwd, isIntegration ? integration.cwd : integration.sourceCwd) !== "")
    ) {
      return yield* new AgentOrchestrationGitError({ reason: "invalid-checkout" });
    }
    const commands = [`update refs/heads/${branch} ${afterSha} ${beforeSha}`];
    if (!revert) {
      yield* assertClean(source.cwd, source.branch, deliverySha);
      commands.push(`verify refs/heads/${source.branch} ${deliverySha}`);
    }
    if (isIntegration) {
      commands.push(`create ${revert ? revertRef(revert) : mergeRef(receipt)} ${afterSha}`);
    }
    const updateRefs = git(integration.cwd, ["update-ref", "--no-deref", "--stdin"], {
      stdin: commands.join("\n") + "\n",
    }).pipe(Effect.mapError((cause) => new AgentOrchestrationGitError({ reason: "stale", cause })));
    if (!checkout) {
      yield* updateRefs;
      return;
    }

    const cwd = checkout.cwd;
    const dir = yield* assertClean(cwd, branch, beforeSha);
    const index = path.join(dir, "index");
    const lock = index + ".lock";
    // Git replaces the lock's inode on write. Linking preserves the original index mtime for racy files.
    let published = false;
    yield* Effect.acquireUseRelease(
      fs
        .link(index, lock)
        .pipe(
          Effect.mapError(
            (cause) => new AgentOrchestrationGitError({ reason: "filesystem", cause }),
          ),
        ),
      () =>
        Effect.gen(function* () {
          yield* assertClean(cwd, branch, beforeSha);
          const move = (from: string, to: string) =>
            git(cwd, ["read-tree", "-m", "-u", from, to], {
              env: { GIT_INDEX_FILE: lock },
              timeoutMs: null,
            });
          yield* move(beforeSha, afterSha);
          yield* updateRefs.pipe(Effect.tapError(() => move(afterSha, beforeSha)));
          yield* fs
            .rename(lock, index)
            .pipe(
              Effect.mapError(
                (cause) => new AgentOrchestrationGitError({ reason: "filesystem", cause }),
              ),
            );
          published = true;
        }).pipe(Effect.uninterruptible),
      () => (published ? Effect.void : fs.remove(lock).pipe(Effect.ignore)),
    );
  });

  const integrate = Effect.fn("AgentOrchestrationGit.integrate")(function* (proposal: Proposal) {
    const { integration, branch, beforeSha, deliverySha, strategy } = proposal;
    if (!shaPattern.test(beforeSha) || !shaPattern.test(deliverySha)) {
      return yield* new AgentOrchestrationGitError({ reason: "stale" });
    }
    if (!proposal.revert && (yield* ancestor(integration.cwd, deliverySha, beforeSha))) {
      return yield* new AgentOrchestrationGitError({ reason: "empty" });
    }
    const afterSha = yield* validateCandidate(proposal);
    const receipt = { branch, beforeSha, afterSha, deliverySha, strategy };
    yield* publish(proposal, receipt);
    return receipt;
  });

  const merge: AgentOrchestrationGit["Service"]["merge"] = Effect.fn("AgentOrchestrationGit.merge")(
    function* (input) {
      const { integration, task, deliverySha, strategy = "merge" } = input;
      const head = yield* taskHead(integration, task, true);
      if (head !== deliverySha) return yield* new AgentOrchestrationGitError({ reason: "stale" });
      const beforeSha = yield* checkoutHead(integration, integration, true);
      const prefix = `refs/t3code/${integration.branch}/merged/${deliverySha}/`;
      const existing = yield* git(integration.cwd, [
        "for-each-ref",
        "--format=%(refname) %(objectname)",
        prefix,
      ]);
      if (existing.stdout) {
        const [key, afterSha] = existing.stdout.trim().slice(prefix.length).split(" ");
        if (!key?.startsWith(strategy + "-") || !afterSha) {
          return yield* new AgentOrchestrationGitError({ reason: "invalid-receipt" });
        }
        const receipt = {
          branch: integration.branch,
          strategy,
          deliverySha,
          afterSha,
          beforeSha: key.slice(strategy.length + 1),
        };
        yield* checkReceipt(integration, receipt, beforeSha);
        return receipt;
      }
      return yield* integrate({
        ...input,
        source: task,
        branch: integration.branch,
        beforeSha,
        strategy,
      });
    },
    (effect, { integration }) => locks.withLock(integration.cwd, effect),
  );

  const revert: AgentOrchestrationGit["Service"]["revert"] = Effect.fn(
    "AgentOrchestrationGit.revert",
  )(
    function* (input) {
      const { integration, receipt } = input;
      const beforeSha = yield* checkoutHead(integration, integration, true);
      yield* checkReceipt(integration, receipt, beforeSha);
      return yield* integrate({
        ...input,
        source: integration,
        branch: integration.branch,
        beforeSha,
        strategy: "squash",
        deliverySha: receipt.afterSha,
        revert: receipt,
      });
    },
    (effect, { integration }) => locks.withLock(integration.cwd, effect),
  );

  const cleanup: AgentOrchestrationGit["Service"]["cleanup"] = Effect.fn(
    "AgentOrchestrationGit.cleanup",
  )(
    function* ({ integration, task, receipt }) {
      if (
        !task.owned ||
        !task.branch.startsWith("agent/") ||
        path.basename(task.cwd) !== task.branch.replaceAll("/", "-")
      )
        return false;
      const current = yield* taskHead(integration, task, false);
      if (current !== (receipt?.deliverySha ?? task.baseSha)) return false;
      if (receipt) {
        const head = yield* checkoutHead(integration, integration, false);
        yield* checkReceipt(integration, receipt, head);
      }
      const status = yield* git(task.cwd, [
        "status",
        "--porcelain",
        "-z",
        "--untracked-files=normal",
        "--ignored",
        "--ignore-submodules=none",
      ]);
      if (status.stdout) return false;
      yield* assertClean(task.cwd, task.branch, current);
      yield* driver
        .removeWorktree({ cwd: integration.cwd, path: task.cwd, force: false })
        .pipe(Effect.mapError((cause) => new AgentOrchestrationGitError({ reason: "git", cause })));
      return true;
    },
    (effect, { integration }) => locks.withLock(integration.cwd, effect),
  );

  const deliver: AgentOrchestrationGit["Service"]["deliver"] = Effect.fn(
    "AgentOrchestrationGit.deliver",
  )(
    function* (input) {
      const {
        integration,
        targetBranch,
        expectedTargetSha,
        deliverySha,
        strategy = "merge",
      } = input;
      const head = yield* checkoutHead(integration, integration, true);
      if (head !== deliverySha) return yield* new AgentOrchestrationGitError({ reason: "stale" });
      const ref = `refs/heads/${targetBranch}`;
      if (
        targetBranch === integration.branch ||
        targetBranch.includes("\0") ||
        (yield* git(integration.cwd, ["check-ref-format", ref], { allowNonZeroExit: true }))
          .exitCode !== 0 ||
        (yield* git(integration.cwd, ["symbolic-ref", "-q", ref], { allowNonZeroExit: true }))
          .exitCode !== 1
      ) {
        return yield* new AgentOrchestrationGitError({ reason: "invalid-checkout" });
      }
      const target = yield* git(integration.cwd, ["show-ref", "--verify", "--hash", ref], {
        allowNonZeroExit: true,
      });
      if (target.exitCode !== 0 || target.stdout.trim() !== expectedTargetSha) {
        return yield* new AgentOrchestrationGitError({ reason: "stale" });
      }
      return yield* integrate({
        ...input,
        source: integration,
        branch: targetBranch,
        beforeSha: expectedTargetSha,
        strategy,
      });
    },
    (effect, { integration }) => locks.withLock(integration.cwd, effect),
  );

  const captureBaseline: AgentOrchestrationGit["Service"]["captureBaseline"] = Effect.fn(
    "AgentOrchestrationGit.captureBaseline",
  )(function* ({ cwd, id }) {
    const state = yield* inspect(cwd);
    if (!state.isRepo || !state.headSha) return null;
    const top = yield* git(cwd, ["rev-parse", "--show-toplevel"]);
    const sourceCwd = path.resolve(top.stdout.replace(/\r?\n$/, ""));
    const commitSha = state.dirtyPaths.length
      ? yield* snapshot(sourceCwd, state.headSha, state.dirtyPaths)
      : state.headSha;
    const treeSha = (yield* git(sourceCwd, ["rev-parse", `${commitSha}^{tree}`])).stdout.trim();
    const ref = `refs/t3code/workgroup/${shortId(id) || "round"}/baseline`;
    yield* git(sourceCwd, ["update-ref", ref, commitSha]);
    return {
      ref,
      treeSha,
      headSha: state.headSha,
      sourceCwd,
      sourceBranch: state.branch,
      dirtyPaths: state.dirtyPaths,
    };
  });

  const restoreBaseline: AgentOrchestrationGit["Service"]["restoreBaseline"] = Effect.fn(
    "AgentOrchestrationGit.restoreBaseline",
  )(function* ({ cwd, ref }) {
    const verified = yield* git(cwd, ["show-ref", "--verify", "--hash", ref], {
      allowNonZeroExit: true,
    });
    const targetSha = verified.stdout.trim();
    if (verified.exitCode !== 0 || !shaPattern.test(targetSha)) {
      return yield* new AgentOrchestrationGitError({ reason: "invalid-receipt" });
    }
    const beforeState = yield* inspect(cwd);
    const baselineFiles = new Set(
      fields((yield* git(cwd, ["ls-tree", "-r", "--name-only", "-z", targetSha])).stdout),
    );
    // Remove untracked files created during the round that were not part of the baseline snapshot.
    for (const dirty of beforeState.dirtyPaths) {
      if (!baselineFiles.has(dirty)) {
        const abs = path.join(cwd, dirty);
        yield* fs.remove(abs, { recursive: true, force: true }).pipe(Effect.ignore);
      }
    }
    yield* git(cwd, ["read-tree", "--reset", "-u", targetSha], { timeoutMs: null });
    // Restore the index back to HEAD so original uncommitted changes stay unstaged as before.
    if (beforeState.headSha) {
      yield* git(cwd, ["reset", "--mixed", "--quiet", beforeState.headSha]);
    }
  });

  const commitWorktreeChanges: AgentOrchestrationGit["Service"]["commitWorktreeChanges"] =
    Effect.fn("AgentOrchestrationGit.commitWorktreeChanges")(function* ({
      integration,
      task,
      message,
    }) {
      yield* taskHead(integration, task, false);
      const state = yield* inspect(task.cwd);
      if (state.dirtyPaths.length === 0) return false;
      yield* git(task.cwd, ["add", "-A"]);
      const staged = yield* git(task.cwd, ["diff", "--cached", "--name-only", "-z"]);
      if (!staged.stdout) return false;
      yield* git(task.cwd, [
        "-c",
        "user.name=NagiCode Workgroup",
        "-c",
        "user.email=workgroup@nagicode.local",
        "commit",
        "--no-verify",
        "-m",
        message,
      ]);
      return true;
    });

  const applyToWorkspace: AgentOrchestrationGit["Service"]["applyToWorkspace"] = Effect.fn(
    "AgentOrchestrationGit.applyToWorkspace",
  )(
    function* ({ integration, deliverySha }) {
      const head = yield* checkoutHead(integration, integration, true);
      if (head !== deliverySha) return yield* new AgentOrchestrationGitError({ reason: "stale" });
      const changedPaths = yield* pathsChanged(integration.cwd, integration.baseSha, deliverySha);
      if (changedPaths.length === 0) return { changedPaths: [] };
      const diff = yield* git(
        integration.cwd,
        ["diff", "--binary", integration.baseSha, deliverySha, "--"],
        { timeoutMs: null },
      );
      if (!diff.stdout) return { changedPaths: [] };
      const check = yield* git(integration.sourceCwd, ["apply", "--check", "--whitespace=nowarn"], {
        stdin: diff.stdout,
        allowNonZeroExit: true,
        timeoutMs: null,
      });
      if (check.exitCode !== 0) {
        return yield* new AgentOrchestrationGitError({
          reason: "conflict",
          paths: changedPaths,
        });
      }
      yield* git(integration.sourceCwd, ["apply", "--whitespace=nowarn"], {
        stdin: diff.stdout,
        timeoutMs: null,
      });
      return { changedPaths };
    },
    (effect, { integration }) => locks.withLock(integration.sourceCwd, effect),
  );

  const revertReceiptFromWorkspace: AgentOrchestrationGit["Service"]["revertReceiptFromWorkspace"] =
    Effect.fn("AgentOrchestrationGit.revertReceiptFromWorkspace")(
      function* ({ integration, receipt }) {
        const diff = yield* git(
          integration.cwd,
          ["diff", "--binary", "-R", receipt.beforeSha, receipt.afterSha, "--"],
          { timeoutMs: null },
        );
        if (!diff.stdout) return;
        const check = yield* git(
          integration.sourceCwd,
          ["apply", "--check", "--whitespace=nowarn"],
          {
            stdin: diff.stdout,
            allowNonZeroExit: true,
            timeoutMs: null,
          },
        );
        if (check.exitCode !== 0) {
          const paths = yield* pathsChanged(integration.cwd, receipt.beforeSha, receipt.afterSha);
          return yield* new AgentOrchestrationGitError({ reason: "conflict", paths });
        }
        yield* git(integration.sourceCwd, ["apply", "--whitespace=nowarn"], {
          stdin: diff.stdout,
          timeoutMs: null,
        });
      },
      (effect, { integration }) => locks.withLock(integration.sourceCwd, effect),
    );

  return AgentOrchestrationGit.of({
    inspect,
    captureBaseline,
    restoreBaseline,
    createIntegration,
    createTask,
    attachTask,
    commitWorktreeChanges,
    delivery,
    merge,
    revert,
    cleanup,
    deliver,
    applyToWorkspace,
    revertReceiptFromWorkspace,
  });
});

export const layer = Layer.effect(AgentOrchestrationGit, make);
