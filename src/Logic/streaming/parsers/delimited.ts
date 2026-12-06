/**
 * Incremental, allocation-conscious CSV/TSV parser.
 *
 * It accepts text in arbitrarily sized chunks and calls `onRecord` as soon as a
 * complete record is available. Only the current (possibly very large) field is
 * retained between chunks, so memory use depends on the width of a row rather
 * than the size of the file.
 */

import {
  FindMode,
  ScanMode,
  type SimdChunk,
  type SimdScanner,
} from "../simd/simd-scan";

export interface DelimitedParserOptions {
  /** A single character, `,` for CSV and `\t` for TSV. */
  delimiter: string;
  /** Mirrors papaparse's `skipEmptyLines: true`. */
  skipEmptyLines?: boolean;
  onRecord: (fields: string[]) => void;
  /** Optional SIMD structural scanner. The regex path is the fallback. */
  scanner?: SimdScanner;
}

export interface DelimitedParser {
  push(chunk: string, hint?: Uint8Array): void;
  end(): void;
}

const LF = 10;
const CR = 13;
const QUOTE = 34;
const BOM = 0xfeff;

const escapeForCharClass = (character: string): string =>
  character.replace(/[\\\]^/-]/g, "\\$&");

const joinField = (parts: string[], tail: string): string => {
  if (tail.length === 0) return parts.join("");
  parts.push(tail);
  return parts.join("");
};

export const createDelimitedParser = ({
  delimiter,
  skipEmptyLines = true,
  onRecord,
  scanner,
}: DelimitedParserOptions): DelimitedParser => {
  if (delimiter.length !== 1) {
    throw new Error("Delimited input needs a single-character delimiter");
  }
  if (delimiter === '"' || delimiter === "\r" || delimiter === "\n") {
    throw new Error("Unsupported delimiter");
  }

  const special = new RegExp(`[${escapeForCharClass(delimiter)}"\\r\\n]`, "g");
  const delimiterByte = delimiter.charCodeAt(0);

  let buffer = "";
  let cursor = 0;
  /** Start of the field currently being scanned. */
  let fieldStart = 0;
  /** Start of the text after the last quote, used when joining quoted parts. */
  let contentStart = 0;
  let inQuotes = false;
  /** Non-null once a quoted section has been seen in the current field. */
  let parts: string[] | null = null;
  let record: string[] = [];
  let fieldOpen = false;
  /** A CR ended the previous chunk, so a leading LF in the next one is a pair. */
  let skipLeadingLf = false;
  let started = false;

  let hintChunk: SimdChunk | null = null;
  let hintBase = 0;
  let hintLength = 0;
  let hintUsable = false;

  const findNextSpecial = (from: number): number => {
    if (hintUsable && hintChunk) {
      if (from < hintBase) {
        special.lastIndex = from;
        const oldMatch = special.exec(buffer);
        if (oldMatch && oldMatch.index < hintBase) return oldMatch.index;
      }

      const local = Math.max(from, hintBase) - hintBase;
      if (local >= hintLength) return -1;

      const position = hintChunk.find(local, FindMode.Delimited);
      if (position === -2) {
        hintUsable = false;
      } else if (position >= 0) {
        return hintBase + position;
      } else {
        return -1;
      }
    }

    special.lastIndex = from;
    const match = special.exec(buffer);
    return match ? match.index : -1;
  };

  const emitRecord = (): void => {
    const blank = record.length === 1 && record[0].length === 0;
    if (!skipEmptyLines || !blank) {
      onRecord(record);
    }
    record = [];
    fieldOpen = false;
  };

  const currentField = (end: number): string => {
    if (parts === null) return buffer.slice(fieldStart, end);

    const tail = buffer.slice(contentStart, end);
    // Spaces after a closing quote are not part of the field (papaparse
    // trims them). Anything else means the field is malformed.
    if (tail.length > 0 && tail.trim().length > 0) {
      throw new Error("Trailing quote on quoted field is malformed");
    }
    return joinField(parts, "");
  };

  const scanBuffer = (): void => {
    while (true) {
      const index = findNextSpecial(cursor);
      if (index < 0) {
        cursor = buffer.length;
        break;
      }

      const character = buffer[index];

      if (inQuotes) {
        if (character !== '"') {
          // Delimiters and newlines are ordinary text inside a quoted field.
          cursor = index + 1;
          continue;
        }

        // A quote at the very end of the buffered text may be the first half
        // of an escaped quote. Wait for the next chunk before deciding.
        if (index + 1 >= buffer.length) {
          cursor = index;
          break;
        }

        // `parts` is always initialised when a quoted field is opened.
        const quotedParts = parts as string[];

        if (buffer.charCodeAt(index + 1) === QUOTE) {
          quotedParts.push(buffer.slice(contentStart, index), '"');
          cursor = index + 2;
          contentStart = cursor;
          continue;
        }

        quotedParts.push(buffer.slice(contentStart, index));
        inQuotes = false;
        fieldOpen = true;
        cursor = index + 1;
        contentStart = cursor;
        continue;
      }

      if (character === '"') {
        if (index === fieldStart) {
          parts = [buffer.slice(fieldStart, index)];
          inQuotes = true;
          fieldOpen = true;
          cursor = index + 1;
          contentStart = cursor;
          continue;
        }

        // A quote inside an unquoted field is kept as a literal character.
        cursor = index + 1;
        continue;
      }

      if (character === delimiter) {
        record.push(currentField(index));
        fieldStart = index + 1;
        contentStart = fieldStart;
        parts = null;
        fieldOpen = true;
        cursor = fieldStart;
        continue;
      }

      // CR or LF ends the record.
      record.push(currentField(index));
      emitRecord();

      if (character === "\r" && index + 1 >= buffer.length) {
        // Defer the possible LF to the next chunk.
        fieldStart = index + 1;
        contentStart = fieldStart;
        parts = null;
        cursor = fieldStart;
        skipLeadingLf = true;
        break;
      }

      if (character === "\r" && buffer.charCodeAt(index + 1) === LF) {
        fieldStart = index + 2;
      } else {
        fieldStart = index + 1;
      }
      contentStart = fieldStart;
      parts = null;
      cursor = fieldStart;
    }

    if (fieldStart > 0) {
      buffer = buffer.slice(fieldStart);
      cursor -= fieldStart;
      contentStart -= fieldStart;
      fieldStart = 0;
    }

    if (buffer.length > 0 || record.length > 0) {
      // Any remaining text belongs to the current field.
      fieldOpen = true;
    }
  };

  return {
    push(chunk: string, hint?: Uint8Array): void {
      if (chunk.length === 0) return;

      if (skipLeadingLf) {
        if (chunk.charCodeAt(0) === LF) {
          chunk = chunk.slice(1);
          hint = hint?.subarray(1);
        }
        skipLeadingLf = false;
        if (chunk.length === 0) return;
      }

      if (!started) {
        started = true;
        if (chunk.charCodeAt(0) === BOM) {
          chunk = chunk.slice(1);
          hint = hint?.subarray(1);
          if (chunk.length === 0) return;
        }
      }

      const base = buffer.length;
      buffer += chunk;

      hintChunk = null;
      hintUsable = false;
      hintBase = base;
      hintLength = chunk.length;

      if (
        scanner &&
        hint &&
        hint.length === chunk.length &&
        chunk.length > 0
      ) {
        hintChunk = scanner.prepare(hint, delimiterByte, ScanMode.Delimited);
        hintUsable = hintChunk !== null;
      }

      scanBuffer();

      hintChunk = null;
      hintUsable = false;
    },

    end(): void {
      skipLeadingLf = false;

      if (inQuotes) {
        // A quote at the very end could be the first half of an escaped quote,
        // but at EOF there is no next character: treat it as the closing quote.
        const pendingClosingQuote =
          cursor === buffer.length - 1 &&
          buffer.charCodeAt(cursor) === QUOTE;

        if (!pendingClosingQuote) {
          throw new Error("Quoted field unterminated");
        }

        const quotedParts = parts as string[];
        quotedParts.push(buffer.slice(contentStart, cursor));
        inQuotes = false;
        fieldOpen = true;
        contentStart = buffer.length;
        cursor = buffer.length;
      }

      if (fieldOpen || record.length > 0) {
        record.push(currentField(buffer.length));
        if (record.length > 0) {
          const blank = record.length === 1 && record[0].length === 0;
          if (!skipEmptyLines || !blank) {
            onRecord(record);
          }
        }
        record = [];
        fieldOpen = false;
      }

      buffer = "";
      cursor = 0;
      fieldStart = 0;
      contentStart = 0;
      parts = null;
    },
  };
};
