import { useAtomValue } from "@effect/atom-react";
import {
  activeCompanionId,
  companionAddress,
  companionRelationship,
  companionRole,
  companionRoster,
  sameCompanionPair,
  type CompanionRole,
  type CompanionRelationship,
  type CompanionTeamCommand,
  type EnvironmentId,
} from "@t3tools/contracts";
import { AsyncResult } from "effect/reactivity";
import { T, useGT } from "gt-react";
import { useState } from "react";
import { useEnvironmentSettings } from "~/hooks/useSettings";
import { useEnvironmentProviders } from "~/state/environments";
import { serverEnvironment, EMPTY_SERVER_PROVIDERS } from "~/state/server";
import { providerInstanceEntriesFor } from "~/providerInstances";
import { getCustomModelOptionsByInstance } from "~/modelSelection";
import { ProviderModelPicker } from "../chat/ProviderModelPicker";
import { SettingsSection } from "../settings/settingsLayout";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Textarea } from "../ui/textarea";
import { Switch } from "../ui/switch";
import { Select, SelectTrigger, SelectItem, SelectPopup, SelectValue } from "../ui/select";
import { sendTeamCommand, TeamFace } from "./Team";
import { toastManager } from "../ui/toast";

export function Relationships({
  environmentId,
  subagentPersonaEnabled,
  canWrite,
  saving,
  onSubagentPersonaChange,
}: {
  environmentId: EnvironmentId;
  subagentPersonaEnabled: boolean;
  canWrite: boolean;
  saving: boolean;
  onSubagentPersonaChange: (enabled: boolean) => void;
}) {
  const gt = useGT();
  const settings = useEnvironmentSettings(environmentId);
  const providers = useEnvironmentProviders().get(environmentId) ?? EMPTY_SERVER_PROVIDERS;
  const result = useAtomValue(serverEnvironment.companionTeam(environmentId)(null));
  const team = AsyncResult.getOrElse(result, () => null);
  const roster = companionRoster(settings);
  const [pair, setPair] = useState<readonly [string, string]>();
  const [draft, setDraft] = useState<CompanionRelationship>();
  const [roleDraft, setRole] = useState<CompanionRole>();
  const [busy, setBusy] = useState(false);
  const first = pair && roster.has(pair[0]) ? pair[0] : activeCompanionId(settings);
  const second =
    pair && roster.has(pair[1]) && pair[1] !== first
      ? pair[1]
      : [...roster.keys()].find((id) => id !== first);
  if (AsyncResult.isFailure(result))
    return (
      <p role="alert">
        <T>Could not load relationships.</T>
      </p>
    );
  if (!team || !second) return null;
  const save = async (command: CompanionTeamCommand) => {
    setBusy(true);
    try {
      await sendTeamCommand(environmentId, command);
      if (command.type === "save" || command.type === "reset") setDraft(undefined);
      if (command.type === "role") setRole(undefined);
      toastManager.add({ type: "success", title: gt`Saved` });
    } catch {
      toastManager.add({
        type: "error",
        title: gt`Could not save changes. Refresh and try again.`,
      });
    } finally {
      setBusy(false);
    }
  };
  const relationship = draft ?? companionRelationship(team, first, second);
  const labels = {
    friends: gt`Friends`,
    close: gt`More than friends`,
    partners: gt`Partners`,
    custom: gt`Custom`,
  };
  const limits = {
    free: gt`Unrestricted`,
    close: labels.close,
    partners: labels.partners,
    custom: labels.custom,
  };
  const revision = team.revision;
  const actors = [...roster].map(([id, p]) => ({ id, name: p.name }));
  const same = (a: string, b: string) => sameCompanionPair(first, second, a, b);
  const recent = team.assignments.filter((a) => same(a.lead.id, a.helper.id));
  const history = team.history.filter((event) => same(event.firstId, event.secondId));
  const patch = (changes: Partial<CompanionRelationship>) =>
    setDraft({ ...relationship, ...changes });
  const dirty = !!draft || !!roleDraft;
  const locked = !subagentPersonaEnabled;
  return (
    <div className="space-y-5 text-sm">
      <SettingsSection
        title={gt`Enable subagent personas`}
        id="companion-subagent-personas"
        hideTitle
      >
        <div className="flex items-center justify-between gap-2 p-4">
          <T>Enable subagent personas</T>
          <Switch
            aria-label={gt`Enable subagent personas`}
            checked={subagentPersonaEnabled}
            disabled={!canWrite || saving || busy}
            onCheckedChange={onSubagentPersonaChange}
          />
        </div>
      </SettingsSection>
      <SettingsSection
        title={gt`Relationships`}
        id="companion-relationships"
        inert={locked || undefined}
        className={locked ? "opacity-50" : undefined}
      >
        <div className="space-y-4 p-4">
          <div className="flex items-center justify-between gap-2">
            <T>Allow private conversations</T>
            <Switch
              aria-label={gt`Allow private conversations`}
              checked={team.privateChat}
              disabled={busy}
              onCheckedChange={(enabled) => void save({ type: "privacy", enabled, revision })}
            />
          </div>
          <div className="grid max-h-52 gap-1 overflow-y-auto scrollbar-gutter-both sm:grid-cols-2">
            {actors.flatMap((actor, i) =>
              actors.slice(i + 1).map((peer) => {
                const rel = companionRelationship(team, actor.id, peer.id);
                const selected = same(actor.id, peer.id);
                return (
                  <button
                    type="button"
                    key={actor.id + "/" + peer.id}
                    disabled={busy || dirty}
                    aria-pressed={selected}
                    className="flex min-w-0 items-center gap-2 rounded-lg border border-border/60 px-3 py-2 text-left hover:bg-accent aria-pressed:border-primary/60 aria-pressed:bg-accent"
                    onClick={() => setPair([actor.id, peer.id])}
                  >
                    <TeamFace environmentId={environmentId} author={actor} />
                    <span className="truncate">{actor.name}</span>
                    <span className="mx-auto shrink-0 text-xs text-muted-foreground">
                      {labels[rel.kind]}
                    </span>
                    <span className="truncate">{peer.name}</span>
                    <TeamFace environmentId={environmentId} author={peer} />
                  </button>
                );
              }),
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Select
              value={relationship.kind}
              onValueChange={(kind) => {
                if (kind) patch({ kind });
              }}
            >
              <SelectTrigger aria-label={gt`Relationship`}>
                <SelectValue>{labels[relationship.kind]}</SelectValue>
              </SelectTrigger>
              <SelectPopup>
                {Object.entries(labels).map(([id, label]) => (
                  <SelectItem key={id} value={id}>
                    {label}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
            <div className="flex items-center gap-2">
              <Switch
                aria-label={gt`Natural development`}
                checked={relationship.natural}
                onCheckedChange={(natural) => patch({ natural })}
              />
              {relationship.natural ? gt`Natural development` : gt`Fixed relationship`}
            </div>
          </div>
          {relationship.natural ? (
            <div className="flex flex-wrap items-center gap-3">
              <span>
                <T>Relationship limit</T>
              </span>
              <Select
                value={relationship.limit}
                onValueChange={(limit) => {
                  if (limit) patch({ limit });
                }}
              >
                <SelectTrigger>
                  <SelectValue>{limits[relationship.limit]}</SelectValue>
                </SelectTrigger>
                <SelectPopup>
                  {Object.entries(limits).map(([id, label]) => (
                    <SelectItem key={id} value={id}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
              {relationship.limit === "custom" && (
                <Input
                  placeholder={gt`Custom limit`}
                  value={relationship.boundary}
                  maxLength={500}
                  onChange={(event) => patch({ boundary: event.target.value })}
                />
              )}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              <T>Only you can change this relationship, its scores and private impressions.</T>
            </p>
          )}
          <Textarea
            placeholder={gt`Describe their relationship`}
            maxLength={500}
            value={relationship.description}
            onChange={(e) => patch({ description: e.target.value })}
          />
          <div className="flex items-center justify-between gap-2">
            <T>Private conversations for this pair</T>
            <Switch
              aria-label={gt`Private conversations for this pair`}
              disabled={!team.privateChat}
              checked={team.privateChat && relationship.privateChat}
              onCheckedChange={(privateChat) => patch({ privateChat })}
            />
          </div>
          <p className="text-xs text-muted-foreground">
            <T>Leave a name blank to use the other companion’s default nickname or full name.</T>
          </p>
          <div className="grid gap-5 sm:grid-cols-2">
            {(["first", "second"] as const).map((side) => {
              const person = relationship[side];
              const id = person.id;
              const other = side === "first" ? second : first;
              const speaker = roster.get(id)!.name;
              const peer = roster.get(other)!.name;
              const edit = (changes: Partial<typeof person>) =>
                patch({ [side]: { ...person, ...changes } });
              return (
                <div className="min-w-0 space-y-3" key={id}>
                  <label className="grid gap-2">
                    <span className="flex items-center gap-2 font-medium wrap-anywhere">
                      <TeamFace environmentId={environmentId} author={{ id, name: speaker }} />
                      {gt`What ${{ speaker }} calls ${{ peer }}`}
                    </span>
                    <Input
                      placeholder={companionAddress(team, { id: other, name: peer })}
                      maxLength={60}
                      disabled={busy}
                      value={person.nickname}
                      onChange={(e) => edit({ nickname: e.target.value })}
                    />
                  </label>
                  <Textarea
                    placeholder={gt`Private impression`}
                    maxLength={500}
                    value={person.impression}
                    onChange={(e) => edit({ impression: e.target.value })}
                  />
                  {(
                    [
                      ["affection", gt`Affection`],
                      ["trust", gt`Trust`],
                      ["intimacy", gt`Intimacy`],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="flex items-center justify-between gap-3 text-xs">
                      {label}
                      <span className="w-20">
                        <Input
                          type="number"
                          min={0}
                          max={100}
                          value={person[key]}
                          onChange={(e) =>
                            edit({
                              [key]: Math.max(0, Math.min(100, Math.trunc(Number(e.target.value)))),
                            })
                          }
                        />
                      </span>
                    </label>
                  ))}
                </div>
              );
            })}
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() =>
                void save({ type: "reset", firstId: first, secondId: second, revision })
              }
            >
              <T>Reset relationship</T>
            </Button>
            {draft && (
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => setDraft(undefined)}
              >
                <T>Cancel</T>
              </Button>
            )}
            <Button
              size="sm"
              disabled={busy || !draft}
              onClick={() => void save({ type: "save", relationship, revision })}
            >
              <T>Save</T>
            </Button>
          </div>
        </div>
      </SettingsSection>
      <SettingsSection
        title={gt`Expertise and models`}
        id="companion-roles"
        inert={locked || undefined}
        className={locked ? "opacity-50" : undefined}
      >
        {[first, second].map((id) => {
          const name = roster.get(id)!.name;
          const role = roleDraft?.id === id ? roleDraft : companionRole(team, id);
          const selection =
            role.model ?? settings.defaultModelSelection ?? settings.textGenerationModelSelection;
          const disabled = busy || (!!roleDraft && roleDraft.id !== id);
          return (
            <div key={id} className="space-y-2 border-b border-border/50 p-4 last:border-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong>{name}</strong>
                <div className="flex items-center gap-2">
                  <ProviderModelPicker
                    environmentId={environmentId}
                    activeInstanceId={selection.instanceId}
                    model={selection.model}
                    lockedProvider={null}
                    instanceEntries={providerInstanceEntriesFor(providers, settings, null)}
                    modelOptionsByInstance={getCustomModelOptionsByInstance(
                      settings,
                      providers,
                      selection.instanceId,
                      selection.model,
                    )}
                    {...(!role.model && { triggerLabel: gt`Automatic` })}
                    onInstanceModelChange={(instanceId, model) => {
                      if (!disabled) setRole({ ...role, model: { instanceId, model } });
                    }}
                  />
                  {role.model && (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={disabled}
                      onClick={() => setRole({ ...role, model: null })}
                    >
                      <T>Reset</T>
                    </Button>
                  )}
                </div>
              </div>
              <Input
                disabled={disabled}
                placeholder={gt`Areas of expertise`}
                maxLength={500}
                value={role.expertise}
                onChange={(e) => setRole({ ...role, expertise: e.target.value })}
              />
              {roleDraft?.id === id && (
                <div className="flex justify-end gap-2">
                  <Button size="sm" variant="ghost" onClick={() => setRole(undefined)}>
                    <T>Cancel</T>
                  </Button>
                  <Button
                    size="sm"
                    disabled={busy}
                    onClick={() => void save({ type: "role", role, revision })}
                  >
                    <T>Save</T>
                  </Button>
                </div>
              )}
            </div>
          );
        })}
      </SettingsSection>
      <SettingsSection
        title={gt`Shared memories`}
        id="companion-shared"
        inert={locked || undefined}
        className={locked ? "opacity-50" : undefined}
      >
        <div className="space-y-3 p-4">
          {!recent.length && (
            <p className="text-muted-foreground">
              <T>No shared tasks yet.</T>
            </p>
          )}
          {recent.toReversed().map((task) => (
            <details key={task.threadId + task.id}>
              <summary className="cursor-pointer wrap-anywhere">
                {new Date(task.at).toLocaleDateString()} · {task.title}
              </summary>
              {task.lines
                .filter((l) => l.kind !== "private")
                .map((line) => (
                  <p key={line.at + "/" + line.kind} className="my-2 wrap-anywhere">
                    <strong>{line.author?.name}</strong> {line.text}
                  </p>
                ))}
              {task.lines.some((l) => l.kind === "private") && (
                <details className="my-2">
                  <summary>
                    <T>Private conversation</T>
                  </summary>
                  {task.lines
                    .filter((l) => l.kind === "private")
                    .map((line) => (
                      <p key={line.at + "/" + line.author?.id}>
                        <strong>{line.author?.name}</strong> {line.text}
                      </p>
                    ))}
                </details>
              )}
              {task.settled && (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() =>
                    void save({
                      type: "forget",
                      threadId: task.threadId,
                      assignmentId: task.id,
                      revision,
                    })
                  }
                >
                  <T>Forget</T>
                </Button>
              )}
            </details>
          ))}
          <details>
            <summary className="cursor-pointer font-medium">
              <T>Relationship history</T>
            </summary>
            {history.toReversed().map((event) => (
              <p key={event.id} className="mt-2 wrap-anywhere text-xs">
                {new Date(event.at).toLocaleString()} · {labels[event.relationship.kind]} ·{" "}
                {event.reason === "manual"
                  ? gt`Edited`
                  : event.reason === "reset"
                    ? gt`Reset`
                    : event.reason}
              </p>
            ))}
          </details>
        </div>
      </SettingsSection>
    </div>
  );
}
