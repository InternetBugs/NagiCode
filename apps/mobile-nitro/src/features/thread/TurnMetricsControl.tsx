import { useAtomValue } from "@effect/atom-react";
import {
  deriveLatestTurnUsageMetrics,
  keptProviderTurns,
} from "@t3tools/client-runtime/state/context-window";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { msg } from "gt-i18n";
import { Atom } from "effect/reactivity";
import { Text, View } from "nitro-ui-renderer";

import { useFormattingLocale, useMessages } from "../../i18n/messages.ts";
import { environmentThreadDetails } from "../../state/threads.ts";
import { useTheme } from "../../ui/theme.ts";
import { formatPercent } from "@t3tools/shared/usageFormat";

type Thread = NonNullable<
  ReturnType<typeof environmentThreadDetails.threadAtom> extends Atom.Atom<infer Value>
    ? Value
    : never
>;

/**
 * The thread details panel's cache rate and output speed, encoded as one "rate|tps" string so a
 * streaming thread re-renders the chip only when a displayed number changes.
 */
function turnMetricsEncoded(thread: Thread | null): string | null {
  if (thread === null) return null;
  const projection = thread.projection;
  const providerThread = projection.providerThreads.find(
    (candidate) => candidate.id === projection.thread.activeProviderThreadId,
  );
  const metrics = deriveLatestTurnUsageMetrics(keptProviderTurns(projection), providerThread);
  if (metrics === null) return null;
  return `${metrics.cacheRate ?? ""}|${metrics.outputTps ?? ""}`;
}

/**
 * The latest settled turn's prompt cache rate and output speed, by the composer's model chip.
 */
export function TurnMetricsControl(props: {
  readonly threadRef: ScopedThreadRef;
  readonly placement?: "above" | "toolbar";
}) {
  const theme = useTheme();
  const m = useMessages();
  const locale = useFormattingLocale();
  const encoded = useAtomValue(
    environmentThreadDetails.threadAtom(props.threadRef),
    turnMetricsEncoded,
  );
  if (encoded === null) return null;
  const [rate, tps] = encoded.split("|");
  const labels: string[] = [];
  if (rate !== "") {
    labels.push(m(msg`${{ share: formatPercent(Number(rate), undefined, locale) }} cache`));
  }
  if (tps !== "") {
    labels.push(
      m(
        msg`${{
          speed: new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(Number(tps)),
        }} tok/s`,
      ),
    );
  }
  if (labels.length === 0) return null;
  const isAbove = props.placement === "above";
  return (
    <View
      layout={
        isAbove
          ? {
              flexDirection: "row",
              alignItems: "center",
              paddingLeft: 16,
              paddingRight: 16,
              minWidth: 0,
            }
          : {
              flexDirection: "row",
              alignItems: "center",
              height: 40,
              paddingLeft: 6,
              paddingRight: 6,
              minWidth: 0,
              flexShrink: 1,
            }
      }
    >
      <Text fontSize={isAbove ? 12 : 13} color={theme.muted} numberOfLines={1} iosRenderer="label">
        {labels.join(" · ")}
      </Text>
    </View>
  );
}
