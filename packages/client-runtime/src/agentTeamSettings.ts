import {
  AgentTeamSettings,
  companionRoster,
  type EnvironmentId,
  type ModelSelection,
  type ServerSettings,
} from "@t3tools/contracts";
import * as Equal from "effect/Equal";
import * as Schema from "effect/Schema";
import { msg, type M } from "gt-i18n";

const roles = {
  lead: msg("Lead coordinator"),
  implementation: msg("Implementation"),
  research: msg("Research"),
  review: msg("Review"),
  test: msg("Testing"),
  design: msg("Design"),
  general: msg("General"),
};

const limits = {
  concurrency: msg("Default concurrency (1–100)"),
  environmentLimit: msg("Concurrent tasks per environment"),
  checkAfterMinutes: msg("Check progress after (minutes)"),
  recoverAfterMinutes: msg("Recover stalled tasks after (minutes)"),
  retries: msg("Retries (0–10)"),
  maxTokens: msg("Token limit"),
  maxCost: msg("Cost limit (USD)"),
  maxMinutes: msg("Time limit (minutes)"),
  maxTasks: msg("Task limit"),
};

export const teamStrategies = {
  merge: msg("Merge"),
  squash: msg("Squash"),
  rebase: msg("Rebase"),
};

type Preset = AgentTeamSettings["presets"][number];
type Limit = keyof typeof limits;
type Strategy = AgentTeamSettings["strategy"];

export interface AgentTeamDraft {
  readonly base: AgentTeamSettings;
  readonly settings: AgentTeamSettings;
  readonly numbers: Partial<Record<Limit, string>>;
}

type Field = { readonly key: string; readonly label: string } & (
  | { kind: "toggle"; value: boolean; change: (value: boolean) => void }
  | { kind: "strategy"; value: Strategy; change: (value: Strategy) => void }
  | {
      kind: "text";
      value: string;
      hint?: string;
      numeric?: "decimal" | "integer";
      change: (value: string) => void;
    }
  | { kind: "action"; remove: boolean; run: () => void }
  | {
      kind: "model";
      value: ModelSelection | null;
      addFallback: boolean;
      change: (value: ModelSelection | null) => void;
    }
);

export type AgentTeamField = Field;

interface Section {
  key: string;
  title: string;
  fields: Field[];
}

const validSettings = Schema.is(AgentTeamSettings);

function validationError(settings: AgentTeamSettings, m: M) {
  if (settings.checkAfterMinutes >= settings.recoverAfterMinutes) {
    return m(msg("Recovery must start after the progress check."));
  }
  const names = settings.presets.map((preset) => preset.name.trim());
  if (names.includes("") || new Set(names).size !== names.length) {
    return m(msg("Give each preset a unique name."));
  }
  if (!validSettings(settings)) {
    return m(msg("Check the limits. Use positive whole numbers except for cost and retries."));
  }
  return null;
}

function setEntry<A>(record: Readonly<Record<string, A>>, key: string, value: NoInfer<A> | null) {
  const next = { ...record };
  if (value === null) delete next[key];
  else next[key] = value;
  return next;
}

function toggle<T>(items: readonly T[], id: T, enabled: boolean) {
  return enabled ? [...items, id] : items.filter((item) => item !== id);
}

function modelFields(
  models: Preset["models"],
  update: (models: Preset["models"]) => void,
  m: M,
  fallback?: {
    models: AgentTeamSettings["fallbacks"];
    update: (models: AgentTeamSettings["fallbacks"]) => void;
  },
): Field[] {
  const fields: Field[] = [];
  for (const [role, title] of Object.entries(roles)) {
    const label = m(title);
    fields.push({
      key: role,
      kind: "model",
      label,
      addFallback: false,
      value: models[role] ?? null,
      change: (value) => update(setEntry(models, role, value)),
    });
    if (!fallback) continue;
    const choices = fallback.models[role] ?? [];
    for (const [index, value] of [...choices, null].entries()) {
      fields.push({
        key: role + index,
        kind: "model",
        label: value ? m(msg`Fallback ${{ number: index + 1 }}`) : m(msg("Add fallback")),
        addFallback: !value,
        value,
        change: (selection) => {
          const next = [...choices];
          if (selection) next[index] = selection;
          else next.splice(index, 1);
          fallback.update(setEntry(fallback.models, role, next.length ? next : null));
        },
      });
    }
  }
  return fields;
}

function presetFields(
  preset: Preset,
  roster: ReturnType<typeof companionRoster>,
  update: (patch: Partial<Preset>) => void,
  remove: () => void,
  m: M,
): Field[] {
  const fields: Field[] = [
    {
      key: "name",
      kind: "text",
      label: m(msg("Preset name")),
      value: preset.name,
      change: (name) => update({ name }),
    },
    {
      key: "concurrency",
      kind: "text",
      label: m(msg("Concurrency (1–100)")),
      numeric: "integer",
      value: Number.isNaN(preset.concurrency) ? "" : String(preset.concurrency),
      change: (value) => update({ concurrency: value.trim() ? Number(value) : Number.NaN }),
    },
  ];
  for (const id of new Set([...roster.keys(), ...preset.members])) {
    const name = roster.get(id)?.name ?? id;
    const member = preset.members.includes(id);
    fields.push({
      key: "member-" + id,
      kind: "toggle",
      label: name,
      value: member,
      change: (enabled) =>
        update({
          members: toggle(preset.members, id, enabled),
          roles: enabled ? preset.roles : setEntry(preset.roles, id, null),
        }),
    });
    if (member) {
      fields.push({
        key: "role-" + id,
        kind: "text",
        label: m(msg`Role for ${{ name }}`),
        value: preset.roles[id] ?? "",
        change: (role) => update({ roles: setEntry(preset.roles, id, role.trim() ? role : null) }),
      });
    }
  }
  return [
    ...fields,
    ...modelFields(preset.models, (models) => update({ models }), m),
    { key: "remove", kind: "action", label: m(msg("Remove preset")), remove: true, run: remove },
  ];
}

export function agentTeamForm(
  live: AgentTeamSettings,
  draft: AgentTeamDraft | null,
  setDraft: (draft: AgentTeamDraft) => void,
  links: ReadonlyMap<EnvironmentId, string>,
  server: Pick<ServerSettings, "companion" | "companionLibrary"> | null,
  m: M,
) {
  const base = draft?.base ?? live;
  const settings = draft?.settings ?? live;
  const numbers = draft?.numbers ?? {};
  const update = (patch: Partial<AgentTeamSettings>, raw = numbers) =>
    setDraft({ base, settings: { ...settings, ...patch }, numbers: raw });
  const numberField = (key: Limit, optional = false): Field => ({
    key,
    kind: "text",
    label: m(limits[key]),
    numeric: key === "maxCost" ? "decimal" : "integer",
    value: numbers[key] ?? String(settings[key] ?? ""),
    ...(optional ? { hint: m(msg("Unlimited")) } : {}),
    change: (text) => {
      const value = text.trim() ? Number(text.replace(",", ".")) : optional ? null : Number.NaN;
      update({ [key]: value }, { ...numbers, [key]: text });
    },
  });
  const sections: Section[] = [
    {
      key: "agent-team",
      title: m(msg("Execution")),
      fields: [
        numberField("concurrency"),
        numberField("environmentLimit", true),
        {
          key: "strategy",
          kind: "strategy",
          label: m(msg("Merge strategy")),
          value: settings.strategy,
          change: (strategy) => update({ strategy }),
        },
        {
          key: "cleanup",
          kind: "toggle",
          label: m(msg("Automatically clean up worktrees")),
          value: settings.cleanup,
          change: (cleanup) => update({ cleanup }),
        },
        {
          key: "notifications",
          kind: "toggle",
          label: m(msg("Notifications")),
          value: settings.notifications,
          change: (notifications) => update({ notifications }),
        },
      ],
    },
    {
      key: "recovery",
      title: m(msg("Timeouts and retries")),
      fields: [
        numberField("checkAfterMinutes"),
        numberField("recoverAfterMinutes"),
        numberField("retries"),
      ],
    },
    {
      key: "budgets",
      title: m(msg("Team budgets")),
      fields: [
        numberField("maxTokens", true),
        numberField("maxCost", true),
        numberField("maxMinutes", true),
        numberField("maxTasks", true),
      ],
    },
    {
      key: "links",
      title: m(msg("Allowed linked environments")),
      fields: Array.from(
        new Set([...links.keys(), ...settings.remoteEnvironments]),
        (id): Field => ({
          key: id,
          kind: "toggle",
          label: links.get(id) ?? id,
          value: settings.remoteEnvironments.includes(id),
          change: (enabled) =>
            update({ remoteEnvironments: toggle(settings.remoteEnvironments, id, enabled) }),
        }),
      ),
    },
    {
      key: "models",
      title: m(msg("Models by role and retry order")),
      fields: modelFields(settings.models, (models) => update({ models }), m, {
        models: settings.fallbacks,
        update: (fallbacks) => update({ fallbacks }),
      }),
    },
  ];
  const roster = companionRoster(server ?? { companion: null, companionLibrary: null });
  for (const [index, preset] of settings.presets.entries()) {
    sections.push({
      key: "preset-" + index,
      title: preset.name || m(msg("New preset")),
      fields: presetFields(
        preset,
        roster,
        (patch) => {
          const presets = [...settings.presets];
          presets[index] = { ...preset, ...patch };
          update({ presets });
        },
        () => update({ presets: settings.presets.filter((_, i) => i !== index) }),
        m,
      ),
    });
  }
  sections.push({
    key: "presets",
    title: m(msg("Team presets")),
    fields: [
      {
        key: "add",
        kind: "action",
        label: m(msg("Add preset")),
        remove: false,
        run: () =>
          update({
            presets: [
              ...settings.presets,
              {
                name: "",
                members: [],
                roles: {},
                models: {},
                concurrency: settings.concurrency,
              },
            ],
          }),
      },
    ],
  });
  const conflict = draft && !Equal.equals(base, live) && !Equal.equals(settings, live);
  const error = conflict
    ? m(msg("Settings changed elsewhere. Discard your edits to load the latest settings."))
    : validationError(settings, m);
  return { sections, settings, error };
}
