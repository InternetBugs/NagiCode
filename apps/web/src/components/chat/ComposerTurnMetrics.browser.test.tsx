import "~/index.css";

import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "../../../test/render";
import { SharedTooltipProvider } from "../ui/shared-tooltip";
import { ComposerSurface } from "./ComposerSurface";
import { ComposerTurnMetrics } from "./ComposerTurnMetrics";

it("renders cache rate and TPS in the composer footer with breakdown tooltip and hides on narrow widths", async () => {
  const metrics = {
    cacheRate: 0.834,
    outputTps: 42.5,
    durationMs: 20_000,
    outputTokens: 850,
  };

  await using screen = await render(
    <SharedTooltipProvider>
      <div style={{ width: "600px" }}>
        <ComposerSurface.Shell>
          <div className="flex items-center px-2 pb-2">
            <ComposerTurnMetrics
              turnMetrics={metrics}
              className="me-1 @max-[380px]/composer-surface:hidden"
            />
          </div>
        </ComposerSurface.Shell>
      </div>
    </SharedTooltipProvider>,
  );

  const badge = screen.container.querySelector<HTMLElement>(
    '[data-chat-composer-turn-metrics="true"]',
  );
  expect(badge).not.toBeNull();
  expect(badge?.textContent).toBe("83.4% cached · 42.5 tok/s");
  expect(getComputedStyle(badge!).display).not.toBe("none");

  await page.getByText("83.4% cached · 42.5 tok/s").hover();
  await expect.element(page.getByText("Cache: 83.4% of the latest turn's input")).toBeVisible();
  await expect.element(page.getByText("TPS: 42.5 output tokens per second")).toBeVisible();
  await expect.element(page.getByText("Latest turn: 850 output tokens in 20s")).toBeVisible();

  await screen.rerender(
    <SharedTooltipProvider>
      <div style={{ width: "320px" }}>
        <ComposerSurface.Shell>
          <div className="flex items-center px-2 pb-2">
            <ComposerTurnMetrics
              turnMetrics={metrics}
              className="me-1 @max-[380px]/composer-surface:hidden"
            />
          </div>
        </ComposerSurface.Shell>
      </div>
    </SharedTooltipProvider>,
  );

  const narrowBadge = screen.container.querySelector<HTMLElement>(
    '[data-chat-composer-turn-metrics="true"]',
  );
  expect(narrowBadge).not.toBeNull();
  expect(getComputedStyle(narrowBadge!).display).toBe("none");
});

it("renders partial metrics and hides when metrics are null or empty", async () => {
  await using screen = await render(<ComposerTurnMetrics turnMetrics={null} />);
  expect(screen.container.querySelector('[data-chat-composer-turn-metrics="true"]')).toBeNull();

  await screen.rerender(
    <ComposerTurnMetrics
      turnMetrics={{ cacheRate: 0.5, outputTps: null, durationMs: 0, outputTokens: 0 }}
    />,
  );
  expect(
    screen.container.querySelector('[data-chat-composer-turn-metrics="true"]')?.textContent,
  ).toBe("50% cached");

  await screen.rerender(
    <ComposerTurnMetrics
      turnMetrics={{ cacheRate: null, outputTps: 18.2, durationMs: 5_000, outputTokens: 91 }}
    />,
  );
  expect(
    screen.container.querySelector('[data-chat-composer-turn-metrics="true"]')?.textContent,
  ).toBe("18.2 tok/s");
});
