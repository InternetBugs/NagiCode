import { createFileRoute, useLocation } from "@tanstack/react-router";
import { ProjectId, ThreadId } from "@t3tools/contracts";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { useGT } from "gt-react";

import type { CompanionSettingsTab } from "../components/companion/Companion";
import { CompanionSettingsPanel } from "../components/companion/CompanionSettingsPanel";
import { SettingsPageContainer } from "../components/settings/settingsLayout";
import { useSettingsScope } from "../components/settings/SettingsScopeContext";

const decodeProjectId = Schema.decodeUnknownOption(ProjectId);
const decodeThreadId = Schema.decodeUnknownOption(ThreadId);

function parseCompanionTab(value: unknown): CompanionSettingsTab | undefined {
  return value === "profile" ||
    value === "appearance" ||
    value === "journal" ||
    value === "relationships"
    ? value
    : undefined;
}

function tabFromHash(hash: string): CompanionSettingsTab | undefined {
  const id = hash.replace(/^#/, "");
  if (id === "companion-portraits" || id === "companion-display") return "appearance";
  if (
    id === "companion-journal" ||
    id === "companion-reminders" ||
    id === "companion-import-export"
  )
    return "journal";
  if (id === "companion-profile") return "profile";
  if (id === "companion-relationships") return "relationships";
  return undefined;
}

function SettingsCompanionRoute() {
  const target = Route.useSearch();
  const navigate = Route.useNavigate();
  const hash = useLocation({ select: (location) => location.hash });
  const { environment, scope, groups } = useSettingsScope();
  const gt = useGT();

  if (!environment) {
    return (
      <SettingsPageContainer>
        <p className="text-sm text-muted-foreground">
          {scope.kind === "environment"
            ? gt`Reconnect ${{ label: scope.label }} to configure its companion.`
            : gt`Connect an environment to configure its companion.`}
        </p>
      </SettingsPageContainer>
    );
  }

  const scopedMember =
    scope.kind === "project" || scope.kind === "checkout"
      ? scope.members.find((member) => member.environmentId === environment.environmentId)
      : undefined;
  const resolvedProjectId = scopedMember?.id ?? target.projectId;
  const resolvedThreadId =
    resolvedProjectId !== undefined && resolvedProjectId === target.projectId
      ? (target.threadId ?? null)
      : null;
  const projectLabel = resolvedProjectId
    ? groups.find((group) =>
        group.memberProjects.some(
          (member) =>
            member.environmentId === environment.environmentId && member.id === resolvedProjectId,
        ),
      )?.displayName
    : undefined;

  const hashTab = tabFromHash(hash);
  const activeTab: CompanionSettingsTab = target.tab ?? hashTab ?? "profile";

  return (
    <CompanionSettingsPanel
      environmentId={environment.environmentId}
      tab={activeTab}
      conversation={
        resolvedProjectId ? { projectId: resolvedProjectId, threadId: resolvedThreadId } : undefined
      }
      projectLabel={projectLabel}
      onTabChange={(nextTab) => {
        void navigate({
          search: (previous) => ({ ...previous, tab: nextTab }),
          hash: "",
          replace: true,
          resetScroll: false,
        });
      }}
    />
  );
}

export const Route = createFileRoute("/_chat/settings/companion")({
  validateSearch: (
    raw: Record<string, unknown>,
  ): {
    tab?: CompanionSettingsTab | undefined;
    projectId?: ProjectId | undefined;
    threadId?: ThreadId | undefined;
  } => ({
    tab: parseCompanionTab(raw.tab),
    projectId: Option.getOrUndefined(decodeProjectId(raw.projectId)),
    threadId: Option.getOrUndefined(decodeThreadId(raw.threadId)),
  }),
  component: SettingsCompanionRoute,
});
