import { expect, it, vi } from "vite-plus/test";

import { render } from "../../../test/render";
import { Face } from "./Face";

it("keeps animating the macOS companion when WebGL draws transparent frames", async () => {
  using _platform = vi.spyOn(navigator, "platform", "get").mockReturnValue("MacIntel");
  using _blank = vi
    .spyOn(WebGL2RenderingContext.prototype, "drawArrays")
    .mockImplementation(() => {});

  await using screen = await render(
    <Face name="Iroha" action="searching" size={80} animate full />,
  );
  const sample = document.createElement("canvas");
  sample.width = 40;
  sample.height = 60;
  const context = sample.getContext("2d", { willReadFrequently: true })!;
  function readFrame() {
    const canvas = screen.container.querySelector("canvas")!;
    context.clearRect(0, 0, sample.width, sample.height);
    context.drawImage(canvas, 0, 0, sample.width, sample.height);
    return context.getImageData(0, 0, sample.width, sample.height).data;
  }

  await vi.waitFor(() => {
    expect(screen.container.querySelector("img")).toBeNull();
    const pixels = readFrame();
    expect(pixels.some((value, index) => index % 4 === 3 && value > 128)).toBe(true);
    expect(pixels[3]).toBe(0);
  });
  const first = readFrame();
  await vi.waitFor(() => {
    expect(readFrame().some((value, index) => value !== first[index])).toBe(true);
  });
});
