import { BROWSER_EXTENSION_ORIGIN } from "@t3tools/contracts";
import { isBrowserExtensionPanel } from "../../hostedPairing";

let desktopBearerTokenPromise: Promise<string> | null = null;

// SameSite cookies may be withheld in the frame. A private reply port keeps the
// session out of browser history, storage and other window message listeners.
function requestPanelSession() {
  return new Promise<string>((resolve, reject) => {
    const { port1, port2 } = new MessageChannel();
    const timeout = window.setTimeout(() => {
      port1.close();
      reject(new Error("Browser panel authorization timed out."));
    }, 10000);
    port1.onmessage = ({ data }) => {
      window.clearTimeout(timeout);
      port1.close();
      if (typeof data === "string" && data) resolve(data);
      else reject(new Error("Browser panel authorization failed."));
    };
    window.parent.postMessage("nagi-chat-auth", BROWSER_EXTENSION_ORIGIN, [port2]);
  });
}

export function readDesktopPrimaryBearerToken(): Promise<string | null> {
  if (typeof window === "undefined") {
    return Promise.resolve(null);
  }
  const bridge = window.desktopBridge;
  if (!bridge && !isBrowserExtensionPanel()) {
    return Promise.resolve(null);
  }

  desktopBearerTokenPromise ??= (
    bridge ? bridge.getLocalEnvironmentBearerToken() : requestPanelSession()
  ).catch((error) => {
    desktopBearerTokenPromise = null;
    throw error;
  });
  return desktopBearerTokenPromise;
}

export function __resetDesktopPrimaryAuthForTests(): void {
  desktopBearerTokenPromise = null;
}
