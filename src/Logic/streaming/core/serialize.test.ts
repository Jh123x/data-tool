import { describe, expect, test } from "vitest";
import { unparse } from "papaparse";
import {
  ROW_BREAK,
  serializeDelimitedRow,
  serializeHeaders,
} from "./serialize";

const streamingUnparse = (
  rows: Array<Record<string, unknown>>,
  delimiter: string,
): string => {
  if (rows.length === 0) return "";
  const headers = Object.keys(rows[0]);
  const lines = [
    serializeHeaders(headers, delimiter),
    ...rows.map((row) =>
      serializeDelimitedRow(
        headers.map((header) => row[header]),
        delimiter,
      ),
    ),
  ];
  return lines.join(ROW_BREAK);
};

describe("serialize", () => {
  test("matches papaparse unparse for CSV", () => {
    const rows = [
      {
        name: "Amara Okafor",
        note: "plain",
        city: "x,y",
        quote: 'he said "hi"',
        multiline: "line1\nline2",
        crlf: "line1\r\nline2",
        leading: " start",
        trailing: "end ",
        empty: "",
        missing: null,
        alsoMissing: undefined,
        count: 12,
        active: true,
        nested: { a: 1 },
        list: ["a", "b"],
        when: new Date("2020-01-02T03:04:05.000Z"),
      },
    ];

    const expected = unparse(rows, { delimiter: ",", header: true });
    expect(streamingUnparse(rows, ",")).toBe(expected);
  });

  test("matches papaparse unparse for TSV", () => {
    const rows = [
      { a: "has\ttab", b: "has,comma", c: 'quote " here', d: "" },
      { a: "1", b: "2", c: "3", d: "4" },
    ];
    const expected = unparse(rows, { delimiter: "\t", header: true });
    expect(streamingUnparse(rows, "\t")).toBe(expected);
  });

  test("keeps unicode and BOM text safe", () => {
    const rows = [{ emoji: "🎉", bom: "\ufeffstart", accent: "café" }];
    expect(streamingUnparse(rows, ",")).toBe(
      unparse(rows, { delimiter: ",", header: true }),
    );
  });

  test("does not quote values that are already safe", () => {
    expect(serializeDelimitedRow(["a", "b", "c"], ",")).toBe("a,b,c");
    expect(serializeDelimitedRow([1, true, null, undefined], ",")).toBe(
      "1,true,,",
    );
  });
});
