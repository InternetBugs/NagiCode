import * as Schema from "effect/Schema";

export const SelfRelayTunnelPhase = Schema.Literals([
  "disabled",
  "connecting",
  "connected",
  "error",
]);
export type SelfRelayTunnelPhase = typeof SelfRelayTunnelPhase.Type;

export const SelfRelayCompanionSyncPhase = Schema.Literals([
  "disabled",
  "idle",
  "syncing",
  "synced",
  "error",
]);
export type SelfRelayCompanionSyncPhase = typeof SelfRelayCompanionSyncPhase.Type;

export const SelfRelayCompanionSyncStatus = Schema.Struct({
  enabled: Schema.Boolean,
  hasSyncKey: Schema.Boolean,
  vaultId: Schema.NullOr(Schema.String),
  phase: SelfRelayCompanionSyncPhase,
  retrying: Schema.optionalKey(Schema.Boolean),
  lastSyncedAt: Schema.NullOr(Schema.String),
  lastError: Schema.NullOr(Schema.String),
});
export type SelfRelayCompanionSyncStatus = typeof SelfRelayCompanionSyncStatus.Type;

export const SelfRelayStatus = Schema.Struct({
  enabled: Schema.Boolean,
  relayUrl: Schema.String,
  publicRelayUrl: Schema.String,
  hasAccessToken: Schema.Boolean,
  useSubdomain: Schema.Boolean,
  phase: SelfRelayTunnelPhase,
  routeId: Schema.NullOr(Schema.String),
  publicUrl: Schema.NullOr(Schema.String),
  hostedAppUrl: Schema.NullOr(Schema.String),
  connectedAt: Schema.NullOr(Schema.String),
  lastError: Schema.NullOr(Schema.String),
  companionSync: SelfRelayCompanionSyncStatus,
});
export type SelfRelayStatus = typeof SelfRelayStatus.Type;

export const SelfRelayConfigureRequest = Schema.Struct({
  enabled: Schema.optionalKey(Schema.Boolean),
  relayUrl: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(512))),
  /** Optional CDN/public origin exposed to remote clients; pass empty string to use relayUrl. */
  publicRelayUrl: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(512))),
  /** Omit to keep the saved token, pass empty string to clear it. */
  accessToken: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(512))),
  useSubdomain: Schema.optionalKey(Schema.Boolean),
  syncCompanion: Schema.optionalKey(Schema.Boolean),
  /** Omit to keep the saved sync key, pass empty string to clear it. */
  companionSyncKey: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(512))),
});
export type SelfRelayConfigureRequest = typeof SelfRelayConfigureRequest.Type;

export const SelfRelayGenerateSyncKeyResult = Schema.Struct({
  syncKey: Schema.String,
  status: SelfRelayStatus,
});
export type SelfRelayGenerateSyncKeyResult = typeof SelfRelayGenerateSyncKeyResult.Type;

export const SelfRelaySyncKeyResult = Schema.Struct({
  syncKey: Schema.String,
});
export type SelfRelaySyncKeyResult = typeof SelfRelaySyncKeyResult.Type;
