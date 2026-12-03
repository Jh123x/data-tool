import { describe, expect, test } from "vitest";
import { SAMPLES } from "./samples";
import { detectFormat } from "./auto_detect_format";
import { getSettings } from "./resolver";

describe("samples", () => {
  SAMPLES.forEach((sample) => {
    test(`${sample.label} is detected and parses as ${sample.from}`, () => {
      expect(detectFormat(sample.value)).toBe(getSettings(sample.from));

      const from = getSettings(sample.from);
      const [data, error] = from.fromType(sample.value);
      expect(error).toBe("");
      expect(data.length).toBeGreaterThan(0);
      expect(Object.keys(data[0]).length).toBeGreaterThan(0);

      const to = getSettings(sample.to);
      const output = to.toType(data);
      expect(output.length).toBeGreaterThan(0);
      expect(to.Prettify(output).length).toBeGreaterThan(0);
    });
  });

  test("sample captions match the parsed row counts", () => {
    SAMPLES.forEach((sample) => {
      const [data] = getSettings(sample.from).fromType(sample.value);
      const rowCount = Number(sample.caption.match(/(\d+) rows/)?.[1]);
      expect(data.length).toBe(rowCount);
    });
  });
});
