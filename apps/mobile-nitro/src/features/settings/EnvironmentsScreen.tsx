import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts";
import { Fragment } from "react";
import { useNavigation } from "nitro-ui-navigation";
import type { StackNavigationProp } from "nitro-ui-navigation";
import { Text, View } from "nitro-ui-renderer";
import { msg } from "gt-i18n";

import { useMessages } from "../../i18n/messages.ts";
import type { SettingsRoutes } from "../../routes.ts";
import { environmentPresentations } from "../../state/environments.ts";
import { GroupedRow, GroupedSection } from "../../ui/Grouped.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { NavigationBar } from "../../ui/NavigationBar.tsx";
import { Pressable } from "../../ui/Pressable.tsx";
import { ScrollPage } from "../../ui/ScrollPage.tsx";
import { useTheme } from "../../ui/theme.ts";
import { ConnectionEnvironmentRow } from "./EnvironmentRows.tsx";

export function EnvironmentsScreen() {
  const theme = useTheme();
  const m = useMessages();
  const navigation = useNavigation<StackNavigationProp<SettingsRoutes>>();
  const presentations = [...useAtomValue(environmentPresentations.presentationsAtom).values()];
  const pinned = presentations.filter((presentation) => presentation.entry.pinned === true);
  const local = presentations.filter((presentation) => presentation.entry.pinned !== true);
  const open = (environmentId: EnvironmentId) => navigation.push("Environment", { environmentId });

  const renderCard = (key: string, items: typeof presentations) => (
    <View
      key={key}
      layout={{ overflow: "hidden" }}
      style={{ background: theme.groupedCard, cornerRadius: 24 }}
    >
      {items.map((presentation, index) => (
        <Fragment key={presentation.entry.target.environmentId}>
          {index === 0 ? null : (
            <View layout={{ height: 1, marginLeft: 16 }} style={{ background: theme.separator }} />
          )}
          <ConnectionEnvironmentRow
            presentation={presentation}
            expanded={false}
            opensDetails
            onToggle={() => open(presentation.entry.target.environmentId)}
          />
        </Fragment>
      ))}
    </View>
  );

  return (
    <View layout={{ flex: 1 }}>
      <NavigationBar
        itemStyle="standard"
        actions={{
          items: [{ id: "add", title: m(msg("Add environment")), systemImage: "plus" }],
          onSelect: () => navigation.push("AddEnvironment", undefined),
        }}
      />
      <ScrollPage
        paddingTop={16}
        paddingBottom={24}
        paddingHorizontal={20}
        background={theme.screen}
      >
        {pinned.length > 0 ? (
          <View key="pinned" layout={{ gap: 12, paddingBottom: local.length > 0 ? 20 : 0 }}>
            <Text
              fontSize={14}
              fontWeight="bold"
              color={theme.secondary}
              layout={{ paddingLeft: 4 }}
            >
              {m(
                msg({ context: "section heading for pinned environments" })`Pinned`,
              ).toLocaleUpperCase()}
            </Text>
            {renderCard("pinned-card", pinned)}
          </View>
        ) : null}
        {presentations.length === 0 ? (
          <View
            key="empty"
            layout={{
              alignItems: "center",
              gap: 12,
              paddingLeft: 24,
              paddingRight: 24,
              paddingTop: 32,
              paddingBottom: 32,
            }}
            style={{ background: theme.groupedCard, cornerRadius: 24 }}
          >
            <View
              layout={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}
              style={{ background: theme.subtle, cornerRadius: 16 }}
            >
              <Icon
                name="point.3.connected.trianglepath.dotted"
                size={20}
                color={theme.iconMuted}
              />
            </View>
            <Text fontSize={14} color={theme.secondary} numberOfLines={0}>
              {m(msg("No environments connected yet."))}
            </Text>
            <Pressable
              onPress={() => navigation.push("AddEnvironment", undefined)}
              layout={{
                marginTop: 4,
                height: 44,
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                paddingLeft: 20,
                paddingRight: 20,
              }}
              style={{ background: theme.primary, cornerRadius: 22 }}
            >
              <Icon name="qrcode.viewfinder" size={18} color={theme.primaryForeground} />
              <Text fontSize={16} fontWeight="semibold" color={theme.primaryForeground}>
                {m(msg("Pair environment"))}
              </Text>
            </Pressable>
          </View>
        ) : local.length > 0 ? (
          pinned.length > 0 ? (
            <View key="local" layout={{ gap: 12 }}>
              <Text
                fontSize={14}
                fontWeight="bold"
                color={theme.secondary}
                layout={{ paddingLeft: 4 }}
              >
                {m(
                  msg({ context: "section heading for unpinned environments" })`Other environments`,
                ).toLocaleUpperCase()}
              </Text>
              {renderCard("local-card", local)}
            </View>
          ) : (
            renderCard("local", local)
          )
        ) : null}
        {presentations.length > 0 ? (
          <View key="pair-action" layout={{ paddingTop: 20 }}>
            <GroupedSection>
              <GroupedRow
                icon="qrcode.viewfinder"
                title={m(msg("Pair environment"))}
                chevron
                onPress={() => navigation.push("AddEnvironment", undefined)}
              />
            </GroupedSection>
          </View>
        ) : null}
      </ScrollPage>
    </View>
  );
}
