import { describe, expect, test } from "vitest";
import { parse, unparse } from "papaparse";
import {
  createDelimitedParser,
  type DelimitedParser,
} from "./delimited";
import { normalizeHeaders } from "../core/headers";
import { loadSimdScanner, type SimdScanner } from "../simd/simd-scan";

const parseAll = (
  input: string,
  delimiter = ",",
  chunkSize?: number,
): string[][] => {
  const records: string[][] = [];
  const parser = createDelimitedParser({
    delimiter,
    onRecord: (record) => records.push(record),
  });

  const chunks: string[] = [];
  if (!chunkSize || chunkSize <= 0) {
    chunks.push(input);
  } else {
    for (let index = 0; index < input.length; index += chunkSize) {
      chunks.push(input.slice(index, index + chunkSize));
    }
  }

  for (const chunk of chunks) parser.push(chunk);
  parser.end();
  return records;
};

const parserAtEverySplit = (input: string, delimiter = ","): void => {
  for (let split = 0; split <= input.length; split += 1) {
    const records: string[][] = [];
    const parser: DelimitedParser = createDelimitedParser({
      delimiter,
      onRecord: (record) => records.push(record),
    });
    parser.push(input.slice(0, split));
    parser.push(input.slice(split));
    parser.end();

    expect(records).toEqual(parseAll(input, delimiter));
  }
};

const parseWithHints = (
  input: string,
  scanner: SimdScanner,
  delimiter = ",",
  chunkSize = 1,
): string[][] => {
  const records: string[][] = [];
  const parser = createDelimitedParser({
    delimiter,
    scanner,
    onRecord: (record) => records.push(record),
  });

  const characters = Array.from(input);
  for (let index = 0; index < characters.length; index += chunkSize) {
    const chunk = characters.slice(index, index + chunkSize).join("");
    const bytes = new TextEncoder().encode(chunk);
    const hint = bytes.length === chunk.length ? bytes : undefined;
    parser.push(chunk, hint);
  }
  parser.end();
  return records;
};

describe("createDelimitedParser", () => {
  test("parses simple CRLF and LF records", () => {
    expect(parseAll("a,b\r\n1,2\r\n")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
    expect(parseAll("a,b\n1,2\n")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  test("parses quoted fields, escaped quotes, and newlines", () => {
    const input =
      'id,note,quote\r\n1,"line one\nline two","he said ""hi"""\r\n';
    expect(parseAll(input)).toEqual([
      ["id", "note", "quote"],
      ["1", "line one\nline two", 'he said "hi"'],
    ]);
  });

  test("parses a quoted field that ends exactly at EOF", () => {
    expect(parseAll('a,b\n1,"x"')).toEqual([
      ["a", "b"],
      ["1", "x"],
    ]);
    expect(parseAll('a,b\n1,"x""y"')).toEqual([
      ["a", "b"],
      ["1", 'x"y'],
    ]);
  });

  test("still rejects an unterminated escape at EOF", () => {
    expect(() => parseAll('a,b\n1,"x""')).toThrow(
      "Quoted field unterminated",
    );
  });

  test("keeps empty and trailing empty fields", () => {
    expect(parseAll("a,b,c,d\n1,,3,\n")).toEqual([
      ["a", "b", "c", "d"],
      ["1", "", "3", ""],
    ]);
    expect(parseAll("a,b,\n1,2,\n")).toEqual([
      ["a", "b", ""],
      ["1", "2", ""],
    ]);
  });

  test("skips blank lines but not whitespace lines", () => {
    expect(parseAll("a,b\n\n1,2\n\n3,4\n")).toEqual([
      ["a", "b"],
      ["1", "2"],
      ["3", "4"],
    ]);
    expect(parseAll("a,b\n \n1,2\n")).toEqual([
      ["a", "b"],
      [" "],
      ["1", "2"],
    ]);
  });

  test("strips a leading BOM", () => {
    expect(parseAll("\ufeffa,b\n1,2\n")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  test("handles TSV with tabs inside quoted fields", () => {
    expect(parseAll('a\tb\n"x\ty"\t2\n', "\t")).toEqual([
      ["a", "b"],
      ["x\ty", "2"],
    ]);
  });

  test("matches papaparse for representative inputs", () => {
    const cases = [
      "a,b\r\n1,2\r\n",
      "name,note\r\nAmara,\"line1\nline2\"\r\n",
      'a,b,c\r\n"x,y","he said ""hi"""," leading"\r\n',
      "a,b,c,d\n1,,3,\n",
      "a,b\n1,2",
      'a,b\n "x",2',
      'a,b\n"x" ,2',
      'a,b\n"x""y",2',
      'a,b\n" x ",2',
      'a,b\r\n"line1\r\nline2",2',
    ];

    for (const input of cases) {
      const expected = parse<string[]>(input, {
        delimiter: ",",
        header: false,
        skipEmptyLines: true,
      }).data;
      expect(parseAll(input)).toEqual(expected);
    }
  });

  test("produces identical output when split at any position", () => {
    parserAtEverySplit(
      'name,note\r\nAmara,"line1\nline2"\r\nKenji,"he said ""hi"""\r\n',
    );
    parserAtEverySplit("a,b,c\n1,,3\n\n4,5,6", ",");
    parserAtEverySplit('a,b\n1,"x"', ",");
    parserAtEverySplit("a\tb\nx\ty\n", "\t");
  });

  test("works with one-character chunks", () => {
    const input = 'a,b\n1,"two, three"\n4,5';
    expect(parseAll(input, ",", 1)).toEqual(
      parse(input, {
        delimiter: ",",
        header: false,
        skipEmptyLines: true,
      }).data,
    );
  });

  test("throws when text follows a closing quote", () => {
    const parser = createDelimitedParser({
      delimiter: ",",
      onRecord: () => undefined,
    });
    expect(() => parser.push('a,b\n"x"y,2')).toThrow(
      "Trailing quote on quoted field is malformed",
    );
  });

  test("throws for an unterminated quoted field", () => {
    const parser = createDelimitedParser({
      delimiter: ",",
      onRecord: () => undefined,
    });
    parser.push('a,b\n1,"unterminated');
    expect(() => parser.end()).toThrow("Quoted field unterminated");
  });

  test("produces the same records with SIMD hints", async () => {
    const scanner = await loadSimdScanner();
    if (!scanner) throw new Error("SIMD scanner unavailable");

    const cases = [
      "a,b,c\r\n1,2,3\r\n",
      'name,note\r\nAmara,"line1\nline2"\r\nKenji,"he said ""hi"""\r\n',
      "a,b,c,d\n1,,3,\n",
      "a\tb\n1\t2\n",
    ];

    for (const input of cases) {
      for (const delimiter of [",", "\t"]) {
        if (!input.includes(delimiter)) continue;
        for (const chunkSize of [1, 2, 5, 13, 64]) {
          expect(parseWithHints(input, scanner, delimiter, chunkSize)).toEqual(
            parseAll(input, delimiter),
          );
        }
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

    expect(parseWithHints("a,b\r\n1,2\r\n", wrapped, ",", 3)).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
    expect(prepared).toBeGreaterThan(0);
  });

  test("falls back to the string scanner when SIMD cannot prepare a chunk", async () => {
    const scanner = await loadSimdScanner();
    if (!scanner) throw new Error("SIMD scanner unavailable");

    const failing: SimdScanner = {
      prepare: () => null,
    };
    const input = 'a,b\r\n1,"line\nwith, comma"\r\n';
    expect(parseWithHints(input, failing, ",", 2)).toEqual(
      parseAll(input),
    );
  });

  test("handles a hint that points at non-ASCII data", async () => {
    const scanner = await loadSimdScanner();
    if (!scanner) throw new Error("SIMD scanner unavailable");

    const records: string[][] = [];
    const parser = createDelimitedParser({
      delimiter: ",",
      scanner,
      onRecord: (record) => records.push(record),
    });

    // The hint is deliberately not the real chunk bytes: the scanner must
    // report a non-ASCII fallback and the parser must still use the text.
    const chunk = 'a,b\r\n1,"héllo, 世界"\r\n';
    parser.push(chunk, new Uint8Array(chunk.length).fill(0xe9));
    parser.end();

    expect(records).toEqual(parseAll(chunk));
  });

  test("round-trips random papaparse output with and without SIMD", async () => {
    const scanner = await loadSimdScanner();
    if (!scanner) throw new Error("SIMD scanner unavailable");

    const values = [
      "plain",
      "x,y",
      'he said "hi"',
      "line1\nline2",
      "line1\r\nline2",
      "",
      " leading",
      "trail ",
      "café",
      "emoji 🎉",
    ];
    const headers = ["a", "b", "c", "d"];
    let random = 987654321;
    const next = (): number => {
      random = (1103515245 * random + 12345) & 0x7fffffff;
      return random;
    };

    for (let iteration = 0; iteration < 30; iteration += 1) {
      const rows = Array.from({ length: 1 + (next() % 8) }, () =>
        Object.fromEntries(
          headers.map((header) => [header, values[next() % values.length]]),
        ),
      );
      const input = unparse(rows, {
        delimiter: ",",
        header: true,
        newline: "\r\n",
      });
      const expected = parse<string[]>(input, {
        delimiter: ",",
        header: false,
        skipEmptyLines: true,
      }).data;

      for (const chunkSize of [1, 2, 7, 64]) {
        expect(parseAll(input, ",", chunkSize)).toEqual(expected);
        expect(parseWithHints(input, scanner, ",", chunkSize)).toEqual(expected);
      }
    }
  });

  test("supports a very large quoted field split across chunks", () => {
    const big = `${"x".repeat(200_000)}\n${"y".repeat(100_000)}`;
    const records = parseAll(`a,b\n1,"${big}"\n`, ",", 4096);
    expect(records[1][1]).toBe(big);
  });
});

describe("normalizeHeaders", () => {
  test("renames duplicates exactly like papaparse", () => {
    const input = "a,a,a_1\n1,2,3";
    const parsed = parse<Record<string, string>>(input, {
      delimiter: ",",
      header: true,
    });
    const expected = Object.keys(parsed.data[0]);
    expect(normalizeHeaders(["a", "a", "a_1"])).toEqual(expected);
    expect(expected).toEqual(["a", "a_2", "a_1"]);
  });

  test("keeps hostile headers as plain data", () => {
    expect(normalizeHeaders(["__proto__", "__proto__"])).toEqual([
      "__proto__",
      "__proto___1",
    ]);
  });
});
