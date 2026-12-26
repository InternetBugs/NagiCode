import {
  activeCompanionId,
  builtInCompanionProfile,
  DEFAULT_COMPANION_PREFERENCES,
  type CompanionDiary,
  DEFAULT_COMPANION_PROFILE,
  IROHA_COMPANION_ID,
  isBuiltInCompanionId,
  type CompanionCharacter,
  type CompanionNote,
  type CompanionPortraitAction,
  type CompanionPortraitContentType,
  type CompanionPortraitMetadata,
  type CompanionPreferences,
  type ServerSettings,
} from "@t3tools/contracts";
import {
  base64UrlToBytes,
  bytesToBase64Url,
  decryptVaultBlob,
  decryptVaultBytes,
  deriveVaultCredentials,
  deriveVaultEncryptionKey,
  encryptVaultBlob,
  encryptVaultBytes,
  formatVaultAuthorizationHeader,
  generateRandomSecret,
  SELF_RELAY_TOKEN_HEADER,
  type EncryptedVaultDocument,
  type SelfRelayVaultKind,
  type VaultStateResponse,
} from "@t3tools/shared/selfRelay";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { HttpClient, HttpClientRequest } from "effect/http";

import * as ServerSecretStore from "../auth/ServerSecretStore.ts";
import * as CompanionMemory from "../companion/Memory.ts";
import * as CompanionPortraits from "../companion/Portraits.ts";
import * as ServerSettingsService from "../serverSettings.ts";

const META_SECRET_KEY = "self-relay-companion-sync-meta";
const BLOB_CHUNK_BYTES = 2 * 1024 * 1024;

const UnknownJson = Schema.fromJsonString(Schema.Unknown);
const decodeUnknownJson = Schema.decodeUnknownOption(UnknownJson);
const encodeUnknownJson = Schema.encodeSync(UnknownJson);

type VaultCryptoKey = Awaited<ReturnType<typeof deriveVaultEncryptionKey>>;

export class CompanionVaultSyncError extends Schema.TaggedError<CompanionVaultSyncError>()(
  "CompanionVaultSyncError",
  { message: Schema.String, cause: Schema.optional(Schema.Defect()) },
) {}

// Only the initial read can restart reconciliation before any local or remote writes.
export class CompanionVaultUnavailable extends Schema.TaggedError<CompanionVaultUnavailable>()(
  "CompanionVaultUnavailable",
  { cause: Schema.Defect() },
) {
  override get message(): string {
    return "Could not reach relay vault.";
  }
}

type SyncedCharacterEntry =
  | { readonly deleted: false; readonly profile: CompanionCharacter; readonly updatedAt: number }
  | { readonly deleted: true; readonly deletedAt: number };

interface SyncedProfilesPayload {
  readonly version: 1;
  readonly active: {
    readonly id: string;
    readonly enabled: boolean;
    readonly subagentPersonaEnabled: boolean;
    readonly updatedAt: number;
  };
  readonly characters: Record<string, SyncedCharacterEntry>;
}

type SyncedNoteEntry =
  | {
      readonly deleted: false;
      readonly note: CompanionNote | CompanionDiary;
      readonly updatedAt: number;
    }
  | { readonly deleted: true; readonly deletedAt: number };

function sharedPreferences({
  excludedProjects: _projects,
  privateThreads: _threads,
  ...shared
}: CompanionPreferences) {
  return shared;
}

interface SyncedJournalPayload {
  readonly version: 2;
  readonly preferences: ReturnType<typeof sharedPreferences>;
  readonly preferencesUpdatedAt: number;
  readonly notes: Record<string, SyncedNoteEntry>;
}

type SyncedPortraitEntry =
  | {
      readonly deleted: false;
      readonly companionId: string;
      readonly action: CompanionPortraitAction;
      readonly version: string;
      readonly contentType: CompanionPortraitContentType;
      readonly sheet?: boolean;
      readonly preview: string;
      readonly size: number;
      readonly updatedAt: number;
    }
  | {
      readonly deleted: true;
      readonly companionId: string;
      readonly action: CompanionPortraitAction;
      readonly deletedAt: number;
    };

interface SyncedPortraitsManifest {
  readonly version: 1;
  readonly slots: Record<string, SyncedPortraitEntry>;
}

interface LocalSyncMeta {
  readonly version: 1;
  readonly vaultId: string;
  readonly profiles: SyncedProfilesPayload | null;
  readonly journal: SyncedJournalPayload | null;
  readonly portraits: SyncedPortraitsManifest | null;
}

export interface CompanionVaultSyncContext {
  readonly relayUrl: string;
  readonly accessToken?: string | undefined;
  readonly syncKey: string;
  readonly hostId: string;
  readonly onApplyingSettings: (applying: boolean) => void;
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(stableJson).join(",")}]`;
  }
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record)
      .filter((key) => record[key] !== undefined)
      .toSorted();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${stableJson(record[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function sameValue(left: unknown, right: unknown): boolean {
  return stableJson(left) === stableJson(right);
}

function entryTimestamp(
  entry:
    | { readonly deleted: false; readonly updatedAt: number }
    | { readonly deleted: true; readonly deletedAt: number },
): number {
  return entry.deleted ? entry.deletedAt : entry.updatedAt;
}

function portraitSlotKey(companionId: string, action: CompanionPortraitAction): string {
  return `${companionId}:${action}`;
}

function extractLocalCharacters(settings: Pick<ServerSettings, "companion" | "companionLibrary">): {
  readonly activeId: string;
  readonly enabled: boolean;
  readonly subagentPersonaEnabled: boolean;
  readonly characters: Record<string, CompanionCharacter>;
} {
  const activeId = activeCompanionId(settings);
  const enabled = settings.companion?.enabled ?? false;
  const subagentPersonaEnabled = settings.companion?.subagentPersonaEnabled ?? false;
  const characters: Record<string, CompanionCharacter> = {};
  for (const entry of settings.companionLibrary?.inactive ?? []) {
    characters[entry.id] = entry.profile;
  }
  if (!isBuiltInCompanionId(activeId) && settings.companion) {
    const {
      enabled: _enabled,
      subagentPersonaEnabled: _subagentPersonaEnabled,
      ...profile
    } = settings.companion;
    characters[activeId] = profile;
  }
  return { activeId, enabled, subagentPersonaEnabled, characters };
}

function buildLocalProfilesPayload(
  settings: Pick<ServerSettings, "companion" | "companionLibrary">,
  previous: SyncedProfilesPayload | null,
  now: number,
): SyncedProfilesPayload {
  const current = extractLocalCharacters(settings);
  const characters: Record<string, SyncedCharacterEntry> = {};

  for (const [id, profile] of Object.entries(current.characters)) {
    const prev = previous?.characters[id];
    if (prev && !prev.deleted && sameValue(prev.profile, profile)) {
      characters[id] = prev;
    } else {
      const updatedAt = prev ? Math.max(now, entryTimestamp(prev) + 1) : now;
      characters[id] = { deleted: false, profile, updatedAt };
    }
  }

  for (const [id, prev] of Object.entries(previous?.characters ?? {})) {
    if (id in characters) continue;
    characters[id] = prev.deleted
      ? prev
      : { deleted: true, deletedAt: Math.max(now, entryTimestamp(prev) + 1) };
  }

  const isUntouchedDefaultActive =
    current.activeId === IROHA_COMPANION_ID &&
    current.enabled === DEFAULT_COMPANION_PROFILE.enabled &&
    current.subagentPersonaEnabled === DEFAULT_COMPANION_PROFILE.subagentPersonaEnabled;
  const activeUpdatedAt = previous
    ? previous.active.id !== current.activeId ||
      previous.active.enabled !== current.enabled ||
      (previous.active.subagentPersonaEnabled ?? false) !== current.subagentPersonaEnabled
      ? Math.max(now, previous.active.updatedAt + 1)
      : previous.active.updatedAt
    : isUntouchedDefaultActive
      ? 0
      : now;
  return {
    version: 1,
    active: {
      id: current.activeId,
      enabled: current.enabled,
      subagentPersonaEnabled: current.subagentPersonaEnabled,
      updatedAt: activeUpdatedAt,
    },
    characters,
  };
}

function mergeProfiles(
  local: SyncedProfilesPayload,
  remote: SyncedProfilesPayload | null,
): SyncedProfilesPayload {
  if (!remote) return local;
  const characters: Record<string, SyncedCharacterEntry> = {};
  const ids = new Set([...Object.keys(local.characters), ...Object.keys(remote.characters)]);
  for (const id of ids) {
    const l = local.characters[id];
    const r = remote.characters[id];
    if (l && !r) characters[id] = l;
    else if (r && !l) characters[id] = r;
    else if (l && r) {
      characters[id] = entryTimestamp(r) > entryTimestamp(l) ? r : l;
    }
  }
  let active = remote.active.updatedAt > local.active.updatedAt ? remote.active : local.active;
  if (!isBuiltInCompanionId(active.id)) {
    const chosen = characters[active.id];
    if (!chosen || chosen.deleted) {
      active = { ...active, id: IROHA_COMPANION_ID };
    }
  }
  return { version: 1, active, characters };
}

function toSettingsCompanionPatch(merged: SyncedProfilesPayload): {
  readonly companion: NonNullable<ServerSettings["companion"]>;
  readonly companionLibrary: NonNullable<ServerSettings["companionLibrary"]>;
} {
  const activeId =
    isBuiltInCompanionId(merged.active.id) ||
    merged.active.id === "legacy" ||
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(merged.active.id)
      ? merged.active.id
      : IROHA_COMPANION_ID;
  const activeEntry = merged.characters[activeId];
  const activeCharacter =
    builtInCompanionProfile(activeId) ??
    (activeEntry && !activeEntry.deleted ? activeEntry.profile : undefined);
  const resolvedActiveId = activeCharacter ? activeId : IROHA_COMPANION_ID;
  const inactive = Object.entries(merged.characters)
    .filter(
      (pair): pair is [string, Extract<SyncedCharacterEntry, { deleted: false }>] =>
        !pair[1].deleted &&
        pair[0] !== resolvedActiveId &&
        (pair[0] === "legacy" ||
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(pair[0])),
    )
    .toSorted(([a], [b]) => a.localeCompare(b))
    .map(([id, entry]) => ({ id, profile: entry.profile }));
  return {
    companion: {
      ...(activeCharacter ?? DEFAULT_COMPANION_PROFILE),
      enabled: merged.active.enabled,
      subagentPersonaEnabled: merged.active.subagentPersonaEnabled ?? false,
    },
    companionLibrary: {
      activeId: resolvedActiveId as NonNullable<ServerSettings["companionLibrary"]>["activeId"],
      inactive: inactive as NonNullable<ServerSettings["companionLibrary"]>["inactive"],
    },
  };
}

function buildLocalJournalPayload(
  snapshot: {
    readonly notes: ReadonlyArray<CompanionNote>;
    readonly diaries: ReadonlyArray<CompanionDiary>;
    readonly preferences: CompanionPreferences;
  },
  previous: SyncedJournalPayload | null,
  now: number,
): SyncedJournalPayload {
  const notes: Record<string, SyncedNoteEntry> = {};
  for (const note of [...snapshot.notes, ...snapshot.diaries]) {
    const recordId = ("body" in note ? "diary:" : "memory:") + note.id;
    const prev = previous?.notes[recordId];
    if (prev && !prev.deleted && sameValue(prev.note, note)) {
      notes[recordId] = prev;
    } else {
      const updatedAt = prev ? Math.max(now, entryTimestamp(prev) + 1) : now;
      notes[recordId] = { deleted: false, note, updatedAt };
    }
  }
  for (const [id, prev] of Object.entries(previous?.notes ?? {})) {
    if (id in notes) continue;
    notes[id] = prev.deleted
      ? prev
      : { deleted: true, deletedAt: Math.max(now, entryTimestamp(prev) + 1) };
  }
  const preferences = sharedPreferences(snapshot.preferences);
  const preferencesUpdatedAt = previous
    ? !sameValue(previous.preferences, preferences)
      ? Math.max(now, previous.preferencesUpdatedAt + 1)
      : previous.preferencesUpdatedAt
    : sameValue(preferences, sharedPreferences(DEFAULT_COMPANION_PREFERENCES))
      ? 0
      : now;
  return {
    version: 2,
    preferences,
    preferencesUpdatedAt,
    notes,
  };
}

function mergeJournal(
  local: SyncedJournalPayload,
  remote: SyncedJournalPayload | null,
): SyncedJournalPayload {
  if (remote?.version !== 2) return local;
  const notes: Record<string, SyncedNoteEntry> = {};
  const ids = new Set([...Object.keys(local.notes), ...Object.keys(remote.notes)]);
  for (const id of ids) {
    const l = local.notes[id];
    const r = remote.notes[id];
    if (l && !r) notes[id] = l;
    else if (r && !l) notes[id] = r;
    else if (l && r) {
      notes[id] = entryTimestamp(r) > entryTimestamp(l) ? r : l;
    }
  }
  const useRemotePrefs = remote.preferencesUpdatedAt > local.preferencesUpdatedAt;
  return {
    version: 2,
    preferences: useRemotePrefs
      ? sharedPreferences({ ...DEFAULT_COMPANION_PREFERENCES, ...remote.preferences })
      : local.preferences,
    preferencesUpdatedAt: useRemotePrefs ? remote.preferencesUpdatedAt : local.preferencesUpdatedAt,
    notes,
  };
}

function buildLocalPortraitsManifest(
  localPortraits: ReadonlyArray<CompanionPortraitMetadata>,
  previous: SyncedPortraitsManifest | null,
  now: number,
): SyncedPortraitsManifest {
  const slots: Record<string, SyncedPortraitEntry> = {};
  for (const portrait of localPortraits) {
    const key = portraitSlotKey(portrait.companionId, portrait.action);
    const prev = previous?.slots[key];
    if (prev && !prev.deleted && prev.version === portrait.version) {
      slots[key] = prev;
    } else {
      const updatedAt = prev ? Math.max(now, entryTimestamp(prev) + 1) : now;
      slots[key] = {
        deleted: false,
        companionId: portrait.companionId,
        action: portrait.action,
        version: portrait.version,
        contentType: portrait.contentType,
        ...(portrait.sheet ? { sheet: true } : {}),
        preview: portrait.preview,
        size: portrait.size,
        updatedAt,
      };
    }
  }
  for (const [key, prev] of Object.entries(previous?.slots ?? {})) {
    if (key in slots) continue;
    slots[key] = prev.deleted
      ? prev
      : {
          deleted: true,
          companionId: prev.companionId,
          action: prev.action,
          deletedAt: Math.max(now, entryTimestamp(prev) + 1),
        };
  }
  return { version: 1, slots };
}

function mergePortraitsManifest(
  local: SyncedPortraitsManifest,
  remote: SyncedPortraitsManifest | null,
): SyncedPortraitsManifest {
  if (!remote) return local;
  const slots: Record<string, SyncedPortraitEntry> = {};
  const keys = new Set([...Object.keys(local.slots), ...Object.keys(remote.slots)]);
  for (const key of keys) {
    const l = local.slots[key];
    const r = remote.slots[key];
    if (l && !r) slots[key] = l;
    else if (r && !l) slots[key] = r;
    else if (l && r) {
      slots[key] = entryTimestamp(r) > entryTimestamp(l) ? r : l;
    }
  }
  return { version: 1, slots };
}

function vaultHeaders(
  authPreimage: string,
  accessToken: string | undefined,
): Record<string, string> {
  return {
    authorization: formatVaultAuthorizationHeader(authPreimage),
    ...(accessToken ? { [SELF_RELAY_TOKEN_HEADER]: accessToken } : {}),
  };
}

function decryptDocumentJson<T>(
  key: VaultCryptoKey,
  doc: EncryptedVaultDocument | null,
  label: string,
): Effect.Effect<T | null, CompanionVaultSyncError> {
  if (!doc) return Effect.succeed(null);
  return Effect.tryPromise({
    try: () => decryptVaultBytes(key, doc.iv, base64UrlToBytes(doc.ciphertext)),
    catch: (cause) =>
      new CompanionVaultSyncError({
        message: `Could not decrypt ${label}. Check that the sync key matches.`,
        cause,
      }),
  }).pipe(
    Effect.flatMap((plaintext) => {
      const parsed = decodeUnknownJson(new TextDecoder().decode(plaintext));
      return Option.isSome(parsed)
        ? Effect.succeed(parsed.value as T)
        : Effect.fail(
            new CompanionVaultSyncError({
              message: `Could not decode ${label}. Check that the sync key matches.`,
            }),
          );
    }),
  );
}

function encryptDocumentJson(
  key: VaultCryptoKey,
  value: unknown,
): Effect.Effect<{ readonly iv: string; readonly ciphertext: string }, CompanionVaultSyncError> {
  const bytes = new TextEncoder().encode(encodeUnknownJson(value));
  return Effect.tryPromise({
    try: async () => {
      const encrypted = await encryptVaultBytes(key, bytes);
      return { iv: encrypted.iv, ciphertext: bytesToBase64Url(encrypted.ciphertext) };
    },
    catch: (cause) =>
      new CompanionVaultSyncError({ message: "Could not encrypt companion vault data.", cause }),
  });
}

export const reconcileCompanionVault = Effect.fn("selfRelay.reconcileCompanionVault")(function* (
  ctx: CompanionVaultSyncContext,
) {
  const httpClient = yield* HttpClient.HttpClient;
  const secrets = yield* ServerSecretStore.ServerSecretStore;
  const serverSettings = yield* ServerSettingsService.ServerSettingsService;
  const memory = yield* CompanionMemory.Memory;
  const portraits = yield* CompanionPortraits.Portraits;

  const { vaultId, authPreimage } = yield* Effect.promise(() =>
    deriveVaultCredentials(ctx.syncKey),
  );
  const encryptionKey = yield* Effect.promise(() => deriveVaultEncryptionKey(ctx.syncKey));
  const headers = vaultHeaders(authPreimage, ctx.accessToken);

  const fetchVaultState = Effect.gen(function* () {
    const req = HttpClientRequest.get(`${ctx.relayUrl}/relay/vault/${vaultId}/state`).pipe(
      HttpClientRequest.setHeaders(headers),
    );
    // Leave room for four connection attempts and backoff within the client's 60 s request.
    const reader = httpClient.pipe(HttpClient.timeout("10 seconds"), HttpClient.filterStatusOk);
    const text = yield* reader.execute(req).pipe(
      Effect.flatMap((res) => res.text),
      Effect.mapError((cause) => {
        if (HttpClient.isTransientError(cause) || cause.reason._tag === "DecodeError") {
          return new CompanionVaultUnavailable({ cause });
        }
        return new CompanionVaultSyncError({
          message: cause.response
            ? `Relay vault read failed (${cause.response.status}).`
            : "Could not read relay vault.",
          cause,
        });
      }),
    );
    const parsed = decodeUnknownJson(text);
    if (Option.isNone(parsed)) {
      return yield* new CompanionVaultSyncError({ message: "Invalid relay vault response." });
    }
    return parsed.value as VaultStateResponse;
  });

  const putVaultDoc = Effect.fn("selfRelay.vault.putDocument")(function* (input: {
    readonly kind: SelfRelayVaultKind;
    readonly expectedRevision: number;
    readonly iv: string;
    readonly ciphertext: string;
  }) {
    const req = HttpClientRequest.put(
      `${ctx.relayUrl}/relay/vault/${vaultId}/state/${input.kind}`,
    ).pipe(
      HttpClientRequest.setHeaders(headers),
      HttpClientRequest.bodyJsonUnsafe({
        expectedRevision: input.expectedRevision,
        iv: input.iv,
        ciphertext: input.ciphertext,
        sourceHostId: ctx.hostId,
      }),
    );
    const res = yield* httpClient.execute(req).pipe(
      Effect.mapError(
        (cause) =>
          new CompanionVaultSyncError({
            message: `Relay vault write (${input.kind}) failed.`,
            cause,
          }),
      ),
    );
    const text = yield* res.text.pipe(Effect.orElseSucceed(() => ""));
    const parsed = decodeUnknownJson(text);
    if (res.status === 409) {
      const current =
        Option.isSome(parsed) && typeof parsed.value === "object" && parsed.value !== null
          ? ((parsed.value as { current?: EncryptedVaultDocument | null }).current ?? null)
          : null;
      return { ok: false as const, current };
    }
    if (res.status < 200 || res.status >= 300 || Option.isNone(parsed)) {
      return yield* new CompanionVaultSyncError({
        message: `Relay vault write (${input.kind}) failed (${res.status}).`,
      });
    }
    return { ok: true as const, document: parsed.value as EncryptedVaultDocument };
  });

  const ensureBlobUploaded = Effect.fn("selfRelay.vault.ensureBlobUploaded")(function* (
    blobId: string,
    companionId: string,
    action: CompanionPortraitAction,
  ) {
    const blobUrl = `${ctx.relayUrl}/relay/vault/${vaultId}/blobs/${blobId}`;
    const headReq = HttpClientRequest.head(blobUrl).pipe(HttpClientRequest.setHeaders(headers));
    const headRes = yield* httpClient
      .execute(headReq)
      .pipe(
        Effect.mapError(
          (cause) =>
            new CompanionVaultSyncError({ message: "Could not check portrait blob.", cause }),
        ),
      );
    if (headRes.status >= 200 && headRes.status < 300) return;

    const file = yield* portraits
      .read(companionId, action)
      .pipe(
        Effect.mapError(
          (cause) =>
            new CompanionVaultSyncError({ message: "Could not read local portrait.", cause }),
        ),
      );
    const encrypted = yield* Effect.tryPromise({
      try: () => encryptVaultBlob(encryptionKey, file.bytes),
      catch: (cause) =>
        new CompanionVaultSyncError({ message: "Could not encrypt portrait blob.", cause }),
    });
    if (encrypted.byteLength <= BLOB_CHUNK_BYTES) {
      const putReq = HttpClientRequest.put(blobUrl).pipe(
        HttpClientRequest.setHeaders(headers),
        HttpClientRequest.bodyUint8Array(encrypted, "application/octet-stream"),
      );
      const putRes = yield* httpClient
        .execute(putReq)
        .pipe(
          Effect.mapError(
            (cause) =>
              new CompanionVaultSyncError({ message: "Portrait blob upload failed.", cause }),
          ),
        );
      if (putRes.status < 200 || putRes.status >= 300) {
        return yield* new CompanionVaultSyncError({
          message: `Portrait blob upload failed (${putRes.status}).`,
        });
      }
      return;
    }

    // Chunk uploads larger than 2 MiB so portraits pass cleanly through CDN/WAF body limits.
    const uploadId = generateRandomSecret(16);
    const totalChunks = Math.ceil(encrypted.byteLength / BLOB_CHUNK_BYTES);
    for (let index = 0; index < totalChunks; index++) {
      const start = index * BLOB_CHUNK_BYTES;
      const slice = encrypted.subarray(
        start,
        Math.min(encrypted.byteLength, start + BLOB_CHUNK_BYTES),
      );
      const chunkUrl = `${blobUrl}/chunks/${index}?uploadId=${encodeURIComponent(uploadId)}&total=${totalChunks}`;
      let uploaded = false;
      let lastStatus = 0;
      for (let attempt = 0; attempt < 2; attempt++) {
        const chunkReq = HttpClientRequest.put(chunkUrl).pipe(
          HttpClientRequest.setHeaders(headers),
          HttpClientRequest.bodyUint8Array(slice, "application/octet-stream"),
        );
        const chunkRes = yield* httpClient.execute(chunkReq).pipe(Effect.option);
        if (
          Option.isSome(chunkRes) &&
          chunkRes.value.status >= 200 &&
          chunkRes.value.status < 300
        ) {
          uploaded = true;
          break;
        }
        lastStatus = Option.isSome(chunkRes) ? chunkRes.value.status : 0;
      }
      if (!uploaded) {
        return yield* new CompanionVaultSyncError({
          message: `Portrait blob chunk ${index + 1}/${totalChunks} upload failed (${lastStatus || "network"}).`,
        });
      }
    }

    const commitReq = HttpClientRequest.post(`${blobUrl}/commit`).pipe(
      HttpClientRequest.setHeaders(headers),
      HttpClientRequest.bodyJsonUnsafe({ uploadId, total: totalChunks }),
    );
    const commitRes = yield* httpClient
      .execute(commitReq)
      .pipe(
        Effect.mapError(
          (cause) =>
            new CompanionVaultSyncError({ message: "Portrait blob commit failed.", cause }),
        ),
      );
    if (commitRes.status < 200 || commitRes.status >= 300) {
      return yield* new CompanionVaultSyncError({
        message: `Portrait blob commit failed (${commitRes.status}).`,
      });
    }
  });

  const downloadBlob = Effect.fn("selfRelay.vault.downloadBlob")(function* (blobId: string) {
    const blobUrl = `${ctx.relayUrl}/relay/vault/${vaultId}/blobs/${blobId}`;
    const req = HttpClientRequest.get(blobUrl).pipe(HttpClientRequest.setHeaders(headers));
    const res = yield* httpClient
      .execute(req)
      .pipe(
        Effect.mapError(
          (cause) =>
            new CompanionVaultSyncError({ message: "Portrait blob download failed.", cause }),
        ),
      );
    if (res.status < 200 || res.status >= 300) {
      return yield* new CompanionVaultSyncError({
        message: `Portrait blob download failed (${res.status}).`,
      });
    }
    const packed = yield* res.arrayBuffer.pipe(
      Effect.map((buf) => new Uint8Array(buf)),
      Effect.mapError(
        (cause) => new CompanionVaultSyncError({ message: "Could not read portrait blob.", cause }),
      ),
    );
    return yield* Effect.tryPromise({
      try: () => decryptVaultBlob(encryptionKey, packed),
      catch: (cause) =>
        new CompanionVaultSyncError({
          message: "Could not decrypt portrait blob. Check that the sync key matches.",
          cause,
        }),
    });
  });

  const readMeta = Effect.gen(function* () {
    const stored = yield* secrets
      .get(META_SECRET_KEY)
      .pipe(Effect.orElseSucceed(() => Option.none()));
    if (Option.isNone(stored)) return null;
    const parsed = decodeUnknownJson(new TextDecoder().decode(stored.value));
    if (Option.isNone(parsed) || typeof parsed.value !== "object" || parsed.value === null) {
      return null;
    }
    const candidate = parsed.value as LocalSyncMeta;
    return candidate.vaultId === vaultId ? candidate : null;
  });

  const writeMeta = (meta: LocalSyncMeta) =>
    secrets
      .set(META_SECRET_KEY, new TextEncoder().encode(JSON.stringify(meta)))
      .pipe(Effect.ignore);

  const meta = yield* readMeta;
  const now = yield* Clock.currentTimeMillis;
  const remoteState = yield* fetchVaultState;

  // 1. Reconcile companion profiles & library.
  let profilesDoc = remoteState.profiles;
  let mergedProfiles: SyncedProfilesPayload = buildLocalProfilesPayload(
    yield* serverSettings.getSettings,
    meta?.profiles ?? null,
    now,
  );
  for (let attempt = 0; attempt < 2; attempt++) {
    const currentSettings = yield* serverSettings.getSettings;
    const localProfiles = buildLocalProfilesPayload(currentSettings, meta?.profiles ?? null, now);
    const remoteProfiles = yield* decryptDocumentJson<SyncedProfilesPayload>(
      encryptionKey,
      profilesDoc,
      "companion profiles",
    );
    mergedProfiles = mergeProfiles(localProfiles, remoteProfiles);

    const nextPatch = toSettingsCompanionPatch(mergedProfiles);
    if (
      !sameValue(
        {
          companion: currentSettings.companion,
          companionLibrary: currentSettings.companionLibrary,
        },
        nextPatch,
      )
    ) {
      ctx.onApplyingSettings(true);
      yield* serverSettings
        .updateSettings({
          companionLibrary: {
            type: "replace",
            companion: nextPatch.companion,
            companionLibrary: nextPatch.companionLibrary,
          },
        })
        .pipe(
          Effect.ensuring(Effect.sync(() => ctx.onApplyingSettings(false))),
          Effect.mapError(
            (cause) =>
              new CompanionVaultSyncError({ message: "Could not apply synced profiles.", cause }),
          ),
        );
    }

    if (!remoteProfiles || !sameValue(mergedProfiles, remoteProfiles)) {
      const encrypted = yield* encryptDocumentJson(encryptionKey, mergedProfiles);
      const putResult = yield* putVaultDoc({
        kind: "profiles",
        expectedRevision: profilesDoc?.revision ?? 0,
        iv: encrypted.iv,
        ciphertext: encrypted.ciphertext,
      });
      if (!putResult.ok) {
        profilesDoc = putResult.current;
        continue;
      }
      profilesDoc = putResult.document;
    }
    break;
  }

  // 2. Reconcile memories & diary (journal).
  let journalDoc = remoteState.journal;
  const initialSnapshot = yield* memory
    .readSyncSnapshot()
    .pipe(
      Effect.mapError(
        (cause) =>
          new CompanionVaultSyncError({ message: "Could not read local memories.", cause }),
      ),
    );
  let mergedJournal: SyncedJournalPayload = buildLocalJournalPayload(
    initialSnapshot,
    meta?.journal?.version === 2 ? meta.journal : null,
    now,
  );
  for (let attempt = 0; attempt < 2; attempt++) {
    const localSnapshot = yield* memory
      .readSyncSnapshot()
      .pipe(
        Effect.mapError(
          (cause) =>
            new CompanionVaultSyncError({ message: "Could not read local memories.", cause }),
        ),
      );
    const localJournal = buildLocalJournalPayload(
      localSnapshot,
      meta?.journal?.version === 2 ? meta.journal : null,
      now,
    );
    const remoteJournal = yield* decryptDocumentJson<SyncedJournalPayload>(
      encryptionKey,
      journalDoc,
      "companion memories",
    );
    mergedJournal = mergeJournal(localJournal, remoteJournal);

    const records = Object.values(mergedJournal.notes)
      .filter((entry): entry is Extract<SyncedNoteEntry, { deleted: false }> => !entry.deleted)
      .map((entry) => entry.note)
      .toSorted(
        (left, right) => left.date.localeCompare(right.date) || left.id.localeCompare(right.id),
      );
    const mergedNotes = records.filter((entry) => "text" in entry);
    const mergedDiaries = records.filter((entry) => "body" in entry);
    const preferences = {
      ...mergedJournal.preferences,
      privateThreads: localSnapshot.preferences.privateThreads,
      excludedProjects: localSnapshot.preferences.excludedProjects,
    };
    if (
      !sameValue(localSnapshot.notes, mergedNotes) ||
      !sameValue(localSnapshot.diaries, mergedDiaries) ||
      !sameValue(localSnapshot.preferences, preferences)
    ) {
      yield* memory
        .applySyncedJournal({
          notes: mergedNotes,
          diaries: mergedDiaries,
          revision: localSnapshot.revision,
          preferences,
        })
        .pipe(
          Effect.mapError(
            (cause) =>
              new CompanionVaultSyncError({ message: "Could not apply synced memories.", cause }),
          ),
        );
    }

    if (!remoteJournal || !sameValue(mergedJournal, remoteJournal)) {
      const encrypted = yield* encryptDocumentJson(encryptionKey, mergedJournal);
      const putResult = yield* putVaultDoc({
        kind: "journal",
        expectedRevision: journalDoc?.revision ?? 0,
        iv: encrypted.iv,
        ciphertext: encrypted.ciphertext,
      });
      if (!putResult.ok) {
        if (attempt === 1)
          return yield* new CompanionVaultSyncError({
            message: "Companion journal changed during sync.",
          });
        journalDoc = putResult.current;
        continue;
      }
      journalDoc = putResult.document;
    }
    break;
  }

  // 3. Reconcile custom portraits & encrypted blobs.
  let manifestDoc = remoteState.portraitsManifest;
  const initialPortraits = yield* portraits.list().pipe(
    Effect.map((lib) => lib.portraits),
    Effect.mapError(
      (cause) => new CompanionVaultSyncError({ message: "Could not list local portraits.", cause }),
    ),
  );
  let mergedManifest: SyncedPortraitsManifest = buildLocalPortraitsManifest(
    initialPortraits,
    meta?.portraits ?? null,
    now,
  );
  for (let attempt = 0; attempt < 2; attempt++) {
    const localList = yield* portraits.list().pipe(
      Effect.map((lib) => lib.portraits),
      Effect.mapError(
        (cause) =>
          new CompanionVaultSyncError({ message: "Could not list local portraits.", cause }),
      ),
    );
    const localBySlot = new Map(
      localList.map((entry) => [portraitSlotKey(entry.companionId, entry.action), entry]),
    );
    const localManifest = buildLocalPortraitsManifest(localList, meta?.portraits ?? null, now);
    const remoteManifest = yield* decryptDocumentJson<SyncedPortraitsManifest>(
      encryptionKey,
      manifestDoc,
      "companion portraits",
    );
    mergedManifest = mergePortraitsManifest(localManifest, remoteManifest);

    for (const [slotKey, entry] of Object.entries(mergedManifest.slots)) {
      const localPortrait = localBySlot.get(slotKey);
      if (entry.deleted) {
        if (localPortrait) {
          yield* portraits
            .remove(entry.companionId, entry.action, { silent: true })
            .pipe(Effect.ignore);
        }
        continue;
      }
      if (localPortrait && localPortrait.version === entry.version) {
        yield* ensureBlobUploaded(entry.version, entry.companionId, entry.action);
      } else {
        const bytes = yield* downloadBlob(entry.version);
        yield* portraits
          .save(
            {
              companionId: entry.companionId,
              action: entry.action,
              contentType: entry.contentType,
              ...(entry.sheet ? { sheet: true } : {}),
              preview: entry.preview,
            },
            bytes,
            { silent: true },
          )
          .pipe(
            Effect.mapError(
              (cause) =>
                new CompanionVaultSyncError({
                  message: "Could not save synced portrait.",
                  cause,
                }),
            ),
          );
      }
    }

    if (!remoteManifest || !sameValue(mergedManifest, remoteManifest)) {
      const encrypted = yield* encryptDocumentJson(encryptionKey, mergedManifest);
      const putResult = yield* putVaultDoc({
        kind: "portraitsManifest",
        expectedRevision: manifestDoc?.revision ?? 0,
        iv: encrypted.iv,
        ciphertext: encrypted.ciphertext,
      });
      if (!putResult.ok) {
        manifestDoc = putResult.current;
        continue;
      }
      manifestDoc = putResult.document;
    }
    break;
  }

  yield* writeMeta({
    version: 1,
    vaultId,
    profiles: mergedProfiles,
    journal: mergedJournal,
    portraits: mergedManifest,
  });

  return { vaultId };
});
