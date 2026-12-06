import { parse } from "papaparse";
import { CsvType } from "./csv";
import { JsonType } from "./json";
import { TsvType } from "./tsv";
import type { Settings } from "./types";

/** Delimiter detection only needs a representative prefix. */
const SAMPLE_CHARS = 64 * 1024;

/**
 * Detects JSON from its opening token, then uses papaparse's quote-aware
 * delimiter detection to distinguish CSV from TSV.
 */
export const detectFormat = (code: string): Settings => {
  const trimmed = code.trimStart();
  if (trimmed.startsWith("[") || trimmed.startsWith("{")) return JsonType;

  const sample =
    code.length > SAMPLE_CHARS ? code.slice(0, SAMPLE_CHARS) : code;
  const { meta } = parse<string[]>(sample, {
    preview: 1,
    skipEmptyLines: true,
  });

  return meta.delimiter === "\t" ? TsvType : CsvType;
};
