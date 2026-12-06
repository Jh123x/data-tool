import { useEffect, useState } from "react";
import { Button } from "antd";
import type { NotificationInstance } from "antd/es/notification/interface";
import type { Settings } from "../Logic/types";
import type { SupportedLanguage } from "./types";
import type { SampleData } from "../Logic/samples";
import type { StreamingJobState } from "../Logic/streaming/runtime/job";
import {
  formatBytes,
  formatDuration,
  formatRate,
} from "../Logic/streaming/core/bytes";
import DownloadAsFile, { downloadLargeOutput } from "../Logic/download";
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

const readBlobText = (blob: Blob): Promise<string> => {
  if (typeof blob.text === "function") return blob.text();
  if (typeof FileReader !== "undefined") {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ""));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(blob);
    });
  }
  return Promise.reject(new Error("This browser cannot read the output"));
};

interface OutputPanelProps {
  job: StreamingJobState | null;
  isLarge: boolean;
  isPending: boolean;
  hasInput: boolean;
  toLang: Settings;
  onFormatChange: (language: SupportedLanguage) => void;
  onSelectSample: (sample: SampleData) => void;
  api: NotificationInstance;
  onCancel?: () => void;
  onRetry?: () => void;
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
        aria-label="Large file progress"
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
          : "Streaming the file in chunks — the page stays responsive."}
      </p>
    </div>
  );
};

export const OutputPanel = ({
  job,
  isLarge,
  isPending,
  hasInput,
  toLang,
  onFormatChange,
  onSelectSample,
  api,
  onCancel,
  onRetry,
}: OutputPanelProps) => {
  const [formatted, setFormatted] = useState<string | null>(null);
  const [showCode, setShowCode] = useState(false);
  const formatLabel = toLang.language.toUpperCase();

  useEffect(() => {
    setShowCode(false);

    if (!job || job.status !== "done" || isLarge) {
      setFormatted(null);
      return;
    }

    if (typeof job.output?.text === "string") {
      setFormatted(toLang.Prettify(job.output.text));
      return;
    }

    const blob = job.output?.blob;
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
  }, [job, isLarge, toLang]);

  const rows =
    job?.status === "done"
      ? job.rows
      : job?.preview?.rows ?? [];
  const previewHeaders = job?.preview?.headers;
  const rowCount = job?.preview?.rowCount ?? rows.length;
  const running = job?.status === "running";
  const done = job?.status === "done";
  const outputReady = done && !!job?.output;
  const tinyOutputReady = !isLarge && done && formatted !== null;
  const busy = running || isPending;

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

  const handleDownload = () => {
    if (!formatted) return;
    DownloadAsFile(toLang.language, "data-tool-output", formatted);
    api.success({
      title: `${formatLabel} downloaded`,
      description: `Saved as data-tool-output.${toLang.language}.`,
      duration: 2.5,
    });
  };

  const handleLargeDownload = async () => {
    if (!job?.output) return;
    try {
      await downloadLargeOutput(job.output);
      api.success({
        title: `${formatLabel} downloaded`,
        description: `Saved as data-tool-output.${toLang.language}.`,
        duration: 2.5,
      });
    } catch (downloadError) {
      api.error({
        title: "Couldn't save that file",
        description:
          downloadError instanceof Error
            ? downloadError.message
            : String(downloadError),
        duration: 3,
      });
    }
  };

  const showLoadingState = !job && isPending;
  const showRows = rows.length > 0;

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
          <h3>We couldn&apos;t convert that file</h3>
          <p className="output-state__message">{job.error}</p>
          <p className="output-state__hint">
            Try again, or switch the input format on the left.
          </p>
          {onRetry && (
            <Button size="large" onClick={onRetry}>
              Try again
            </Button>
          )}
        </div>
      ) : job?.status === "cancelled" ? (
        <div className="output-state">
          <div className="output-state__icon">
            <TableIcon width={22} height={22} />
          </div>
          <h3>Conversion cancelled</h3>
          <p>No output file was created. Your original file is untouched.</p>
          {onRetry && (
            <Button size="large" onClick={onRetry}>
              Start again
            </Button>
          )}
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
            {running
              ? "Converting your data"
              : done
                ? `Converted ${rowCount} rows to ${formatLabel}`
                : ""}
          </span>

          <DataPreview
            data={rows}
            totalRows={rowCount}
            columns={previewHeaders}
            format={toLang.language}
          />

          {isLarge && <StreamingProgress job={job} formatLabel={formatLabel} />}

          {isLarge ? (
            <>
              <div className="output-actions">
                <Button
                  type="primary"
                  size="large"
                  className="action-primary"
                  icon={<DownloadIcon width={14} height={14} />}
                  onClick={() => void handleLargeDownload()}
                  disabled={!outputReady}
                  loading={running && !job.preview}
                >
                  Download {formatLabel}
                </Button>
                {running && onCancel && (
                  <Button size="large" onClick={onCancel}>
                    Cancel
                  </Button>
                )}
              </div>

              <p className="output-actions__note">
                Large outputs are downloaded instead of copied, so the whole
                result never has to live in page memory.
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
                  loading={done && formatted === null}
                >
                  Copy {formatLabel}
                </Button>
                <Button
                  size="large"
                  icon={<DownloadIcon width={14} height={14} />}
                  onClick={handleDownload}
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
      ) : job && running ? (
        <div
          className="output-state output-state--loading"
          role="status"
          aria-live="polite"
        >
          <Loading
            message={isLarge ? "Streaming your data…" : "Reading your data…"}
          />
          <p>
            {isLarge
              ? "Reading in chunks — nothing is uploaded."
              : "Parsing locally — nothing is uploaded."}
          </p>
        </div>
      ) : job && done && !showRows ? (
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
