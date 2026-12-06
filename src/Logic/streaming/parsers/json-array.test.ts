import { describe, expect, test } from "vitest";
import { createJsonArrayParser } from "./json-array";
import { loadSimdScanner, type SimdScanner } from "../simd/simd-scan";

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

const parseWithHints = (
  input: string,
  scanner: SimdScanner,
  chunkSize = 1,
): string[] => {
  const elements: string[] = [];
  const parser = createJsonArrayParser((raw) => elements.push(raw), {
    scanner,
  });

  const characters = Array.from(input);
  for (let index = 0; index < characters.length; index += chunkSize) {
    const chunk = characters.slice(index, index + chunkSize).join("");
    const bytes = new TextEncoder().encode(chunk);
    const hint = bytes.length === chunk.length ? bytes : undefined;
    parser.push(chunk, hint);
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

  test("produces the same elements with SIMD hints", async () => {
    const scanner = await loadSimdScanner();
    if (!scanner) throw new Error("SIMD scanner unavailable");

    const cases = [
      "[]",
      '[{"a":1},{"b":[1,2,3]}]',
      '[{"a":"one, two","b":[1,{"c":"}"}]}, "x]y", 3, false, null ]',
      '  [ {"a":"\\"quoted\\""}, {"nested":{"deep":[true,false,null]}} ]  ',
    ];

    for (const input of cases) {
      for (const chunkSize of [1, 2, 5, 13, 64]) {
        expect(parseWithHints(input, scanner, chunkSize)).toEqual(
          parseElements(input),
        );
      }
    }
  });

  test("uses the SIMD scanner when hints are available", async () => {
    const scanner = await loadSimdScanner();
    if (!scanner) throw new Error("SIMD scanner unavailable");

    let prepared = 0;
    const wrapped: SimdScanner = {
      prepare: (...args) => {
        prepared += 1;
        return scanner.prepare(...args);
      },
    };

    expect(parseWithHints('[{"a":1},{"b":2}]', wrapped, 4)).toEqual([
      '{"a":1}',
      '{"b":2}',
    ]);
    expect(prepared).toBeGreaterThan(0);
  });

  test("falls back to the character loop when SIMD is unavailable", async () => {
    const scanner = await loadSimdScanner();
    if (!scanner) throw new Error("SIMD scanner unavailable");

    const failing: SimdScanner = { prepare: () => null };
    const input = '[{"a":"x,y"},{"b":[1,2]}]';
    expect(parseWithHints(input, failing, 2)).toEqual(parseElements(input));
  });

  test("handles a hint that points at non-ASCII data", async () => {
    const scanner = await loadSimdScanner();
    if (!scanner) throw new Error("SIMD scanner unavailable");

    const input = '[{"name":"héllo 世界","n":1},{"ok":true}]';
    const elements: string[] = [];
    const parser = createJsonArrayParser((raw) => elements.push(raw), {
      scanner,
    });

    // The fake hint forces the scanner to stop at the first byte while the
    // parser must still consume the real text.
    parser.push(input, new Uint8Array(input.length).fill(0xe9));
    parser.end();

    expect(elements).toEqual(parseElements(input));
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

  test("fuzzes nested JSON with and without SIMD", async () => {
    const scanner = await loadSimdScanner();
    if (!scanner) throw new Error("SIMD scanner unavailable");

    let random = 246813579;
    const next = (): number => {
      random = (1103515245 * random + 12345) & 0x7fffffff;
      return random;
    };

    const stringValue = (): string => {
      const pieces = [
        "plain",
        "x,y",
        'quote " here',
        "brace } and ] here",
        "line\nbreak",
        "café",
        "🎉",
        "",
      ];
      return pieces[next() % pieces.length];
    };

    const value = (depth: number): unknown => {
      if (depth <= 0) {
        switch (next() % 5) {
          case 0:
            return stringValue();
          case 1:
            return next() % 1000;
          case 2:
            return next() % 2 === 0;
          case 3:
            return null;
          default:
            return stringValue();
        }
      }
      if (next() % 2 === 0) {
        return Array.from({ length: next() % 5 }, () => value(depth - 1));
      }
      return Object.fromEntries(
        Array.from({ length: next() % 5 }, (_, index) => [
          `key${index}`,
          value(depth - 1),
        ]),
      );
    };

    for (let iteration = 0; iteration < 40; iteration += 1) {
      const input = JSON.stringify(
        Array.from({ length: 1 + (next() % 20) }, () => value(3)),
      );
      const expected = parseElements(input);

      for (const chunkSize of [1, 2, 5, 17, 64]) {
        expect(parseWithHints(input, scanner, chunkSize)).toEqual(expected);
        expect(parseElements(input, chunkSize)).toEqual(expected);
      }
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
