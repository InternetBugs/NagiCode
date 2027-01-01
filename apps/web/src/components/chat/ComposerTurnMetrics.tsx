import type { TurnUsageMetrics } from "@t3tools/client-runtime/state/context-window";
import { formatDuration } from "@t3tools/shared/orchestrationTimingCopy";
import { useGT, useMessages } from "gt-react";

import { useFormattingLocale } from "../../i18n/I18nProvider";
import { cn } from "../../lib/utils";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

/** The latest reported prompt cache hit rate and output speed, shown in the composer footer. */
export function ComposerTurnMetrics({
  turnMetrics,
  className,
}: {
  readonly turnMetrics: TurnUsageMetrics | null;
  readonly className?: string;
}) {
  const gt = useGT();
  const m = useMessages();
  const locale = useFormattingLocale();
  if (turnMetrics === null) return null;

  const cacheRatePercent =
    turnMetrics.cacheRate !== null ? Math.round(turnMetrics.cacheRate * 1000) / 10 : null;
  const tps =
    turnMetrics.outputTps !== null
      ? new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(turnMetrics.outputTps)
      : null;

  if (cacheRatePercent === null && tps === null) return null;

  const parts: string[] = [];
  if (cacheRatePercent !== null) {
    parts.push(gt`${{ percent: cacheRatePercent }}% cached`);
  }
  if (tps !== null) {
    parts.push(gt`${{ speed: tps }} tok/s`);
  }
  const summary = parts.join(" · ");

  const ariaParts: string[] = [];
  if (cacheRatePercent !== null) {
    ariaParts.push(gt`${{ percent: cacheRatePercent }}% cached`);
  }
  if (tps !== null) {
    ariaParts.push(gt`${{ speed: tps }} tokens per second`);
  }

  return (
    <SharedTooltipTrigger
      side="top"
      align="start"
      render={
        <div
          data-chat-composer-turn-metrics="true"
          aria-label={ariaParts.join(", ")}
          className={cn(
            "inline-flex h-7 min-w-0 shrink items-center rounded-(--control-radius) px-1.5 text-xs font-normal text-muted-foreground/80 tabular-nums transition-colors hover:text-muted-foreground select-none",
            className,
          )}
        />
      }
      label={
        <div className="flex flex-col gap-0.5 text-xs">
          {cacheRatePercent !== null ? (
            <>
              <span className="text-foreground">
                {gt`Cache: ${{ percent: cacheRatePercent }}% of the latest turn's input`}
              </span>
              <span className="text-muted-foreground">
                {gt`Prompt cache reads over the turn's total input`}
              </span>
            </>
          ) : null}
          {tps !== null ? (
            <>
              <span className={cn("text-foreground", cacheRatePercent !== null && "mt-1")}>
                {gt`TPS: ${{ speed: tps }} output tokens per second`}
              </span>
              {turnMetrics.durationMs !== null ? (
                <span className="text-muted-foreground">
                  {turnMetrics.outputTokens !== null
                    ? gt`Latest turn: ${{ tokens: turnMetrics.outputTokens.toLocaleString(locale) }} output tokens in ${{ duration: formatDuration(turnMetrics.durationMs, m) }}`
                    : gt`Latest turn took ${{ duration: formatDuration(turnMetrics.durationMs, m) }}`}
                </span>
              ) : null}
              <span className="text-muted-foreground">
                {turnMetrics.toolWaitMs
                  ? gt`Excludes ${{ duration: formatDuration(turnMetrics.toolWaitMs, m) }} spent waiting for tools`
                  : gt`Wall time, tool runs included`}
              </span>
            </>
          ) : null}
        </div>
      }
    >
      <span className="truncate">{summary}</span>
    </SharedTooltipTrigger>
  );
}
