import {
  AgentTeamError,
  DEFAULT_AGENT_TEAM_SETTINGS,
  type AgentTeamSettings,
  type AgentTeamState,
  type ThreadId,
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
import { initialTeam, Ledger, occupying, type Team } from "./team.ts";

const codec = Schema.fromJsonString(Ledger);
const encode = Schema.encodeEffect(codec);
const decode = Schema.decodeUnknownEffect(codec);
const storageKey = "agent-teams-v1";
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

const make = Effect.gen(function* () {
  const storage = yield* Secrets.ServerSecretStore;
  const lock = yield* Semaphore.make(1);
  const operations = yield* KeyedLock.make<ThreadId>();
  const updates = yield* PubSub.sliding<void>(1);
  let data: Ledger | undefined;

  const read = Effect.gen(function* () {
    if (data) return data;
    const result = yield* storage.get(storageKey);
    data = Option.isSome(result)
      ? yield* decode(new TextDecoder().decode(result.value))
      : { settings: DEFAULT_AGENT_TEAM_SETTINGS, teams: [] };
    return data;
  }).pipe(Effect.mapError((cause) => new AgentTeamError({ reason: "persistence", cause })));

  const save = Effect.fn("TeamStore.save")(
    function* (next: Ledger) {
      const value = yield* encode(next);
      yield* storage.set(storageKey, new TextEncoder().encode(value));
      data = next;
      yield* PubSub.publish(updates, undefined);
    },
    Effect.mapError((cause) => new AgentTeamError({ reason: "persistence", cause })),
    Effect.uninterruptible,
  );

  const change: TeamStore["Service"]["change"] = Effect.fn("TeamStore.change")(function* (
    id,
    decide,
  ) {
    const current = yield* read;
    const previous =
      current.teams.find((team) => team.threadId === id) ?? initialTeam(id, current.settings);
    const proposed = decide(previous, current);
    if (isAgentTeamError(proposed)) return yield* proposed;
    if (proposed === previous) return previous;
    const next = { ...proposed, revision: previous.revision + 1 };
    yield* save({
      ...current,
      teams: [...current.teams.filter((team) => team.threadId !== id), next],
    });
    return next;
  }, lock.withPermits(1));

  const configure = Effect.fn("TeamStore.configure")(function* (settings: AgentTeamSettings) {
    if (
      settings.checkAfterMinutes >= settings.recoverAfterMinutes ||
      new Set(settings.presets.map((p) => p.name)).size !== settings.presets.length
    )
      return yield* new AgentTeamError({ reason: "invalid" });
    const current = yield* read;
    const next = {
      settings,
      teams: current.teams.map((item) => ({
        ...item,
        settings,
        revision: item.revision + 1,
        preset: settings.presets.some((p) => p.name === item.preset) ? item.preset : null,
      })),
    };
    yield* save(next);
    return snapshot(next, null);
  }, lock.withPermits(1));

  const forget = Effect.fn("TeamStore.forget")(function* (id: ThreadId) {
    const current = yield* read;
    const teams = current.teams.filter((item) => item.threadId !== id);
    if (teams.length !== current.teams.length) yield* save({ ...current, teams });
  }, lock.withPermits(1));

  const subscribe = (id: ThreadId | null) =>
    Stream.unwrap(
      Effect.gen(function* () {
        const subscription = yield* PubSub.subscribe(updates);
        const first = snapshot(yield* read, id);
        return Stream.concat(
          Stream.make(first),
          Stream.fromSubscription(subscription).pipe(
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
