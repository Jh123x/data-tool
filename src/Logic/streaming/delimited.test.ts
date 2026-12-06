import { describe, expect, test } from "vitest";
import { parse } from "papaparse";
import {
  createDelimitedParser,
  type DelimitedParser,
} from "./delimited";
import { normalizeHeaders } from "./headers";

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
