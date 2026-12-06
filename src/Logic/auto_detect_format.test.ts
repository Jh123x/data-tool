import { describe, expect, test } from "vitest";
import { detectFormat } from "./auto_detect_format";
import { CsvType } from "./csv";
import { JsonType } from "./json";
import { TsvType } from "./tsv";

describe("auto detect format", () => {
  test("should detect as json", () => {
    const result = detectFormat("[]");
    expect(result).toEqual(JsonType);
  });
  test("should detect json with leading whitespace", () => {
    expect(detectFormat("\n  [{\"a\": 1}]")).toEqual(JsonType);
  });
  test("should detect json objects so the parser can explain the limitation", () => {
    expect(detectFormat("  {\"a\": 1}")).toEqual(JsonType);
  });
  test("should detect as csv", () => {
    const result = detectFormat("1,2,3\n,1,2,3");
    expect(result).toEqual(CsvType);
  });
  test("should detect as tsv", () => {
    const result = detectFormat("1\t2\t3\n1\t2\t2\t3");
    expect(result).toEqual(TsvType);
  });
  test("does not treat a tab inside a quoted CSV field as a TSV delimiter", () => {
    expect(detectFormat('a,b\n"x\ty",z')).toEqual(CsvType);
  });
});
