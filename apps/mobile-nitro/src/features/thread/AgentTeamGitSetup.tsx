import { useAtomValue } from "@effect/atom-react";
import { runAtomCommand, squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { errorDisplayMessage } from "@t3tools/client-runtime/errors";
import type {
  createVcsActionManager,
  createVcsEnvironmentAtoms,
} from "@t3tools/client-runtime/state/vcs";
import { AsyncResult, type AtomRegistry } from "effect/reactivity";
import { type M, msg } from "gt-i18n";
import { useRef, useState } from "react";
import type { TeamTarget, TeamUI } from "./AgentTeamPanel.tsx";

export interface TeamGit {
  vcs: Pick<
    ReturnType<typeof createVcsEnvironmentAtoms>,
    "init" | "status" | "readRefs" | "refreshStatus"
  >;
  actions: Pick<ReturnType<typeof createVcsActionManager>, "runStackedAction" | "stateAtom">;
  randomUUID: () => string;
}

export function TeamGitSetup(props: {
  git: TeamGit;
  target: TeamTarget;
  cwd: string;
  registry: AtomRegistry.AtomRegistry;
  ui: TeamUI;
  m: M;
  onClose: () => void;
}) {
  const {
    git,
    target,
    cwd,
    registry,
    ui: { Card, Label, Row, Button },
    m,
  } = props;
  const { environmentId } = target;
  const statusAtom = git.vcs.status({
    environmentId,
    input: { cwd, includeRemote: false, omitWorkingTreeFiles: false },
  });
  const result = useAtomValue(statusAtom);
  const status = AsyncResult.isSuccess(result) ? result.value : null;
  const canWrite = useAtomValue(git.vcs.init.permissionAtom(environmentId));
  const [files, setFiles] = useState<ReadonlySet<string>>(new Set());
  const [visibleCount, setVisibleCount] = useState(20);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const paths = status?.workingTree.files.map((file) => file.path) ?? [];
  const selected = paths.filter((path) => files.has(path));
  const run = async (action: "init" | "commit" | "refresh") => {
    if (pending.current || !canWrite) return;
    pending.current = true;
    setError(null);
    setBusy(true);
    const quiet = { reportFailure: false };
    try {
      if (action === "init") {
        const init = await runAtomCommand(
          registry,
          git.vcs.init,
          { environmentId, input: { cwd } },
          quiet,
        );
        if (init._tag === "Failure") {
          setError(
            errorDisplayMessage(squashAtomCommandFailure(init), m) ?? m(msg("Git action failed")),
          );
          return;
        }
      }
      if (action === "commit") {
        if (!status?.isRepo || selected.length === 0) return;
        const committed = await runAtomCommand(
          registry,
          git.actions.runStackedAction({ environmentId, cwd }),
          {
            actionId: git.randomUUID(),
            action: "commit",
            commitMessage: m(msg("Initial commit")),
            filePaths: selected,
            ...(!target.draft
              ? { threadId: target.threadId }
              : target.projectId
                ? { projectId: target.projectId }
                : {}),
            ...(status.refName ? { expectedBranch: status.refName } : {}),
          },
          quiet,
        );
        if (committed._tag === "Failure") {
          setError(
            errorDisplayMessage(squashAtomCommandFailure(committed), m) ??
              m(msg("Git action failed")),
          );
          return;
        }
        if (committed.value.commit.status === "created") {
          props.onClose();
          return;
        }
        setError(committed.value.toast.title);
      }
      await runAtomCommand(
        registry,
        git.vcs.refreshStatus,
        { environmentId, input: { cwd, localOnly: true } },
        quiet,
      );
      registry.refresh(statusAtom);
    } finally {
      setBusy(false);
      pending.current = false;
    }
  };
  return (
    <Card>
      <Label tone="title">
        {m(msg("Multi-agent needs a Git repository with at least one commit."))}
      </Label>
      <Label tone="muted">{cwd}</Label>
      {status === null ? (
        <Label>
          {AsyncResult.isFailure(result) ? m(msg("Git action failed")) : m(msg("Loading…"))}
        </Label>
      ) : !status.isRepo ? (
        <Button
          tone="primary"
          label={m(msg("Initialize Git"))}
          disabled={busy || !canWrite}
          onPress={() => void run("init")}
        />
      ) : paths.length === 0 ? (
        <Label>{m(msg("Add files to this folder, then refresh."))}</Label>
      ) : (
        <>
          <Label>{m(msg("Choose files for the initial commit."))}</Label>
          {paths.slice(0, visibleCount).map((path) => (
            <Button
              key={path}
              label={files.has(path) ? "✓ " + path : path}
              tone={files.has(path) ? "primary" : "secondary"}
              disabled={busy || !canWrite}
              onPress={() =>
                setFiles((current) => {
                  const next = new Set(current);
                  if (!next.delete(path)) next.add(path);
                  return next;
                })
              }
            />
          ))}
          {paths.length > visibleCount ? (
            <Button
              label={m(msg("Show more"))}
              tone="text"
              onPress={() => setVisibleCount(visibleCount + 20)}
            />
          ) : null}
          <Button
            tone="primary"
            label={m(msg("Create initial commit"))}
            disabled={busy || !canWrite || selected.length === 0}
            onPress={() => void run("commit")}
          />
        </>
      )}
      {error ? <Label tone="error">{error}</Label> : null}
      <Row>
        <Button
          label={m(msg("Refresh"))}
          disabled={busy || !canWrite}
          onPress={() => void run("refresh")}
        />
        <Button label={m(msg("Cancel"))} disabled={busy} tone="text" onPress={props.onClose} />
      </Row>
    </Card>
  );
}
