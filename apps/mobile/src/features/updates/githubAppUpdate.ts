import {
  GitHubRelease,
  UPDATE_PAGE_SIZE,
  cliReleaseAssetUrl,
  cliReleaseIndexPageUrl,
} from "@t3tools/shared/cliRelease";
import { compareSemverVersions } from "@t3tools/shared/semver";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { Atom } from "effect/reactivity";
import { Platform } from "react-native";

const decodeReleases = Schema.decodeUnknownSync(Schema.Array(GitHubRelease));

class GitHubAppUpdateError extends Schema.TaggedError<GitHubAppUpdateError>()(
  "GitHubAppUpdateError",
  { cause: Schema.Defect() },
) {}

// The app's version is in the filename. The release tag versions the desktop app and server.
export async function findGitHubAppUpdate(
  currentVersion: string,
  platform: string,
  signal: AbortSignal,
) {
  const packageName =
    platform === "ios"
      ? /^NagiCode-(\d+\.\d+\.\d+)-(?:ios-)?unsigned\.ipa$/
      : /^NagiCode-(\d+\.\d+\.\d+)-(?:android-)?(?:arm64|universal)\.apk$/;
  for (let page = 1; page <= 10; page++) {
    const response = await fetch(cliReleaseIndexPageUrl(page, UPDATE_PAGE_SIZE), {
      headers: { Accept: "application/vnd.github+json" },
      signal,
    });
    if (!response.ok) throw new Error(`GitHub releases returned HTTP ${response.status}.`);
    const releases = decodeReleases(await response.json());
    let newest: { version: string; name: string; url: string } | undefined;
    for (const release of releases) {
      if (release.draft || !/^v\d+\.\d+\.\d+$/.test(release.tag_name)) continue;
      for (const asset of release.assets ?? []) {
        if (asset.state !== "uploaded") continue;
        const version = packageName.exec(asset.name)?.[1];
        if (!version || (newest && compareSemverVersions(version, newest.version) <= 0)) continue;
        newest = {
          version,
          name: release.name || release.tag_name,
          url: cliReleaseAssetUrl(release.tag_name.slice(1), asset.name),
        };
      }
    }
    if (newest) return compareSemverVersions(newest.version, currentVersion) > 0 ? newest : null;
    if (releases.length < UPDATE_PAGE_SIZE) break;
  }
  throw new Error(`No NagiCode package found for ${platform}.`);
}

export const gitHubAppUpdateAtom = Atom.fn((currentVersion: string) =>
  Effect.tryPromise({
    try: (signal) => findGitHubAppUpdate(currentVersion, Platform.OS, signal),
    catch: (cause) => new GitHubAppUpdateError({ cause }),
  }).pipe(Effect.timeout("20 seconds")),
);
