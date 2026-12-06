import { useEffect, useState } from "react";
import { Button } from "antd";
import type { NotificationInstance } from "antd/es/notification/interface";
import type { Settings } from "../Logic/types";
import type { Data, SupportedLanguage } from "./types";
import type { SampleData } from "../Logic/samples";
import type { ResultData } from "../Worker/types";
import type { LargeJobState } from "../Logic/streaming/job";
import {
  formatBytes,
  formatDuration,
  formatRate,
} from "../Logic/streaming/bytes";
import { spawnResultWorker } from "../Logic/worker";
import DownloadAsFile, {
  downloadLargeOutput,
} from "../Logic/download";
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
  data: Data;
  error: string | null;
  isParsing: boolean;
  hasInput: boolean;
  toLang: Settings;
  onFormatChange: (language: SupportedLanguage) => void;
  onSelectSample: (sample: SampleData) => void;
  api: NotificationInstance;
  largeJob?: LargeJobState | null;
  onCancelLarge?: () => void;
  onRetryLarge?: () => void;
}

const LargeJobProgress = ({
  job,
  formatLabel,
}: {
  job: LargeJobState;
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
    <div className="large-job" role="status" aria-live="polite">
      <div className="large-job__head">
        <span className="large-job__phase">
          {phaseLabel}
          {progress && progress.passes > 1
            ? ` · pass ${progress.pass}/${progress.passes}`
            : ""}
        </span>
        <span className="large-job__percent">{percent}%</span>
      </div>
      <div
        className="large-job__bar"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-label="Large file progress"
      >
        <span
          className={`large-job__fill${done ? " is-done" : ""}`}
          style={{ width: `${percent}%` }}
        />
      </div>
      <div className="large-job__stats">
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
      <p className="large-job__note">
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
  data,
  error,
  isParsing,
  hasInput,
  toLang,
  onFormatChange,
  onSelectSample,
  api,
  largeJob,
  onCancelLarge,
  onRetryLarge,
}: OutputPanelProps) => {
  const [result, setResult] = useState<string | null>(null);
  const [resultLang, setResultLang] = useState<SupportedLanguage | null>(null);
  const [isConverting, setIsConverting] = useState(false);
  const [showCode, setShowCode] = useState(false);
  const largeMode = largeJob != null;

  useEffect(() => {
    if (largeMode) {
      setResult(null);
      setResultLang(null);
      setIsConverting(false);
      return;
    }

    if (data.length === 0) {
      setResult(null);
      setResultLang(null);
      setIsConverting(false);
      return;
    }

    setIsConverting(true);

    let cancelled = false;
    let settled = false;
    let worker: Worker | null = null;
    let timeout: ReturnType<typeof setTimeout> | undefined;

    const finish = (text: string) => {
      if (settled || cancelled) return;
      settled = true;
      if (timeout) clearTimeout(timeout);
      worker?.terminate();
      setResult(text);
      setResultLang(toLang.language);
      setIsConverting(false);
    };

    const convertOnMainThread = () => {
      try {
        finish(toLang.Prettify(toLang.toType(data)));
      } catch {
        finish("");
      }
    };

    try {
      worker = spawnResultWorker();
      worker.onmessage = (event: MessageEvent<string>) => {
        if (cancelled) return;
        finish(toLang.Prettify(event.data));
      };
      worker.onerror = convertOnMainThread;
      worker.onmessageerror = convertOnMainThread;
      timeout = setTimeout(convertOnMainThread, 6000);
      worker.postMessage({
        toType: toLang.language,
        data,
      } as ResultData);
    } catch {
      convertOnMainThread();
    }

    return () => {
      cancelled = true;
      if (timeout) clearTimeout(timeout);
      worker?.terminate();
    };
  }, [data, toLang, largeMode]);

  useEffect(() => {
    if (data.length === 0) setShowCode(false);
  }, [data]);

  const formatted = resultLang === toLang.language ? result ?? "" : "";
  const ready = formatted.length > 0 && !isConverting;
  const formatLabel = toLang.language.toUpperCase();
  const converting = isConverting && data.length > 0;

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
    if (!largeJob?.output) return;
    try {
      await downloadLargeOutput(largeJob.output);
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

  const preview = largeJob?.preview ?? null;
  const largeRunning = largeJob?.status === "running";
  const largeOutputReady = largeJob?.status === "done" && !!largeJob.output;

  return (
    <section
      className="converter__pane converter__pane--output"
      aria-labelledby="output-heading"
      aria-busy={largeMode ? largeRunning : converting || isParsing}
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

      {largeJob ? (
        largeJob.status === "error" ? (
          <div className="output-state output-state--error" role="alert">
            <div className="output-state__icon output-state__icon--error">
              <WarningIcon width={22} height={22} />
            </div>
            <h3>We couldn&apos;t convert that file</h3>
            <p className="output-state__message">{largeJob.error}</p>
            <p className="output-state__hint">
              Try again, or switch the input format on the left.
            </p>
            {onRetryLarge && (
              <Button size="large" onClick={onRetryLarge}>
                Try again
              </Button>
            )}
          </div>
        ) : largeJob.status === "cancelled" ? (
          <div className="output-state">
            <div className="output-state__icon">
              <TableIcon width={22} height={22} />
            </div>
            <h3>Conversion cancelled</h3>
            <p>No output file was created. Your original file is untouched.</p>
            {onRetryLarge && (
              <Button size="large" onClick={onRetryLarge}>
                Start again
              </Button>
            )}
          </div>
        ) : (
          <>
            <span className="visually-hidden" role="status">
              {largeRunning
                ? "Converting your file"
                : largeOutputReady
                  ? `Converted ${preview?.rowCount ?? 0} rows to ${formatLabel}`
                  : ""}
            </span>

            {preview && preview.rowCount > 0 ? (
              <DataPreview
                data={preview.rows}
                totalRows={preview.rowCount}
                columns={preview.headers}
                format={toLang.language}
              />
            ) : largeRunning ? (
              <div
                className="output-state output-state--loading"
                role="status"
                aria-live="polite"
              >
                <Loading message="Streaming your data…" />
                <p>Reading in chunks — nothing is uploaded.</p>
              </div>
            ) : (
              <div className="output-state">
                <div className="output-state__icon">
                  <TableIcon width={22} height={22} />
                </div>
                <h3>No rows to preview</h3>
                <p>
                  The file was read successfully, but it doesn&apos;t contain
                  any data rows.
                </p>
              </div>
            )}

            <LargeJobProgress job={largeJob} formatLabel={formatLabel} />

            <div className="output-actions">
              <Button
                type="primary"
                size="large"
                className="action-primary"
                icon={<DownloadIcon width={14} height={14} />}
                onClick={() => void handleLargeDownload()}
                disabled={!largeOutputReady}
                loading={largeRunning && !preview}
              >
                Download {formatLabel}
              </Button>
              {largeRunning && onCancelLarge && (
                <Button size="large" onClick={onCancelLarge}>
                  Cancel
                </Button>
              )}
            </div>

            <p className="output-actions__note">
              Large outputs are downloaded instead of copied, so the whole
              result never has to live in page memory.
            </p>
          </>
        )
      ) : error && !isParsing ? (
        <div className="output-state output-state--error" role="alert">
          <div className="output-state__icon output-state__icon--error">
            <WarningIcon width={22} height={22} />
          </div>
          <h3>We couldn&apos;t read that yet</h3>
          <p className="output-state__message">{error}</p>
          <p className="output-state__hint">
            Check the syntax, or switch the input format on the left.
          </p>
        </div>
      ) : isParsing && data.length === 0 ? (
        <div
          className="output-state output-state--loading"
          role="status"
          aria-live="polite"
        >
          <Loading message="Reading your data…" />
          <p>Parsing locally — nothing is uploaded.</p>
        </div>
      ) : data.length === 0 ? (
        <div className="output-state">
          <div className="output-state__icon">
            <TableIcon width={22} height={22} />
          </div>
          <h3>
            {hasInput ? "No rows to preview yet" : "Your converted table lands here"}
          </h3>
          <p>
            {hasInput
              ? "Check that your input includes at least one record — and a header row for CSV or TSV. Or start with a sample."
              : "Paste data on the left, or start with a sample. The preview updates as you type."}
          </p>
          <SampleChips onSelect={onSelectSample} showMeta compact />
        </div>
      ) : (
        <>
          <span className="visually-hidden" role="status">
            {converting
              ? "Converting your data"
              : ready
                ? `Converted ${data.length} rows to ${formatLabel}`
                : ""}
          </span>
          <DataPreview data={data} format={toLang.language} />

          <div className="output-actions">
            <Button
              type="primary"
              size="large"
              className="action-primary"
              icon={<CopyIcon width={14} height={14} />}
              onClick={() => void handleCopy()}
              disabled={!ready}
              loading={converting && !formatted}
            >
              Copy {formatLabel}
            </Button>
            <Button
              size="large"
              icon={<DownloadIcon width={14} height={14} />}
              onClick={handleDownload}
              disabled={!ready}
            >
              Download
            </Button>
            <button
              type="button"
              className="output-actions__code"
              onClick={() => setShowCode((open) => !open)}
              aria-expanded={showCode}
              disabled={!ready}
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

          {showCode && formatted.length > 0 && (
            <FormattedCode
              results={formatted}
              language={toLang.language}
              onCopy={() => void handleCopy()}
            />
          )}
        </>
      )}
    </section>
  );
};

export default OutputPanel;
