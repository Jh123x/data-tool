import type {
  JobProgress,
  OutputDescriptor,
  PreviewSnapshot,
} from "./types";

export type LargeJobStatus = "running" | "done" | "error" | "cancelled";

export interface LargeJobState {
  status: LargeJobStatus;
  progress: JobProgress | null;
  preview: PreviewSnapshot | null;
  output: OutputDescriptor | null;
  /** False when the browser buffered output in memory instead of OPFS. */
  streamingToDisk: boolean;
  error: string | null;
}

export const createLargeJobState = (): LargeJobState => ({
  status: "running",
  progress: null,
  preview: null,
  output: null,
  streamingToDisk: true,
  error: null,
});
