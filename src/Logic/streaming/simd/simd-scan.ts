/**
 * WebAssembly SIMD structural scanner.
 *
 * The module scans a UTF-8 chunk with `i8x16` comparisons and returns the byte
 * offsets of structural characters (quotes, delimiters, brackets, whitespace).
 * It stops at the first non-ASCII byte so callers can fall back to a
 * character-indexed path whose indices still line up with the string.
 *
 * Source: `scan.wat`. Regenerate with wabt 1.0.39:
 *   npx --package wabt@1.0.39 wat2wasm scan.wat -o scan.wasm
 * SIMD is enabled by default in that toolchain.
 */

const WASM_BASE64 = [
  "AGFzbQEAAAABCgFgBX9/f39/AX8DAgEABQMBAAgHFAIGbWVtb3J5AgAHc2NhbkFsbAAACpwE",
  "AZkEAwJ/AnsIf0EAIQUgAUEQayEGAkADQCAFIAZKDQEgACAFav0AAAAhByAHQSL9D/0jIAcg",
  "BP0P/SP9UCAHQQ39D/0jIAdBCv0P/SP9UP1QIQggA0EBRgRAIAggB0HcAP0P/SMgB0H7AP0P",
  "/SP9UCAHQf0A/Q/9IyAHQdsA/Q/9I/1Q/VAgB0HdAP0P/SMgB0Es/Q/9I/1QIAdBIP0P/SMg",
  "B0EJ/Q/9I/1Q/VD9UP1QIQgLIAj9ZCEJIAdBgAH9D/1O/WQhCiAKRQRAAkADQCAJRQ0BIAlo",
  "IQwgAiALQQJ0aiAFIAxqNgIAIAtBAWohCyAJIAlBAWtxIQkMAAsLIAVBEGohBQwBCyAKaCEN",
  "AkADQCAJRQ0BIAloIQwgDCANTw0BIAIgC0ECdGogBSAMajYCACALQQFqIQsgCSAJQQFrcSEJ",
  "DAALCyACIAtBAnRqIAUgDWo2AgBBACALQQFqaw8LCyAFIRACQANAIBAgAU4NASAAIBBqLQAA",
  "IQ4gDkGAAU8EQCACIAtBAnRqIBA2AgBBACALQQFqaw8LIA5BIkYgDiAERnIgDkENRiAOQQpG",
  "cnIhDyADQQFGBEAgDyAOQdwARiAOQfsARnIgDkH9AEYgDkHbAEZyciAOQd0ARiAOQSxGciAO",
  "QSBGIA5BCUZycnJyIQ8LIA8EQCACIAtBAnRqIBA2AgAgC0EBaiELCyAQQQFqIRAMAAsLIAsL",
].join("");

export enum ScanMode {
  /** Quote, delimiter, CR, LF. */
  Delimited = 0,
  /** Quote, backslash, braces, brackets, comma, space, tab, CR, LF. */
  Json = 1,
}

export enum FindMode {
  Delimited = 0,
  JsonStructure = 1,
  JsonPrimitive = 2,
  JsonString = 3,
}

const maskBytes = (bytes: readonly number[]): Uint8Array => {
  const mask = new Uint8Array(256);
  for (const byte of bytes) mask[byte] = 1;
  return mask;
};

const JSON_MASKS: Readonly<Record<number, Uint8Array | undefined>> = {
  [FindMode.Delimited]: undefined,
  [FindMode.JsonStructure]: maskBytes([34, 123, 125, 91, 93]),
  [FindMode.JsonPrimitive]: maskBytes([44, 93, 32, 9, 13, 10]),
  [FindMode.JsonString]: maskBytes([34, 92]),
};

export interface SimdChunk {
  readonly length: number;
  /** Byte offset of the first non-ASCII byte, if the chunk cannot be scanned. */
  readonly fallback: number | null;
  /**
   * First structural position at or after `from`, or -1 when the valid region
   * has no more matches, or -2 when the caller must fall back.
   */
  find(from: number, mode: FindMode): number;
}

export interface SimdScanner {
  prepare(
    bytes: Uint8Array,
    delimiter: number,
    scanMode: ScanMode,
  ): SimdChunk | null;
}

interface ScannerExports extends WebAssembly.Exports {
  memory: WebAssembly.Memory;
  scanAll: (
    ptr: number,
    length: number,
    out: number,
    mode: number,
    delimiter: number,
  ) => number;
}

const decodeBase64 = (value: string): Uint8Array => {
  if (typeof atob === "function") {
    const binary = atob(value);
    const decoded = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      decoded[index] = binary.charCodeAt(index);
    }
    return decoded;
  }

  const alphabet =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const clean = value.replace(/=+$/, "");
  const decoded = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let accumulator = 0;
  let bits = 0;
  let offset = 0;

  for (const character of clean) {
    const digit = alphabet.indexOf(character);
    if (digit < 0) continue;
    accumulator = (accumulator << 6) | digit;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      decoded[offset] = (accumulator >> bits) & 0xff;
      offset += 1;
    }
  }

  return decoded.subarray(0, offset);
};

const EMPTY_CHUNK: SimdChunk = {
  length: 0,
  fallback: null,
  find: () => -1,
};

const createChunk = (
  positions: Int32Array,
  fallback: number | null,
  bytes: Uint8Array,
  scanMode: ScanMode,
): SimdChunk => {
  const indices: number[] = [0, 0, 0, 0];
  const lastFrom: number[] = [-1, -1, -1, -1];
  const length = bytes.length;
  const masks =
    scanMode === ScanMode.Delimited
      ? null
      : (JSON_MASKS as Readonly<Record<number, Uint8Array>>);

  const lowerBound = (from: number): number => {
    let low = 0;
    let high = positions.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (positions[middle] < from) low = middle + 1;
      else high = middle;
    }
    return low;
  };

  return {
    length,
    fallback,
    find(from: number, mode: FindMode): number {
      const start = from < 0 ? 0 : from;
      if (start >= length) return -1;
      if (fallback !== null && start >= fallback) return -2;

      const mask = masks?.[mode];
      let index = indices[mode] ?? 0;
      if (lastFrom[mode] > start) index = lowerBound(start);
      lastFrom[mode] = start;

      while (index < positions.length && positions[index] < start) {
        index += 1;
      }

      const limit = fallback ?? length;
      while (index < positions.length) {
        const position = positions[index];
        if (position >= limit) break;
        if (!mask || mask[bytes[position]] === 1) {
          indices[mode] = index + 1;
          return position;
        }
        index += 1;
      }

      indices[mode] = index;
      return fallback !== null ? -2 : -1;
    },
  };
};

const instantiate = async (): Promise<SimdScanner | null> => {
  if (typeof WebAssembly === "undefined") return null;

  try {
    const wasmBytes = decodeBase64(WASM_BASE64) as unknown as BufferSource;
    const module = await WebAssembly.compile(wasmBytes);
    const instance = await WebAssembly.instantiate(module, {});
    const exports = instance.exports as unknown as ScannerExports;
    const memory = exports.memory;
    let capacity = memory.buffer.byteLength;

    const ensureCapacity = (bytes: number): void => {
      if (bytes <= capacity) return;
      const pages = Math.ceil((bytes - capacity) / 65536);
      memory.grow(pages);
      capacity = memory.buffer.byteLength;
    };

    return {
      prepare(
        bytes: Uint8Array,
        delimiter: number,
        scanMode: ScanMode,
      ): SimdChunk | null {
        if (bytes.length === 0) return EMPTY_CHUNK;

        try {
          const outputOffset = (bytes.length + 3) & ~3;
          ensureCapacity(outputOffset + (bytes.length + 1) * 4);

          new Uint8Array(memory.buffer).set(bytes, 0);
          const result = exports.scanAll(
            0,
            bytes.length,
            outputOffset,
            scanMode,
            delimiter,
          );

          let count = result;
          let fallback: number | null = null;

          if (result < 0) {
            count = -result - 1;
            const header = new Int32Array(
              memory.buffer,
              outputOffset,
              count + 1,
            );
            fallback = header[count];
          }

          const positions = new Int32Array(
            memory.buffer,
            outputOffset,
            count,
          ).slice();

          return createChunk(positions, fallback, bytes, scanMode);
        } catch {
          return null;
        }
      },
    };
  } catch {
    return null;
  }
};

let scannerPromise: Promise<SimdScanner | null> | null = null;

export const loadSimdScanner = (): Promise<SimdScanner | null> => {
  scannerPromise ??= instantiate();
  return scannerPromise;
};
