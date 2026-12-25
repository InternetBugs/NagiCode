import { describe, expect, it } from "vite-plus/test";
import {
  COMPANION_PACK_DEFAULT_BASE_URL,
  COMPANION_PACK_MANIFEST,
  companionPackDownloadUrl,
  findCompanionPackSpec,
  isBundledCompanionPack,
  normalizeCompanionPackBaseUrl,
} from "./companionPacks.ts";

describe("companionPacks", () => {
  it("recognizes iroha standard as bundled and all other entries as downloadable", () => {
    expect(isBundledCompanionPack("iroha", "standard")).toBeDefined();
    expect(isBundledCompanionPack("iroha", "hd")).toBeUndefined();
    expect(isBundledCompanionPack("mari", "standard")).toBeUndefined();
    expect(findCompanionPackSpec("iroha", "hd")?.fileName).toBe("iroha-hd-v1.zip");
    expect(findCompanionPackSpec("mari", "standard")?.fileName).toBe("mari-standard-v1.zip");
    expect(COMPANION_PACK_MANIFEST).toHaveLength(7);
  });

  it("builds GitHub Releases and custom mirror download URLs safely", () => {
    const mari = findCompanionPackSpec("mari", "standard")!;
    expect(companionPackDownloadUrl(mari)).toBe(
      `${COMPANION_PACK_DEFAULT_BASE_URL}/packs-v1/mari-standard-v1.zip`,
    );
    expect(companionPackDownloadUrl(mari, "https://mirror.example.com/packs/")).toBe(
      "https://mirror.example.com/packs/packs-v1/mari-standard-v1.zip",
    );
    expect(companionPackDownloadUrl(mari, "https://mirror.example.com/packs?token=abc")).toBe(
      "https://mirror.example.com/packs/packs-v1/mari-standard-v1.zip?token=abc",
    );
  });

  it("rejects non-http(s) mirror URLs", () => {
    expect(normalizeCompanionPackBaseUrl("file:///etc/passwd")).toBeNull();
    expect(normalizeCompanionPackBaseUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeCompanionPackBaseUrl("  ")).toBeNull();
    expect(normalizeCompanionPackBaseUrl("https://cdn.example.com/nagicode/")).toBe(
      "https://cdn.example.com/nagicode",
    );
  });
});
