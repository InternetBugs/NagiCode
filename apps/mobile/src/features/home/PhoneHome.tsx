import { useAtomValue } from "@effect/atom-react";
import { isPickableProjectMember } from "@t3tools/client-runtime/state/project-grouping";
import { useIsFocused, useNavigation, useNavigationState } from "@react-navigation/native";
import { AsyncResult } from "effect/reactivity";
import { useGT, useMessages } from "gt-react-native";
import { use, useLayoutEffect, useState } from "react";
import { ScrollView, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppActivityIndicator } from "../../components/ui/AppActivityIndicator";
import { AppText } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { uuidv4 } from "../../lib/uuid";
import { useProjects } from "../../state/entities";
import { mobilePreferencesAtom } from "../../state/preferences";
import { useWorkspaceConnectionState, useWorkspaceState } from "../../state/workspace";
import { useSelectWorkspaceDetail } from "../layout/workspace/useSelectWorkspaceDetail";
import { openSettings } from "../settings/settings-navigation";
import { MobileCompanion, useCompanion } from "../threads/MobileCompanion";
import { PhoneThreadHeader } from "../threads/PhoneThreadHeader";
import { PhoneThreadList, PhoneWorkspace, PhoneWorkspaceContext } from "../threads/PhoneWorkspace";
import { deriveHomeEmptyState } from "./home-empty-state";
import { useHomeRouteVisible } from "./home-route-visibility";

export function PhoneHome() {
  const { hasConnections, hasReadyEnvironment } = useWorkspaceConnectionState();
  const focused = useIsFocused();
  const visible = useHomeRouteVisible();
  const { width } = useWindowDimensions();
  // Back should still reach the list if the host reconnects while a thread is open.
  const hasDetail = useNavigationState((state) =>
    state.routes.some((route) => route.name === "Thread" || route.name === "NewTaskProject"),
  );
  const [opened, setOpened] = useState(false);
  const showList = hasConnections && (opened || hasDetail);
  if (showList !== opened) setOpened(showList);
  if (!hasReadyEnvironment) {
    return (
      <PhoneWorkspace>
        <PhoneConnectionScreen />
      </PhoneWorkspace>
    );
  }
  if (!focused || !visible) return null;
  return showList ? <PhoneThreadList width={width} /> : <OpenPhoneDraft />;
}

function OpenPhoneDraft() {
  const navigation = useNavigation();
  const selectDetail = useSelectWorkspaceDetail();
  const { state, environments } = useWorkspaceState();
  const projects = useProjects();
  const preferences = useAtomValue(mobilePreferencesAtom);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- open the initial route once the host publishes its projects
  useLayoutEffect(() => {
    if (AsyncResult.isInitial(preferences) || !navigation.isFocused()) return;
    const saved = AsyncResult.isSuccess(preferences) ? preferences.value : undefined;
    const available = projects.filter(
      (project) =>
        isPickableProjectMember(project) &&
        environments.some(
          (env) =>
            env.environmentId === project.environmentId &&
            env.isEnabled &&
            env.connectionState === "connected",
        ),
    );
    const last = saved?.lastThreadProject;
    const project =
      available.find(
        (item) => item.environmentId === last?.environmentId && item.id === last.projectId,
      ) ?? available[0];
    if (!project && state.hasSyncingConnectedEnvironment) return;
    if (!project || saved?.useLastProjectForNewThreads === false) {
      navigation.navigate("NewTaskProject");
      return;
    }
    selectDetail({
      name: "Thread",
      params: {
        draft: { requestId: uuidv4(), environmentId: project.environmentId, projectId: project.id },
      },
    });
  }, [
    navigation,
    environments,
    preferences,
    projects,
    selectDetail,
    state.hasSyncingConnectedEnvironment,
  ]);

  return (
    <View className="flex-1 items-center justify-center bg-screen">
      <AppActivityIndicator colorClassName="accent-icon-muted" />
    </View>
  );
}

function PhoneConnectionScreen() {
  const phone = use(PhoneWorkspaceContext)!;
  const gt = useGT();
  const m = useMessages();
  const navigation = useNavigation();
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { state } = useWorkspaceState();
  const { profile } = useCompanion(null);
  const empty = deriveHomeEmptyState(state, 0, m);
  return (
    <View className="flex-1 bg-screen">
      <PhoneThreadHeader
        title="NagiCode"
        subtitle=""
        draft
        environmentId={null}
        reading={false}
        onOpenSidebar={phone.open}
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
              environmentId={null}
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
            {empty.detail}
          </AppText>
        </View>
        <View className="mt-5 items-center">
          {empty.loading ? (
            <AppActivityIndicator colorClassName="accent-icon-muted" />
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
