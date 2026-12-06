import type { SupportedLanguage } from "../../../Components/types";
import type { StreamingJobState } from "./job";
import type { ConvertStreamingJob } from "./protocol";

export type ConversionPlan =
  | { request: ConvertStreamingJob; error: null }
  | { request: null; error: string };

/**
 * Chooses the conversion payload from the retained parse result. Small sources
 * re-serialise their rows; large sources re-read the original file with the
 * headers discovered during the preview parse.
 */
export const planConversion = (
  job: StreamingJobState,
  to: SupportedLanguage,
): ConversionPlan => {
  const headers = job.preview?.headers ?? [];
  const rowCount = job.preview?.rowCount ?? job.rows.length;

  if (!job.profile.streamOutput) {
    return {
      request: {
        type: "convert",
        to,
        headers,
        rowCount,
        outputMode: "memory",
        rows: job.rows,
      },
      error: null,
    };
  }

  if (!job.sourceFile) {
    return {
      request: null,
      error: "The original file is no longer available. Load it again.",
    };
  }

  return {
    request: {
      type: "convert",
      to,
      headers,
      rowCount,
      outputMode: "auto",
      source: { size: job.sourceFile.size, file: job.sourceFile },
      from: job.from,
    },
    error: null,
  };
};
