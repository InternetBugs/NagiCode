import { Atom } from "effect/reactivity";

import { appAtomRegistry } from "../../state/atom-registry";

const homeAfterPairingAtom = Atom.make(false).pipe(
  Atom.keepAlive,
  Atom.withLabel("mobile:home-after-pairing"),
);

export function requestHomeAfterPairing(): void {
  appAtomRegistry.set(homeAfterPairingAtom, true);
}

export function consumeHomeAfterPairing(): boolean {
  const requested = appAtomRegistry.get(homeAfterPairingAtom);
  if (!requested) return false;
  appAtomRegistry.set(homeAfterPairingAtom, false);
  return true;
}

export { homeAfterPairingAtom };
