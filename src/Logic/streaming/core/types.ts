import type { Data, SupportedLanguage } from "../../../Components/types";

/**
 * A source of bytes that can be read more than once (for example a File or a
 * Blob). Large inputs are read straight from disk through the browser's file
 * stream instead of being materialised as one giant JavaScript string.
 */
export interface ByteSource {
  readonly size: number;
  stream?(): AsyncIterable<Uint8Array> | ReadableStream<Uint8Array>;
  /** Fallback for environments without File.stream() (for example jsdom). */
  arrayBuffer?(): Promise<ArrayBuffer>;
}

export type JobPhase = "reading" | "writing" | "done";

export type PipelineStage = "read" | "parse" | "write" | "close";

export interface JobProgress {
  phase: JobPhase;
  /** 1-based pass over the source. JSON needs two passes; CSV/TSV need one. */
  pass: number;
  passes: number;
  /** Bytes consumed in the current pass. */
  bytesProcessed: number;
  /** Total bytes of the source file. */
  totalBytes: number;
  /** Bytes processed across every pass, useful for throughput/ETA. */
  workBytesProcessed: number;
  /** Overall completion, 0..1. */
  fraction: number;
  rowsProcessed: number;
  outputBytes: number;
  elapsedMs: number;
  bytesPerSecond: number;
  etaMs: number | null;
}

export interface PreviewSnapshot {
  headers: string[];
  rows: Data;
  rowCount: number;
  /** True while the first pass is still running. */
  partial: boolean;
}

export type OutputKind = "opfs" | "blob" | "none";

export interface OutputDescriptor {
  kind: OutputKind;
  /** OPFS file name (not a user-facing name). */
  name?: string;
  mime: string;
  extension: string;
  size: number;
  /** Present for the in-memory fallback. */
  blob?: Blob;
  /** Present for in-memory output; avoids Blob.readText() gaps in tests. */
  text?: string;
}

export interface SinkCloseResult {
  kind: OutputKind;
  name?: string;
  blob?: Blob;
  size: number;
  mime: string;
  text?: string;
}

export interface OutputSink {
  /** Present for on-disk sinks so cancel/replace can remove the partial file. */
  readonly name?: string;
  write(chunk: string): Promise<void> | void;
  close(): Promise<SinkCloseResult> | SinkCloseResult;
  abort(): Promise<void> | void;
}

export interface PipelineOptions {
  source: ByteSource;
  from: SupportedLanguage;
  to: SupportedLanguage;
  sink: OutputSink;
  /** Abort the stream between chunks. */
  signal?: AbortSignal;
  /** How many rows to keep for the live preview. Defaults to 200. */
  previewRows?: number;
  /** Approximate byte budget for the live preview. Defaults to 8 MB. */
  previewBytes?: number;
  /** Number of rows that triggers an early preview. Defaults to 12. */
  earlyPreviewRows?: number;
  /** Retain every parsed row in `rows` instead of only the bounded preview. */
  retainRows?: boolean;
  /** Known JSON union headers; skips the header-discovery pass. */
  knownHeaders?: string[];
  /** Expected row count for a conversion that skips header discovery. */
  expectedRowCount?: number;
  onProgress?: (progress: JobProgress) => void;
  onPreview?: (preview: PreviewSnapshot) => void;
  /** Injectable clock for deterministic tests and profiling. */
  now?: () => number;
  /** Optional stage timing hook for benchmarks; zero work when omitted. */
  onStage?: (stage: PipelineStage, durationMs: number, pass: number) => void;
  /** Set to false to force the JavaScript scanner fallback. */
  simd?: boolean;
}

export interface PipelineResult {
  headers: string[];
  rowCount: number;
  /** Bounded preview, suitable for huge inputs. */
  preview: Data;
  /** Every row when `retainRows` is set, otherwise the bounded preview. */
  rows: Data;
  output: OutputDescriptor;
}
