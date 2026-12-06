import { describe, expect, test } from "vitest";
import {
  FindMode,
  ScanMode,
  loadSimdScanner,
  type SimdChunk,
} from "./simd-scan";

const JSON_BYTES = new Set([34, 92, 123, 125, 91, 93, 44, 32, 9, 13, 10]);

const MASKS: Record<number, Set<number> | null> = {
  [FindMode.Delimited]: null,
  [FindMode.JsonStructure]: new Set([34, 123, 125, 91, 93]),
  [FindMode.JsonPrimitive]: new Set([44, 93, 32, 9, 13, 10]),
  [FindMode.JsonString]: new Set([34, 92]),
};

interface Collected {
  positions: number[];
  fallback: number | null;
}

const collect = (chunk: SimdChunk, mode: FindMode): Collected => {
  const positions: number[] = [];
  let from = 0;
  for (;;) {
    const position = chunk.find(from, mode);
    if (position === -2) {
      return { positions, fallback: chunk.fallback };
    }
    if (position < 0) {
      return { positions, fallback: null };
    }
    positions.push(position);
    from = position + 1;
  }
};

const reference = (
  bytes: Uint8Array,
  scanMode: ScanMode,
  findMode: FindMode,
  delimiter: number,
): Collected => {
  const positions: number[] = [];
  const mask = MASKS[findMode];
  for (let index = 0; index < bytes.length; index += 1) {
    const byte = bytes[index];
    if (byte >= 128) {
      return { positions, fallback: index };
    }
    const structural =
      scanMode === ScanMode.Delimited
        ? byte === 34 || byte === delimiter || byte === 13 || byte === 10
        : JSON_BYTES.has(byte);
    if (
      structural &&
      (mask === null || mask.has(byte))
    ) {
      positions.push(index);
    }
  }
  return { positions, fallback: null };
};

const ascii = (length: number): string => {
  const alphabet = 'abc123,;\t\r\n"{}[]\\';
  let value = "";
  for (let index = 0; index < length; index += 1) {
    value += alphabet[index % alphabet.length];
  }
  return value;
};

describe("SIMD structural scanner", () => {
  test("is available in the test runtime", async () => {
    const scanner = await loadSimdScanner();
    expect(scanner).not.toBeNull();
    expect(await loadSimdScanner()).toBe(scanner);
  });

  test("matches the JS reference for representative chunks", async () => {
    const scanner = await loadSimdScanner();
    if (!scanner) throw new Error("SIMD scanner unavailable");

    const chunks = [
      "",
      "a,b",
      ascii(15),
      ascii(16),
      ascii(17),
      ascii(64),
      '{"a":"b,c","d":[1,2]}',
      'id,name,note\r\n1,"x,y",z\r\n',
    ];

    for (const text of chunks) {
      const bytes = new TextEncoder().encode(text);
      for (const delimiter of [44, 9]) {
        for (const scanMode of [ScanMode.Delimited, ScanMode.Json]) {
          const chunk = scanner.prepare(bytes, delimiter, scanMode);
          expect(chunk).not.toBeNull();
          if (!chunk) continue;

          const findModes =
            scanMode === ScanMode.Delimited
              ? [FindMode.Delimited]
              : [
                  FindMode.JsonStructure,
                  FindMode.JsonPrimitive,
                  FindMode.JsonString,
                ];
          for (const findMode of findModes) {
            expect(collect(chunk, findMode)).toEqual(
              reference(bytes, scanMode, findMode, delimiter),
            );
          }
        }
      }
    }
  });

  test("stops before non-ASCII data and reports the fallback", async () => {
    const scanner = await loadSimdScanner();
    if (!scanner) throw new Error("SIMD scanner unavailable");

    const text = `${"a,".repeat(20)}café,${"b,".repeat(20)}`;
    const bytes = new TextEncoder().encode(text);
    const chunk = scanner.prepare(bytes, 44, ScanMode.Delimited);
    expect(chunk).not.toBeNull();
    if (!chunk) return;

    expect(collect(chunk, FindMode.Delimited)).toEqual(
      reference(bytes, ScanMode.Delimited, FindMode.Delimited, 44),
    );
    expect(chunk.fallback).not.toBeNull();
    expect(chunk.find(chunk.fallback ?? 0, FindMode.Delimited)).toBe(-2);
  });

  test("can be queried repeatedly from an earlier position", async () => {
    const scanner = await loadSimdScanner();
    if (!scanner) throw new Error("SIMD scanner unavailable");

    const text = "aaaa,bbbb,cccc,dddd";
    const chunk = scanner.prepare(
      new TextEncoder().encode(text),
      44,
      ScanMode.Delimited,
    );
    if (!chunk) return;

    expect(chunk.find(0, FindMode.Delimited)).toBe(4);
    expect(chunk.find(5, FindMode.Delimited)).toBe(9);
    expect(chunk.find(0, FindMode.Delimited)).toBe(4);
    expect(chunk.find(10, FindMode.Delimited)).toBe(14);
  });

  test("fuzzes random ASCII and mixed chunks against the reference", async () => {
    const scanner = await loadSimdScanner();
    if (!scanner) throw new Error("SIMD scanner unavailable");

    const alphabet = 'abc12,;\t\r\n"{}[]\\ é🎉';
    let random = 123456789;
    const next = (): number => {
      random = (1103515245 * random + 12345) & 0x7fffffff;
      return random;
    };

    for (let iteration = 0; iteration < 500; iteration += 1) {
      const length = next() % 160;
      let text = "";
      for (let index = 0; index < length; index += 1) {
        text += alphabet[next() % alphabet.length];
      }

      const bytes = new TextEncoder().encode(text);
      for (const scanMode of [ScanMode.Delimited, ScanMode.Json]) {
        const chunk = scanner.prepare(bytes, 44, scanMode);
        if (!chunk) continue;
        const findModes =
          scanMode === ScanMode.Delimited
            ? [FindMode.Delimited]
            : [
                FindMode.JsonStructure,
                FindMode.JsonPrimitive,
                FindMode.JsonString,
              ];
        for (const findMode of findModes) {
          expect(collect(chunk, findMode)).toEqual(
            reference(bytes, scanMode, findMode, 44),
          );
        }
      }
    }
  });
});
