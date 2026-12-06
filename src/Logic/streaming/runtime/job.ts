import type { Data } from "../../../Components/types";
import type {
  JobProgress,
  OutputDescriptor,
  PreviewSnapshot,
} from "../core/types";

export type StreamingJobStatus = "running" | "done" | "error" | "cancelled";

export interface StreamingJobState {
  status: StreamingJobStatus;
  progress: JobProgress | null;
  preview: PreviewSnapshot | null;
  rows: Data;
  output: OutputDescriptor | null;
  /** False when the browser buffered output in memory instead of OPFS. */
  streamingToDisk: boolean;
  error: string | null;
}

export const createStreamingJobState = (): StreamingJobState => ({
  status: "running",
  progress: null,
  preview: null,
  rows: [],
  output: null,
  streamingToDisk: true,
  error: null,
});
