import {
  CLI_RELEASE_REPOSITORY,
  GitHubRelease,
  UPDATE_PAGE_SIZE,
  cliReleaseAssetUrl,
  cliReleaseIndexPageUrl,
  newestCliRelease,
} from "@t3tools/shared/cliRelease";
import * as Schema from "effect/Schema";
import { GitHubProvider } from "electron-updater/out/providers/GitHubProvider.js";
import { parseUpdateInfo } from "electron-updater/out/providers/Provider.js";

type ProviderArgs = ConstructorParameters<typeof GitHubProvider>;
const decodeReleases = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Array(GitHubRelease)));

// GitHub's /latest omits pre-releases. Keep electron-updater's GitHub download and blockmap handling.
export class NagiCodeUpdateProvider extends GitHubProvider {
  constructor(_options: unknown, updater: ProviderArgs[1], runtime: ProviderArgs[2]) {
    const [owner = "", repo = ""] = CLI_RELEASE_REPOSITORY.split("/");
    super({ provider: "github", owner, repo }, updater, runtime);
  }

  override async getLatestVersion() {
    const manifest = `${this.getDefaultChannelName()}.yml`;
    for (let page = 1; page <= 10; page++) {
      const index = new URL(cliReleaseIndexPageUrl(page, UPDATE_PAGE_SIZE));
      const releases = decodeReleases(
        await this.httpRequest(index, { Accept: "application/vnd.github+json" }),
      );
      const candidate = newestCliRelease(
        releases.filter((release) =>
          release.assets?.some((asset) => asset.name === manifest && asset.state === "uploaded"),
        ),
        "stable",
      );
      if (candidate) {
        const { version, release } = candidate;
        const url = new URL(cliReleaseAssetUrl(version, manifest));
        const info = parseUpdateInfo(await this.httpRequest(url), manifest, url);
        if (info.version !== version) {
          throw new Error(
            `Expected ${manifest} for ${release.tag_name}, received ${info.version}.`,
          );
        }
        return {
          ...info,
          tag: release.tag_name,
          releaseNotes: info.releaseNotes ?? release.body ?? "",
        };
      }
      if (releases.length < UPDATE_PAGE_SIZE) break;
    }
    throw new Error(`No published NagiCode release contains ${manifest}.`);
  }
}
