import type { CompanionAuthor, ScopedThreadRef } from "@t3tools/contracts";
import { createCompanionChatOpener } from "../../../../mobile-nitro/src/features/thread/companionChat";
import * as Dialog from "../../components/ui/Dialog";
import { m } from "../../i18n/messages";
import { uuidv4 } from "../../lib/uuid";
import { appAtomRegistry } from "../../state/atom-registry";
import { serverEnvironment } from "../../state/server";
import { readEnvironmentScope } from "../../state/session";
import {
  environmentThreadDetails,
  environmentThreadShells,
  threadEnvironment,
} from "../../state/threads";
import { waitForThreadShell, watchShownPage } from "./threadForkNavigation";
import { useOpenLinkedThread } from "./useOpenLinkedThread";

const openChat = createCompanionChatOpener({
  appAtomRegistry,
  environmentThreadDetails,
  environmentThreadShells,
  serverEnvironment,
  threadEnvironment,
  readEnvironmentScope,
  randomUUID: uuidv4,
  waitForThreadShell,
  alert: Dialog.alert,
  m,
});

export function useCompanionChat() {
  const openLinkedThread = useOpenLinkedThread();
  return (source: ScopedThreadRef, author: CompanionAuthor) => {
    const stillHere = watchShownPage();
    void openChat(source, author, (target) => {
      if (stillHere()) openLinkedThread(target);
    });
  };
}
