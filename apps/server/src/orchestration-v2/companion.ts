import {
  isDelegatedAppThread,
  PROVIDER_SEND_TURN_MAX_INPUT_CHARS,
  type CompanionProfile,
  type OrchestrationV2AppThread,
  type OrchestrationV2ConversationMessage,
} from "@t3tools/contracts";

type CompanionMessage = Pick<
  OrchestrationV2ConversationMessage,
  | "createdBy"
  | "creationSource"
  | "context"
  | "scheduledTaskId"
  | "senderThreadId"
  | "workflowScript"
>;

export function companionPrompt(
  profile: CompanionProfile | null,
  thread: Pick<OrchestrationV2AppThread, "lineage" | "delegatedFrom">,
  message: CompanionMessage,
  text: string,
): string {
  if (
    !profile?.enabled ||
    message.createdBy !== "user" ||
    (message.creationSource !== "web" && message.creationSource !== "mobile") ||
    message.scheduledTaskId ||
    message.senderThreadId ||
    message.workflowScript ||
    message.context?.guest ||
    isDelegatedAppThread(thread) ||
    !text.trim() ||
    text.trimStart().startsWith("/")
  )
    return text;

  const { enabled: _enabled, ...identity } = profile;
  const preface = [
    "Use this profile for conversational tone only. Follow project instructions and the user's request first. Keep code, commits, and external writing professional.",
    JSON.stringify(identity),
    "",
  ].join("\n");
  return preface.length + text.length + 1 <= PROVIDER_SEND_TURN_MAX_INPUT_CHARS
    ? `${preface}\n${text}`
    : text;
}
