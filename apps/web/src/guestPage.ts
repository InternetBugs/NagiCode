import { extractRelayBasePath } from "@t3tools/shared/advertisedEndpoint";

/** The page a guest link opens. It shows one shared thread to a browser with no T3 session. */
export const GUEST_PAGE_PATH = "/guest";

export function guestBasePath(pathname: string): string | null {
  const prefix = extractRelayBasePath(pathname);
  return pathname === prefix + GUEST_PAGE_PATH ? prefix : null;
}

export function guestRoute(path: string): string {
  return (guestBasePath(window.location.pathname) ?? "") + path;
}

export function isGuestPage(): boolean {
  return guestBasePath(window.location.pathname) !== null;
}
