import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { errorDisplayMessage } from "@t3tools/client-runtime/errors";
import { isScratchProject, threadProjectChoices } from "@t3tools/client-runtime/state/projects";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { PROJECT_TRACKED_FOLDERS_MAX, type ProjectId } from "@t3tools/contracts";
import { AsyncResult } from "effect/reactivity";
import { useGT } from "gt-react-native";
import { useState } from "react";
import { View } from "react-native";

import { ComposerInlineControl } from "../../components/ComposerToolbar";
import * as Dialog from "../../components/ui/Dialog";
import { Menu } from "../../components/ui/Menu";
import { m } from "../../i18n/messages";
import { useProject, useProjects } from "../../state/entities";
import { threadEnvironment } from "../../state/threads";
import { useAtomCommand } from "../../state/use-atom-command";

export function ThreadProjectPicker(props: {
  readonly thread: EnvironmentThreadShell;
  readonly scratchRoot: string | null | undefined;
  readonly disabled: boolean;
  readonly draft?: {
    readonly ids: ReadonlyArray<ProjectId>;
    readonly onChange: (ids: ReadonlyArray<ProjectId>) => void;
  };
}) {
  const gt = useGT();
  const { thread, draft, scratchRoot } = props;
  const project = useProject(scopeProjectRef(thread.environmentId, thread.projectId));
  const projects = useProjects();
  const updateMetadata = useAtomCommand(threadEnvironment.updateMetadata);
  const [saving, setSaving] = useState(false);
  if (!project || isScratchProject(project, scratchRoot)) return null;

  const ids = draft?.ids ?? thread.additionalProjectIds ?? [];
  const locked = props.disabled || saving || thread.worktreePath != null;
  if (locked && ids.length === 0) return null;
  const choices = threadProjectChoices(projects, project, ids, scratchRoot);
  if (choices.length === 0) return null;
  const names = choices.filter((choice) => choice.selected).map((choice) => choice.title);
  const label = names.length ? names.join(", ") : gt`Add project`;

  async function select(id: string) {
    const choice = choices.find((item) => item.id === id);
    if (locked || !choice) return;
    const { id: projectId, selected } = choice;
    if (draft) {
      draft.onChange(selected ? ids.filter((value) => value !== projectId) : [...ids, projectId]);
      return;
    }
    setSaving(true);
    const result = await updateMetadata({
      environmentId: thread.environmentId,
      input: { threadId: thread.id, projectChange: { projectId, included: !selected } },
    });
    setSaving(false);
    if (AsyncResult.isFailure(result)) {
      const title = gt`Could not update thread`;
      Dialog.alert(title, errorDisplayMessage(squashAtomCommandFailure(result), m) ?? title);
    }
  }

  const control = (
    <View pointerEvents="none">
      <ComposerInlineControl
        static
        icon="folder.badge.plus"
        label={label}
        maxWidth="100%"
        showChevron={!locked}
        selected={names.length > 0}
      />
    </View>
  );
  return (
    <View className="max-w-full self-start px-2">
      {locked ? (
        control
      ) : (
        <Menu
          accessibilityLabel={label}
          actions={choices
            .filter((item) => item.selected || ids.length < PROJECT_TRACKED_FOLDERS_MAX)
            .map((item) => ({
              id: item.id,
              title: item.title,
              subtitle: item.path,
              state: item.selected ? ("on" as const) : ("off" as const),
            }))}
          onPressAction={({ nativeEvent }) => void select(nativeEvent.event)}
        >
          {control}
        </Menu>
      )}
    </View>
  );
}
