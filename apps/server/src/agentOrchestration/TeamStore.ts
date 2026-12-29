// oxlint-disable-next-line effecttsgo/node-builtin-import -- deterministic per-thread secret filename safe across Windows and POSIX
import * as NodeCrypto from "node:crypto";
import {
  AgentTeamError,
  AgentTeamSettings,
  DEFAULT_AGENT_TEAM_SETTINGS,
  ThreadId,
  type AgentTeamState,
} from "@t3tools/contracts";
import * as KeyedLock from "@t3tools/shared/KeyedLock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as PubSub from "effect/PubSub";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";
import * as Secrets from "../auth/ServerSecretStore.ts";
import { initialTeam, Ledger, occupying, Team } from "./team.ts";

const legacyCodec = Schema.fromJsonString(Ledger);
const decodeLegacy = Schema.decodeUnknownEffect(legacyCodec);
const settingsCodec = Schema.fromJsonString(AgentTeamSettings);
const encodeSettings = Schema.encodeEffect(settingsCodec);
const decodeSettings = Schema.decodeUnknownEffect(settingsCodec);
const indexCodec = Schema.fromJsonString(Schema.Array(ThreadId));
const encodeIndex = Schema.encodeEffect(indexCodec);
const decodeIndex = Schema.decodeUnknownEffect(indexCodec);
const teamCodec = Schema.fromJsonString(Team);
const encodeTeam = Schema.encodeEffect(teamCodec);
const decodeTeam = Schema.decodeUnknownEffect(teamCodec);

const LEGACY_KEY = "agent-teams-v1";
const SETTINGS_KEY = "agent-teams-v2-settings";
const INDEX_KEY = "agent-teams-v2-index";
const teamStorageKey = (id: ThreadId) =>
  `agent-teams-v2-team-${NodeCrypto.hash("sha256", id, "hex").slice(0, 32)}`;

const isAgentTeamError = Schema.is(AgentTeamError);

export class TeamStore extends Context.Service<
  TeamStore,
  {
    readonly withLock: KeyedLock.KeyedLock<ThreadId>["withLock"];
    readonly read: Effect.Effect<Ledger, AgentTeamError>;
    readonly subscribe: (id: ThreadId | null) => Stream.Stream<AgentTeamState, AgentTeamError>;
    readonly change: (
      id: ThreadId,
      decide: (team: Team, ledger: Ledger) => Team | AgentTeamError,
    ) => Effect.Effect<Team, AgentTeamError>;
    readonly configure: (
      settings: AgentTeamSettings,
    ) => Effect.Effect<AgentTeamState, AgentTeamError>;
    readonly forget: (id: ThreadId) => Effect.Effect<void, AgentTeamError>;
  }
>()("t3/agentOrchestration/TeamStore") {}

function snapshot(data: Ledger, id: ThreadId | null): AgentTeamState {
  if (id === null) {
    return {
      threadId: null,
      revision: 0,
      settings: data.settings,
      enabled: false,
      status: "off",
      goal: "",
      concurrency: data.settings.concurrency,
      preset: null,
      members: [],
      isolationMode: "none",
      baselineSnapshotRef: null,
      roundSummary: null,
      conflicts: [],
      branch: null,
      worktreePath: null,
      sourceBranch: null,
      startedAt: null,
      tokens: 0,
      cost: null,
      message: "",
      tasks: [],
    };
  }
  return data.teams.find((item) => item.threadId === id) ?? initialTeam(id, data.settings);
}

export const stopTeam = Effect.fn("TeamStore.stopTeam")(function* (
  store: TeamStore["Service"],
  threadId: ThreadId,
) {
  yield* store.change(threadId, (team) => {
    if (!["ready", "running", "draining", "blocked"].includes(team.status)) return team;
    return {
      ...team,
      status: "stopped",
      tasks: team.tasks.map((job) =>
        occupying(job) ? { ...job, status: "cancelled" as const } : job,
      ),
    };
  });
});

interface StoreCache {
  settings: AgentTeamSettings;
  teams: Map<ThreadId, Team>;
}

const toLedger = (cache: StoreCache): Ledger => ({
  settings: cache.settings,
  teams: Array.from(cache.teams.values()),
});

const make = Effect.gen(function* () {
  const storage = yield* Secrets.ServerSecretStore;
  const lock = yield* Semaphore.make(1);
  const operations = yield* KeyedLock.make<ThreadId>();
  const updates = yield* PubSub.unbounded<ThreadId | null>();
  let cache: StoreCache | undefined;

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  const writeRaw = (key: string, json: string) => storage.set(key, encoder.encode(json));

  const persistIndex = (ids: Iterable<ThreadId>) =>
    encodeIndex(Array.from(ids)).pipe(Effect.flatMap((json) => writeRaw(INDEX_KEY, json)));

  const persistTeam = (team: Team) =>
    encodeTeam(team).pipe(Effect.flatMap((json) => writeRaw(teamStorageKey(team.threadId), json)));

  const persistSettings = (settings: AgentTeamSettings) =>
    encodeSettings(settings).pipe(Effect.flatMap((json) => writeRaw(SETTINGS_KEY, json)));

  const load = Effect.gen(function* () {
    if (cache) return cache;
    const rawSettings = yield* storage.get(SETTINGS_KEY);
    const rawIndex = yield* storage.get(INDEX_KEY);
    if (Option.isSome(rawSettings) || Option.isSome(rawIndex)) {
      const settings = Option.isSome(rawSettings)
        ? yield* decodeSettings(decoder.decode(rawSettings.value))
        : DEFAULT_AGENT_TEAM_SETTINGS;
      const ids = Option.isSome(rawIndex) ? yield* decodeIndex(decoder.decode(rawIndex.value)) : [];
      const teams = new Map<ThreadId, Team>();
      for (const id of ids) {
        const rawTeam = yield* storage.get(teamStorageKey(id));
        if (Option.isNone(rawTeam)) continue;
        const decoded = yield* decodeTeam(decoder.decode(rawTeam.value));
        teams.set(id, { ...decoded, settings });
      }
      cache = { settings, teams };
      return cache;
    }

    const legacy = yield* storage.get(LEGACY_KEY);
    if (Option.isSome(legacy)) {
      const parsed = yield* decodeLegacy(decoder.decode(legacy.value));
      const teams = new Map<ThreadId, Team>();
      for (const item of parsed.teams) {
        teams.set(item.threadId, { ...item, settings: parsed.settings });
      }
      // Lazily migrate v1 single-blob ledger into per-thread keys.
      yield* persistSettings(parsed.settings);
      for (const item of teams.values()) yield* persistTeam(item);
      yield* persistIndex(teams.keys());
      cache = { settings: parsed.settings, teams };
      return cache;
    }

    cache = { settings: DEFAULT_AGENT_TEAM_SETTINGS, teams: new Map() };
    return cache;
  }).pipe(Effect.mapError((cause) => new AgentTeamError({ reason: "persistence", cause })));

  const read = Effect.map(load, toLedger);

  const change: TeamStore["Service"]["change"] = Effect.fn("TeamStore.change")(function* (
    id,
    decide,
  ) {
    const current = yield* load;
    const previous = current.teams.get(id) ?? initialTeam(id, current.settings);
    const proposed = decide(previous, toLedger(current));
    if (isAgentTeamError(proposed)) return yield* proposed;
    if (proposed === previous) return previous;
    const next: Team = { ...proposed, revision: previous.revision + 1 };
    const isNew = !current.teams.has(id);
    yield* Effect.gen(function* () {
      yield* persistTeam(next);
      if (isNew) {
        yield* persistIndex([...current.teams.keys(), id]);
      }
      current.teams.set(id, next);
      yield* PubSub.publish(updates, id);
    }).pipe(
      Effect.mapError((cause) => new AgentTeamError({ reason: "persistence", cause })),
      Effect.uninterruptible,
    );
    return next;
  }, lock.withPermits(1));

  const configure = Effect.fn("TeamStore.configure")(function* (settings: AgentTeamSettings) {
    if (
      settings.checkAfterMinutes >= settings.recoverAfterMinutes ||
      new Set(settings.presets.map((p) => p.name)).size !== settings.presets.length
    )
      return yield* new AgentTeamError({ reason: "invalid" });
    const current = yield* load;
    yield* Effect.gen(function* () {
      yield* persistSettings(settings);
      current.settings = settings;
      for (const [id, item] of current.teams) {
        const updated: Team = {
          ...item,
          settings,
          revision: item.revision + 1,
          preset: settings.presets.some((p) => p.name === item.preset) ? item.preset : null,
        };
        yield* persistTeam(updated);
        current.teams.set(id, updated);
      }
      yield* PubSub.publish(updates, null);
    }).pipe(
      Effect.mapError((cause) => new AgentTeamError({ reason: "persistence", cause })),
      Effect.uninterruptible,
    );
    return snapshot(toLedger(current), null);
  }, lock.withPermits(1));

  const forget = Effect.fn("TeamStore.forget")(function* (id: ThreadId) {
    const current = yield* load;
    if (!current.teams.has(id)) return;
    yield* Effect.gen(function* () {
      const remaining = Array.from(current.teams.keys()).filter((entry) => entry !== id);
      yield* persistIndex(remaining);
      yield* storage.remove(teamStorageKey(id)).pipe(Effect.ignore);
      current.teams.delete(id);
      yield* PubSub.publish(updates, id);
    }).pipe(
      Effect.mapError((cause) => new AgentTeamError({ reason: "persistence", cause })),
      Effect.uninterruptible,
    );
  }, lock.withPermits(1));

  const subscribe = (id: ThreadId | null) =>
    Stream.unwrap(
      Effect.gen(function* () {
        const subscription = yield* PubSub.subscribe(updates);
        const first = snapshot(yield* read, id);
        return Stream.concat(
          Stream.make(first),
          Stream.fromSubscription(subscription).pipe(
            Stream.filter((changedId) => changedId === null || id === null || changedId === id),
            Stream.mapEffect(() => Effect.map(read, (current) => snapshot(current, id))),
          ),
        ).pipe(
          Stream.changesWith((a, b) => a.revision === b.revision && a.settings === b.settings),
        );
      }).pipe(lock.withPermits(1)),
    );
  return TeamStore.of({
    withLock: operations.withLock,
    read: lock.withPermits(1)(read),
    change,
    configure,
    subscribe,
    forget,
  });
});

export const layer = Layer.effect(TeamStore, make).pipe(Layer.provide(Secrets.layer));
