import type { CompanionPortraitAction } from "@t3tools/contracts";
import { releaseAssetUrl } from "./cliRelease.ts";

export const COMPANION_PACK_REPOSITORY = "InternetBugs/NagiCode-companions";
export const COMPANION_PACK_DEFAULT_BASE_URL = `https://github.com/${COMPANION_PACK_REPOSITORY}/releases/download`;
export const COMPANION_PACK_BASE_URL_ENV = "T3CODE_COMPANION_PACK_BASE_URL";

export type CompanionPackTierValue = "standard" | "hd";

export interface CompanionPackManifestSpec {
  readonly companionId: string;
  readonly tier: CompanionPackTierValue;
  readonly version: string;
  readonly tag: string;
  readonly fileName: string;
  readonly size: number;
  readonly sha256: string;
  readonly actions: Readonly<Record<CompanionPortraitAction, string>>;
}

export interface BundledCompanionPackSpec {
  readonly companionId: string;
  readonly tier: CompanionPackTierValue;
  readonly version: string;
  readonly actions: Readonly<Record<CompanionPortraitAction, string>>;
}

const IROHA_ACTIONS: Readonly<Record<CompanionPortraitAction, string>> = {
  idle: "idle.mp4",
  thinking: "thinking.mp4",
  reading: "laptop.mp4",
  coding: "laptop.mp4",
  searching: "laptop.mp4",
  running: "laptop.mp4",
  waiting: "waiting.mp4",
  success: "success.mp4",
  failed: "failed.mp4",
  happy: "happy.mp4",
  sleepy: "sleepy.mp4",
  sleeping: "sleeping.mp4",
};

const HARE_ACTIONS: Readonly<Record<CompanionPortraitAction, string>> = {
  idle: "idle.mp4",
  thinking: "thinking.mp4",
  reading: "tablet.mp4",
  coding: "tablet.mp4",
  searching: "tablet.mp4",
  running: "tablet.mp4",
  waiting: "waiting.mp4",
  success: "success.mp4",
  failed: "failed.mp4",
  happy: "happy.mp4",
  sleepy: "sleepy.mp4",
  sleeping: "sleeping.mp4",
};

const IBUKI_ACTIONS: Readonly<Record<CompanionPortraitAction, string>> = {
  idle: "idle.mp4",
  thinking: "thinking.mp4",
  reading: "board.mp4",
  coding: "board.mp4",
  searching: "board.mp4",
  running: "board.mp4",
  waiting: "waiting.mp4",
  success: "success.mp4",
  failed: "failed.mp4",
  happy: "happy.mp4",
  sleepy: "sleepy.mp4",
  sleeping: "sleeping.mp4",
};

const MARI_ACTIONS: Readonly<Record<CompanionPortraitAction, string>> = {
  idle: "idle.mp4",
  thinking: "thinking.mp4",
  reading: "book.mp4",
  coding: "board.mp4",
  searching: "book.mp4",
  running: "board.mp4",
  waiting: "waiting.mp4",
  success: "success.mp4",
  failed: "failed.mp4",
  happy: "happy.mp4",
  sleepy: "sleepy.mp4",
  sleeping: "sleeping.mp4",
};

export const BUNDLED_COMPANION_PACKS: ReadonlyArray<BundledCompanionPackSpec> = [
  {
    companionId: "iroha",
    tier: "standard",
    version: "1",
    actions: IROHA_ACTIONS,
  },
];

export const COMPANION_PACK_MANIFEST: ReadonlyArray<CompanionPackManifestSpec> = [
  {
    companionId: "iroha",
    tier: "hd",
    version: "1",
    tag: "packs-v1",
    fileName: "iroha-hd-v1.zip",
    size: 9_826_355,
    sha256: "b6e74ddcf8ce2d684993225b0cae5a67f204ad0f174262f2be3b8604942d901c",
    actions: IROHA_ACTIONS,
  },
  {
    companionId: "hare",
    tier: "standard",
    version: "1",
    tag: "packs-v1",
    fileName: "hare-standard-v1.zip",
    size: 2_926_588,
    sha256: "3ea8f4ff1fdefacd28cf7ccbec792e43badf8a4ea07acfb515a1fd622acb6786",
    actions: HARE_ACTIONS,
  },
  {
    companionId: "hare",
    tier: "hd",
    version: "1",
    tag: "packs-v1",
    fileName: "hare-hd-v1.zip",
    size: 6_376_468,
    sha256: "61d5f1a670b90022244ca30aab6504ae9a42060c03706f0b280dad23bfb61905",
    actions: HARE_ACTIONS,
  },
  {
    companionId: "ibuki",
    tier: "standard",
    version: "1",
    tag: "packs-v1",
    fileName: "ibuki-standard-v1.zip",
    size: 3_546_152,
    sha256: "96ac0eab5076793e23cc64e3c10166bc469c6a61c8084053f3bc9b938de00179",
    actions: IBUKI_ACTIONS,
  },
  {
    companionId: "ibuki",
    tier: "hd",
    version: "1",
    tag: "packs-v1",
    fileName: "ibuki-hd-v1.zip",
    size: 7_333_511,
    sha256: "bcdb07aee2052a01382f69a3c7c6a7e7046805b755868c148eb76e4265d12716",
    actions: IBUKI_ACTIONS,
  },
  {
    companionId: "mari",
    tier: "standard",
    version: "1",
    tag: "packs-v1",
    fileName: "mari-standard-v1.zip",
    size: 4_220_419,
    sha256: "cbab677c6bb02c4215400659344b5ddd0c199d4520f0ae5e657d6e4b518d6cea",
    actions: MARI_ACTIONS,
  },
  {
    companionId: "mari",
    tier: "hd",
    version: "1",
    tag: "packs-v1",
    fileName: "mari-hd-v1.zip",
    size: 7_845_482,
    sha256: "c9302642cc36434a7afd5eeee4c80792a8250184362f6508d44d293228cbecbf",
    actions: MARI_ACTIONS,
  },
];

export function isBundledCompanionPack(
  companionId: string,
  tier: CompanionPackTierValue,
): BundledCompanionPackSpec | undefined {
  return BUNDLED_COMPANION_PACKS.find(
    (pack) => pack.companionId === companionId && pack.tier === tier,
  );
}

export function findCompanionPackSpec(
  companionId: string,
  tier: CompanionPackTierValue,
): CompanionPackManifestSpec | undefined {
  return COMPANION_PACK_MANIFEST.find(
    (pack) => pack.companionId === companionId && pack.tier === tier,
  );
}

export function normalizeCompanionPackBaseUrl(raw: string | null | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    parsed.hash = "";
    return parsed.toString().replace(/\/+$/, "");
  } catch {
    return null;
  }
}

export function companionPackDownloadUrl(
  spec: Pick<CompanionPackManifestSpec, "tag" | "fileName">,
  baseUrl?: string | null,
): string {
  const normalized = normalizeCompanionPackBaseUrl(baseUrl) ?? COMPANION_PACK_DEFAULT_BASE_URL;
  return releaseAssetUrl(normalized, spec.tag, spec.fileName);
}
