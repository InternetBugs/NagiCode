import { createRouter, RouterHistory } from "@tanstack/react-router";

import { guestBasePath } from "./guestPage";
import { observeNavigationBlockers } from "./lib/navigationBlockers";
import { routeTree } from "./routeTree.gen";

export function getRouter(history: RouterHistory) {
  return createRouter({
    routeTree,
    basepath: guestBasePath(history.location.pathname) || "/",
    history: observeNavigationBlockers(history),
    context: {},
    defaultPreload: "intent",
  });
}

export type AppRouter = ReturnType<typeof getRouter>;

declare module "@tanstack/react-router" {
  interface Register {
    router: AppRouter;
  }
}
