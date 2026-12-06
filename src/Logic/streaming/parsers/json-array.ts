/**
 * Incremental splitter for a top-level JSON array.
 *
 * The parser scans the stream once and hands complete element texts to
 * `onElement`, so a 1 GB array can be parsed one row at a time with
 * `JSON.parse` instead of building the entire array in memory. The raw element
 * is only materialised when it is complete, then immediately released.
 */

import {
  FindMode,
  ScanMode,
  type SimdChunk,
  type SimdScanner,
} from "../simd/simd-scan";

type ParserState = "start" | "before" | "after" | "element" | "done";
type ElementKind = "structure" | "string" | "primitive";

export interface JsonArrayParser {
  push(chunk: string, hint?: Uint8Array): void;
  end(): void;
}

export interface JsonArrayParserOptions {
  /** Optional SIMD structural scanner. The character loop is the fallback. */
  scanner?: SimdScanner;
}

const isWhitespace = (code: number): boolean =>
  code === 32 || code === 9 || code === 10 || code === 13;

const unexpectedEnd = (): Error => new Error("Unexpected end of JSON input");

export const createJsonArrayParser = (
  onElement: (raw: string) => void,
  options: JsonArrayParserOptions = {},
): JsonArrayParser => {
  const scanner = options.scanner;
  let buffer = "";
  let cursor = 0;
  let elementStart = -1;
  let state: ParserState = "start";
  let kind: ElementKind = "primitive";
  let depth = 0;
  let inString = false;
  let escaped = false;
  let hasContent = false;
  /** True only after `[`, false after `,` so `[1,]` is rejected. */
  let mayClose = true;

  let hintChunk: SimdChunk | null = null;
  let hintBase = 0;
  let hintLength = 0;
  let hintUsable = false;

  const currentFindMode = (): FindMode | null => {
    if (state !== "element") return null;
    if (kind === "primitive") return FindMode.JsonPrimitive;
    if (kind === "string") return FindMode.JsonString;
    return inString ? FindMode.JsonString : FindMode.JsonStructure;
  };

  /**
   * Jumps the cursor to the next structural character in the current chunk.
   * Returns true when the cursor moved (or reached the end), false when the
   * character loop should process the current character.
   */
  const fastForward = (): boolean => {
    if (!hintUsable || !hintChunk) return false;
    // The character after a backslash must be consumed even when it is not a
    // structural byte; skipping it would leave `escaped` set.
    if (escaped) return false;
    if (cursor < hintBase) return false;

    const local = cursor - hintBase;
    if (local >= hintLength) return false;

    const mode = currentFindMode();
    if (mode === null) return false;

    const position = hintChunk.find(local, mode);
    if (position === -2) {
      hintUsable = false;
      return false;
    }
    if (position < 0) {
      cursor = buffer.length;
      return true;
    }
    if (position > local) {
      cursor = hintBase + position;
      return false;
    }
    return false;
  };

  const emit = (end: number): void => {
    const raw = buffer.slice(elementStart, end).trim();
    if (raw.length === 0) {
      throw new Error("Unexpected token in JSON array");
    }
    onElement(raw);
    state = "after";
    elementStart = -1;
  };

  const scan = (): void => {
    while (cursor < buffer.length) {
      if (fastForward()) continue;
      const character = buffer[cursor];
      const code = buffer.charCodeAt(cursor);

      if (state === "start") {
        if (character === "\ufeff" || isWhitespace(code)) {
          cursor += 1;
          continue;
        }
        hasContent = true;
        if (character !== "[") {
          throw new Error("Only JSON arrays are supported");
        }
        state = "before";
        mayClose = true;
        cursor += 1;
        continue;
      }

      if (state === "before") {
        if (isWhitespace(code)) {
          cursor += 1;
          continue;
        }
        if (character === "]") {
          if (!mayClose) {
            throw new Error("Unexpected trailing comma in JSON array");
          }
          state = "done";
          cursor += 1;
          continue;
        }
        if (character === ",") {
          throw new Error("Unexpected trailing comma in JSON array");
        }

        elementStart = cursor;
        depth = 0;
        inString = false;
        escaped = false;

        if (character === "{" || character === "[") {
          kind = "structure";
          depth = 1;
          cursor += 1;
        } else if (character === '"') {
          kind = "string";
          inString = true;
          cursor += 1;
        } else {
          kind = "primitive";
        }
        state = "element";
        continue;
      }

      if (state === "after") {
        if (isWhitespace(code)) {
          cursor += 1;
          continue;
        }
        if (character === ",") {
          state = "before";
          mayClose = false;
          cursor += 1;
          continue;
        }
        if (character === "]") {
          state = "done";
          cursor += 1;
          continue;
        }
        throw new Error(`Unexpected token ${character} in JSON array`);
      }

      if (state === "done") {
        if (isWhitespace(code)) {
          cursor += 1;
          continue;
        }
        throw new Error(
          "Unexpected non-whitespace character after JSON array",
        );
      }

      // state === "element"
      if (kind === "string") {
        if (escaped) {
          escaped = false;
          cursor += 1;
          continue;
        }
        if (character === "\\") {
          escaped = true;
          cursor += 1;
          continue;
        }
        if (character === '"') {
          cursor += 1;
          emit(cursor);
          continue;
        }
        cursor += 1;
        continue;
      }

      if (kind === "structure") {
        if (inString) {
          if (escaped) {
            escaped = false;
            cursor += 1;
            continue;
          }
          if (character === "\\") {
            escaped = true;
            cursor += 1;
            continue;
          }
          if (character === '"') {
            inString = false;
          }
          cursor += 1;
          continue;
        }

        if (character === '"') {
          inString = true;
          cursor += 1;
          continue;
        }
        if (character === "{" || character === "[") {
          depth += 1;
          cursor += 1;
          continue;
        }
        if (character === "}" || character === "]") {
          depth -= 1;
          if (depth < 0) {
            throw new Error("Unexpected closing bracket in JSON array");
          }
          cursor += 1;
          if (depth === 0) {
            emit(cursor);
          }
          continue;
        }
        cursor += 1;
        continue;
      }

      // Primitive element (number, true, false, null). It ends at whitespace
      // or at the array/comma delimiter, which is consumed by the next state.
      if (character === "," || character === "]" || isWhitespace(code)) {
        emit(cursor);
        continue;
      }
      cursor += 1;
    }

    const dropFrom = state === "element" ? elementStart : cursor;
    if (dropFrom > 0) {
      buffer = buffer.slice(dropFrom);
      cursor -= dropFrom;
      if (elementStart >= 0) elementStart -= dropFrom;
    }
  };

  return {
    push(chunk: string, hint?: Uint8Array): void {
      if (chunk.length === 0) return;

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
        chunk.length > 0 &&
        chunk.charCodeAt(0) !== 0xfeff
      ) {
        hintChunk = scanner.prepare(hint, 0, ScanMode.Json);
        hintUsable = hintChunk !== null;
      }

      scan();


      hintChunk = null;
      hintUsable = false;
    },

    end(): void {
      if (state === "done") return;
      if (state === "start" && !hasContent) return;
      throw unexpectedEnd();
    },
  };
};
