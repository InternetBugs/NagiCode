import { createFileRoute, Navigate } from "@tanstack/react-router";
import {
  AuthProvidersManageScope,
  AuthSettingsWriteScope,
  EnvironmentId,
  ProjectId,
  ThreadId,
} from "@t3tools/contracts";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { T, useGT } from "gt-react";
import { ArrowLeftIcon } from "lucide-react";
import { CompanionSettingsPanel } from "~/components/companion/CompanionSettingsPanel";
import { useNavigateToMainApp } from "~/components/sidebar/mainAppLocation";
import { SidebarInset } from "~/components/ui/sidebar";
import { Button } from "~/components/ui/button";
import { WorkspacePageHeader } from "~/components/WorkspacePageHeader";
import { isElectron } from "~/env";
import { useEnvironmentScope } from "~/state/session";

const decode = Schema.decodeUnknownOption(
  Schema.Struct({
    machine: EnvironmentId,
    projectId: ProjectId,
    threadId: Schema.optionalKey(ThreadId),
  }),
);

export const Route = createFileRoute("/_chat/journal")({
  validateSearch: (search: Record<string, unknown>) => ({
    ...Option.getOrUndefined(decode(search)),
  }),
  component: JournalPage,
});

function JournalPage() {
  const gt = useGT();
  const back = useNavigateToMainApp();
  const navigate = Route.useNavigate();
  const { machine, projectId, threadId } = Route.useSearch();
  const write = useEnvironmentScope(machine ?? null, AuthSettingsWriteScope);
  const manage = useEnvironmentScope(machine ?? null, AuthProvidersManageScope);
  if (!machine || !projectId)
    return <Navigate to="/settings/companion" search={{ tab: "journal" }} replace />;
  return (
    <SidebarInset className="h-dvh min-h-0 overflow-hidden">
      <WorkspacePageHeader electron={isElectron}>
        <div className="[-webkit-app-region:no-drag]">
          <Button variant="ghost" size="sm" onClick={() => void back()}>
            <ArrowLeftIcon />
            <T>Back</T>
          </Button>
        </div>
      </WorkspacePageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-6">
        {write && manage ? (
          <CompanionSettingsPanel
            key={machine}
            environmentId={machine}
            tab="journal"
            conversation={{ projectId, threadId: threadId ?? null }}
            onTabChange={(tab) =>
              void navigate({
                to: "/settings/companion",
                search: { machine, projectId, ...(threadId ? { threadId } : {}), tab },
              })
            }
          />
        ) : (
          <p
            role="status"
            className="p-6 text-center text-sm text-muted-foreground"
          >{gt`Could not load or save memories`}</p>
        )}
      </div>
    </SidebarInset>
  );
}
