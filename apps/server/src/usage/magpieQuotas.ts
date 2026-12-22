import { type HttpQuotaAccount, TrimmedNonEmptyString } from "@t3tools/contracts";
import * as Schema from "effect/Schema";

const MagpieWindow = Schema.Struct({
  name: TrimmedNonEmptyString,
  used: Schema.optional(Schema.Finite),
  remaining: Schema.optional(Schema.Finite),
  resetsAt: Schema.optional(Schema.String),
  unlimited: Schema.optional(Schema.Boolean),
  display: Schema.optional(Schema.String),
});

export const MagpieQuotas = Schema.Struct({
  object: Schema.Literal("list"),
  data: Schema.Array(
    Schema.Struct({
      provider: TrimmedNonEmptyString,
      name: TrimmedNonEmptyString,
      user: Schema.optional(Schema.String),
      plan: Schema.optional(Schema.String),
      balance: Schema.optional(Schema.String),
      windows: Schema.NullOr(Schema.Array(MagpieWindow)),
      error: Schema.optional(Schema.String),
    }),
  ),
});

function windowPeriod(name: string) {
  switch (name.toLowerCase()) {
    case "5 hours":
      return { kind: "session", windowDurationMins: 300 } as const;
    case "7 days":
      return { kind: "weekly", windowDurationMins: 10080 } as const;
    default:
      return { kind: /\bmonth$/i.test(name) ? "monthly" : "other" } as const;
  }
}

export function magpieQuotaAccounts({ data }: typeof MagpieQuotas.Type) {
  const accounts: Array<typeof HttpQuotaAccount.Type> = [];
  const groups = Map.groupBy(data, (entry) => entry.provider);
  for (const [provider, entries] of groups) {
    // Magpie can reorder accounts as they serve requests. Keep their numbers stable without
    // sending logins or gateway key fragments to clients.
    entries.sort((a, b) => (a.user ?? "").localeCompare(b.user ?? ""));
    for (const [index, entry] of entries.entries()) {
      const windows: Array<(typeof HttpQuotaAccount.Type)["windows"][number]> = [];
      const notes: string[] = [];
      for (const window of entry.windows ?? []) {
        // Text-only cards (including unlimited plans) also report a placeholder 0% used.
        const display = window.unlimited ? "∞" : window.display?.trim();
        if (display) {
          notes.push(`${window.name} ${display}`);
          continue;
        }
        const used =
          window.used ?? (window.remaining === undefined ? null : 100 - window.remaining);
        if (used === null) continue;
        windows.push({
          id: window.name,
          label: window.name,
          ...windowPeriod(window.name),
          usedPercent: Math.min(100, Math.max(0, used)),
          ...(window.resetsAt && Number.isFinite(Date.parse(window.resetsAt))
            ? { resetsAt: window.resetsAt }
            : {}),
        });
      }
      if (entry.balance?.trim()) notes.push(entry.balance.trim());
      if (!windows.length && !notes.length) continue;
      const name = entries.length > 1 ? `#${index + 1} ${entry.name}` : entry.name;
      const plan = entry.plan?.trim();
      const showPlan = plan && !notes.some((note) => note.startsWith(plan + " "));
      const label = [name, showPlan && plan, ...notes].filter(Boolean).join(" · ");
      accounts.push({
        id: `${provider}:${index}`,
        label,
        ...(windows.length ? { pool: { id: provider, label: entry.name } } : {}),
        windows,
      });
    }
  }
  return {
    accounts,
    ...(data.some((entry) => entry.error)
      ? { error: "Some Magpie quotas could not be read." }
      : {}),
  };
}
