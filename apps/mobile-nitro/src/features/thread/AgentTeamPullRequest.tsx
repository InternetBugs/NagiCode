import { useAtomValue } from "@effect/atom-react";
import { errorDisplayMessage } from "@t3tools/client-runtime/errors";
import { runAtomCommand, squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import {
  buildMenuItems,
  changeRequestTerminologyFor,
  getGitActionDisabledReason,
  requiresDefaultBranchConfirmation,
  resolveDefaultBranchActionDialogCopy,
  vcsActionLabelText,
} from "@t3tools/client-runtime/state/vcs";
import type { GitRunStackedActionResult, ScopedThreadRef } from "@t3tools/contracts";
import { AsyncResult, type AtomRegistry } from "effect/reactivity";
import { type M, msg } from "gt-i18n";
import { useState } from "react";
import type { TeamGit } from "./AgentTeamGitSetup.tsx";
import type { TeamUI } from "./AgentTeamPanel.tsx";

export function TeamPullRequest(props: {
  target: ScopedThreadRef;
  cwd: string;
  branch: string;
  git: TeamGit;
  registry: AtomRegistry.AtomRegistry;
  ui: TeamUI;
  m: M;
  busy: boolean;
  confirming: boolean;
  onConfirming: (value: boolean) => void;
  runExclusive: (operation: () => Promise<boolean>) => Promise<boolean>;
  openPullRequest: (url: string) => void;
}) {
  const {
    target: { environmentId, threadId },
    cwd,
    branch,
    git,
    registry,
    m,
    ui: { Label, Button, Row },
  } = props;
  const statusAtom = git.vcs.status({ environmentId, input: { cwd } });
  const result = useAtomValue(statusAtom);
  const action = useAtomValue(git.actions.stateAtom({ environmentId, cwd }));
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<GitRunStackedActionResult | null>(null);
  const status = AsyncResult.isSuccess(result) ? result.value : null;
  const busy = props.busy;
  const item = buildMenuItems(status, busy, status?.hasPrimaryRemote, m).find(
    (entry) => entry.id === "pr",
  );
  const cancel = (
    <Button label={m(msg("Cancel"))} disabled={busy} onPress={() => props.onConfirming(false)} />
  );
  if (AsyncResult.isInitial(result))
    return (
      <Row>
        <Label tone="muted">{m(msg("Loading…"))}</Label>
        {props.confirming ? cancel : null}
      </Row>
    );
  if (!status?.isRepo || status.refName !== branch || !item) {
    return (
      <>
        <Label tone="error">{m(msg("Git status is unavailable."))}</Label>
        <Row>
          <Button
            label={m(msg("Retry"))}
            disabled={busy}
            onPress={() => registry.refresh(statusAtom)}
          />
          {props.confirming ? cancel : null}
        </Row>
      </>
    );
  }
  const terminology = changeRequestTerminologyFor(status);
  const { shortLabel } = terminology;
  const url = status.pr?.state === "open" ? status.pr.url : outcome?.pr.url;
  if (url) {
    return (
      <>
        {outcome ? <Label>{outcome.toast.title}</Label> : null}
        <Button
          label={m(msg`View ${{ shortLabel }}`)}
          disabled={busy}
          onPress={() => props.openPullRequest(url)}
        />
        {props.confirming ? cancel : null}
      </>
    );
  }

  const create = () =>
    props.runExclusive(async () => {
      if (item.disabled || item.dialogAction !== "create_pr" || !props.confirming) return false;
      const latest = registry.get(statusAtom);
      if (!AsyncResult.isSuccess(latest) || latest.value !== status) return false;
      setError(null);
      const submitted = await runAtomCommand(
        registry,
        git.actions.runStackedAction({ environmentId, cwd }),
        {
          actionId: git.randomUUID(),
          threadId,
          action: "create_pr",
          expectedBranch: branch,
        },
        { reportFailure: false },
      );
      if (AsyncResult.isFailure(submitted)) {
        setError(
          errorDisplayMessage(squashAtomCommandFailure(submitted), m) ??
            m(msg("Git action failed")),
        );
      } else {
        setOutcome(submitted.value);
      }
      props.onConfirming(false);
      await runAtomCommand(
        registry,
        git.vcs.refreshStatus,
        { environmentId, input: { cwd, omitResult: true } },
        { reportFailure: false },
      );
      return AsyncResult.isSuccess(submitted);
    });
  const reason = getGitActionDisabledReason(
    { item, gitStatus: status, isBusy: busy, hasOriginRemote: status.hasPrimaryRemote },
    m,
  );
  const prompt = requiresDefaultBranchConfirmation("create_pr", status.isDefaultRef)
    ? resolveDefaultBranchActionDialogCopy(
        { action: "create_pr", branchName: branch, includesCommit: false, terminology },
        m,
      )
    : null;
  return (
    <>
      {props.confirming ? (
        <>
          <Label>{prompt?.title ?? m(msg`Push ${{ branch }} and create ${{ shortLabel }}?`)}</Label>
          <Row>
            <Button
              label={prompt?.continueLabel ?? m(msg("Confirm"))}
              tone="primary"
              disabled={item.disabled}
              onPress={() => void create()}
            />
            {cancel}
          </Row>
        </>
      ) : (
        <Button
          label={item.label}
          disabled={item.disabled}
          onPress={() => props.onConfirming(true)}
        />
      )}
      {error ? <Label tone="error">{error}</Label> : null}
      {reason ? <Label tone="muted">{vcsActionLabelText(action, m) ?? reason}</Label> : null}
    </>
  );
}
