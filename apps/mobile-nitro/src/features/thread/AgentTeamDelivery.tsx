import { msg, type M } from "gt-i18n";
import { useState } from "react";
import type { AgentTeamState } from "@t3tools/contracts";
import type { TeamUI } from "./AgentTeamPanel.tsx";

export function TeamDelivery(props: {
  state: AgentTeamState;
  m: M;
  ui: TeamUI;
  canEdit: boolean;
  busy: boolean;
  finish: (action: "deliver" | "keep") => Promise<boolean>;
}) {
  const {
    state,
    ui: { Card, Label, Row, Button },
    m,
    busy,
  } = props;
  const [confirming, setConfirming] = useState<"deliver" | "keep" | null>(null);
  const { branch, sourceBranch, worktreePath, tasks } = state;
  const commits = new Set(tasks.flatMap((task) => task.commits)).size;
  const verified = tasks.filter((task) => task.verification.trim()).length;
  const kept = state.status === "completed" && !state.deliveredToSource;
  const finish = async (action: "deliver" | "keep") => {
    if (await props.finish(action)) setConfirming(null);
  };
  return (
    <Card>
      <Label tone="title">{m(msg("Final delivery"))}</Label>
      <Label>
        {[
          m(msg`Tasks: ${{ count: tasks.length }}`),
          m(msg`Commits: ${{ count: commits }}`),
          m(msg`Verification recorded: ${{ count: verified }}`),
        ].join(" · ")}
      </Label>
      {branch ? <Label>{[branch, sourceBranch].filter(Boolean).join(" → ")}</Label> : null}
      {worktreePath ? <Label tone="muted">{worktreePath}</Label> : null}
      {kept ? <Label>{m(msg("Branch kept"))}</Label> : null}
      {props.canEdit && branch && worktreePath ? (
        confirming ? (
          <>
            <Label>
              {confirming === "deliver" && sourceBranch
                ? m(msg`Merge the team's work into ${{ branch: sourceBranch }}?`)
                : m(msg("Keep the team branch for later?"))}
            </Label>
            <Row>
              <Button
                disabled={busy}
                tone="primary"
                label={m(msg("Confirm"))}
                onPress={() => void finish(confirming)}
              />
              <Button
                disabled={busy}
                label={m(msg("Cancel"))}
                onPress={() => setConfirming(null)}
              />
            </Row>
          </>
        ) : (
          <Row>
            {sourceBranch ? (
              <Button
                disabled={busy}
                tone="primary"
                label={m(msg("Merge into target"))}
                onPress={() => setConfirming("deliver")}
              />
            ) : null}
            {!kept ? (
              <Button
                disabled={busy}
                label={m(msg("Keep branch"))}
                onPress={() => setConfirming("keep")}
              />
            ) : null}
          </Row>
        )
      ) : null}
    </Card>
  );
}
