import { describe, expect, test } from "vitest";
import { createJsonArrayParser } from "./json-array";

const parseElements = (input: string, chunkSize?: number): string[] => {
  const elements: string[] = [];
  const parser = createJsonArrayParser((raw) => elements.push(raw));

  if (!chunkSize || chunkSize <= 0) {
    parser.push(input);
  } else {
    for (let index = 0; index < input.length; index += chunkSize) {
      parser.push(input.slice(index, index + chunkSize));
    }
  }
  parser.end();
  return elements;
};

describe("createJsonArrayParser", () => {
  test("splits objects, arrays, strings, and primitives", () => {
    const input = `[
      {"a": 1, "nested": {"x": [1, 2, 3]}},
      [1, {"b": "c"}],
      "a string with ] and } and \\"quotes\\"",
      42,
      true,
      null
    ]`;
    const elements = parseElements(input);

    expect(elements).toHaveLength(6);
    expect(JSON.parse(`[${elements.join(",")}]`)).toEqual(JSON.parse(input));
  });

  test("handles empty arrays and whitespace", () => {
    expect(parseElements("[]")).toEqual([]);
    expect(parseElements("  \n\t[ \n ] \n ")).toEqual([]);
  });

  test("accepts whitespace-only input as an empty document", () => {
    expect(parseElements("   \n\t  ")).toEqual([]);
  });

  test("produces identical elements when split at any position", () => {
    const input =
      '  [ {"a":"one, two","b":[1,{"c":"}"}]}, "x]y", 3, false, null ]  ';
    const expected = parseElements(input);

    for (let split = 0; split <= input.length; split += 1) {
      const elements: string[] = [];
      const parser = createJsonArrayParser((raw) => elements.push(raw));
      parser.push(input.slice(0, split));
      parser.push(input.slice(split));
      parser.end();
      expect(elements).toEqual(expected);
    }
  });

  test("works with one-character chunks", () => {
    const input = '[{"a":"\\"quoted\\""},{"b":[1,2,3]},4]';
    expect(parseElements(input, 1)).toEqual([
      '{"a":"\\"quoted\\""}',
      '{"b":[1,2,3]}',
      "4",
    ]);
  });

  test("rejects non-array documents", () => {
    const parser = createJsonArrayParser(() => undefined);
    expect(() => parser.push('{"a":1}')).toThrow(
      "Only JSON arrays are supported",
    );
  });

  test("rejects trailing commas and invalid separators", () => {
    for (const input of ["[1,]", "[,]", "[1 2]", "[1,,2]"]) {
      const parser = createJsonArrayParser(() => undefined);
      expect(() => parser.push(input)).toThrow();
    }
  });

  test("rejects unterminated documents", () => {
    for (const input of ["[", "[1", '[{"a":1}', '["unterminated']) {
      const parser = createJsonArrayParser(() => undefined);
      parser.push(input);
      expect(() => parser.end()).toThrow("Unexpected end of JSON input");
    }
  });

  test("supports a very large element split across chunks", () => {
    const big = "x".repeat(300_000);
    const input = `[{"text":"${big}","other":1}]`;
    const elements = parseElements(input, 1024);
    expect(elements).toHaveLength(1);
    expect((JSON.parse(elements[0]) as { text: string }).text).toBe(big);
  });
});
