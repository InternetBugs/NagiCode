import * as Effect from "effect/Effect";
import type { HttpClient } from "effect/http";
import { AtomRegistry } from "effect/reactivity";

import { connectionAtomRuntime } from "./runtime";
import { appAtomRegistry } from "../rpc/atomRegistry";

// Relay (DPoP) environments authorize through services only the connection runtime provides.
export function inEnvironmentRuntime<A, E>(effect: Effect.Effect<A, E, HttpClient.HttpClient>) {
  return AtomRegistry.getResult(appAtomRegistry, connectionAtomRuntime).pipe(
    Effect.flatMap((context) => Effect.provide(effect, context)),
  );
}

export function runEnvironmentRequest<A, E>(
  effect: Effect.Effect<A, E, HttpClient.HttpClient>,
  options?: Effect.RunOptions,
): Promise<A> {
  return Effect.runPromise(inEnvironmentRuntime(effect), options);
}
