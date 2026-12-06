import type { SupportedLanguage } from "../../Components/types";
import { detectFormat } from "../auto_detect_format";

/**
 * Files above this size bypass the text editor, keep a bounded preview, and
 * stream their converted output to disk. Smaller inputs use the same parser
 * but retain every row in memory.
 */
export const LARGE_SOURCE_THRESHOLD = 8 * 1024 * 1024;

/** Rows kept in memory for the live preview, regardless of file size. */
export const PREVIEW_ROWS = 200;

/**
 * The only difference between a small and a large source is this profile. The
 * parser, worker, and conversion pipeline are otherwise identical.
 */
export interface SourceProfile {
  /** Keep every parsed row in memory (small sources). */
  retainRows: boolean;
  /** Stream the source/output to disk and defer conversion (large sources). */
  streamOutput: boolean;
}

export const getSourceProfile = (size: number): SourceProfile => {
  const streamOutput = size > LARGE_SOURCE_THRESHOLD;
  return { retainRows: !streamOutput, streamOutput };
};

/** Only the head of a file is read to sniff its format. */
const FORMAT_SNIFF_BYTES = 64 * 1024;

const extensionOf = (name: string): string | null => {
  const dot = name.lastIndexOf(".");
  if (dot < 0 || dot === name.length - 1) return null;
  return name.slice(dot + 1).toLowerCase();
};

export const formatFromFileName = (
  name: string,
): SupportedLanguage | null => {
  const extension = extensionOf(name);
  if (extension === "json" || extension === "csv" || extension === "tsv") {
    return extension as SupportedLanguage;
  }
  return null;
};

/**
 * Detects the input format from the extension when possible, otherwise from a
 * small prefix. It never reads the whole file, so a 1 GB upload stays instant.
 */
export const detectFileFormat = async (
  file: File,
): Promise<SupportedLanguage> => {
  const fromName = formatFromFileName(file.name);
  if (fromName) return fromName;

  const head = await file.slice(0, FORMAT_SNIFF_BYTES).text();
  return detectFormat(head).language;
};
