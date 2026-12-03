import { describe, expect, test, vi } from "vitest";
import { copyText } from "./clipboard";

describe("copyText", () => {
  test("returns false for empty text", async () => {
    await expect(copyText("")).resolves.toBe(false);
  });

  test("uses the clipboard API when available", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });

    await expect(copyText("hello")).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith("hello");
  });
});
