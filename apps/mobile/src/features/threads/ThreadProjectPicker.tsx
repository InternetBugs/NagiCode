import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { errorDisplayMessage } from "@t3tools/client-runtime/errors";
import { isScratchProject, threadProjectChoices } from "@t3tools/client-runtime/state/projects";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { PROJECT_TRACKED_FOLDERS_MAX, type ProjectId } from "@t3tools/contracts";
import { foldLatinDiacritics } from "@t3tools/shared/path";
import { AsyncResult } from "effect/reactivity";
import { T, useGT } from "gt-react-native";
import { useMemo, useRef, useState } from "react";
import { Platform, View, type TextInputInstance } from "react-native";

import { ComposerInlineControl } from "../../components/ComposerToolbar";
import { ProjectFavicon } from "../../components/ProjectFavicon";
import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text } from "../../components/ui/AppText";
import * as Dialog from "../../components/ui/Dialog";
import { SearchField } from "../../components/ui/SearchField";
import { SelectionRow } from "../../components/ui/SelectionRow";
import { Sheet } from "../../components/ui/Sheet";
import { SheetScrollView } from "../../components/ui/SheetScrollView";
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
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const inputRef = useRef<TextInputInstance | null>(null);

  const ids = draft?.ids ?? thread.additionalProjectIds ?? [];
  const choices = useMemo(
    () => (project ? threadProjectChoices(projects, project, ids, scratchRoot) : []),
    [projects, project, ids, scratchRoot],
  );
  // A project the thread still tracks can be gone from the catalog; the title falls back to its id.
  const byId = useMemo(
    () =>
      new Map(
        projects
          .filter((item) => item.environmentId === thread.environmentId)
          .map((item) => [item.id as string, item]),
      ),
    [projects, thread.environmentId],
  );
  const visible = useMemo(() => {
    const search = foldLatinDiacritics(query.trim()).toLowerCase();
    if (!search) return choices;
    return choices.filter((choice) =>
      `${foldLatinDiacritics(choice.title)} ${foldLatinDiacritics(choice.path)}`
        .toLowerCase()
        .includes(search),
    );
  }, [choices, query]);

  if (!project || isScratchProject(project, scratchRoot)) return null;
  const locked = props.disabled || saving || thread.worktreePath != null;
  if (locked && ids.length === 0) return null;
  if (choices.length === 0) return null;
  const names = choices.filter((choice) => choice.selected).map((choice) => choice.title);
  const label = names.length ? names.join(", ") : gt`Add project`;
  const close = () => {
    setOpen(false);
    setQuery("");
  };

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
    <ComposerInlineControl
      icon="folder.badge.plus"
      label={label}
      maxWidth="100%"
      showChevron={!locked}
      selected={names.length > 0}
      {...(locked ? { static: true } : { onPress: () => setOpen(true) })}
    />
  );
  return (
    <View className="max-w-full self-start px-2">
      {control}
      {open ? (
        <Sheet title={gt`Choose project`} onClose={close}>
          <SheetScrollView
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, gap: 12 }}
          >
            <View className="flex-row">
              <SearchField
                inputRef={inputRef}
                autoFocus={false}
                accessibilityLabel={gt`Search projects`}
                clearAccessibilityLabel={gt`Clear search`}
                placeholder={gt`Search projects`}
                value={query}
                onChangeText={setQuery}
                onClear={() => setQuery("")}
              />
            </View>
            {visible.length === 0 ? (
              <View className="items-center gap-2 px-6 py-8">
                <Text className="text-center text-lg font-t3-bold text-foreground">
                  <T>No matching projects</T>
                </Text>
                <Text className="text-center text-sm leading-normal text-foreground-muted">
                  <T>Try a different project name or workspace path.</T>
                </Text>
              </View>
            ) : (
              <View
                collapsable={false}
                className={
                  Platform.OS === "android"
                    ? "overflow-hidden rounded-[28px] bg-grouped-card"
                    : "overflow-hidden rounded-[24px] bg-grouped-card"
                }
              >
                {visible.map((choice, index) => {
                  const item = byId.get(choice.id);
                  return (
                    <SelectionRow
                      key={choice.id}
                      title={choice.title}
                      {...(choice.path ? { subtitle: choice.path } : {})}
                      role="checkbox"
                      selected={choice.selected}
                      disabled={
                        locked || (!choice.selected && ids.length >= PROJECT_TRACKED_FOLDERS_MAX)
                      }
                      isFirst={index === 0}
                      isLast={index === visible.length - 1}
                      leading={
                        item ? (
                          <ProjectFavicon
                            environmentId={item.environmentId}
                            faviconPath={item.faviconPath}
                            projectIcon={item.projectIcon}
                            projectTitle={item.title}
                            workspaceRoot={item.workspaceRoot}
                            size={24}
                          />
                        ) : (
                          <SymbolView
                            name="folder"
                            size={24}
                            tintColorClassName="accent-icon-muted"
                            type="monochrome"
                          />
                        )
                      }
                      onPress={() => void select(choice.id)}
                    />
                  );
                })}
              </View>
            )}
          </SheetScrollView>
        </Sheet>
      ) : null}
    </View>
  );
}
