import { useAtomValue } from "@effect/atom-react";
import { isScratchProject, threadProjectChoices } from "@t3tools/client-runtime/state/projects";
import {
  threadRuntimeIsActive,
  type EnvironmentProject,
  type EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/shell";
import { type ProjectId } from "@t3tools/contracts";
import { msg } from "gt-i18n";
import { type StackNavigationProp, useNavigation } from "nitro-ui-navigation";
import { Text, View } from "nitro-ui-renderer";

import { useMessages } from "../../i18n/messages.ts";
import type { DetailRoutes } from "../../routes.ts";
import { serverEnvironment } from "../../state/server.ts";
import { environmentProjects } from "../../state/threads.ts";
import { Icon } from "../../ui/Icon.tsx";
import { Pressable } from "../../ui/Pressable.tsx";
import { useTheme } from "../../ui/theme.ts";

export function ThreadProjectPicker(props: {
  readonly project: EnvironmentProject;
  readonly thread: EnvironmentThreadShell | null;
  readonly draftIds?: ReadonlyArray<ProjectId> | undefined;
  readonly disabled: boolean;
}) {
  const theme = useTheme();
  const m = useMessages();
  const navigation = useNavigation<StackNavigationProp<DetailRoutes>>();
  const { thread, project } = props;
  const environmentId = project.environmentId;
  const projects = useAtomValue(environmentProjects.projectsAtom);
  const scratchRoot = useAtomValue(
    serverEnvironment.configValueAtom(environmentId),
  )?.scratchWorkspaceRoot;
  const ids = thread?.additionalProjectIds ?? props.draftIds ?? [];
  const locked =
    props.disabled || thread?.worktreePath != null || threadRuntimeIsActive(thread?.runtime);
  if (isScratchProject(project, scratchRoot) || (locked && ids.length === 0)) return null;
  const choices = threadProjectChoices(projects, project, ids, scratchRoot);
  if (choices.length === 0) return null;
  const names = choices.filter((choice) => choice.selected).map((choice) => choice.title);
  const label = names.length ? names.join(", ") : m(msg("Add project"));
  const row = (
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
      {locked ? null : <Icon name="chevron.down" size={11} color={theme.iconMuted} />}
    </View>
  );
  return locked ? (
    row
  ) : (
    <Pressable
      onPress={() =>
        navigation.push("ThreadProjects", {
          environmentId,
          projectId: project.id,
          threadId: thread?.id ?? null,
        })
      }
    >
      {row}
    </Pressable>
  );
}
