import { companionApi } from "@t3tools/client-runtime/companion";
import { companionBundleFileName } from "@t3tools/client-runtime/companion-names";
import {
  activeCompanionId,
  companionRole,
  AuthProvidersManageScope,
  AuthOrchestrationReadScope,
  AuthSettingsWriteScope,
  DEFAULT_COMPANION_PROFILE,
  isBuiltInCompanionId,
  MAX_COMPANION_BUNDLE_BYTES,
  type CompanionCharacter,
  type CompanionGreetings,
  type CompanionLibraryChange,
  type EnvironmentId,
} from "@t3tools/contracts";
import * as Option from "effect/Option";
import { AsyncResult } from "effect/reactivity";
import { part, plural, T, useGT, useLocale } from "gt-react";
import { Link } from "@tanstack/react-router";
import {
  BookHeartIcon,
  CloudIcon,
  DownloadIcon,
  FingerprintIcon,
  ImagesIcon,
  MessageSquareTextIcon,
  PlusIcon,
  Trash2Icon,
  UploadIcon,
} from "lucide-react";
import { useRef, useState, type Dispatch, type SetStateAction } from "react";

import { runEnvironmentRequest } from "~/connection/runEnvironmentRequest";
import { useEnvironmentSettings, useUpdateEnvironmentSettings } from "~/hooks/useSettings";
import { tickTextContent } from "~/lib/tickTextContent";
import { randomUUID } from "~/lib/utils";
import { ensureLocalApi } from "~/localApi";
import { useEnvironmentQuerySelector } from "~/state/query";
import { serverEnvironment } from "~/state/server";
import { useEnvironmentScope, usePreparedConnection } from "~/state/session";
import { SettingsPageContainer, SettingsSection } from "../settings/settingsLayout";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Spinner } from "../ui/spinner";
import { Switch } from "../ui/switch";
import { Textarea } from "../ui/textarea";
import { toastManager } from "../ui/toast";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { AppearanceEditor } from "./AppearanceEditor";
import { Relationships } from "./Relationships";
import { sendTeamCommand } from "./Team";
import type { CompanionSettingsTab } from "./Companion";
import { CompanionPicker } from "./CompanionPicker";
import { Face } from "./Face";
import { Journal, type Conversation } from "./Journal";
import { deletePortraits, PortraitContext, usePortraitLibrary } from "./portraits";

const greetingFields = [
  "project",
  "noProject",
  "scratch",
  "sleepy",
  "sleeping",
  "reminder",
] as const;

function normalizeGreetings(greetings?: CompanionGreetings): CompanionGreetings | undefined {
  if (!greetings) return undefined;
  const next: Partial<Record<(typeof greetingFields)[number], string>> = {};
  for (const key of greetingFields) {
    const value = greetings[key]?.trim();
    if (value) next[key] = value;
  }
  return Object.keys(next).length > 0 ? next : undefined;
}

function isProfileDirty(draft: CompanionCharacter, saved: CompanionCharacter) {
  return (
    draft.name.trim() !== saved.name.trim() ||
    draft.address !== saved.address ||
    draft.personality !== saved.personality ||
    draft.style !== saved.style ||
    draft.background !== saved.background ||
    draft.instructions !== saved.instructions ||
    JSON.stringify(normalizeGreetings(draft.greetings) ?? null) !==
      JSON.stringify(normalizeGreetings(saved.greetings) ?? null)
  );
}

function downloadCharacterBundle(fileName: string, bytes: Uint8Array) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/zip" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  // Delay revocation so browsers can open the download stream.
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

function ProfileFields({
  environmentId,
  draft,
  setDraft,
  nickname,
  onNicknameChange,
  canWrite,
  pending,
  canGenerate,
  generationStartedAt,
  setGenerationStartedAt,
}: {
  environmentId: EnvironmentId;
  draft: CompanionCharacter;
  setDraft: Dispatch<SetStateAction<CompanionCharacter>>;
  nickname: string | undefined;
  onNicknameChange: (value: string) => void;
  canWrite: boolean;
  pending: boolean;
  canGenerate: boolean;
  generationStartedAt: number | null;
  setGenerationStartedAt: (startedAt: number | null) => void;
}) {
  const gt = useGT();
  const locale = useLocale();
  const prepared = Option.getOrNull(usePreparedConnection(environmentId));
  const hasGreetings = normalizeGreetings(draft.greetings) !== undefined;
  const generating = generationStartedAt !== null;

  const textAreas = [
    ["personality", gt`Personality`, 1200, 3],
    ["style", gt`Speaking style`, 600, 2],
    ["background", gt`Interests and backstory`, 2000, 3],
    ["instructions", gt`Additional preferences`, 2000, 2],
  ] as const;

  const greetingMeta = [
    ["project", gt`With a project selected`, gt`Use {project} for the project picker`],
    ["noProject", gt`No project selected`, gt`Use {project} for the project picker`],
    ["scratch", gt`Without a project`, gt`Shown on a scratch chat`],
    ["sleepy", gt`Sleepy`, gt`Shown after a quiet moment`],
    ["sleeping", gt`Resting`, gt`Shown after a longer pause`],
    ["reminder", gt`Break reminder`, gt`Shown when reminding you to rest`],
  ] as const;
  const setGreetingField = (key: (typeof greetingFields)[number], value: string) => {
    const { greetings: prev, ...base } = draft;
    const next = { ...prev, [key]: value };
    setDraft({ ...base, greetings: next });
  };

  const generateGreetings = () => {
    if (!canGenerate || !prepared || !draft.name.trim() || pending || generating) return;
    setGenerationStartedAt(Date.now());
    void runEnvironmentRequest(
      companionApi(prepared).greetings({
        name: draft.name.trim(),
        address: draft.address,
        personality: draft.personality,
        style: draft.style,
        background: draft.background,
        instructions: draft.instructions,
        language: locale,
      }),
    ).then(
      (generated) => {
        setGenerationStartedAt(null);
        setDraft((current) => ({ ...current, greetings: generated }));
        toastManager.add({
          type: "success",
          title: gt`Opening lines generated`,
          description: gt`Review them and click Save to apply.`,
        });
      },
      () => {
        setGenerationStartedAt(null);
        toastManager.add({
          type: "error",
          title: gt`Could not generate opening lines`,
          description: gt`Make sure a text generation model is available and try again.`,
        });
      },
    );
  };

  return (
    <>
      <div
        className={
          nickname === undefined ? "grid gap-4 sm:grid-cols-2" : "grid gap-4 sm:grid-cols-3"
        }
      >
        <label className="grid gap-1.5 text-sm font-medium text-foreground">
          <span>
            <T>Name</T>
          </span>
          <Input
            value={draft.name}
            maxLength={60}
            required
            disabled={!canWrite || pending || generating}
            onChange={(event) => setDraft({ ...draft, name: event.target.value })}
          />
        </label>
        {nickname !== undefined && (
          <label className="grid gap-1.5 text-sm font-medium text-foreground">
            <span>
              <T>Default nickname</T>
            </span>
            <Input
              value={nickname}
              placeholder={draft.name.trim()}
              maxLength={60}
              disabled={pending || generating}
              onChange={(event) => onNicknameChange(event.target.value)}
            />
          </label>
        )}
        <label className="grid gap-1.5 text-sm font-medium text-foreground">
          <span>
            <T>What should I call you?</T>
          </span>
          <Input
            value={draft.address}
            maxLength={60}
            disabled={!canWrite || pending || generating}
            onChange={(event) => setDraft({ ...draft, address: event.target.value })}
          />
        </label>
      </div>

      {textAreas.map(([key, title, maxLength, rows]) => (
        <label key={key} className="grid gap-1.5 text-sm font-medium text-foreground">
          <span>{title}</span>
          <Textarea
            rows={rows}
            maxLength={maxLength}
            disabled={!canWrite || pending || generating}
            value={draft[key]}
            onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
          />
        </label>
      ))}

      <div className="space-y-3 border-t border-border/60 pt-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 space-y-0.5">
            <div className="text-sm font-medium text-foreground">
              <T>Opening lines</T>
            </div>
            <p className="text-xs text-muted-foreground">
              <T>Shown in the new-chat speech bubble. Leave blank to use the default lines.</T>
            </p>
          </div>
          {canWrite && (
            <div className="flex shrink-0 items-center gap-1.5">
              {hasGreetings && (
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  disabled={pending || generating}
                  onClick={() => {
                    const { greetings: _cleared, ...base } = draft;
                    setDraft(base);
                  }}
                >
                  <T>Clear</T>
                </Button>
              )}
              {canGenerate && (
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  aria-busy={generating}
                  disabled={!prepared || pending || generating || !draft.name.trim()}
                  onClick={generateGreetings}
                >
                  {generating ? (
                    <Spinner aria-hidden />
                  ) : (
                    <MessageSquareTextIcon className="size-3.5" />
                  )}
                  <span aria-live="polite">
                    {generating ? <T>Generating…</T> : <T>Generate from profile</T>}
                  </span>
                  {generating && (
                    <span
                      aria-hidden
                      className="tabular-nums"
                      ref={tickTextContent((nowMs) => {
                        const seconds = Math.max(
                          0,
                          Math.floor((nowMs - generationStartedAt) / 1_000),
                        );
                        return gt`${{ seconds }}s`;
                      }, true)}
                    />
                  )}
                </Button>
              )}
            </div>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {greetingMeta.map(([key, label, placeholder]) => (
            <label key={key} className="grid gap-1.5 text-xs font-medium text-muted-foreground">
              <span>{label}</span>
              <Input
                value={draft.greetings?.[key] ?? ""}
                maxLength={160}
                placeholder={placeholder}
                disabled={!canWrite || pending || generating}
                onChange={(event) => setGreetingField(key, event.target.value)}
              />
            </label>
          ))}
        </div>
      </div>
    </>
  );
}

type CompanionSettingsProps = {
  environmentId: EnvironmentId;
  tab: CompanionSettingsTab;
  conversation?: Conversation | undefined;
  projectLabel?: string | undefined;
  onTabChange: (tab: CompanionSettingsTab) => void;
};

export function CompanionSettingsPanel(props: CompanionSettingsProps) {
  const settings = useEnvironmentSettings(props.environmentId);
  const profile = settings.companion ?? { ...DEFAULT_COMPANION_PROFILE, enabled: false };
  const id = activeCompanionId(settings);
  const { enabled, subagentPersonaEnabled, ...character } = profile;
  return (
    <CompanionEditor
      key={JSON.stringify([props.environmentId, id, character])}
      {...props}
      id={id}
      profile={character}
      enabled={enabled}
      subagentPersonaEnabled={subagentPersonaEnabled}
    />
  );
}

function CompanionEditor({
  environmentId,
  tab,
  conversation,
  projectLabel,
  onTabChange,
  id,
  profile,
  enabled,
  subagentPersonaEnabled,
}: CompanionSettingsProps & {
  id: string;
  profile: CompanionCharacter;
  enabled: boolean;
  subagentPersonaEnabled: boolean;
}) {
  const gt = useGT();
  const prepared = Option.getOrNull(usePreparedConnection(environmentId));
  const saveSettings = useUpdateEnvironmentSettings(environmentId);
  const canWrite = useEnvironmentScope(environmentId, AuthSettingsWriteScope);
  const manage = useEnvironmentScope(environmentId, AuthProvidersManageScope);
  const portraits = usePortraitLibrary(environmentId);
  const [pending, setPending] = useState(false);
  const [generationStartedAt, setGenerationStartedAt] = useState<number | null>(null);
  const [bundleAction, setBundleAction] = useState<"export" | "import" | null>(null);
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState<CompanionCharacter>(profile);
  const [nicknameDraft, setNicknameDraft] = useState<string>();
  const importInputRef = useRef<HTMLInputElement>(null);
  const profileDirty = creating || isProfileDirty(draft, profile);
  const preset = isBuiltInCompanionId(id);
  const busy = pending || generationStartedAt !== null || bundleAction !== null;
  const canViewJournal = canWrite && manage;
  const canManageBundle = canViewJournal && prepared !== null;
  const read = useEnvironmentScope(environmentId, AuthOrchestrationReadScope);
  const canViewTeam = canViewJournal && read;
  const team = useEnvironmentQuerySelector(
    canViewTeam && tab === "profile" ? serverEnvironment.companionTeam(environmentId)(null) : null,
    (result) => AsyncResult.getOrElse(result, () => null),
  );
  const savedNickname = team && !creating ? (companionRole(team, id).nickname ?? "") : "";
  const nickname = nicknameDraft ?? savedNickname;
  const nicknameDirty = nicknameDraft !== undefined && nickname.trim() !== savedNickname;
  const dirty = profileDirty || nicknameDirty;
  const activeTab: CompanionSettingsTab =
    (tab === "journal" && !canViewJournal) || (tab === "relationships" && !canViewTeam)
      ? "profile"
      : tab;

  if (activeTab === "journal")
    return (
      <PortraitContext value={portraits}>
        <SettingsPageContainer width="readable" className="gap-4">
          <div className="flex items-center justify-between gap-2">
            <CompanionPicker environmentId={environmentId} disabled={busy} />
            <Button size="sm" variant="ghost" onClick={() => onTabChange("profile")}>
              <FingerprintIcon />
              <T>Profile</T>
            </Button>
          </div>
          <Journal
            key={JSON.stringify([environmentId, conversation?.projectId, conversation?.threadId])}
            environmentId={environmentId}
            conversation={conversation}
            projectLabel={projectLabel}
          />
        </SettingsPageContainer>
      </PortraitContext>
    );
  const save = (change: CompanionLibraryChange, onSaved?: () => void) => {
    if (!canWrite || busy) return;
    setPending(true);
    saveSettings(
      { companionLibrary: change },
      {
        onSaved: () => {
          setPending(false);
          onSaved?.();
        },
        onFailed: () => setPending(false),
      },
    );
  };

  const remove = async () => {
    const confirmed = await ensureLocalApi().dialogs.confirm(
      gt`Delete “${{ name: profile.name }}” and its portraits?`,
      { variant: "destructive" },
    );
    if (!confirmed) return;
    save({ type: "delete", id }, () => {
      void deletePortraits(JSON.stringify([environmentId, id])).catch(() =>
        toastManager.add({ type: "error", title: gt`Could not remove portraits` }),
      );
    });
  };

  const saveProfile = () => {
    if (!dirty || !draft.name.trim() || busy || !canWrite || (nicknameDirty && !team)) return;
    const create = creating || (preset && profileDirty);
    const targetId = create ? randomUUID() : id;
    const finish = () => {
      if (team && (create ? nickname.trim() : nicknameDirty)) {
        setPending(true);
        void sendTeamCommand(environmentId, {
          type: "role",
          role: { ...companionRole(team, targetId), nickname: nickname.trim() },
          revision: team.revision,
        }).then(
          () => {
            setPending(false);
            setNicknameDraft(undefined);
            toastManager.add({ type: "success", title: gt`Companion profile saved` });
          },
          () => {
            setPending(false);
            toastManager.add({
              type: "error",
              title: gt`Could not save the default nickname. Try again.`,
            });
          },
        );
        return;
      }
      toastManager.add({ type: "success", title: gt`Companion profile saved` });
    };
    if (!profileDirty) {
      finish();
      return;
    }
    const { greetings: _previous, ...fields } = draft;
    const greetings = normalizeGreetings(draft.greetings);
    const next = { ...fields, name: draft.name.trim(), ...(greetings ? { greetings } : {}) };
    save({ type: create ? "create" : "edit", id: targetId, profile: next }, finish);
  };

  const saveActions = (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <Button
        type="button"
        size="sm"
        variant="ghost"
        disabled={busy}
        onClick={() => {
          setCreating(false);
          setDraft(profile);
          setNicknameDraft(undefined);
        }}
      >
        <T>Discard</T>
      </Button>
      <Button type="submit" size="sm" disabled={busy || !draft.name.trim()}>
        {preset && !creating && profileDirty ? <T>Save as new character</T> : <T>Save</T>}
      </Button>
    </div>
  );

  const exportCharacter = () => {
    if (!prepared || preset || busy || !canManageBundle) return;
    setBundleAction("export");
    void runEnvironmentRequest(companionApi(prepared).exportCharacter(id)).then(
      (bytes) => {
        setBundleAction(null);
        downloadCharacterBundle(companionBundleFileName(profile.name), bytes);
        toastManager.add({
          type: "success",
          title: gt`Character exported`,
          description: gt`Saved profile and portraits as a .zip archive.`,
        });
      },
      () => {
        setBundleAction(null);
        toastManager.add({
          type: "error",
          title: gt`Could not export character`,
        });
      },
    );
  };

  const importCharacter = (file: File) => {
    if (!prepared || busy || !canManageBundle) return;
    if (file.size === 0 || file.size > MAX_COMPANION_BUNDLE_BYTES) {
      toastManager.add({
        type: "error",
        title: gt`Could not import character`,
        description: gt`Choose a valid character .zip archive up to 128 MB.`,
      });
      return;
    }
    setBundleAction("import");
    void file
      .arrayBuffer()
      .then((buffer) =>
        runEnvironmentRequest(companionApi(prepared).importCharacter(new Uint8Array(buffer))),
      )
      .then(
        (imported) => {
          setBundleAction(null);
          toastManager.add({
            type: "success",
            title: gt`Character “${{ name: imported.name }}” imported`,
            description:
              imported.portraitCount > 0
                ? gt`${plural(
                    { count: imported.portraitCount },
                    {
                      one: part`Imported profile and ${{ count: imported.portraitCount }} portrait.`,
                      other: part`Imported profile and ${{ count: imported.portraitCount }} portraits.`,
                    },
                  )}`
                : gt`Imported character profile.`,
          });
        },
        () => {
          setBundleAction(null);
          toastManager.add({
            type: "error",
            title: gt`Could not import character`,
            description: gt`Choose a valid exported companion character .zip archive.`,
          });
        },
      );
  };

  const profileActions = dirty ? (
    saveActions
  ) : (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {!preset && (
        <Button
          type="button"
          size="icon-sm"
          variant="ghost-muted"
          aria-label={gt`Delete character`}
          disabled={busy}
          onClick={() => void remove()}
        >
          <Trash2Icon />
        </Button>
      )}
      {!preset && canManageBundle && (
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={exportCharacter}>
          {bundleAction === "export" ? <Spinner aria-hidden /> : <DownloadIcon />}
          {bundleAction === "export" ? <T>Exporting…</T> : <T>Export</T>}
        </Button>
      )}
      {canManageBundle && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => importInputRef.current?.click()}
        >
          {bundleAction === "import" ? <Spinner aria-hidden /> : <UploadIcon />}
          {bundleAction === "import" ? <T>Importing…</T> : <T>Import</T>}
        </Button>
      )}
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={busy}
        onClick={(event) => {
          event.currentTarget.form?.querySelector<HTMLInputElement>("input[required]")?.focus();
          setCreating(true);
          setNicknameDraft(undefined);
          setDraft({
            name: "",
            address: profile.address,
            personality: "",
            style: "",
            background: "",
            instructions: "",
          });
        }}
      >
        <PlusIcon />
        <T>New character</T>
      </Button>
    </div>
  );

  return (
    <PortraitContext value={portraits}>
      <SettingsPageContainer width="readable" className="gap-6">
        <div
          data-companion-header-surface=""
          className="flex flex-wrap items-center gap-4 rounded-xl border border-border/70 p-4"
        >
          <div className="shrink-0 rounded-full bg-background/85 ring-1 ring-border/70">
            <Face name={profile.name} action="idle" size={56} animate />
          </div>
          <div className="min-w-0 flex-1 space-y-0.5">
            <h1 className="text-base">
              <CompanionPicker environmentId={environmentId} disabled={busy || dirty} />
            </h1>
            <p className="truncate text-xs text-muted-foreground">
              {!enabled ? (
                <T>Companion is off on this environment.</T>
              ) : profile.address ? (
                gt`Calls you ${{ address: profile.address }}`
              ) : (
                <T>Give your agent a portrait and a speaking style across projects.</T>
              )}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="xs"
              variant="outline"
              render={<Link to="/settings/access" hash="companion-sync" />}
            >
              <CloudIcon className="size-3.5" />
              <T>Sync across hosts</T>
            </Button>
            <label className="flex shrink-0 cursor-pointer items-center gap-2.5 text-sm font-medium text-foreground">
              <span>
                <T>Enable companion</T>
              </span>
              <Switch
                checked={enabled}
                disabled={!canWrite || busy}
                onCheckedChange={(enabled) => save({ type: "enable", enabled })}
              />
            </label>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <ToggleGroup
            aria-label={gt`Companion sections`}
            variant="segmented"
            className="max-w-full flex-wrap"
            value={[activeTab]}
            onValueChange={(next) => {
              const selected = next[0];
              if (
                selected === "profile" ||
                selected === "appearance" ||
                selected === "journal" ||
                selected === "relationships"
              ) {
                onTabChange(selected);
              }
            }}
          >
            <Toggle value="profile">
              <FingerprintIcon className="size-3.5" />
              <T>Profile</T>
            </Toggle>
            <Toggle value="appearance" disabled={creating}>
              <ImagesIcon className="size-3.5" />
              <T>Portraits and layout</T>
            </Toggle>
            {canViewTeam && (
              <Toggle value="relationships" disabled={creating}>
                <T>Relationships</T>
              </Toggle>
            )}
            {canViewJournal && (
              <Toggle value="journal" disabled={creating}>
                <BookHeartIcon className="size-3.5" />
                <T>Memories and diary</T>
              </Toggle>
            )}
          </ToggleGroup>
        </div>

        {activeTab === "relationships" ? (
          <Relationships
            key={environmentId}
            environmentId={environmentId}
            subagentPersonaEnabled={subagentPersonaEnabled}
            canWrite={canWrite}
            saving={busy}
            onSubagentPersonaChange={(enabled) =>
              save({ type: "setSubagentPersonaEnabled", enabled })
            }
          />
        ) : activeTab === "profile" ? (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              saveProfile();
            }}
          >
            <SettingsSection
              id="companion-profile"
              title={creating ? gt`New character` : gt`Profile`}
              headerAction={canWrite && profileActions}
              description={gt`Applies to your conversations across projects on this environment. Profile details are sent to the selected model.`}
            >
              <input
                ref={importInputRef}
                type="file"
                hidden
                accept=".zip,application/zip"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file) importCharacter(file);
                }}
              />
              <div className="space-y-4 p-3 sm:p-4">
                <ProfileFields
                  environmentId={environmentId}
                  draft={draft}
                  setDraft={setDraft}
                  nickname={team ? nickname : undefined}
                  onNicknameChange={setNicknameDraft}
                  canWrite={canWrite}
                  pending={pending || bundleAction !== null}
                  canGenerate={canViewJournal}
                  generationStartedAt={generationStartedAt}
                  setGenerationStartedAt={setGenerationStartedAt}
                />
                {canWrite && dirty && (
                  <div className="border-t border-border/60 pt-3">{saveActions}</div>
                )}
              </div>
            </SettingsSection>
          </form>
        ) : (
          <AppearanceEditor name={profile.name} />
        )}
      </SettingsPageContainer>
    </PortraitContext>
  );
}
