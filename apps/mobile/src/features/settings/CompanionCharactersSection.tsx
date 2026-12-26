import { useAtomValue } from "@effect/atom-react";
import { companionApi } from "@t3tools/client-runtime/companion";
import { companionBundleFileName, customCompanions } from "@t3tools/client-runtime/companion-names";
import { provideAtomRuntime } from "@t3tools/client-runtime/state/runtime";
import {
  AuthProvidersManageScope,
  AuthSettingsWriteScope,
  MAX_COMPANION_BUNDLE_BYTES,
  type EnvironmentId,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { useGT } from "gt-react-native";
import { useState } from "react";
import { View } from "react-native";

import { AppText } from "../../components/ui/AppText";
import { connectionAtomRuntime } from "../../connection/runtime";
import { shareGeneratedAttachment } from "../../lib/attachmentDownload";
import { appAtomRegistry } from "../../state/atom-registry";
import { serverEnvironment } from "../../state/server";
import { environmentSession, useEnvironmentScope } from "../../state/session";
import { SettingsRow } from "./components/SettingsRow";
import { SettingsSection } from "./components/SettingsSection";

export function CompanionCharactersSection({
  environmentId,
}: {
  readonly environmentId: EnvironmentId;
}) {
  const gt = useGT();
  const prepared = Option.getOrNull(
    useAtomValue(environmentSession.preparedConnectionValueAtom(environmentId)),
  );
  const settings = useAtomValue(serverEnvironment.settingsValueAtom(environmentId));
  const canWrite = useEnvironmentScope(environmentId, AuthSettingsWriteScope);
  const canManageProviders = useEnvironmentScope(environmentId, AuthProvidersManageScope);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [status, setStatus] = useState<{
    readonly tone: "info" | "error";
    readonly text: string;
  } | null>(null);

  if (!prepared || !canWrite || !canManageProviders) return null;

  const characters = customCompanions(settings);

  const handleExport = async (companionId: string, name: string) => {
    if (busyKey !== null) return;
    setBusyKey(companionId);
    setStatus(null);
    const controller = new AbortController();
    try {
      const bytes = await Effect.runPromise(
        companionApi(prepared)
          .exportCharacter(companionId)
          .pipe(provideAtomRuntime(appAtomRegistry, connectionAtomRuntime)),
      );
      const shared = await shareGeneratedAttachment({
        bytes,
        attachment: {
          name: companionBundleFileName(name),
          mimeType: "application/zip",
        },
        signal: controller.signal,
      });
      if (!shared) {
        setStatus({
          tone: "error",
          text: gt`Saving and sharing files is unavailable on this device.`,
        });
      }
    } catch {
      setStatus({
        tone: "error",
        text: gt`Could not export character. Try again.`,
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleImport = async () => {
    if (busyKey !== null) return;
    setStatus(null);
    try {
      const { getDocumentAsync } = await import("expo-document-picker");
      const picked = await getDocumentAsync({
        type: ["application/zip", "application/x-zip-compressed", "*/*"],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (picked.canceled || !picked.assets[0]) return;
      const asset = picked.assets[0];
      if (
        asset.size !== undefined &&
        (asset.size === 0 || asset.size > MAX_COMPANION_BUNDLE_BYTES)
      ) {
        setStatus({
          tone: "error",
          text: gt`Choose a valid character .zip archive up to 128 MB.`,
        });
        return;
      }
      setBusyKey("import");
      const { File } = await import("expo-file-system");
      const bytes = new Uint8Array(await new File(asset.uri).arrayBuffer());
      if (bytes.byteLength === 0 || bytes.byteLength > MAX_COMPANION_BUNDLE_BYTES) {
        setStatus({
          tone: "error",
          text: gt`Choose a valid character .zip archive up to 128 MB.`,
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
        text: gt`Character “${{ name: imported.name }}” imported.`,
      });
    } catch {
      setStatus({
        tone: "error",
        text: gt`Could not import character. Choose a valid exported .zip archive.`,
      });
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <SettingsSection title={gt`Custom characters`}>
      {characters.map(({ id, profile }) => (
        <SettingsRow
          key={id}
          icon="square.and.arrow.up"
          label={profile.name}
          value={busyKey === id ? gt`Exporting…` : gt`Export .zip`}
          disabled={busyKey !== null}
          onPress={() => void handleExport(id, profile.name)}
        />
      ))}
      <SettingsRow
        icon="tray.and.arrow.down"
        label={busyKey === "import" ? gt`Importing…` : gt`Import character (.zip)`}
        disabled={busyKey !== null}
        onPress={() => void handleImport()}
      />
      {status ? (
        <View className="px-4 pb-3 pt-1">
          <AppText
            className={
              status.tone === "error"
                ? "text-xs text-danger-foreground"
                : "text-xs text-foreground-muted"
            }
          >
            {status.text}
          </AppText>
        </View>
      ) : null}
    </SettingsSection>
  );
}
