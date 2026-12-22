import { EnvironmentId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as SchemaGetter from "effect/SchemaGetter";

import {
  type ConnectionRegistration,
  ConnectionCredential,
  ConnectionProfile,
} from "../connection/catalog.ts";
import { PersistedConnectionTarget } from "../connection/model.ts";
import { credentialConnectionId } from "../connection/routes.ts";
import { StoredPullRequestRoutingPermission } from "../connection/pullRequestRoutingPermissions.ts";

export const StoredConnectionCredential = Schema.Struct({
  connectionId: Schema.String,
  credential: ConnectionCredential,
});
export type StoredConnectionCredential = typeof StoredConnectionCredential.Type;

const CurrentCatalog = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  targets: Schema.Array(PersistedConnectionTarget),
  profiles: Schema.Array(ConnectionProfile),
  credentials: Schema.Array(StoredConnectionCredential),
  // Pull request routing grants. The field name predates the rename and stays, so older and
  // newer clients sharing this document keep reading and revoking the same grants.
  githubRoutingPermissions: Schema.optionalKey(Schema.Array(StoredPullRequestRoutingPermission)),
  disabledEnvironmentIds: Schema.Array(EnvironmentId).pipe(
    Schema.withDecodingDefaultKey(Effect.succeed([])),
  ),
  pinnedEnvironmentIds: Schema.Array(EnvironmentId).pipe(
    Schema.withDecodingDefaultKey(Effect.succeed([])),
  ),
});

// Older catalogs can mix account-owned and independently paired routes for the same host.
const RetiredProfile = Schema.Union([
  Schema.Struct({ connectionId: Schema.String, authorization: Schema.Literal("t3-connect") }),
  Schema.Struct({ connectionId: Schema.String, pairedOver: Schema.Literal("t3-connect") }),
]);
const StoredCatalog = Schema.Struct({
  ...CurrentCatalog.fields,
  targets: Schema.Array(
    Schema.Union([PersistedConnectionTarget, Schema.TaggedStruct("RelayConnectionTarget", {})]),
  ),
  profiles: Schema.Array(Schema.Union([RetiredProfile, ConnectionProfile])),
});

export const ConnectionCatalogDocument = StoredCatalog.pipe(
  Schema.decodeTo(Schema.toType(CurrentCatalog), {
    decode: SchemaGetter.transform((document) => {
      const retired = new Set(
        document.profiles.filter(Schema.is(RetiredProfile)).map((profile) => profile.connectionId),
      );
      const keep = (route: { readonly connectionId: string }) =>
        !retired.has(route.connectionId) &&
        !retired.has(credentialConnectionId(route.connectionId));
      return {
        ...document,
        targets: document.targets.filter(Schema.is(PersistedConnectionTarget)).filter(keep),
        profiles: document.profiles.filter(Schema.is(ConnectionProfile)).filter(keep),
        credentials: document.credentials.filter(keep),
      };
    }),
    encode: SchemaGetter.passthrough(),
  }),
);
export type ConnectionCatalogDocument = typeof ConnectionCatalogDocument.Type;

export const EMPTY_CONNECTION_CATALOG_DOCUMENT: ConnectionCatalogDocument = Object.freeze({
  schemaVersion: 1,
  targets: [],
  profiles: [],
  credentials: [],
  disabledEnvironmentIds: [],
  pinnedEnvironmentIds: [],
});

export function replaceCatalogValue<A>(
  values: ReadonlyArray<A>,
  key: (value: A) => string,
  next: A,
): ReadonlyArray<A> {
  const nextKey = key(next);
  return [...values.filter((value) => key(value) !== nextKey), next];
}

export function removeCatalogValue<A>(
  values: ReadonlyArray<A>,
  key: (value: A) => string,
  removedKey: string,
): ReadonlyArray<A> {
  return values.filter((value) => key(value) !== removedKey);
}

function removeRouteMetadata(
  document: ConnectionCatalogDocument,
  removed: ReadonlyArray<PersistedConnectionTarget>,
): ConnectionCatalogDocument {
  const connectionIds = new Set(removed.map((target) => target.connectionId));
  return {
    ...document,
    profiles: document.profiles.filter((value) => !connectionIds.has(value.connectionId)),
    credentials: document.credentials.filter((value) => !connectionIds.has(value.connectionId)),
  };
}

export function catalogRoutes(
  document: ConnectionCatalogDocument,
  environmentId: EnvironmentId,
): ReadonlyArray<PersistedConnectionTarget> {
  return document.targets.filter((target) => target.environmentId === environmentId);
}

/**
 * Records owned by a dropped route go with it; the environment keeps its
 * position in the catalog. An empty list leaves the environment's other records
 * in place; use `removeConnectionFromCatalog` to forget the environment.
 */
export function setRoutesInCatalog(
  document: ConnectionCatalogDocument,
  environmentId: EnvironmentId,
  routes: ReadonlyArray<PersistedConnectionTarget>,
): ConnectionCatalogDocument {
  const kept = new Set(routes.map((route) => route.connectionId));
  const dropped = catalogRoutes(document, environmentId).filter(
    (target) => !kept.has(target.connectionId),
  );
  const firstIndex = document.targets.findIndex((target) => target.environmentId === environmentId);
  const others = document.targets.filter((target) => target.environmentId !== environmentId);
  const insertAt =
    firstIndex === -1
      ? others.length
      : document.targets.slice(0, firstIndex).filter((t) => t.environmentId !== environmentId)
          .length;
  return {
    ...removeRouteMetadata(document, dropped),
    targets: [...others.slice(0, insertAt), ...routes, ...others.slice(insertAt)],
  };
}

export function registerConnectionInCatalog(
  document: ConnectionCatalogDocument,
  registration: ConnectionRegistration,
  routes: ReadonlyArray<PersistedConnectionTarget> = [registration.target],
): ConnectionCatalogDocument {
  const environmentId = registration.target.environmentId;
  const next = setRoutesInCatalog(document, environmentId, routes);
  return {
    ...next,
    profiles: replaceCatalogValue(
      next.profiles,
      (value) => value.connectionId,
      registration.profile,
    ),
    credentials: replaceCatalogValue(next.credentials, (value) => value.connectionId, {
      connectionId: registration.target.connectionId,
      credential: registration.credential,
    }),
  };
}

export function removeConnectionFromCatalog(
  document: ConnectionCatalogDocument,
  environmentId: EnvironmentId,
  options?: { readonly preservePin?: boolean },
): ConnectionCatalogDocument {
  const next = setRoutesInCatalog(document, environmentId, []);
  return {
    ...next,
    disabledEnvironmentIds: removeCatalogValue(
      next.disabledEnvironmentIds,
      (value) => value,
      environmentId,
    ),
    pinnedEnvironmentIds: options?.preservePin
      ? next.pinnedEnvironmentIds
      : removeCatalogValue(next.pinnedEnvironmentIds, (value) => value, environmentId),
    ...(next.githubRoutingPermissions === undefined
      ? {}
      : {
          githubRoutingPermissions: next.githubRoutingPermissions.filter(
            (permission) => permission.environmentId !== environmentId,
          ),
        }),
  };
}

export function setConnectionEnabledInCatalog(
  document: ConnectionCatalogDocument,
  environmentId: EnvironmentId,
  enabled: boolean,
): ConnectionCatalogDocument {
  const registered = document.targets.some((target) => target.environmentId === environmentId);
  const without = removeCatalogValue(
    document.disabledEnvironmentIds,
    (value) => value,
    environmentId,
  );
  return {
    ...document,
    disabledEnvironmentIds: registered && !enabled ? [...without, environmentId] : without,
  };
}

export function setConnectionPinnedInCatalog(
  document: ConnectionCatalogDocument,
  environmentId: EnvironmentId,
  pinned: boolean,
): ConnectionCatalogDocument {
  const alreadyPinned = document.pinnedEnvironmentIds.includes(environmentId);
  if (alreadyPinned === pinned) {
    return document;
  }
  const without = removeCatalogValue(
    document.pinnedEnvironmentIds,
    (value) => value,
    environmentId,
  );
  return {
    ...document,
    pinnedEnvironmentIds: pinned ? [...without, environmentId] : without,
  };
}
