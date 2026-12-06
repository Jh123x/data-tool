import type { ByteSource } from "./types";

const isReadableStream = (
  value: AsyncIterable<Uint8Array> | ReadableStream<Uint8Array>,
): value is ReadableStream<Uint8Array> =>
  typeof (value as ReadableStream<Uint8Array>).getReader === "function";

/**
 * Normalises a ReadableStream or async iterable into one async iterable so the
 * worker pipeline works the same with File.stream() and with test doubles.
 */
export async function* iterateBytes(
  stream: AsyncIterable<Uint8Array> | ReadableStream<Uint8Array>,
): AsyncGenerator<Uint8Array> {
  if (isReadableStream(stream)) {
    const reader = stream.getReader();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value && value.byteLength > 0) yield value;
      }
    } finally {
      reader.releaseLock();
    }
    return;
  }

  for await (const chunk of stream) {
    if (chunk && chunk.byteLength > 0) yield chunk;
  }
}

/**
 * Decodes a byte source as UTF-8 incrementally. A 1 GB file never exists as a
 * single string in memory: we hand the parser one decoded chunk at a time.
 */
export async function* decodeUtf8(
  source: ByteSource,
): AsyncGenerator<string> {
  for await (const { text } of decodeUtf8WithSize(source)) {
    yield text;
  }
}

/**
 * Like `decodeUtf8` but also reports how many bytes produced each string so
 * progress and throughput can be calculated without re-encoding.
 */
export async function* decodeUtf8WithSize(
  source: ByteSource,
): AsyncGenerator<{ text: string; bytes: number; hint?: Uint8Array }> {
  const stream = source.stream?.();

  if (!stream) {
    if (!source.arrayBuffer) {
      throw new Error("This source cannot be read");
    }

    const buffer = await source.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const text = new TextDecoder("utf-8").decode(bytes);
    const hint = text.length === bytes.byteLength ? bytes : undefined;
    yield { text, bytes: bytes.byteLength, hint };
    return;
  }

  const decoder = new TextDecoder("utf-8");
  for await (const chunk of iterateBytes(stream)) {
    const text = decoder.decode(chunk, { stream: true });
    // ASCII chunks have one UTF-16 code unit per byte, so byte offsets from
    // the SIMD scanner can be used directly as string indices. Non-ASCII
    // chunks are left without a hint and use the character fallback.
    const hint =
      text.length === chunk.byteLength ? chunk : undefined;
    yield { text, bytes: chunk.byteLength, hint };
  }
  const tail = decoder.decode();
  if (tail.length > 0) yield { text: tail, bytes: 0 };
}

export const formatBytes = (bytes: number): string => {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const exponent = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1,
  );
  const value = bytes / 1024 ** exponent;
  const digits = value >= 100 || exponent === 0 ? 0 : value >= 10 ? 1 : 2;
  return `${value.toFixed(digits)} ${units[exponent]}`;
};

export const formatDuration = (ms: number | null): string => {
  if (ms === null || !Number.isFinite(ms) || ms < 0) return "—";
  if (ms < 1000) return "<1s";
  const totalSeconds = Math.round(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
};

export const formatRate = (bytesPerSecond: number): string => {
  if (!Number.isFinite(bytesPerSecond) || bytesPerSecond <= 0) return "—";
  return `${formatBytes(bytesPerSecond)}/s`;
};
