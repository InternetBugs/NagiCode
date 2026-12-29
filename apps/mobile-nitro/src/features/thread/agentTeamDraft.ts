import { AgentTeamMember, type ScopedThreadRef } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { Atom, type AtomRegistry } from "effect/reactivity";

export const AgentTeamDraft = Schema.Struct({
  concurrency: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 100 })),
  preset: Schema.NullOr(Schema.String),
  includeChanges: Schema.optionalKey(Schema.Boolean),
  members: Schema.optionalKey(Schema.Array(AgentTeamMember)),
});
export type AgentTeamDraft = typeof AgentTeamDraft.Type;

const drafts = Atom.family((_key: string) =>
  Atom.make<AgentTeamDraft | null>(null).pipe(Atom.setIdleTTL("30 minutes")),
);

export function agentTeamDraftAtom({ environmentId, threadId }: ScopedThreadRef) {
  return drafts(JSON.stringify([environmentId, threadId]));
}

export function queuedAgentTeam(registry: AtomRegistry.AtomRegistry, ref: ScopedThreadRef) {
  const agentTeam = registry.get(agentTeamDraftAtom(ref));
  return agentTeam ? { agentTeam } : {};
}
