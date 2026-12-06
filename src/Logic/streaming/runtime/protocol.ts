import type { Data, SupportedLanguage } from "../../../Components/types";
import type {
  JobProgress,
  OutputDescriptor,
  PreviewSnapshot,
} from "../core/types";

export interface StreamingSource {
  size: number;
  /** Large sources keep the File handle so the worker can stream from disk. */
  file?: File;
  /** Small sources are transferred as bytes to avoid File-clone gaps. */
  bytes?: ArrayBuffer;
}

export interface StartStreamingJob {
  type: "start";
  source: StreamingSource;
  from: SupportedLanguage;
  to: SupportedLanguage;
  previewRows?: number;
  /** Keep every row in the done payload (small inputs). */
  retainRows?: boolean;
  /** "memory" for small inputs, "auto" for disk streaming. */
  outputMode?: "memory" | "auto";
}

export interface ConvertStreamingJob {
  type: "convert";
  to: SupportedLanguage;
  headers: string[];
  rowCount: number;
  /** "memory" for retained rows, "auto" for a large source. */
  outputMode?: "memory" | "auto";
  /** Retained rows for small inputs; no source read or parse. */
  rows?: Data;
  /** Large sources are re-read and converted with the known headers. */
  source?: StreamingSource;
  from?: SupportedLanguage;
}

export type StreamingJobRequest =
  | StartStreamingJob
  | ConvertStreamingJob
  | { type: "cancel" };

export interface StreamingParseDone {
  kind: "parse";
  headers: string[];
  rowCount: number;
  preview: Data;
  rows: Data;
  output: OutputDescriptor;
  /** False when the browser had to buffer the output in memory. */
  streamingToDisk: boolean;
}

export interface StreamingConvertDone {
  kind: "convert";
  headers: string[];
  rowCount: number;
  output: OutputDescriptor;
  streamingToDisk: boolean;
}

export type StreamingJobDone = StreamingParseDone | StreamingConvertDone;

export type StreamingJobResponse =
  | { type: "output-started"; name: string }
  | { type: "progress"; progress: JobProgress }
  | { type: "preview"; preview: PreviewSnapshot }
  | { type: "done"; result: StreamingJobDone }
  | { type: "error"; message: string }
  | { type: "cancelled" };
