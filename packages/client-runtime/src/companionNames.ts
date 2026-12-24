import {
  companionAddress,
  companionRole,
  type CompanionCharacter,
  type CompanionRelationship,
  type CompanionTeam,
  type CompanionTeamCommand,
} from "@t3tools/contracts";
import { msg } from "gt-i18n";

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
