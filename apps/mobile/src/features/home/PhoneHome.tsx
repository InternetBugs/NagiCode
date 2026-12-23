import { useAtomValue } from "@effect/atom-react";
import { useNavigation } from "@react-navigation/native";
import { AsyncResult } from "effect/reactivity";
import { useGT, useMessages } from "gt-react-native";
import { use, useEffect, useRef } from "react";
import { ScrollView, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppActivityIndicator } from "../../components/ui/AppActivityIndicator";
import { AppText } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { uuidv4 } from "../../lib/uuid";
import { useProjects } from "../../state/entities";
import { mobilePreferencesAtom } from "../../state/preferences";
import { useWorkspaceState } from "../../state/workspace";
import { useAdaptiveWorkspaceLayout } from "../layout/adaptive-workspace-context";
import { useSelectWorkspaceDetail } from "../layout/workspace/useSelectWorkspaceDetail";
import { openSettings } from "../settings/settings-navigation";
import { MobileCompanion, useCompanion } from "../threads/MobileCompanion";
import { PhoneThreadHeader } from "../threads/PhoneThreadHeader";
import { PhoneWorkspace, PhoneWorkspaceContext } from "../threads/PhoneWorkspace";
import { consumeHomeAfterPairing, homeAfterPairingAtom } from "./home-after-pairing";
import { deriveHomeEmptyState } from "./home-empty-state";
import { useHomeRouteVisible } from "./home-route-visibility";

export function PhoneHome() {
  return (
    <PhoneWorkspace>
      <PhoneHomeContent />
    </PhoneWorkspace>
  );
}

function PhoneHomeContent() {
  const phone = use(PhoneWorkspaceContext)!;
  const gt = useGT();
  const m = useMessages();
  const navigation = useNavigation();
  const { startNewTask } = useAdaptiveWorkspaceLayout();
  const selectDetail = useSelectWorkspaceDetail();
  const visible = useHomeRouteVisible();
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { state, environments } = useWorkspaceState();
  const projects = useProjects();
  const preferences = useAtomValue(mobilePreferencesAtom);
  const saved = AsyncResult.isSuccess(preferences) ? preferences.value : null;
  const available = projects.filter(
    (project) =>
      project.archivedAt === null &&
      environments.some(
        (env) => env.environmentId === project.environmentId && env.connectionState === "connected",
      ),
  );
  const project =
    available.find(
      (item) =>
        item.environmentId === saved?.lastThreadProject?.environmentId &&
        item.id === saved.lastThreadProject.projectId,
    ) ?? available[0];
  const environmentId =
    project?.environmentId ??
    environments.find((env) => env.connectionState === "connected")?.environmentId ??
    null;
  const { profile } = useCompanion(environmentId);
  const homeAfterPairing = useAtomValue(homeAfterPairingAtom);
  const initialHome = useRef(true);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- open the initial draft once the paired host publishes its projects, without trapping Back
  useEffect(() => {
    if (
      !initialHome.current ||
      !visible ||
      !navigation.isFocused() ||
      !saved ||
      !state.hasReadyEnvironment ||
      !project
    )
      return;
    initialHome.current = false;
    if (phone.drawerVisible || navigation.getState()?.routes.length !== 1) return;
    if (!homeAfterPairing && saved.useLastProjectForNewThreads === false) return;
    if (homeAfterPairing) consumeHomeAfterPairing();
    selectDetail({
      name: "Thread",
      params: {
        draft: { requestId: uuidv4(), environmentId: project.environmentId, projectId: project.id },
      },
    });
  }, [
    navigation,
    homeAfterPairing,
    phone.drawerVisible,
    project,
    saved,
    selectDetail,
    state.hasReadyEnvironment,
    visible,
  ]);

  const empty = deriveHomeEmptyState(state, available.length, m);
  const ready = state.hasReadyEnvironment;
  const showProjects = ready && !empty.loading;
  return (
    <View className="flex-1 bg-screen">
      <PhoneThreadHeader
        title="NagiCode"
        subtitle=""
        draft
        environmentId={environmentId}
        reading={false}
        onOpenSidebar={phone.open}
        status={undefined}
        actions={[]}
        menus={[]}
      />
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: "center",
          alignItems: "center",
          paddingHorizontal: 28,
          paddingBottom: insets.bottom + 32,
        }}
      >
        {profile.enabled ? (
          <>
            <MobileCompanion
              environmentId={environmentId}
              height={Math.max(
                112,
                Math.min(380, (height - insets.top - insets.bottom - 280) * 0.8),
              )}
              action="idle"
            />
            <View className="mt-3 -mb-2 size-3 rotate-45 bg-subtle" />
          </>
        ) : null}
        <View className="max-w-[360px] items-center rounded-[22px] bg-subtle px-5 py-4">
          <AppText className="text-center text-base font-t3-medium text-foreground">
            {showProjects ? gt`What should we work on?` : empty.detail}
          </AppText>
        </View>
        <View className="mt-5 items-center">
          {empty.loading ? (
            <AppActivityIndicator colorClassName="accent-icon-muted" />
          ) : showProjects ? (
            <Button
              tone="primary"
              icon="square.and.pencil"
              label={project ? gt`New thread` : gt`Choose project`}
              onPress={startNewTask}
            />
          ) : (
            <Button
              tone="primary"
              icon="qrcode.viewfinder"
              label={gt`Pair environment`}
              onPress={() => navigation.navigate("SettingsEnvironmentNew")}
            />
          )}
        </View>
        {state.hasConnections ? (
          <View className="mt-2">
            <Button
              tone="text"
              label={gt`Environments`}
              onPress={() => openSettings(navigation, "SettingsEnvironments")}
            />
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}
