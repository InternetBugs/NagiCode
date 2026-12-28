import { createFileRoute } from "@tanstack/react-router";
import { AgentTeamSettingsPanel } from "../components/settings/AgentTeamSettingsPanel";

export const Route = createFileRoute("/_chat/settings/agent-team")({
  component: AgentTeamSettingsPanel,
});
