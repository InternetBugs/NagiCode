import { joinEndpointPath } from "@t3tools/shared/advertisedEndpoint";

export * from "@t3tools/shared/advertisedEndpoint";

export const environmentEndpointUrl = (httpBaseUrl: string, pathname: string): string =>
  joinEndpointPath(httpBaseUrl, pathname);
