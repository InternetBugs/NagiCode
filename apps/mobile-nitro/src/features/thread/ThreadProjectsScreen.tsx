import { useAtomValue } from "@effect/atom-react";
import { errorDisplayMessage } from "@t3tools/client-runtime/errors";
import { isScratchProject, threadProjectChoices } from "@t3tools/client-runtime/state/projects";
import {
  isAtomCommandInterrupted,
  runAtomCommand,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { threadRuntimeIsActive } from "@t3tools/client-runtime/state/shell";
import { PROJECT_TRACKED_FOLDERS_MAX, type ProjectId } from "@t3tools/contracts";
import { foldLatinDiacritics } from "@t3tools/shared/path";
import { msg } from "gt-i18n";
import { Atom } from "effect/reactivity";
import { useMemo, useState } from "react";
import { useRoute } from "nitro-ui-navigation";
import { Text, View } from "nitro-ui-renderer";

import { m as mNow, useMessages } from "../../i18n/messages.ts";
import type { DetailRoutes } from "../../routes.ts";
import { newChatDraftAtom, updateNewChat } from "../../state/newChat.ts";
import { appAtomRegistry } from "../../state/registry.ts";
import { serverEnvironment } from "../../state/server.ts";
import {
  environmentProjects,
  environmentThreadShells,
  projectAtomOrNone,
  threadEnvironment,
} from "../../state/threads.ts";
import { GroupedSection } from "../../ui/Grouped.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { NavigationBar } from "../../ui/NavigationBar.tsx";
import { ProjectFavicon } from "../../ui/ProjectFavicon.tsx";
import { ScrollPage } from "../../ui/ScrollPage.tsx";
import { useTheme } from "../../ui/theme.ts";
import { PickerRow } from "../newChat/NewChatProjectScreen.tsx";

const NO_THREAD = Atom.make(null);
const fold = (text: string) => foldLatinDiacritics(text).toLowerCase();

export function ThreadProjectsScreen() {
  const theme = useTheme();
  const m = useMessages();
  const { environmentId, projectId, threadId } = useRoute()
    .params as DetailRoutes["ThreadProjects"];
  const project = useAtomValue(projectAtomOrNone(environmentId, projectId));
  const thread = useAtomValue(
    threadId === null
      ? NO_THREAD
      : environmentThreadShells.threadShellAtom({ environmentId, threadId }),
  );
  const projects = useAtomValue(environmentProjects.projectsAtom);
  const scratchRoot = useAtomValue(
    serverEnvironment.configValueAtom(environmentId),
  )?.scratchWorkspaceRoot;
  const draft = useAtomValue(newChatDraftAtom);
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ids =
    threadId === null
      ? draft?.environmentId === environmentId && draft.projectId === projectId
        ? (draft.additionalProjectIds ?? [])
        : []
      : (thread?.additionalProjectIds ?? []);
  const locked = saving || thread?.worktreePath != null || threadRuntimeIsActive(thread?.runtime);
  const choices = useMemo(
    () => (project === null ? [] : threadProjectChoices(projects, project, ids, scratchRoot)),
    [projects, project, ids, scratchRoot],
  );
  const byId = useMemo(
    () => new Map(projects.map((candidate) => [candidate.id, candidate])),
    [projects],
  );
  const needle = fold(query.trim());
  const visible = choices.filter(
    (choice) => fold(choice.title).includes(needle) || fold(choice.path).includes(needle),
  );

  async function select(id: ProjectId) {
    const choice = choices.find((item) => item.id === id);
    if (locked || !choice) return;
    const next = choice.selected ? ids.filter((value) => value !== id) : [...ids, id];
    if (threadId === null) {
      updateNewChat({ environmentId, projectId, additionalProjectIds: next });
      return;
    }
    if (thread === null) return;
    setSaving(true);
    setError(null);
    const result = await runAtomCommand(appAtomRegistry, threadEnvironment.updateMetadata, {
      environmentId,
      input: { threadId, projectChange: { projectId: id, included: !choice.selected } },
    });
    setSaving(false);
    if (result._tag === "Failure") {
      if (isAtomCommandInterrupted(result)) return;
      setError(
        errorDisplayMessage(squashAtomCommandFailure(result), mNow) ??
          mNow(msg("Could not update thread")),
      );
    }
  }

  if (project === null || isScratchProject(project, scratchRoot)) return null;

  return (
    <View layout={{ flex: 1 }} style={{ background: theme.screen }}>
      <NavigationBar
        title={{ text: m(msg("Choose project")) }}
        search={{ placeholder: m(msg("Search projects")), onChange: setQuery }}
      />
      <ScrollPage gap={12} paddingTop={8} paddingBottom={36} paddingHorizontal={20}>
        {error ? (
          <Text key="error" fontSize={14} color={theme.danger} numberOfLines={0}>
            {error}
          </Text>
        ) : null}
        {visible.length === 0 ? (
          <View key="none" layout={{ alignItems: "center", gap: 8, padding: 24, paddingTop: 32 }}>
            <Text fontSize={18} fontWeight="bold" color={theme.foreground}>
              {m(msg("No matching projects"))}
            </Text>
            <Text fontSize={14} color={theme.muted} numberOfLines={0}>
              {m(msg("Try a different project name or workspace path."))}
            </Text>
          </View>
        ) : (
          <GroupedSection key="projects">
            {visible.map((choice) => {
              const target = byId.get(choice.id);
              return (
                <PickerRow
                  key={choice.id}
                  leading={
                    target ? (
                      <ProjectFavicon
                        environmentId={target.environmentId}
                        projectTitle={target.title}
                        workspaceRoot={target.workspaceRoot}
                        faviconPath={target.faviconPath}
                        projectIcon={target.projectIcon}
                        size={20}
                      />
                    ) : (
                      <Icon name="folder" size={18} color={theme.iconMuted} />
                    )
                  }
                  title={choice.title}
                  subtitle={choice.path}
                  accessory={
                    <Icon
                      name={choice.selected ? "checkmark.circle.fill" : "circle"}
                      size={20}
                      color={choice.selected ? theme.primary : theme.iconMuted}
                    />
                  }
                  disabled={
                    locked || (!choice.selected && ids.length >= PROJECT_TRACKED_FOLDERS_MAX)
                  }
                  onPress={() => void select(choice.id)}
                />
              );
            })}
          </GroupedSection>
        )}
      </ScrollPage>
    </View>
  );
}
