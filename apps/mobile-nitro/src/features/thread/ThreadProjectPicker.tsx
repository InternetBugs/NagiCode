import { useAtomValue } from "@effect/atom-react";
import { errorDisplayMessage } from "@t3tools/client-runtime/errors";
import { isScratchProject, threadProjectChoices } from "@t3tools/client-runtime/state/projects";
import { runAtomCommand, squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import {
  threadRuntimeIsActive,
  type EnvironmentProject,
  type EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/shell";
import { PROJECT_TRACKED_FOLDERS_MAX, type ProjectId } from "@t3tools/contracts";
import { msg } from "gt-i18n";
import { useState } from "react";
import { Text, View } from "nitro-ui-renderer";

import { m as mNow, useMessages } from "../../i18n/messages.ts";
import { updateNewChat } from "../../state/newChat.ts";
import { appAtomRegistry } from "../../state/registry.ts";
import { serverEnvironment } from "../../state/server.ts";
import { environmentProjects, threadEnvironment } from "../../state/threads.ts";
import { Icon } from "../../ui/Icon.tsx";
import { MenuOverlay } from "../../ui/MenuButton.tsx";
import { useTheme } from "../../ui/theme.ts";

export function ThreadProjectPicker(props: {
  readonly project: EnvironmentProject;
  readonly thread: EnvironmentThreadShell | null;
  readonly draftIds?: ReadonlyArray<ProjectId> | undefined;
  readonly disabled: boolean;
}) {
  const theme = useTheme();
  const m = useMessages();
  const { thread, project } = props;
  const environmentId = project.environmentId;
  const projects = useAtomValue(environmentProjects.projectsAtom);
  const scratchRoot = useAtomValue(
    serverEnvironment.configValueAtom(environmentId),
  )?.scratchWorkspaceRoot;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ids = thread?.additionalProjectIds ?? props.draftIds ?? [];
  const locked =
    props.disabled ||
    saving ||
    thread?.worktreePath != null ||
    threadRuntimeIsActive(thread?.runtime);
  if (isScratchProject(project, scratchRoot) || (locked && ids.length === 0)) return null;
  const choices = threadProjectChoices(projects, project, ids, scratchRoot);
  if (choices.length === 0) return null;
  const names = choices.filter((choice) => choice.selected).map((choice) => choice.title);
  const label = names.length ? names.join(", ") : m(msg("Add project"));

  async function select(id: string) {
    const choice = choices.find((item) => item.id === id);
    if (locked || !choice) return;
    const { id: projectId, selected } = choice;
    if (!thread) {
      updateNewChat({
        environmentId,
        projectId: project.id,
        additionalProjectIds: selected
          ? ids.filter((value) => value !== projectId)
          : [...ids, projectId],
      });
      return;
    }
    setSaving(true);
    setError(null);
    const result = await runAtomCommand(appAtomRegistry, threadEnvironment.updateMetadata, {
      environmentId,
      input: { threadId: thread.id, projectChange: { projectId, included: !selected } },
    });
    setSaving(false);
    if (result._tag === "Failure") {
      setError(
        errorDisplayMessage(squashAtomCommandFailure(result), mNow) ??
          mNow(msg("Could not update thread")),
      );
    }
  }

  return (
    <View>
      <View
        layout={{
          alignSelf: "flex-start",
          maxWidth: "100%",
          height: 44,
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          paddingLeft: 8,
          paddingRight: 8,
        }}
      >
        <Icon name="folder.badge.plus" size={16} color={theme.iconMuted} />
        <Text
          fontSize={14}
          fontWeight="medium"
          color={names.length ? theme.foreground : theme.muted}
          numberOfLines={1}
          iosRenderer="label"
          ellipsizeMode="tail"
          layout={{ flexShrink: 1 }}
        >
          {label}
        </Text>
        {locked ? null : (
          <>
            <Icon name="chevron.down" size={11} color={theme.iconMuted} />
            <MenuOverlay
              accessibilityTitle={label}
              items={choices
                .filter((item) => item.selected || ids.length < PROJECT_TRACKED_FOLDERS_MAX)
                .map((item) => ({
                  id: item.id,
                  title: item.title,
                  subtitle: item.path,
                  group: "",
                  on: item.selected,
                }))}
              onSelect={(id) => void select(id)}
            />
          </>
        )}
      </View>
      {error ? (
        <Text fontSize={13} color={theme.danger}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}
