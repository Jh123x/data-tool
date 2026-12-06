import { SupportedLanguage } from "../../../Components/types";
import type { Data } from "../../../Components/types";
import type {
  JobProgress,
  OutputDescriptor,
  PreviewSnapshot,
} from "../core/types";
import {
  getSourceProfile,
  type SourceProfile,
} from "../source";

export type StreamingJobStatus = "running" | "done" | "error" | "cancelled";

export interface StreamingJobState {
  status: StreamingJobStatus;
  progress: JobProgress | null;
  preview: PreviewSnapshot | null;
  rows: Data;
  output: OutputDescriptor | null;
  /** Format of the output currently attached to this parse, if any. */
  outputFormat: SupportedLanguage | null;
  /** Source retained so a later format change can convert without reparsing. */
  sourceFile: File | null;
  from: SupportedLanguage;
  profile: SourceProfile;
  /** False when the browser buffered output in memory instead of OPFS. */
  streamingToDisk: boolean;
  error: string | null;
}

export type ConversionStatus = "running" | "done" | "error" | "cancelled";

export interface ConversionState {
  status: ConversionStatus;
  to: SupportedLanguage;
  progress: JobProgress | null;
  output: OutputDescriptor | null;
  error: string | null;
}

export const createStreamingJobState = (): StreamingJobState => ({
  status: "running",
  progress: null,
  preview: null,
  rows: [],
  output: null,
  outputFormat: null,
  sourceFile: null,
  from: SupportedLanguage.csv,
  profile: getSourceProfile(0),
  streamingToDisk: true,
  error: null,
});

export const createConversionState = (
  to: SupportedLanguage,
): ConversionState => ({
  status: "running",
  to,
  progress: null,
  output: null,
  error: null,
});
