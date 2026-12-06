import { useEffect, useState } from "react";
import { Button } from "antd";
import type { NotificationInstance } from "antd/es/notification/interface";
import type { Settings } from "../Logic/types";
import type { SupportedLanguage } from "./types";
import type { SampleData } from "../Logic/samples";
import type {
  ConversionState,
  StreamingJobState,
} from "../Logic/streaming/runtime/job";
import type { OutputDescriptor } from "../Logic/streaming/core/types";
import {
  formatBytes,
  formatDuration,
  formatRate,
} from "../Logic/streaming/core/bytes";
import { readBlobText } from "../Logic/download";
import { copyText } from "../Logic/clipboard";
import { DataPreview } from "./DataPreview";
import { Loading } from "./Loading";
import { FormattedCode } from "./FormattedCode";
import { FormatPicker } from "./FormatPicker";
import { SampleChips } from "./SampleChips";
import {
  ChevronDownIcon,
  ChevronUpIcon,
  CodeIcon,
  CopyIcon,
  DownloadIcon,
  TableIcon,
  WarningIcon,
} from "./Icons";

interface OutputPanelProps {
  job: StreamingJobState | null;
  conversion: ConversionState | null;
  activeOutput: OutputDescriptor | null;
  streamOutput: boolean;
  isPending: boolean;
  hasInput: boolean;
  toLang: Settings;
  onFormatChange: (language: SupportedLanguage) => void;
  onSelectSample: (sample: SampleData) => void;
  api: NotificationInstance;
  onDownload: () => void;
  onCancel: () => void;
  onRetryParse: () => void;
  onRetryConversion: () => void;
}

const StreamingProgress = ({
  job,
  formatLabel,
}: {
  job: StreamingJobState;
  formatLabel: string;
}) => {
  const progress = job.progress;
  const done = job.status === "done";
  const percent = done
    ? 100
    : Math.round((progress?.fraction ?? 0) * 100);
  const totalWorkBytes =
    (progress?.passes ?? 1) * (progress?.totalBytes ?? 0);
  const outputSize = job.output?.size ?? progress?.outputBytes ?? 0;
  const rowCount = job.preview?.rowCount ?? 0;

  const phaseLabel =
    job.status === "error"
      ? "Stopped"
      : job.status === "cancelled"
        ? "Cancelled"
        : done
          ? "Finished"
          : progress?.phase === "writing"
            ? "Converting"
            : "Reading";

  return (
    <div className="stream-progress" role="status" aria-live="polite">
      <div className="stream-progress__head">
        <span className="stream-progress__phase">
          {phaseLabel}
          {progress && progress.passes > 1
            ? ` · pass ${progress.pass}/${progress.passes}`
            : ""}
        </span>
        <span className="stream-progress__percent">{percent}%</span>
      </div>
      <div
        className="stream-progress__bar"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-label="Conversion progress"
      >
        <span
          className={`stream-progress__fill${done ? " is-done" : ""}`}
          style={{ width: `${percent}%` }}
        />
      </div>
      <div className="stream-progress__stats">
        <span>
          {progress
            ? `${formatBytes(progress.workBytesProcessed)} / ${formatBytes(totalWorkBytes)}`
            : "Preparing…"}
        </span>
        <span>{formatRate(progress?.bytesPerSecond ?? 0)}</span>
        <span>ETA {done ? "0s" : formatDuration(progress?.etaMs ?? null)}</span>
        <span>{rowCount.toLocaleString()} rows</span>
        <span>{formatBytes(outputSize)} {formatLabel}</span>
      </div>
      <p className="stream-progress__note">
        {done
          ? job.streamingToDisk
            ? "Converted on disk. The whole result was never held in memory."
            : "Converted in memory because this browser blocked on-disk streaming."
          : job.profile.streamOutput
            ? "Streaming the file in chunks — the preview stays available."
            : "Serialising the retained rows — the input is not re-read."}
      </p>
    </div>
  );
};

export const OutputPanel = ({
  job,
  conversion,
  activeOutput,
  streamOutput,
  isPending,
  hasInput,
  toLang,
  onFormatChange,
  onSelectSample,
  api,
  onDownload,
  onCancel,
  onRetryParse,
  onRetryConversion,
}: OutputPanelProps) => {
  const [formatted, setFormatted] = useState<string | null>(null);
  const [showCode, setShowCode] = useState(false);
  const formatLabel = toLang.language.toUpperCase();

  useEffect(() => {
    setShowCode(false);

    if (!activeOutput || streamOutput) {
      setFormatted(null);
      return;
    }

    if (typeof activeOutput.text === "string") {
      setFormatted(toLang.Prettify(activeOutput.text));
      return;
    }

    const blob = activeOutput.blob;
    if (!blob) {
      setFormatted(null);
      return;
    }

    let cancelled = false;
    setFormatted(null);
    void readBlobText(blob)
      .then((text) => {
        if (!cancelled) setFormatted(toLang.Prettify(text));
      })
      .catch(() => {
        if (!cancelled) setFormatted(null);
      });

    return () => {
      cancelled = true;
    };
  }, [activeOutput, streamOutput, toLang]);

  const rows =
    job?.status === "done"
      ? job.rows
      : job?.preview?.rows ?? [];
  const previewHeaders = job?.preview?.headers;
  const rowCount = job?.preview?.rowCount ?? rows.length;
  const jobRunning = job?.status === "running";
  const jobDone = job?.status === "done";
  const conversionRunning = conversion?.status === "running";
  const conversionError = conversion?.status === "error";
  const tinyOutputReady = !streamOutput && formatted !== null;
  const busy = jobRunning || conversionRunning || isPending;
  const showRows = rows.length > 0;

  const progressJob: StreamingJobState | null = job
    ? jobRunning
      ? job
      : streamOutput && conversionRunning
        ? {
            ...job,
            status: "running",
            progress: conversion.progress,
            output: null,
          }
        : null
    : null;

  const handleCopy = async () => {
    if (!formatted) return;
    const copied = await copyText(formatted);
    if (copied) {
      api.success({
        title: `Copied as ${formatLabel}`,
        description: "The formatted output is on your clipboard.",
        duration: 2.5,
      });
    } else {
      api.error({
        title: "Couldn't copy automatically",
        description: "Open the formatted view and copy the text manually.",
        duration: 3,
      });
    }
  };

  const showLoadingState = !job && isPending;

  return (
    <section
      className="converter__pane converter__pane--output"
      aria-labelledby="output-heading"
      aria-busy={busy}
    >
      <div className="pane-head">
        <span className="step-badge" aria-hidden="true">
          2
        </span>
        <h2 className="pane-head__title" id="output-heading">
          Choose your output
        </h2>
        <div className="pane-head__meta pane-head__meta--formats">
          <FormatPicker
            value={toLang.language}
            onChange={onFormatChange}
            label="Output format"
          />
        </div>
      </div>

      {job?.status === "error" ? (
        <div className="output-state output-state--error" role="alert">
          <div className="output-state__icon output-state__icon--error">
            <WarningIcon width={22} height={22} />
          </div>
          <h3>We couldn&apos;t read that file</h3>
          <p className="output-state__message">{job.error}</p>
          <p className="output-state__hint">
            Try again, or switch the input format on the left.
          </p>
          <Button size="large" onClick={onRetryParse}>
            Try again
          </Button>
        </div>
      ) : job?.status === "cancelled" ? (
        <div className="output-state">
          <div className="output-state__icon">
            <TableIcon width={22} height={22} />
          </div>
          <h3>Reading cancelled</h3>
          <p>No output file was created. Your original file is untouched.</p>
          <Button size="large" onClick={onRetryParse}>
            Start again
          </Button>
        </div>
      ) : showLoadingState ? (
        <div
          className="output-state output-state--loading"
          role="status"
          aria-live="polite"
        >
          <Loading message="Reading your data…" />
          <p>Parsing locally — nothing is uploaded.</p>
        </div>
      ) : job && showRows ? (
        <>
          <span className="visually-hidden" role="status">
            {jobRunning
              ? "Reading your data"
              : conversionRunning
                ? "Converting your data"
                : jobDone
                  ? `Converted ${rowCount} rows to ${formatLabel}`
                  : ""}
          </span>

          <DataPreview
            data={rows}
            totalRows={rowCount}
            columns={previewHeaders}
            format={toLang.language}
          />

          {progressJob && streamOutput && (
            <StreamingProgress job={progressJob} formatLabel={formatLabel} />
          )}

          {conversionError && (
            <div className="output-state output-state--error" role="alert">
              <div className="output-state__icon output-state__icon--error">
                <WarningIcon width={22} height={22} />
              </div>
              <h3>We couldn&apos;t convert to {formatLabel}</h3>
              <p className="output-state__message">{conversion?.error}</p>
              <Button size="large" onClick={onRetryConversion}>
                Try again
              </Button>
            </div>
          )}

          {streamOutput ? (
            <>
              <div className="output-actions">
                <Button
                  type="primary"
                  size="large"
                  className="action-primary"
                  icon={<DownloadIcon width={14} height={14} />}
                  onClick={onDownload}
                  disabled={!jobDone || conversionRunning}
                  loading={conversionRunning}
                >
                  Download {formatLabel}
                </Button>
                {(jobRunning || conversionRunning) && (
                  <Button size="large" onClick={onCancel}>
                    Cancel
                  </Button>
                )}
              </div>

              <p className="output-actions__note">
                Changing the format keeps this preview. The file is converted
                when you download, not when you pick a format.
              </p>
            </>
          ) : (
            <>
              <div className="output-actions">
                <Button
                  type="primary"
                  size="large"
                  className="action-primary"
                  icon={<CopyIcon width={14} height={14} />}
                  onClick={() => void handleCopy()}
                  disabled={!tinyOutputReady}
                  loading={conversionRunning && !formatted}
                >
                  Copy {formatLabel}
                </Button>
                <Button
                  size="large"
                  icon={<DownloadIcon width={14} height={14} />}
                  onClick={onDownload}
                  disabled={!tinyOutputReady}
                >
                  Download
                </Button>
                <button
                  type="button"
                  className="output-actions__code"
                  onClick={() => setShowCode((open) => !open)}
                  aria-expanded={showCode}
                  disabled={!tinyOutputReady}
                >
                  <CodeIcon width={13} height={13} />
                  Formatted view
                  {showCode ? (
                    <ChevronUpIcon width={12} height={12} />
                  ) : (
                    <ChevronDownIcon width={12} height={12} />
                  )}
                </button>
              </div>

              {showCode && formatted && (
                <FormattedCode
                  results={formatted}
                  language={toLang.language}
                  onCopy={() => void handleCopy()}
                />
              )}
            </>
          )}
        </>
      ) : job && jobRunning ? (
        <div
          className="output-state output-state--loading"
          role="status"
          aria-live="polite"
        >
          <Loading
            message={streamOutput ? "Streaming your data…" : "Reading your data…"}
          />
          <p>
            {streamOutput
              ? "Reading in chunks — nothing is uploaded."
              : "Parsing locally — nothing is uploaded."}
          </p>
        </div>
      ) : job && jobDone && !showRows ? (
        <div className="output-state">
          <div className="output-state__icon">
            <TableIcon width={22} height={22} />
          </div>
          <h3>No rows to preview</h3>
          <p>
            The data was read successfully, but it doesn&apos;t contain any
            data rows.
          </p>
        </div>
      ) : hasInput ? (
        <div className="output-state">
          <div className="output-state__icon">
            <TableIcon width={22} height={22} />
          </div>
          <h3>No rows to preview yet</h3>
          <p>
            Check that your input includes at least one record — and a header
            row for CSV or TSV. Or start with a sample.
          </p>
          <SampleChips onSelect={onSelectSample} showMeta compact />
        </div>
      ) : (
        <div className="output-state">
          <div className="output-state__icon">
            <TableIcon width={22} height={22} />
          </div>
          <h3>Your converted table lands here</h3>
          <p>
            Paste data on the left, or start with a sample. The preview updates
            as you type.
          </p>
          <SampleChips onSelect={onSelectSample} showMeta compact />
        </div>
      )}
    </section>
  );
};

export default OutputPanel;
