import type { Data, SupportedLanguage } from "../../Components/types";
import type {
  JobProgress,
  OutputDescriptor,
  PreviewSnapshot,
} from "./types";

export interface StartLargeJob {
  type: "start";
  file: File;
  from: SupportedLanguage;
  to: SupportedLanguage;
  previewRows?: number;
}

export type LargeJobRequest = StartLargeJob | { type: "cancel" };

export interface LargeJobDone {
  headers: string[];
  rowCount: number;
  preview: Data;
  output: OutputDescriptor;
  /** False when the browser had to buffer the output in memory. */
  streamingToDisk: boolean;
}

export type LargeJobResponse =
  | { type: "output-started"; name: string }
  | { type: "progress"; progress: JobProgress }
  | { type: "preview"; preview: PreviewSnapshot }
  | { type: "done"; result: LargeJobDone }
  | { type: "error"; message: string }
  | { type: "cancelled" };
