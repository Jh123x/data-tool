import { describe, expect, test } from "vitest";
import { JsonType } from "./json";

describe("json parser", () => {
  test("parses an array with leading whitespace", () => {
    const [data, error] = JsonType.fromType('\n  [{"a": 1}, {"b": 2}]');
    expect(error).toBe("");
    expect(data).toEqual([
      { a: 1, b: "" },
      { a: "", b: 2 },
    ]);
  });

  test("explains that only arrays are supported", () => {
    const [data, error] = JsonType.fromType('{"a": 1}');
    expect(data).toEqual([]);
    expect(error).toBe("Only JSON arrays are supported");
  });

  test("returns an empty result for empty or whitespace-only input", () => {
    expect(JsonType.fromType("")).toEqual([[], ""]);
    expect(JsonType.fromType("  \n\t ")).toEqual([[], ""]);
  });
});
