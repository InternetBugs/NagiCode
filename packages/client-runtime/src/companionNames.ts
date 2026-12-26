import {
  activeCompanionId,
  companionAddress,
  companionRole,
  isBuiltInCompanionId,
  type CompanionCharacter,
  type CompanionRelationship,
  type CompanionTeam,
  type CompanionTeamCommand,
  type ServerSettings,
} from "@t3tools/contracts";
import { msg } from "gt-i18n";

export function customCompanions(
  settings: Pick<ServerSettings, "companion" | "companionLibrary"> | null | undefined,
): ReadonlyArray<{ readonly id: string; readonly profile: CompanionCharacter }> {
  if (!settings) return [];
  const entries: Array<{ readonly id: string; readonly profile: CompanionCharacter }> = [
    ...(settings.companionLibrary?.inactive ?? []),
  ];
  const activeId = activeCompanionId(settings);
  if (settings.companion && !isBuiltInCompanionId(activeId)) {
    const {
      enabled: _enabled,
      subagentPersonaEnabled: _subagentPersonaEnabled,
      ...profile
    } = settings.companion;
    entries.push({ id: activeId, profile });
  }
  return entries.sort((left, right) => left.profile.name.localeCompare(right.profile.name));
}

export function companionBundleFileName(name: string): string {
  const sanitized = Array.from(name.trim(), (char) => {
    const code = char.codePointAt(0)!;
    if (code < 32 || (code >= 127 && code <= 159) || '\\/:*?"<>|'.includes(char)) {
      return "-";
    }
    return char;
  })
    .join("")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return `${sanitized || "companion"}.companion.zip`;
}

export function companionNicknameFields(
  team: CompanionTeam,
  roster: ReadonlyMap<string, CompanionCharacter>,
) {
  return [...roster].map(([id, { name }]) => {
    const role = companionRole(team, id);
    return {
      key: id,
      title: msg`Default nickname for ${{ name }}`,
      value: role.nickname ?? "",
      fallback: name,
      save: (nickname: string): CompanionTeamCommand => ({
        type: "role",
        role: { ...role, nickname },
        revision: team.revision,
      }),
    };
  });
}

export function companionNameFields(
  team: CompanionTeam,
  relationship: CompanionRelationship,
  roster: ReadonlyMap<string, CompanionCharacter>,
) {
  return (["first", "second"] as const).map((side) => {
    const view = relationship[side];
    const { id } = side === "first" ? relationship.second : relationship.first;
    const speaker = roster.get(view.id)!.name;
    const peer = roster.get(id)!.name;
    return {
      key: view.id + "/" + id,
      title: msg`What ${{ speaker }} calls ${{ peer }}`,
      value: view.nickname,
      fallback: companionAddress(team, { id, name: peer }),
      save: (nickname: string): CompanionTeamCommand => ({
        type: "save",
        relationship: { ...relationship, [side]: { ...view, nickname } },
        revision: team.revision,
      }),
    };
  });
}
