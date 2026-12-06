import { describe, expect, test } from "vitest";
import {
  LARGE_SOURCE_THRESHOLD,
  getSourceProfile,
} from "./source";

describe("getSourceProfile", () => {
  test("keeps every row and uses memory for small sources", () => {
    expect(getSourceProfile(0)).toEqual({
      retainRows: true,
      streamOutput: false,
    });
    expect(getSourceProfile(LARGE_SOURCE_THRESHOLD)).toEqual({
      retainRows: true,
      streamOutput: false,
    });
  });

  test("streams and bounds rows for large sources", () => {
    expect(getSourceProfile(LARGE_SOURCE_THRESHOLD + 1)).toEqual({
      retainRows: false,
      streamOutput: true,
    });
  });
});
