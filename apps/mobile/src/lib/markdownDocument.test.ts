import { describe, expect, it } from "vite-plus/test";

import { ENRICHED_INLINE_FILE_LINK_REGEX } from "./enrichedLinkPresentation";
import {
  NATIVE_MARKDOWN_MAX_LENGTH,
  NATIVE_MARKDOWN_MAX_LINE_LENGTH,
  isOversizedNativeMarkdown,
  markdownForNativeRendering,
  markdownReferenceDefinitions,
} from "./markdownDocument";
const render = (markdown: string) =>
  markdownForNativeRendering(markdown, ENRICHED_INLINE_FILE_LINK_REGEX);

describe("bare URLs next to CJK text", () => {
  it.each([
    [
      "参考链接：https://github.com/pingdotgg/t3code",
      "参考链接：<https://github.com/pingdotgg/t3code>",
    ],
    [
      "详见 https://github.com/pingdotgg/t3code，这里有说明",
      "详见 <https://github.com/pingdotgg/t3code>，这里有说明",
    ],
  ])("are wrapped for the native renderer: %s", (markdown, expected) => {
    expect(render(markdown)).toBe(expected);
  });

  it.each(["Control: see https://github.com/pingdotgg/t3code here", "参考：<https://example.com>"])(
    "are left alone when md4c already decides them: %s",
    (markdown) => {
      expect(render(markdown)).toBe(markdown);
    },
  );
});

describe("isOversizedNativeMarkdown", () => {
  it("flags oversized messages and giant single lines without scanning reference definitions", () => {
    expect(isOversizedNativeMarkdown("short line\nanother line")).toBe(false);
    const longTotal = `${"a".repeat(1000)}\n`.repeat(Math.ceil(NATIVE_MARKDOWN_MAX_LENGTH / 1000));
    expect(isOversizedNativeMarkdown(longTotal)).toBe(true);
    const longLine = `${"x".repeat(NATIVE_MARKDOWN_MAX_LINE_LENGTH + 1)} [ref]: https://example.com`;
    expect(isOversizedNativeMarkdown(longLine)).toBe(true);
    expect(markdownReferenceDefinitions(longLine)).toEqual([]);
  });
});
