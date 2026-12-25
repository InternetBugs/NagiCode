import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts";
import * as Option from "effect/Option";
import { useGT } from "gt-react-native";
import { View } from "react-native";

import { environmentSession } from "../../state/session";
import { CompanionPacksGrid } from "../threads/CompanionPacksGrid";
import { SettingsSection } from "./components/SettingsSection";

export function CompanionPacksSection({
  environmentId,
}: {
  readonly environmentId: EnvironmentId;
}) {
  const gt = useGT();
  const prepared = Option.getOrNull(
    useAtomValue(environmentSession.preparedConnectionValueAtom(environmentId)),
  );

  if (!prepared) return null;

  return (
    <SettingsSection title={gt`Animation packs`}>
      <View className="p-3">
        <CompanionPacksGrid environmentId={environmentId} />
      </View>
    </SettingsSection>
  );
}
