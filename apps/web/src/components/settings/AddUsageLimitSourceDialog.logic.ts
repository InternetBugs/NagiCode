import { type UnifiedSettings, UsageLimitSourceId } from "@t3tools/contracts";

export function magpieQuotaUrl(gateway: URL): string {
  const url = new URL(gateway);
  const base = url.pathname.replace(/\/+$/, "").replace(/\/v1(?:\/magpie(?:\/quotas)?)?$/, "");
  url.pathname = base + "/v1/magpie/quotas";
  url.hash = "";
  return url.href;
}

export function sourceIdFromUrl(
  url: string,
  sources: UnifiedSettings["usageLimitSources"],
  kind: "http" | "cliproxy" = "cliproxy",
): UsageLimitSourceId {
  const saved = Object.entries(sources).find(
    ([, source]) => source.kind === kind && source.url === url,
  );
  if (saved) return UsageLimitSourceId.make(saved[0]);
  let host = url;
  try {
    host = new URL(url).host;
  } catch {}
  const slug = host
    .toLowerCase()
    .replace(/[^a-z0-9.-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  // Settings merge by ID, so adding a different hub must not replace an existing entry.
  const base = `${kind}-${slug || "source"}`;
  let id = base;
  for (let suffix = 2; id in sources; suffix += 1) {
    id = `${base}-${suffix}`;
  }
  return UsageLimitSourceId.make(id);
}
