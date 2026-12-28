import { useAtomValue } from "@effect/atom-react";
import type { createReviewEnvironmentAtoms } from "@t3tools/client-runtime/state/review";
import type {
  EnvironmentId,
  ReviewDiffFileStat,
  ReviewDiffPreviewInput,
  ReviewDiffPreviewSource,
} from "@t3tools/contracts";
import { AsyncResult, type AtomRegistry } from "effect/reactivity";
import { type M, msg } from "gt-i18n";
import { Fragment, useState } from "react";
import type { TeamUI } from "./AgentTeamPanel.tsx";

export type TeamReview = Pick<
  ReturnType<typeof createReviewEnvironmentAtoms>,
  "diffPreview" | "diffFilePatch"
>;

interface ChangesProps {
  environmentId: EnvironmentId;
  cwd: string;
  branch: string;
  sourceBranch: string | null;
  review: TeamReview;
  registry: AtomRegistry.AtomRegistry;
  ui: TeamUI;
  m: M;
}

function Patch({
  source,
  ui: { Label, Button, Code },
  m,
}: Pick<ChangesProps, "ui" | "m"> & {
  source: ReviewDiffPreviewSource;
}) {
  const [limit, setLimit] = useState(6000);
  return (
    <>
      {source.truncated ? (
        <Label tone="muted">
          {m(msg("Diff output hit the server size cap. Showing the available excerpt."))}
        </Label>
      ) : null}
      {source.diff ? (
        <Code>{source.diff.slice(0, limit)}</Code>
      ) : (
        <Label>{m(msg("No changes"))}</Label>
      )}
      {source.diff.length > limit ? (
        <Button tone="text" label={m(msg("Show more"))} onPress={() => setLimit(limit + 6000)} />
      ) : null}
    </>
  );
}

function FilePatch(
  props: ChangesProps & {
    file: ReviewDiffFileStat;
    source: ReviewDiffPreviewSource;
    preview: ReviewDiffPreviewInput;
  },
) {
  const {
    file,
    source,
    preview,
    m,
    ui: { Label, Button },
  } = props;
  const query = props.review.diffFilePatch({
    environmentId: props.environmentId,
    input: {
      preview,
      cacheKey: source.diffHash,
      request: {
        cwd: props.cwd,
        // Passing mergeBase would skip the host's current branch lookup.
        baseRef: source.baseRef ?? undefined,
        file: {
          path: file.path,
          previousPath: file.previousPath,
          sourceKind: "branch-range",
          ...(file.changeType ? { changeType: file.changeType } : {}),
        },
      },
    },
  });
  const result = useAtomValue(query);
  if (AsyncResult.isInitial(result) || result.waiting) return <Label>{m(msg("Loading…"))}</Label>;
  if (
    !AsyncResult.isSuccess(result) ||
    result.value.headRef !== props.branch ||
    result.value.mergeBase !== source.mergeBase
  ) {
    return (
      <>
        <Label tone="error">{m(msg("Could not load the team branch changes."))}</Label>
        <Button
          label={m(msg("Retry"))}
          onPress={() => {
            props.registry.refresh(
              props.review.diffPreview({ environmentId: props.environmentId, input: preview }),
            );
            props.registry.refresh(query);
          }}
        />
      </>
    );
  }
  return <Patch {...props} source={result.value} />;
}

export function TeamChanges(props: ChangesProps) {
  const {
    environmentId,
    cwd,
    sourceBranch,
    review,
    m,
    ui: { Label, Row, Button },
  } = props;
  const [selected, setSelected] = useState<string | null>(null);
  const [limit, setLimit] = useState(20);
  const preview: ReviewDiffPreviewInput = {
    cwd,
    sourceKind: "branch-range",
    ...(sourceBranch ? { baseRef: `refs/heads/${sourceBranch}` } : {}),
    metadataOnly: true,
  };
  const query = review.diffPreview({ environmentId, input: preview });
  const result = useAtomValue(query);
  if (AsyncResult.isInitial(result) || result.waiting) return <Label>{m(msg("Loading…"))}</Label>;
  const source = AsyncResult.isSuccess(result)
    ? result.value.sources.find((item) => item.kind === "branch-range")
    : null;
  if (!source || source.headRef !== props.branch) {
    return (
      <>
        <Label tone="error">{m(msg("Could not load the team branch changes."))}</Label>
        <Button label={m(msg("Retry"))} onPress={() => props.registry.refresh(query)} />
      </>
    );
  }
  const files = source.files ?? [];
  if (files.length === 0) return <Patch {...props} source={source} />;
  return (
    <>
      <Label tone="title">{m(msg("Changed files"))}</Label>
      {files.slice(0, limit).map((file) => (
        <Fragment key={file.path}>
          <Label>{file.path}</Label>
          <Row>
            <Button
              label={selected === file.path ? m(msg("Hide diff")) : m(msg("Load diff"))}
              tone={selected === file.path ? "primary" : "secondary"}
              onPress={() => setSelected(selected === file.path ? null : file.path)}
            />
            <Label tone="muted">{`+${file.additions} −${file.deletions}`}</Label>
          </Row>
          {selected === file.path ? (
            <FilePatch {...props} file={file} source={source} preview={preview} />
          ) : null}
        </Fragment>
      ))}
      {files.length > limit ? (
        <Button label={m(msg("Show more"))} tone="text" onPress={() => setLimit(limit + 20)} />
      ) : null}
    </>
  );
}
