import { useAtomValue } from "@effect/atom-react";
import { companionApi } from "@t3tools/client-runtime/companion";
import { companionBundleFileName, customCompanions } from "@t3tools/client-runtime/companion-names";
import { provideAtomRuntime } from "@t3tools/client-runtime/state/runtime";
import {
  AuthProvidersManageScope,
  AuthSettingsWriteScope,
  MAX_COMPANION_BUNDLE_BYTES,
  PROVIDER_SEND_TURN_MAX_IMAGE_BYTES,
  PROVIDER_SEND_TURN_SUPPORTED_IMAGE_MIME_TYPES,
  type EnvironmentId,
} from "@t3tools/contracts";
import { T3UIKit } from "app-t3uikit";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { msg } from "gt-i18n";
import { useState } from "react";

import { connectionAtomRuntime } from "../../connection/runtime.ts";
import { useMessages } from "../../i18n/messages.ts";
import { t3Platform } from "../../platform/native.ts";
import { appAtomRegistry } from "../../state/registry.ts";
import { environmentSession, serverEnvironment, useEnvironmentScope } from "../../state/server.ts";
import { GroupedSection } from "../../ui/Grouped.tsx";
import { shareFile } from "../../ui/uikit.ts";
import { ActionRow, TextBlock } from "./controls.tsx";

const UNBOUNDED_IMAGE_MAX_EDGE = 1_000_000;

export function CompanionCharactersSection({
  environmentId,
}: {
  readonly environmentId: EnvironmentId;
}) {
  const m = useMessages();
  const prepared = Option.getOrNull(
    useAtomValue(environmentSession.preparedConnectionValueAtom(environmentId)),
  );
  const settings = useAtomValue(serverEnvironment.settingsValueAtom(environmentId));
  const canWrite = useEnvironmentScope(environmentId, AuthSettingsWriteScope);
  const canManageProviders = useEnvironmentScope(environmentId, AuthProvidersManageScope);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [status, setStatus] = useState<{
    readonly tone: "info" | "danger";
    readonly text: string;
  } | null>(null);

  if (!prepared || !canWrite || !canManageProviders) return null;

  const characters = customCompanions(settings);

  const handleExport = async (companionId: string, name: string) => {
    if (busyKey !== null) return;
    setBusyKey(companionId);
    setStatus(null);
    try {
      const bytes = await Effect.runPromise(
        companionApi(prepared)
          .exportCharacter(companionId)
          .pipe(provideAtomRuntime(appAtomRegistry, connectionAtomRuntime)),
      );
      await shareFile(bytes, companionBundleFileName(name));
    } catch {
      setStatus({
        tone: "danger",
        text: m(msg("Could not export character. Try again.")),
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleImport = async () => {
    if (busyKey !== null) return;
    setStatus(null);
    let pathsToClean: Array<string> = [];
    try {
      const picker = new T3UIKit();
      const picked = await picker.pickDocuments({
        selectionLimit: 1,
        includeVideos: false,
        maxImageBytes: PROVIDER_SEND_TURN_MAX_IMAGE_BYTES,
        maxImageEdge: UNBOUNDED_IMAGE_MAX_EDGE,
        imageMimeTypes: [...PROVIDER_SEND_TURN_SUPPORTED_IMAGE_MIME_TYPES],
      });
      pathsToClean = picked.attachments.map((item) => item.path);
      const first = picked.attachments[0];
      if (!first) return;
      if (first.sizeBytes <= 0 || first.sizeBytes > MAX_COMPANION_BUNDLE_BYTES) {
        setStatus({
          tone: "danger",
          text: m(msg("Choose a valid character .zip archive up to 128 MB.")),
        });
        return;
      }
      setBusyKey("import");
      const bytes = new Uint8Array(await t3Platform().readCacheFileBytes(first.path));
      if (bytes.byteLength === 0 || bytes.byteLength > MAX_COMPANION_BUNDLE_BYTES) {
        setStatus({
          tone: "danger",
          text: m(msg("Choose a valid character .zip archive up to 128 MB.")),
        });
        return;
      }
      const imported = await Effect.runPromise(
        companionApi(prepared)
          .importCharacter(bytes)
          .pipe(provideAtomRuntime(appAtomRegistry, connectionAtomRuntime)),
      );
      setStatus({
        tone: "info",
        text: m(msg`Character “${{ name: imported.name }}” imported.`),
      });
    } catch {
      setStatus({
        tone: "danger",
        text: m(msg("Could not import character. Choose a valid exported .zip archive.")),
      });
    } finally {
      for (const path of pathsToClean) {
        void t3Platform()
          .removeCacheFiles(path)
          .catch(() => undefined);
      }
      setBusyKey(null);
    }
  };

  return (
    <GroupedSection title={m(msg("Custom characters"))}>
      {characters.map(({ id, profile }) => (
        <ActionRow
          key={id}
          icon="square.and.arrow.up"
          title={m(msg`Export ${{ name: profile.name }}`)}
          busyTitle={m(msg("Exporting…"))}
          busy={busyKey === id}
          disabled={busyKey !== null}
          onPress={() => void handleExport(id, profile.name)}
        />
      ))}
      <ActionRow
        icon="tray.and.arrow.down"
        title={m(msg("Import character (.zip)"))}
        busyTitle={m(msg("Importing…"))}
        busy={busyKey === "import"}
        disabled={busyKey !== null}
        onPress={() => void handleImport()}
      />
      {status ? (
        <TextBlock
          {...(status.tone === "danger" ? { tone: "danger" as const } : {})}
          lines={[status.text]}
        />
      ) : null}
    </GroupedSection>
  );
}
