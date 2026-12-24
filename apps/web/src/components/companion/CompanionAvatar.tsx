import type { EnvironmentId } from "@t3tools/contracts";
import { Face } from "./Face";
import { type Action, usePortraitLibrary } from "./portraits";

export function CompanionAvatar({
  environmentId,
  companionId,
  action = "idle",
  name,
  size,
}: {
  environmentId: EnvironmentId;
  companionId: string;
  action?: Action;
  name: string;
  size: number;
}) {
  const identity = usePortraitLibrary(environmentId, true, companionId);
  return <Face identity={identity} name={name} size={size} action={action} />;
}
