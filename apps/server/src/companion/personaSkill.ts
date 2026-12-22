import type {
  OrchestrationV2AppThread,
  ServerProvider,
  ServerProviderSkill,
  ServerSettings,
} from "@t3tools/contracts";
import { isSkillDisabled } from "@t3tools/shared/agentTools";
import { SKILL_MENTION_PATTERN } from "@t3tools/shared/composerInlineTokens";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import { resolveAgentTools } from "../mcp/resolveAgentTools.ts";

declare const __NAGICODE_PERSONA_SKILL__: string | undefined;
const bundled =
  typeof __NAGICODE_PERSONA_SKILL__ === "undefined" ? undefined : __NAGICODE_PERSONA_SKILL__;
const name = "nagicode-persona";
const sourcePath = Effect.map(Path.Path, (path) =>
  path.resolve(import.meta.dirname, "../../../../skills", name, "SKILL.md"),
);

export const readPersonaSkill = Effect.gen(function* () {
  if (bundled !== undefined) return bundled;
  return yield* (yield* FileSystem.FileSystem).readFileString(yield* sourcePath);
});

// The skill chip opens a file on the server, including when the server is a single executable.
export const personaSkill = Effect.gen(function* () {
  let path = yield* sourcePath;
  if (bundled !== undefined) {
    const fs = yield* FileSystem.FileSystem;
    const directory = yield* fs.makeTempDirectoryScoped({ prefix: "nagicode-persona-" });
    path = (yield* Path.Path).join(directory, "SKILL.md");
    yield* fs.writeFileString(path, bundled);
  }
  return {
    name,
    path,
    description: "Design your NagiCode persona and generate still or animated portraits.",
    scope: "system",
    enabled: true,
  } satisfies ServerProviderSkill;
}).pipe(Effect.orElseSucceed(() => undefined));

export function makePersonaSkillCatalog(skill: ServerProviderSkill | undefined) {
  if (!skill?.enabled) return (providers: readonly ServerProvider[]) => providers;
  // Machine catalog digests are cached by skill array identity across status updates.
  const catalogs = new WeakMap<ServerProvider["skills"], ServerProvider["skills"]>();
  const append = (skills: ServerProvider["skills"]) => {
    const cached = catalogs.get(skills);
    if (cached) return cached;
    const next = skills.some((entry) => entry.name.toLowerCase() === name)
      ? skills
      : [...skills, skill];
    catalogs.set(skills, next);
    return next;
  };
  return (providers: readonly ServerProvider[]) =>
    providers.map((provider) => ({
      ...provider,
      skills: append(provider.skills),
      ...(provider.workspaceSnapshots && {
        workspaceSnapshots: provider.workspaceSnapshots.map((snapshot) => ({
          ...snapshot,
          skills: append(snapshot.skills),
        })),
      }),
    }));
}

export function invokesPersonaSkill(
  text: string,
  settings: ServerSettings,
  thread: Pick<OrchestrationV2AppThread, "projectId" | "toolOverrides">,
) {
  if (
    !text.includes(name) ||
    !text.matchAll(SKILL_MENTION_PATTERN).some((match) => match[2] === name)
  ) {
    return false;
  }
  const tools = resolveAgentTools(settings, thread.projectId, thread.toolOverrides);
  return !isSkillDisabled(tools.disabledSkills, name);
}
